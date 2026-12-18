import { ConvexError, v } from "convex/values";
import { mutation, query } from "./_generated/server";
import { computeJobFinancials, round2 } from "./lib/helpers";
import {
  canCrewAccessEstimate,
  requireMember,
  sanitizeCompanyProfileForCrew,
  sanitizeEstimateForCrew,
} from "./lib/rbac";

export const syncDown = query({
  args: {
    lastSyncTimestamp: v.optional(v.number()),
  },
  handler: async (ctx) => {
    const member = await requireMember(ctx);
    const company = await ctx.db.get(member.companyId);
    if (!company) {
      throw new ConvexError("Company workspace not found.");
    }

    const estimates = await ctx.db
      .query("estimates")
      .withIndex("by_company", (q) => q.eq("companyId", member.companyId))
      .collect();

    const mappedEstimates = estimates.map((e) => ({
      ...e.record,
      assignedMemberIds: e.assignedMemberIds ?? e.record?.assignedMemberIds,
    }));

    // Strict allowlist crew view — zero financial data, only authorized Work Orders
    if (member.role === "crew") {
      const crewEstimates = mappedEstimates
        .filter((e: any) => canCrewAccessEstimate(e, member))
        .map((e: any) => sanitizeEstimateForCrew(e));

      return {
        syncRevision: company.syncRevision ?? 0,
        companyProfile: sanitizeCompanyProfileForCrew(company),
        savedEstimates: crewEstimates,
        serverTimestamp: Date.now(),
      };
    }

    const [customers, warehouseItems, equipment, materialLogs] =
      await Promise.all([
        ctx.db
          .query("customers")
          .withIndex("by_company", (q) => q.eq("companyId", member.companyId))
          .collect(),
        ctx.db
          .query("warehouseItems")
          .withIndex("by_company", (q) => q.eq("companyId", member.companyId))
          .collect(),
        ctx.db
          .query("equipment")
          .withIndex("by_company", (q) => q.eq("companyId", member.companyId))
          .collect(),
        ctx.db
          .query("materialLogs")
          .withIndex("by_company", (q) => q.eq("companyId", member.companyId))
          .collect(),
      ]);

    const safeAdminProfile = {
      ...(company.companyProfile || {}),
      crewAccessPin: "",
    };

    return {
      syncRevision: company.syncRevision ?? 0,
      workspaceId: member.companyId,
      companyProfile: safeAdminProfile,
      yields: company.yields,
      costs: company.costs,
      expenses: company.expenses,
      jobNotes: company.jobNotes,
      sqFtRates: company.sqFtRates,
      pricingMode: company.pricingMode,
      purchaseOrders: company.purchaseOrders || [],
      warehouse: {
        openCellSets: company.warehouseCounts.openCellSets,
        closedCellSets: company.warehouseCounts.closedCellSets,
        items: warehouseItems.map((item) => ({
          id: item.clientId,
          name: item.name,
          quantity: item.quantity,
          unit: item.unit,
          unitCost: item.unitCost,
        })),
      },
      materialLogs: materialLogs.map((log) => ({
        id: String(log._id),
        date: log.date,
        jobId: log.jobId,
        customerName: log.customerName,
        materialName: log.materialName,
        quantity: log.quantity,
        unit: log.unit,
        loggedBy: log.loggedBy,
      })),
      lifetimeUsage: company.lifetimeUsage,
      equipment: equipment.map((eq) => ({
        id: eq.clientId,
        name: eq.name,
        status: eq.status,
        lastSeen: eq.lastSeen,
      })),
      savedEstimates: mappedEstimates,
      customers: customers.map((c) => ({
        id: c.clientId,
        name: c.name,
        address: c.address,
        city: c.city,
        state: c.state,
        zip: c.zip,
        email: c.email,
        phone: c.phone,
        notes: c.notes,
        status: c.status,
      })),
      serverTimestamp: Date.now(),
    };
  },
});

/**
 * Pure, testable merge of an incoming client estimate with the stored estimate.
 *
 * Server-side execution-status transitions (started / completed) and the paid
 * status are preserved so a stale client push cannot revert them -- this is the
 * lost-update protection for estimates synced through `syncUp`. The revision
 * guard on `syncUp` blocks stale pushes wholesale; this helper is defense in
 * depth for the case where revisions happen to match.
 */
