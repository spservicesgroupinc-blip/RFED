import { ConvexError, v } from "convex/values";
import { mutation, query } from "./_generated/server";
import {
  cleanPin,
  computeJobFinancials,
  requireSession,
  round2,
} from "./lib/helpers";

export const syncDown = query({
  args: {
    token: v.string(),
    lastSyncTimestamp: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    const session = await requireSession(ctx, args.token);
    const company = await ctx.db.get(session.companyId);
    if (!company) {
      throw new ConvexError("Company workspace not found.");
    }

    const [customers, estimates, warehouseItems, equipment, materialLogs] =
      await Promise.all([
        ctx.db
          .query("customers")
          .withIndex("by_company", (q) => q.eq("companyId", session.companyId))
          .collect(),
        ctx.db
          .query("estimates")
          .withIndex("by_company", (q) => q.eq("companyId", session.companyId))
          .collect(),
        ctx.db
          .query("warehouseItems")
          .withIndex("by_company", (q) => q.eq("companyId", session.companyId))
          .collect(),
        ctx.db
          .query("equipment")
          .withIndex("by_company", (q) => q.eq("companyId", session.companyId))
          .collect(),
        ctx.db
          .query("materialLogs")
          .withIndex("by_company", (q) => q.eq("companyId", session.companyId))
          .collect(),
      ]);

    const mappedEstimates = estimates.map((e) => e.record);

    // Crew role only receives Work Orders with pricing stripped
    if (session.role === "crew") {
      const crewEstimates = mappedEstimates
        .filter((e: any) => e && e.status === "Work Order")
        .map((e: any) => ({
          ...e,
          totalValue: 0,
          financials: undefined,
          invoiceLines: undefined,
          estimateLines: undefined,
          sqFtRates: undefined,
          results: e.results
            ? {
                ...e.results,
                openCellCost: 0,
                closedCellCost: 0,
                inventoryCost: 0,
                laborCost: 0,
                miscExpenses: 0,
                materialCost: 0,
                totalCost: 0,
              }
            : e.results,
        }));

      return {
        companyProfile: {
          companyName: company.companyProfile?.companyName || company.companyName,
          logoUrl: company.companyProfile?.logoUrl || "",
          phone: company.companyProfile?.phone || "",
        },
        savedEstimates: crewEstimates,
        serverTimestamp: Date.now(),
      };
    }

    return {
      companyProfile: company.companyProfile,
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

export const syncUp = mutation({
  args: {
    token: v.string(),
    state: v.any(),
  },
  handler: async (ctx, args) => {
    const session = await requireSession(ctx, args.token, "admin");
    const company = await ctx.db.get(session.companyId);
    if (!company) {
      throw new ConvexError("Company workspace not found.");
    }

    const incoming = args.state || {};
    const now = Date.now();

    // 1. Update company settings & counts
    const companyPatch: Record<string, any> = { updatedAt: now };

    if (incoming.companyProfile !== undefined) {
      companyPatch.companyProfile = incoming.companyProfile;
      if (incoming.companyProfile?.companyName) {
        companyPatch.companyName = String(incoming.companyProfile.companyName);
      }
      if (incoming.companyProfile?.crewAccessPin) {
        companyPatch.crewPin = cleanPin(incoming.companyProfile.crewAccessPin);
      }
    }
    if (incoming.yields !== undefined) companyPatch.yields = incoming.yields;
    if (incoming.costs !== undefined) companyPatch.costs = incoming.costs;
    if (incoming.expenses !== undefined) companyPatch.expenses = incoming.expenses;
    if (incoming.jobNotes !== undefined) companyPatch.jobNotes = String(incoming.jobNotes || "");
    if (incoming.sqFtRates !== undefined) companyPatch.sqFtRates = incoming.sqFtRates;
    if (incoming.pricingMode !== undefined) companyPatch.pricingMode = String(incoming.pricingMode);
    if (Array.isArray(incoming.purchaseOrders)) {
      companyPatch.purchaseOrders = incoming.purchaseOrders;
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

    await ctx.db.patch(session.companyId, companyPatch);

    // 2. Sync warehouse items (full replace for this company)
    if (incoming.warehouse && Array.isArray(incoming.warehouse.items)) {
      const existingItems = await ctx.db
        .query("warehouseItems")
        .withIndex("by_company", (q) => q.eq("companyId", session.companyId))
        .collect();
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
            companyId: session.companyId,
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

    // 3. Sync equipment
    if (Array.isArray(incoming.equipment)) {
      const existingEq = await ctx.db
        .query("equipment")
        .withIndex("by_company", (q) => q.eq("companyId", session.companyId))
        .collect();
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
            companyId: session.companyId,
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

    // 4. Sync customers
    if (Array.isArray(incoming.customers)) {
      const existingCustomers = await ctx.db
        .query("customers")
        .withIndex("by_company", (q) => q.eq("companyId", session.companyId))
        .collect();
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
            companyId: session.companyId,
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

    // 5. Merge estimates (preserve server-side Crew Completed actuals, Paid status, pdfLink, workOrderSheetUrl)
    if (Array.isArray(incoming.savedEstimates)) {
      const existingEstimates = await ctx.db
        .query("estimates")
        .withIndex("by_company", (q) => q.eq("companyId", session.companyId))
        .collect();
      const existingMap = new Map(existingEstimates.map((e) => [e.clientId, e]));
      const validStatuses = new Set(["Draft", "Work Order", "Invoiced", "Paid", "Archived"]);
      const validExec = new Set(["Not Started", "In Progress", "Completed"]);

      for (const inc of incoming.savedEstimates) {
        if (!inc?.id) continue;
        const clientId = String(inc.id);
        const prev = existingMap.get(clientId);
        const merged = { ...inc };

        if (prev?.record) {
          const exist = prev.record;
          if (exist.executionStatus === "Completed") {
            merged.executionStatus = "Completed";
            merged.actuals = exist.actuals;
            merged.inventoryProcessed = exist.inventoryProcessed;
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
        }

        const status = validStatuses.has(merged.status) ? merged.status : "Draft";
        const executionStatus = validExec.has(merged.executionStatus)
          ? merged.executionStatus
          : "Not Started";

        const docFields = {
          customerId: String(merged.customerId || merged.customer?.id || ""),
          date: String(merged.date || new Date().toISOString()),
          status: status as "Draft" | "Work Order" | "Invoiced" | "Paid" | "Archived",
          executionStatus: executionStatus as "Not Started" | "In Progress" | "Completed",
          totalValue: round2(merged.totalValue),
          invoiceNumber: merged.invoiceNumber ? String(merged.invoiceNumber) : undefined,
          pdfLink: merged.pdfLink ? String(merged.pdfLink) : undefined,
          workOrderSheetUrl: merged.workOrderSheetUrl ? String(merged.workOrderSheetUrl) : undefined,
          inventoryProcessed: Boolean(merged.inventoryProcessed),
          lastModified: merged.lastModified ? String(merged.lastModified) : new Date().toISOString(),
          record: merged,
          updatedAt: now,
        };

        if (prev) {
          await ctx.db.patch(prev._id, docFields);
        } else {
          await ctx.db.insert("estimates", {
            companyId: session.companyId,
            clientId,
            ...docFields,
          });
        }
      }
    }

    return { synced: true, timestamp: now };
  },
});

export const startJob = mutation({
  args: {
    token: v.string(),
    estimateId: v.string(),
  },
  handler: async (ctx, args) => {
    const session = await requireSession(ctx, args.token);
    const estDoc = await ctx.db
      .query("estimates")
      .withIndex("by_company_client_id", (q) =>
        q.eq("companyId", session.companyId).eq("clientId", args.estimateId)
      )
      .unique();

    if (!estDoc) throw new ConvexError("Work Order not found.");

    const nowIso = new Date().toISOString();
    const updatedRecord = {
      ...(estDoc.record || {}),
      executionStatus: "In Progress",
      lastModified: nowIso,
    };

    await ctx.db.patch(estDoc._id, {
      executionStatus: "In Progress",
      lastModified: nowIso,
      record: updatedRecord,
      updatedAt: Date.now(),
    });

    return { success: true };
  },
});

export const completeJob = mutation({
  args: {
    token: v.string(),
    estimateId: v.string(),
    actuals: v.any(),
  },
  handler: async (ctx, args) => {
    const session = await requireSession(ctx, args.token);
    const company = await ctx.db.get(session.companyId);
    if (!company) throw new ConvexError("Company workspace not found.");

    const estDoc = await ctx.db
      .query("estimates")
      .withIndex("by_company_client_id", (q) =>
        q.eq("companyId", session.companyId).eq("clientId", args.estimateId)
      )
      .unique();

    if (!estDoc || !estDoc.record) {
      throw new ConvexError("Work Order not found.");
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

    // Reconcile warehouse chemical counts and lifetime usage
    const updatedWarehouseCounts = {
      openCellSets: round2((company.warehouseCounts.openCellSets || 0) - (actOc - estOc)),
      closedCellSets: round2((company.warehouseCounts.closedCellSets || 0) - (actCc - estCc)),
    };
    const updatedLifetimeUsage = {
      openCell: round2((company.lifetimeUsage.openCell || 0) + actOc),
      closedCell: round2((company.lifetimeUsage.closedCell || 0) + actCc),
    };

    await ctx.db.patch(session.companyId, {
      warehouseCounts: updatedWarehouseCounts,
      lifetimeUsage: updatedLifetimeUsage,
      updatedAt: Date.now(),
    });

    // Reconcile general inventory item deltas
    if (Array.isArray(actuals.inventory) && actuals.inventory.length > 0) {
      const estInvList = Array.isArray(est.materials?.inventory)
        ? est.materials.inventory
        : [];

      for (const actItem of actuals.inventory) {
        if (!actItem?.id) continue;
        const invDoc = await ctx.db
          .query("warehouseItems")
          .withIndex("by_company_client_id", (q) =>
            q.eq("companyId", session.companyId).eq("clientId", String(actItem.id))
          )
          .unique();

        if (!invDoc) continue;
        const estItem = estInvList.find((i: any) => i.id === actItem.id);
        const estQty = Number(estItem?.quantity) || 0;
        const actQty = Number(actItem.quantity) || 0;
        const diffQty = actQty - estQty;

        await ctx.db.patch(invDoc._id, {
          quantity: round2(invDoc.quantity - diffQty),
          updatedAt: Date.now(),
        });
      }
    }

    // Update equipment lastSeen metadata if tools were assigned to the job
    if (Array.isArray(est.materials?.equipment) && est.materials.equipment.length > 0) {
      const completionDate = actuals.completionDate || new Date().toISOString();
      const crewMember = String(actuals.completedBy || session.username || "Crew");
      const customerName = String(est.customer?.name || "Unknown");

      for (const tool of est.materials.equipment) {
        if (!tool?.id) continue;
        const eqDoc = await ctx.db
          .query("equipment")
          .withIndex("by_company_client_id", (q) =>
            q.eq("companyId", session.companyId).eq("clientId", String(tool.id))
          )
          .unique();

        if (eqDoc) {
          await ctx.db.patch(eqDoc._id, {
            lastSeen: {
              customerName,
              date: completionDate,
              crewMember,
              jobId: args.estimateId,
            },
            updatedAt: Date.now(),
          });
        }
      }
    }

    // Update estimate document
    const nowIso = new Date().toISOString();
    const updatedRecord = {
      ...est,
      executionStatus: "Completed",
      actuals,
      inventoryProcessed: true,
      lastModified: nowIso,
    };

    await ctx.db.patch(estDoc._id, {
      executionStatus: "Completed",
      inventoryProcessed: true,
      lastModified: nowIso,
      record: updatedRecord,
      updatedAt: Date.now(),
    });

    // Append material usage logs
    const logDate = actuals.completionDate || nowIso;
    const customerName = String(est.customer?.name || "Unknown");
    const loggedBy = String(actuals.completedBy || session.username || "Crew");
    const now = Date.now();

    if (actOc > 0) {
      await ctx.db.insert("materialLogs", {
        companyId: session.companyId,
        date: logDate,
        jobId: args.estimateId,
        customerName,
        materialName: "Open Cell",
        quantity: actOc,
        unit: "Sets",
        loggedBy,
        createdAt: now,
      });
    }

    if (actCc > 0) {
      await ctx.db.insert("materialLogs", {
        companyId: session.companyId,
        date: logDate,
        jobId: args.estimateId,
        customerName,
        materialName: "Closed Cell",
        quantity: actCc,
        unit: "Sets",
        loggedBy,
        createdAt: now,
      });
    }

    if (Array.isArray(actuals.inventory)) {
      for (const item of actuals.inventory) {
        const qty = Number(item?.quantity) || 0;
        if (qty > 0) {
          await ctx.db.insert("materialLogs", {
            companyId: session.companyId,
            date: logDate,
            jobId: args.estimateId,
            customerName,
            materialName: String(item.name || "Item"),
            quantity: qty,
            unit: String(item.unit || "pcs"),
            loggedBy,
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
    token: v.string(),
    estimateId: v.string(),
  },
  handler: async (ctx, args) => {
    const session = await requireSession(ctx, args.token, "admin");
    const company = await ctx.db.get(session.companyId);
    if (!company) throw new ConvexError("Company workspace not found.");

    const estDoc = await ctx.db
      .query("estimates")
      .withIndex("by_company_client_id", (q) =>
        q.eq("companyId", session.companyId).eq("clientId", args.estimateId)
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

    // Upsert P&L ledger record
    const existingPnl = await ctx.db
      .query("pnlRecords")
      .withIndex("by_company_estimate", (q) =>
        q.eq("companyId", session.companyId).eq("estimateClientId", args.estimateId)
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
        companyId: session.companyId,
        estimateClientId: args.estimateId,
        ...pnlFields,
      });
    }

    return { success: true, estimate: updatedRecord };
  },
});

export const deleteEstimate = mutation({
  args: {
    token: v.string(),
    estimateId: v.string(),
  },
  handler: async (ctx, args) => {
    const session = await requireSession(ctx, args.token, "admin");
    const estDoc = await ctx.db
      .query("estimates")
      .withIndex("by_company_client_id", (q) =>
        q.eq("companyId", session.companyId).eq("clientId", args.estimateId)
      )
      .unique();

    if (estDoc) {
      await ctx.db.delete(estDoc._id);
    }
    return { success: true };
  },
});

export const createWorkOrder = mutation({
  args: {
    token: v.string(),
    estimateData: v.any(),
  },
  handler: async (ctx, args) => {
    const session = await requireSession(ctx, args.token, "admin");
    const est = args.estimateData;
    if (!est?.id) {
      throw new ConvexError("Estimate ID is required to create a Work Order.");
    }

    const clientId = String(est.id);
    const workOrderRef = `convex-wo:${clientId}`;
    const nowIso = new Date().toISOString();

    const estDoc = await ctx.db
      .query("estimates")
      .withIndex("by_company_client_id", (q) =>
        q.eq("companyId", session.companyId).eq("clientId", clientId)
      )
      .unique();

    const updatedRecord = {
      ...(estDoc?.record || est),
      status: "Work Order",
      workOrderSheetUrl: workOrderRef,
      lastModified: nowIso,
    };

    if (estDoc) {
      await ctx.db.patch(estDoc._id, {
        status: "Work Order",
        workOrderSheetUrl: workOrderRef,
        lastModified: nowIso,
        record: updatedRecord,
        updatedAt: Date.now(),
      });
    } else {
      await ctx.db.insert("estimates", {
        companyId: session.companyId,
        clientId,
        customerId: String(est.customerId || est.customer?.id || ""),
        date: String(est.date || nowIso),
        status: "Work Order",
        executionStatus: "Not Started",
        totalValue: round2(est.totalValue),
        invoiceNumber: est.invoiceNumber ? String(est.invoiceNumber) : undefined,
        workOrderSheetUrl: workOrderRef,
        inventoryProcessed: false,
        lastModified: nowIso,
        record: updatedRecord,
        updatedAt: Date.now(),
      });
    }

    return { url: workOrderRef };
  },
});

export const logCrewTime = mutation({
  args: {
    token: v.string(),
    workOrderRef: v.string(),
    startTime: v.string(),
    endTime: v.optional(v.string()),
    user: v.string(),
  },
  handler: async (ctx, args) => {
    const session = await requireSession(ctx, args.token);
    const estimateClientId = args.workOrderRef.replace(/^convex-wo:/, "").trim();

    let durationHours: number | undefined = undefined;
    if (args.startTime && args.endTime) {
      const startMs = new Date(args.startTime).getTime();
      const endMs = new Date(args.endTime).getTime();
      if (!Number.isNaN(startMs) && !Number.isNaN(endMs) && endMs >= startMs) {
        durationHours = round2((endMs - startMs) / (1000 * 60 * 60));
      }
    }

    await ctx.db.insert("crewTimeLogs", {
      companyId: session.companyId,
      estimateClientId,
      user: String(args.user || session.username || "Crew"),
      startTime: args.startTime,
      endTime: args.endTime,
      durationHours,
      createdAt: Date.now(),
    });

    return { success: true };
  },
});
