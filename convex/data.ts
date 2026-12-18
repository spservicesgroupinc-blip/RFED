import { ConvexError, v } from "convex/values";
import { mutation, query } from "./_generated/server";
import { adjustStock, captureUsage, completionVersion, getActualUsage, hasFieldWork, quantity, requireOpenJob } from "./lib/inventory";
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

      const supplies = crewEstimates.length ? await ctx.db.query("warehouseItems")
        .withIndex("by_company", q => q.eq("companyId", member.companyId)).collect() : [];
      return {
        supplyOptions: supplies.filter(row => row.name.trim()).map(row => ({
          id: row.clientId, name: row.name, unit: row.unit,
        })),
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
  // Workspace saves may change the plan, never the sale or crew's measurements.
  for (const field of ["materialCommitment", "completionVersion", "inventoryProcessed", "actuals"]) {
    if (prev?.record?.[field] !== undefined) merged[field] = prev.record[field];
    else delete merged[field];
  }
  if (merged.executionStatus === "Completed" && prev?.record?.executionStatus !== "Completed") {
    merged.executionStatus = prev?.record?.executionStatus ?? "Not Started";
  }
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
      if (exist.financials) {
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
    // Reject pre-migration clients that already subtracted stock in the browser.
    inventoryProtocol: v.literal(2),
    orderChange: v.optional(v.object({
      kind: v.union(v.literal("confirm"), v.literal("delete")),
      id: v.string(),
    })),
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

    const incoming = { ...args.state };
    const change = args.orderChange;
    const estimates = await ctx.db.query("estimates")
      .withIndex("by_company", q => q.eq("companyId", member.companyId)).collect();
    const saved = new Map(estimates.map(row => [row.clientId, row]));
    const commitments = new Map<string, ReturnType<typeof captureUsage>>();
    const warehouse = incoming.warehouse;
    if (change && !warehouse) throw new ConvexError("Load warehouse stock before changing a job.");
    if (change?.kind === "delete") {
      const row = saved.get(change.id);
      if (!row || incoming.savedEstimates?.some((item: any) => item.id === change.id)) {
        throw new ConvexError("Job changed. Reload your workspace.");
      }
      if (row.record.executionStatus === "In Progress") {
        throw new ConvexError("Complete the job with its actual usage before deleting it.");
      }
      if (!completionVersion(row.record) && hasFieldWork(row.record)) {
        const committed = row.record.materialCommitment ?? captureUsage(row.record.materials, warehouse.items, true);
        incoming.warehouse = adjustStock(warehouse, committed);
      }
      await ctx.db.delete(row._id);
    }

    const seen = new Set<string>();
    for (const item of incoming.savedEstimates ?? []) {
      if (!item?.id || seen.has(item.id)) throw new ConvexError("Invalid or duplicate job.");
      seen.add(item.id);
      const prior = saved.get(item.id)?.record;
      const confirming = change?.kind === "confirm" && change.id === item.id;
      if (confirming && item.status !== "Work Order") throw new ConvexError("Invalid work order.");
      if (item.status === "Work Order" && prior?.status !== "Work Order") {
        if (!confirming || prior?.materialCommitment || (prior && prior.status !== "Draft")) {
          throw new ConvexError("Confirm a draft estimate to create a work order.");
        }
        const committed = captureUsage(item.materials, warehouse.items);
        commitments.set(item.id, committed);
        incoming.warehouse = adjustStock(warehouse, undefined, committed);
      } else if (prior?.status === "Work Order") {
        if (item.status === "Draft") throw new ConvexError("A sold job cannot return to draft.");
        if (!prior.materialCommitment && !completionVersion(prior)) {
          // Existing orders were deducted by the old app. Freeze the last
          // persisted estimate before accepting edits, without deducting again.
          commitments.set(item.id, captureUsage(prior.materials, warehouse.items, true));
        }
      }
    }
    if (change?.kind === "confirm" && !seen.has(change.id)) throw new ConvexError("Missing work order.");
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
    // Lifetime consumption is derived exclusively from completed jobs.
    await ctx.db.patch(member.companyId, companyPatch);

    // 2. Sync warehouse items (protected against accidental empty-array wipe)
    if (incoming.warehouse && Array.isArray(incoming.warehouse.items)) {
      const existingItems = await ctx.db
        .query("warehouseItems")
        .withIndex("by_company", (q) => q.eq("companyId", member.companyId))
        .collect();
      const stockUnits = new Map<string, string>();
      for (const item of incoming.warehouse.items) {
        if (!item?.id || stockUnits.has(item.id) || !Number.isFinite(item.quantity)) {
          throw new ConvexError("Check warehouse items for missing quantities or duplicate IDs.");
        }
        stockUnits.set(item.id, item.unit);
      }
      for (const row of estimates) {
        if (change?.kind === "delete" && change.id === row.clientId) continue;
        if (!hasFieldWork(row.record) || completionVersion(row.record)) continue;
        const committed = row.record.materialCommitment ?? commitments.get(row.clientId);
        for (const line of committed?.inventory ?? []) {
          if (line.warehouseItemId && stockUnits.get(line.warehouseItemId) !== line.unit) {
            throw new ConvexError("Cannot remove or change the unit of " + line.name + " while committed to a job.");
          }
        }
      }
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
      const existingMap = saved;

      for (const inc of incoming.savedEstimates) {
        if (!inc?.id) continue;
        const clientId = String(inc.id);
        const prev = existingMap.get(clientId);
        const docFields = mergeEstimateForSync(inc, prev, now);
        const commitment = commitments.get(clientId);
        if (commitment) docFields.record.materialCommitment = commitment;
        if (docFields.status === "Work Order" && !completionVersion(docFields.record)) {
          const lines = captureUsage(docFields.record.materials, warehouse.items);
          docFields.record.materials = { ...docFields.record.materials, inventory: lines.inventory };
        }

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

    return { synced: true, timestamp: now, syncRevision: args.expectedRevision + 1, warehouse: change ? incoming.warehouse : undefined };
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

    requireOpenJob(estDoc.record);
    if (estDoc.record.executionStatus === "In Progress") return { success: true };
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
    expectedCompletionVersion: v.number(),
    actuals: v.object({
      openCellSets: v.number(), closedCellSets: v.number(),
      laborHours: v.number(), notes: v.string(),
      openCellStrokes: v.number(), closedCellStrokes: v.number(),
      inventory: v.array(v.object({ id: v.string(), quantity: v.number() })),
    }),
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
    if (!hasFieldWork(est)) throw new ConvexError("This work order is no longer open.");
    const version = completionVersion(est);
    const rows = await ctx.db.query("warehouseItems")
      .withIndex("by_company", q => q.eq("companyId", member.companyId)).collect();
    const items = rows.map(row => ({ ...row, id: row.clientId }));
    const planned = captureUsage(est.materials, items);
    const committed: ReturnType<typeof captureUsage> = est.materialCommitment ?? captureUsage(est.materials, items, true);
    const previous = version ? est.actuals : undefined;
    if (version && !previous) throw new ConvexError("Previous usage is missing. Contact the office.");
    const before = previous ? captureUsage(previous, items) : committed;
    const usage = getActualUsage(args.actuals, planned, items);
    const actuals = {
      ...usage,
      laborHours: quantity(args.actuals.laborHours),
      openCellStrokes: quantity(args.actuals.openCellStrokes),
      closedCellStrokes: quantity(args.actuals.closedCellStrokes),
      notes: args.actuals.notes,
    };
    if (previous && (["openCellSets", "closedCellSets", "openCellStrokes", "closedCellStrokes", "laborHours", "notes"] as const)
      .every(key => actuals[key] === previous[key]) &&
      actuals.inventory.length === before.inventory.length &&
      actuals.inventory.every(item => before.inventory.some(old => old.id === item.id && old.quantity === item.quantity))) {
      return { success: true };
    }
    if (version !== args.expectedCompletionVersion) {
      throw new ConvexError("Another worker saved this job. Refresh before correcting usage.");
    }
    const now = Date.now();
    const nowIso = new Date(now).toISOString();
    const workerName = member.displayName || member.email || "Crew";
    const stock = adjustStock({ ...company.warehouseCounts, items }, before, usage);
    const usedOpen = round2(usage.openCellSets - (previous?.openCellSets ?? 0));
    const usedClosed = round2(usage.closedCellSets - (previous?.closedCellSets ?? 0));
    await ctx.db.patch(member.companyId, {
      syncRevision: (company.syncRevision ?? 0) + 1,
      warehouseCounts: { openCellSets: stock.openCellSets, closedCellSets: stock.closedCellSets },
      lifetimeUsage: {
        openCell: round2(company.lifetimeUsage.openCell + usedOpen),
        closedCell: round2(company.lifetimeUsage.closedCell + usedClosed),
      },
      updatedAt: now,
    });
    for (const [index, item] of stock.items.entries()) {
      if (rows[index].quantity !== item.quantity) {
        await ctx.db.patch(rows[index]._id, { quantity: item.quantity, updatedAt: now });
      }
    }

    if (!previous && Array.isArray(est.materials?.equipment) && est.materials.equipment.length > 0) {
      const completionDate = nowIso;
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
      completedBy: previous?.completedBy ?? workerName,
      completionDate: previous?.completionDate ?? nowIso,
    };

    const updatedRecord = {
      ...est,
      executionStatus: "Completed",
      actuals: sanitizedActuals,
      materialCommitment: committed,
      completionVersion: version + 1,
      inventoryProcessed: true,
      lastModified: nowIso,
    };

    if (est.status === "Paid") {
      const financials = computeJobFinancials(updatedRecord, company.costs || {});
      updatedRecord.financials = financials;
      const pnl = await ctx.db.query("pnlRecords")
        .withIndex("by_company_estimate", q =>
          q.eq("companyId", member.companyId).eq("estimateClientId", args.estimateId))
        .unique();
      if (pnl) await ctx.db.patch(pnl._id, financials);
    }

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

    // Signed corrections stay in the original reporting period. Repeated
    // submissions never contribute another full usage entry.
    const log = async (materialName: string, unit: string, amount: number) => {
      if (!amount) return;
      await ctx.db.insert("materialLogs", {
        companyId: member.companyId, date: logDate, jobId: args.estimateId, customerName,
        materialName, quantity: amount, unit, loggedBy: workerName,
        loggedByWorkosUserId: member.identity.workosUserId, createdAt: now,
      });
    };
    await log("Open Cell", "Sets", usedOpen);
    await log("Closed Cell", "Sets", usedClosed);
    const priorItems = new Map((previous ? before.inventory : []).map(line => [line.id, line]));
    for (const line of usage.inventory) {
      const old = priorItems.get(line.id);
      await log(line.name, line.unit, round2(line.quantity - (old?.quantity ?? 0)));
      priorItems.delete(line.id);
    }
    for (const line of priorItems.values()) await log(line.name, line.unit, -line.quantity);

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
    if (durationHours === undefined) throw new ConvexError("Check the start and stop times.");
    const existing = await ctx.db.query("crewTimeLogs")
      .withIndex("by_company", q => q.eq("companyId", member.companyId))
      .filter(q => q.and(
        q.eq(q.field("workosUserId"), member.identity.workosUserId),
        q.eq(q.field("estimateClientId"), estimateClientId),
        q.eq(q.field("startTime"), args.startTime)
      )).first();
    if (existing) return { success: true };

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