export function mergeEstimateForSync(
  inc: any,
  prev: any,
  now: number
): {
  customerId: string;
  date: string;
  status: "Draft" | "Work Order" | "Invoiced" | "Paid" | "Archived";
  executionStatus: "Not Started" | "In Progress" | "Completed";
  totalValue: number;
  invoiceNumber?: string;
  pdfLink?: string;
  workOrderSheetUrl?: string;
  inventoryProcessed: boolean;
  assignedMemberIds: string[] | undefined;
  lastModified: string;
  record: any;
  updatedAt: number;
} {
  const merged = { ...inc };
  const validStatuses = new Set([
    "Draft",
    "Work Order",
    "Invoiced",
    "Paid",
    "Archived",
  ]);
  const validExec = new Set(["Not Started", "In Progress", "Completed"]);

  if (prev?.record) {
    const exist = prev.record;
    if (exist.executionStatus === "Completed") {
      merged.executionStatus = "Completed";
      merged.actuals = exist.actuals;
      merged.inventoryProcessed = exist.inventoryProcessed;
    }
    // A job that has been started must not be reverted to "Not Started" by a
    // concurrent client push carrying a stale copy of the estimate.
    if (exist.executionStatus === "In Progress") {
      merged.executionStatus = "In Progress";
    }
    if (exist.status === "Paid") {
      merged.status = "Paid";
      if (exist.financials && !merged.financials) {
        merged.financials = exist.financials;
      }
    }
    if (exist.pdfLink && !merged.pdfLink) {
      merged.pdfLink = exist.pdfLink;
    }
    if (exist.workOrderSheetUrl && !merged.workOrderSheetUrl) {
      merged.workOrderSheetUrl = exist.workOrderSheetUrl;
    }
    if (prev.assignedMemberIds && !merged.assignedMemberIds) {
      merged.assignedMemberIds = prev.assignedMemberIds;
    }
  }

  const status = validStatuses.has(merged.status) ? merged.status : "Draft";
  const executionStatus = validExec.has(merged.executionStatus)
    ? merged.executionStatus
    : "Not Started";
  const assignedMemberIds = Array.isArray(merged.assignedMemberIds)
    ? merged.assignedMemberIds.map(String)
    : prev?.assignedMemberIds;

  return {
    customerId: String(merged.customerId || merged.customer?.id || ""),
    date: String(merged.date || new Date().toISOString()),
    status: status as "Draft" | "Work Order" | "Invoiced" | "Paid" | "Archived",
    executionStatus: executionStatus as
      | "Not Started"
      | "In Progress"
      | "Completed",
    totalValue: round2(merged.totalValue),
    invoiceNumber: merged.invoiceNumber ? String(merged.invoiceNumber) : undefined,
    pdfLink: merged.pdfLink ? String(merged.pdfLink) : undefined,
    workOrderSheetUrl: merged.workOrderSheetUrl
      ? String(merged.workOrderSheetUrl)
      : undefined,
    inventoryProcessed: Boolean(merged.inventoryProcessed),
    assignedMemberIds,
    lastModified: merged.lastModified
      ? String(merged.lastModified)
      : new Date().toISOString(),
    record: merged,
    updatedAt: now,
  };
}

export const syncUp = mutation({
  args: {
    state: v.any(),
    workspaceId: v.id("companies"),
    expectedRevision: v.number(),
    allowEmptyCollectionDeletes: v.optional(v.boolean()),
  },
  handler: async (ctx, args) => {
    const member = await requireMember(ctx, "admin");
    const company = await ctx.db.get(member.companyId);
    if (!company) {
      throw new ConvexError("Company workspace not found.");
    }

    // Hard guardrail: refuse automatic sync pushes that never successfully hydrated from cloud
    if (args.workspaceId !== member.companyId || args.expectedRevision !== (company.syncRevision ?? 0)) {
      throw new ConvexError(
        "Sync blocked: client workspace has not loaded the latest cloud state."
      );
    }

    const incoming = args.state || {};
    const allowEmptyDeletes = Boolean(args.allowEmptyCollectionDeletes);
    const now = Date.now();

    // 1. Update business profile & settings (auth credentials are NEVER synced here)
    const companyPatch: Record<string, any> = { updatedAt: now, syncRevision: args.expectedRevision + 1 };

    if (incoming.companyProfile !== undefined) {
      const sanitizedProfile = {
        ...incoming.companyProfile,
        crewAccessPin: "",
      };
      companyPatch.companyProfile = sanitizedProfile;
      if (incoming.companyProfile?.companyName) {
        companyPatch.companyName = String(incoming.companyProfile.companyName);
      }
    }
    if (incoming.yields !== undefined) companyPatch.yields = incoming.yields;
    if (incoming.costs !== undefined) companyPatch.costs = incoming.costs;
    if (incoming.expenses !== undefined) companyPatch.expenses = incoming.expenses;
    if (incoming.jobNotes !== undefined) {
      companyPatch.jobNotes = String(incoming.jobNotes || "");
    }
    if (incoming.sqFtRates !== undefined) {
      companyPatch.sqFtRates = incoming.sqFtRates;
    }
    if (incoming.pricingMode !== undefined) {
      companyPatch.pricingMode = String(incoming.pricingMode);
    }
    if (Array.isArray(incoming.purchaseOrders)) {
      if (incoming.purchaseOrders.length > 0 || allowEmptyDeletes) {
        companyPatch.purchaseOrders = incoming.purchaseOrders;
      }
    }
    if (incoming.warehouse) {
      companyPatch.warehouseCounts = {
        openCellSets: round2(incoming.warehouse.openCellSets),
        closedCellSets: round2(incoming.warehouse.closedCellSets),
      };
    }
    if (incoming.lifetimeUsage) {
      companyPatch.lifetimeUsage = {
        openCell: round2(incoming.lifetimeUsage.openCell),
        closedCell: round2(incoming.lifetimeUsage.closedCell),
      };
    }

    await ctx.db.patch(member.companyId, companyPatch);

    // 2. Sync warehouse items (protected against accidental empty-array wipe)
    if (incoming.warehouse && Array.isArray(incoming.warehouse.items)) {
      const existingItems = await ctx.db
        .query("warehouseItems")
        .withIndex("by_company", (q) => q.eq("companyId", member.companyId))
        .collect();
      const shouldSyncCollection =
        incoming.warehouse.items.length > 0 ||
        existingItems.length === 0 ||
        allowEmptyDeletes;

      if (shouldSyncCollection) {
        const existingMap = new Map(existingItems.map((i) => [i.clientId, i]));
        const incomingIds = new Set<string>();

        for (const item of incoming.warehouse.items) {
          if (!item?.id) continue;
          const clientId = String(item.id);
          incomingIds.add(clientId);
          const docFields = {
            name: String(item.name || ""),
            quantity: Number(item.quantity) || 0,
            unit: String(item.unit || "pcs"),
            unitCost: Number(item.unitCost) || 0,
            updatedAt: now,
          };
          const prev = existingMap.get(clientId);
          if (prev) {
            await ctx.db.patch(prev._id, docFields);
          } else {
            await ctx.db.insert("warehouseItems", {
              companyId: member.companyId,
              clientId,
              ...docFields,
            });
          }
        }

        for (const prev of existingItems) {
          if (!incomingIds.has(prev.clientId)) {
            await ctx.db.delete(prev._id);
          }
        }
      }
    }

    // 3. Sync equipment (protected against accidental empty-array wipe)
    if (Array.isArray(incoming.equipment)) {
      const existingEq = await ctx.db
        .query("equipment")
        .withIndex("by_company", (q) => q.eq("companyId", member.companyId))
        .collect();
      const shouldSyncCollection =
        incoming.equipment.length > 0 ||
        existingEq.length === 0 ||
        allowEmptyDeletes;

      if (shouldSyncCollection) {
        const existingMap = new Map(existingEq.map((e) => [e.clientId, e]));
        const incomingIds = new Set<string>();
        const validStatuses = new Set(["Available", "In Use", "Maintenance", "Lost"]);

        for (const eq of incoming.equipment) {
          if (!eq?.id) continue;
          const clientId = String(eq.id);
          incomingIds.add(clientId);
          const status = validStatuses.has(eq.status) ? eq.status : "Available";
          const docFields = {
            name: String(eq.name || ""),
            status: status as "Available" | "In Use" | "Maintenance" | "Lost",
            lastSeen: eq.lastSeen,
            updatedAt: now,
          };
          const prev = existingMap.get(clientId);
          if (prev) {
            await ctx.db.patch(prev._id, docFields);
          } else {
            await ctx.db.insert("equipment", {
              companyId: member.companyId,
              clientId,
              ...docFields,
            });
          }
        }

        for (const prev of existingEq) {
          if (!incomingIds.has(prev.clientId)) {
            await ctx.db.delete(prev._id);
          }
        }
      }
    }

    // 4. Sync customers (protected against accidental empty-array wipe)
    if (Array.isArray(incoming.customers)) {
      const existingCustomers = await ctx.db
        .query("customers")
        .withIndex("by_company", (q) => q.eq("companyId", member.companyId))
        .collect();
      const shouldSyncCollection =
        incoming.customers.length > 0 ||
        existingCustomers.length === 0 ||
        allowEmptyDeletes;

      if (shouldSyncCollection) {
        const existingMap = new Map(existingCustomers.map((c) => [c.clientId, c]));
        const incomingIds = new Set<string>();
        const validStatuses = new Set(["Active", "Archived", "Lead"]);

        for (const c of incoming.customers) {
          if (!c?.id) continue;
          const clientId = String(c.id);
          incomingIds.add(clientId);
          const status = validStatuses.has(c.status) ? c.status : "Active";
          const docFields = {
            name: String(c.name || ""),
            address: String(c.address || ""),
            city: String(c.city || ""),
            state: String(c.state || ""),
            zip: String(c.zip || ""),
            email: String(c.email || ""),
            phone: String(c.phone || ""),
            notes: String(c.notes || ""),
            status: status as "Active" | "Archived" | "Lead",
            updatedAt: now,
          };
          const prev = existingMap.get(clientId);
          if (prev) {
            await ctx.db.patch(prev._id, docFields);
          } else {
            await ctx.db.insert("customers", {
              companyId: member.companyId,
              clientId,
              ...docFields,
            });
          }
        }

        for (const prev of existingCustomers) {
          if (!incomingIds.has(prev.clientId)) {
            await ctx.db.delete(prev._id);
          }
        }
      }
    }

    // 5. Non-destructive merge for estimates
    if (Array.isArray(incoming.savedEstimates)) {
      const existingEstimates = await ctx.db
        .query("estimates")
        .withIndex("by_company", (q) => q.eq("companyId", member.companyId))
        .collect();
      const existingMap = new Map(existingEstimates.map((e) => [e.clientId, e]));

      for (const inc of incoming.savedEstimates) {
        if (!inc?.id) continue;
        const clientId = String(inc.id);
        const prev = existingMap.get(clientId);
        const docFields = mergeEstimateForSync(inc, prev, now);

        if (prev) {
          await ctx.db.patch(prev._id, docFields);
        } else {
          await ctx.db.insert("estimates", {
            companyId: member.companyId,
            clientId,
            ...docFields,
          });
        }
      }
    }

    return { synced: true, timestamp: now, syncRevision: args.expectedRevision + 1 };
  },
});

export const startJob = mutation({
  args: {
    estimateId: v.string(),
  },
  handler: async (ctx, args) => {
    const member = await requireMember(ctx);
    const estDoc = await ctx.db
      .query("estimates")
      .withIndex("by_company_client_id", (q) =>
        q.eq("companyId", member.companyId).eq("clientId", args.estimateId)
      )
      .unique();

    if (!estDoc || !estDoc.record) {
      throw new ConvexError("Work Order not found.");
    }

    if (member.role === "crew") {
      const candidate = {
        ...estDoc.record,
        assignedMemberIds: estDoc.assignedMemberIds ?? estDoc.record?.assignedMemberIds,
      };
      if (!canCrewAccessEstimate(candidate, member)) {
        throw new ConvexError("Forbidden: You are not authorized for this work order.");
      }
    }

    const now = Date.now();
    const nowIso = new Date(now).toISOString();
    const updatedRecord = {
      ...estDoc.record,
      executionStatus: "In Progress",
      lastModified: nowIso,
    };

    await ctx.db.patch(estDoc._id, {
      executionStatus: "In Progress",
      lastModified: nowIso,
      record: updatedRecord,
      updatedAt: now,
    });

    if (String(member.memberId) !== "legacy_owner") {
      await ctx.db.patch(member.memberId, { lastActiveAt: now });
    }

    return { success: true };
  },
});

export const completeJob = mutation({
  args: {
    estimateId: v.string(),
    actuals: v.any(),
  },
  handler: async (ctx, args) => {
    const member = await requireMember(ctx);
    const company = await ctx.db.get(member.companyId);
    if (!company) throw new ConvexError("Company workspace not found.");

    const estDoc = await ctx.db
      .query("estimates")
      .withIndex("by_company_client_id", (q) =>
        q.eq("companyId", member.companyId).eq("clientId", args.estimateId)
      )
      .unique();

    if (!estDoc || !estDoc.record) {
      throw new ConvexError("Work Order not found.");
    }

    if (member.role === "crew") {
      const candidate = {
        ...estDoc.record,
        assignedMemberIds: estDoc.assignedMemberIds ?? estDoc.record?.assignedMemberIds,
      };
      if (!canCrewAccessEstimate(candidate, member)) {
        throw new ConvexError("Forbidden: You are not authorized for this work order.");
      }
    }

    const est = estDoc.record;
    if (est.executionStatus === "Completed" && est.inventoryProcessed) {
      return { success: true, message: "Job already completed." };
    }

    const actuals = args.actuals || {};
    const actOc = Number(actuals.openCellSets) || 0;
    const actCc = Number(actuals.closedCellSets) || 0;
    const estOc = Number(est.materials?.openCellSets) || 0;
    const estCc = Number(est.materials?.closedCellSets) || 0;
    const now = Date.now();
    const nowIso = new Date(now).toISOString();
    const workerName = member.displayName || member.email || "Crew";

    await ctx.db.patch(member.companyId, {
      syncRevision: (company.syncRevision ?? 0) + 1,
      warehouseCounts: {
        openCellSets: round2((company.warehouseCounts.openCellSets || 0) - (actOc - estOc)),
        closedCellSets: round2((company.warehouseCounts.closedCellSets || 0) - (actCc - estCc)),
      },
      lifetimeUsage: {
        openCell: round2((company.lifetimeUsage.openCell || 0) + actOc),
        closedCell: round2((company.lifetimeUsage.closedCell || 0) + actCc),
      },
      updatedAt: now,
    });

    if (Array.isArray(actuals.inventory) && actuals.inventory.length > 0) {
      const estInvList = Array.isArray(est.materials?.inventory)
        ? est.materials.inventory
        : [];

      for (const actItem of actuals.inventory) {
        if (!actItem?.id) continue;
        const invDoc = await ctx.db
          .query("warehouseItems")
          .withIndex("by_company_client_id", (q) =>
            q.eq("companyId", member.companyId).eq("clientId", String(actItem.id))
          )
          .unique();

        if (!invDoc) continue;
        const estItem = estInvList.find((i: any) => i.id === actItem.id);
        const estQty = Number(estItem?.quantity) || 0;
        const actQty = Number(actItem.quantity) || 0;
        const diffQty = actQty - estQty;

        await ctx.db.patch(invDoc._id, {
          quantity: round2(invDoc.quantity - diffQty),
          updatedAt: now,
        });
      }
    }

    if (Array.isArray(est.materials?.equipment) && est.materials.equipment.length > 0) {
      const completionDate = actuals.completionDate || nowIso;
      const customerName = String(est.customer?.name || "Unknown");

      for (const tool of est.materials.equipment) {
        if (!tool?.id) continue;
        const eqDoc = await ctx.db
          .query("equipment")
          .withIndex("by_company_client_id", (q) =>
            q.eq("companyId", member.companyId).eq("clientId", String(tool.id))
          )
          .unique();

        if (eqDoc) {
          await ctx.db.patch(eqDoc._id, {
            lastSeen: {
              customerName,
              date: completionDate,
              crewMember: workerName,
              jobId: args.estimateId,
            },
            updatedAt: now,
          });
        }
      }
    }

    const sanitizedActuals = {
      ...actuals,
      completedBy: workerName,
      completionDate: actuals.completionDate || nowIso,
    };

    const updatedRecord = {
      ...est,
      executionStatus: "Completed",
      actuals: sanitizedActuals,
      inventoryProcessed: true,
      lastModified: nowIso,
    };

    await ctx.db.patch(estDoc._id, {
      executionStatus: "Completed",
      inventoryProcessed: true,
      lastModified: nowIso,
      record: updatedRecord,
      updatedAt: now,
    });

    if (String(member.memberId) !== "legacy_owner") {
      await ctx.db.patch(member.memberId, { lastActiveAt: now });
    }

    const logDate = sanitizedActuals.completionDate;
    const customerName = String(est.customer?.name || "Unknown");

    if (actOc > 0) {
      await ctx.db.insert("materialLogs", {
        companyId: member.companyId,
        date: logDate,
        jobId: args.estimateId,
        customerName,
        materialName: "Open Cell",
        quantity: actOc,
        unit: "Sets",
        loggedBy: workerName,
        loggedByWorkosUserId: member.identity.workosUserId,
        createdAt: now,
      });
    }

    if (actCc > 0) {
      await ctx.db.insert("materialLogs", {
        companyId: member.companyId,
        date: logDate,
        jobId: args.estimateId,
        customerName,
        materialName: "Closed Cell",
        quantity: actCc,
        unit: "Sets",
        loggedBy: workerName,
        loggedByWorkosUserId: member.identity.workosUserId,
        createdAt: now,
      });
    }

    if (Array.isArray(actuals.inventory)) {
      for (const item of actuals.inventory) {
        const qty = Number(item?.quantity) || 0;
        if (qty > 0) {
          await ctx.db.insert("materialLogs", {
            companyId: member.companyId,
            date: logDate,
            jobId: args.estimateId,
            customerName,
            materialName: String(item.name || "Item"),
            quantity: qty,
            unit: String(item.unit || "pcs"),
            loggedBy: workerName,
            loggedByWorkosUserId: member.identity.workosUserId,
            createdAt: now,
          });
        }
      }
    }

    return { success: true };
  },
});

export const markJobPaid = mutation({
  args: {
    estimateId: v.string(),
  },
  handler: async (ctx, args) => {
    const member = await requireMember(ctx, "admin");
    const company = await ctx.db.get(member.companyId);
    if (!company) throw new ConvexError("Company workspace not found.");

    const estDoc = await ctx.db
      .query("estimates")
      .withIndex("by_company_client_id", (q) =>
        q.eq("companyId", member.companyId).eq("clientId", args.estimateId)
      )
      .unique();

    if (!estDoc || !estDoc.record) {
      throw new ConvexError("Estimate not found.");
    }

    const est = estDoc.record;
    const financials = computeJobFinancials(est, company.costs || {});
    const nowIso = new Date().toISOString();

    const updatedRecord = {
      ...est,
      status: "Paid",
      financials,
      lastModified: nowIso,
    };

    await ctx.db.patch(estDoc._id, {
      status: "Paid",
      lastModified: nowIso,
      record: updatedRecord,
      updatedAt: Date.now(),
    });

    const existingPnl = await ctx.db
      .query("pnlRecords")
      .withIndex("by_company_estimate", (q) =>
        q.eq("companyId", member.companyId).eq("estimateClientId", args.estimateId)
      )
      .unique();

    const pnlFields = {
      customerName: String(est.customer?.name || ""),
      invoiceNumber: est.invoiceNumber ? String(est.invoiceNumber) : undefined,
      revenue: financials.revenue,
      chemicalCost: financials.chemicalCost,
      laborCost: financials.laborCost,
      inventoryCost: financials.inventoryCost,
      miscCost: financials.miscCost,
      totalCOGS: financials.totalCOGS,
      netProfit: financials.netProfit,
      margin: financials.margin,
      recordedAt: Date.now(),
    };

    if (existingPnl) {
      await ctx.db.patch(existingPnl._id, pnlFields);
    } else {
      await ctx.db.insert("pnlRecords", {
        companyId: member.companyId,
        estimateClientId: args.estimateId,
        ...pnlFields,
      });
    }

    return { success: true, estimate: updatedRecord };
  },
});

export const deleteEstimate = mutation({
  args: {
    estimateId: v.string(),
  },
  handler: async (ctx, args) => {
    const member = await requireMember(ctx, "admin");
    const estDoc = await ctx.db
      .query("estimates")
      .withIndex("by_company_client_id", (q) =>
        q.eq("companyId", member.companyId).eq("clientId", args.estimateId)
      )
      .unique();

    if (estDoc) {
      await ctx.db.delete(estDoc._id);
      // Bump the workspace sync revision so any client still holding a stale
      // copy of this estimate cannot resurrect it on the next syncUp push.
      const company = await ctx.db.get(member.companyId);
      if (company) {
        await ctx.db.patch(company._id, {
          syncRevision: (company.syncRevision ?? 0) + 1,
        });
      }
    }
    return { success: true };
  },
});

export const assignWorkOrderMembers = mutation({
  args: {
    estimateId: v.string(),
    assignedMemberIds: v.array(v.string()),
  },
  handler: async (ctx, args) => {
    const admin = await requireMember(ctx, "admin");
    const estDoc = await ctx.db
      .query("estimates")
      .withIndex("by_company_client_id", (q) =>
        q.eq("companyId", admin.companyId).eq("clientId", args.estimateId)
      )
      .unique();

    if (!estDoc) {
      throw new ConvexError("Work Order not found.");
    }

    const company = await ctx.db.get(admin.companyId);
    if (!company) throw new ConvexError("Workspace unavailable.");

    // Guardrail: only active members of this workspace can be assigned to a work
    // order. Accepted ids may be either companyMembers._id values or
    // workosUserId values, matching what `canCrewAccessEstimate` authorizes
    // against. Assigning an unknown id silently breaks crew access, so reject
    // it up front instead.
    const members = await ctx.db
      .query("companyMembers")
      .withIndex("by_company", (q) => q.eq("companyId", admin.companyId))
      .collect();
    const validMemberIds = new Set<string>();
    for (const m of members) {
      if (m.status === "active") {
        validMemberIds.add(String(m._id));
        if (m.workosUserId) validMemberIds.add(m.workosUserId);
      }
    }
    const normalized = args.assignedMemberIds.map((id) => String(id));
    for (const id of normalized) {
      if (!validMemberIds.has(id)) {
        throw new ConvexError(`Cannot assign work order to non-member: ${id}`);
      }
    }

    await ctx.db.patch(company._id, { syncRevision: (company.syncRevision ?? 0) + 1 });
    const updatedRecord = {
      ...(estDoc.record || {}),
      assignedMemberIds: normalized,
      lastModified: new Date().toISOString(),
    };

    await ctx.db.patch(estDoc._id, {
      assignedMemberIds: normalized,
      record: updatedRecord,
      updatedAt: Date.now(),
    });

    return { success: true };
  },
});

export const logCrewTime = mutation({
  args: {
    workOrderRef: v.string(),
    startTime: v.string(),
    endTime: v.optional(v.string()),
    user: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const member = await requireMember(ctx);
    const estimateClientId = args.workOrderRef.replace(/^convex-wo:/, "").trim();

    if (member.role === "crew") {
      const estDoc = await ctx.db
        .query("estimates")
        .withIndex("by_company_client_id", (q) =>
          q.eq("companyId", member.companyId).eq("clientId", estimateClientId)
        )
        .unique();
      if (!estDoc || !canCrewAccessEstimate(
        {
          ...estDoc.record,
          assignedMemberIds: estDoc.assignedMemberIds ?? estDoc.record?.assignedMemberIds,
        },
        member
      )) {
        throw new ConvexError("Forbidden: You are not authorized to log time on this work order.");
      }
    }

    let durationHours: number | undefined = undefined;
    if (args.startTime && args.endTime) {
      const startMs = new Date(args.startTime).getTime();
      const endMs = new Date(args.endTime).getTime();
      if (!Number.isNaN(startMs) && !Number.isNaN(endMs) && endMs >= startMs) {
        durationHours = round2((endMs - startMs) / (1000 * 60 * 60));
      }
    }

    const now = Date.now();
    await ctx.db.insert("crewTimeLogs", {
      companyId: member.companyId,
      estimateClientId,
      user: member.displayName || member.email || String(args.user || "Crew"),
      workosUserId: member.identity.workosUserId,
      startTime: args.startTime,
      endTime: args.endTime,
      durationHours,
      createdAt: now,
    });

    if (String(member.memberId) !== "legacy_owner") {
      await ctx.db.patch(member.memberId, { lastActiveAt: now });
    }

    return { success: true };
  },
});
