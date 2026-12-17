import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";

export default defineSchema({
  companies: defineTable({
    username: v.string(),
    usernameLower: v.string(),
    passwordHash: v.optional(v.string()),
    workosUserId: v.optional(v.string()),
    emailLower: v.optional(v.string()),
    authProvider: v.optional(v.string()),
    companyName: v.string(),
    email: v.optional(v.string()),
    crewPin: v.string(),
    companyProfile: v.any(),
    yields: v.any(),
    costs: v.any(),
    warehouseCounts: v.object({
      openCellSets: v.number(),
      closedCellSets: v.number(),
    }),
    lifetimeUsage: v.object({
      openCell: v.number(),
      closedCell: v.number(),
    }),
    expenses: v.optional(v.any()),
    jobNotes: v.optional(v.string()),
    sqFtRates: v.optional(v.any()),
    pricingMode: v.optional(v.string()),
    purchaseOrders: v.optional(v.array(v.any())),
    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index("by_username_lower", ["usernameLower"])
    .index("by_workos_user_id", ["workosUserId"])
    .index("by_email_lower", ["emailLower"]),

  sessions: defineTable({
    tokenHash: v.string(),
    companyId: v.id("companies"),
    username: v.string(),
    role: v.union(v.literal("admin"), v.literal("crew")),
    expiresAt: v.number(),
    createdAt: v.number(),
  })
    .index("by_token_hash", ["tokenHash"])
    .index("by_company", ["companyId"]),

  customers: defineTable({
    companyId: v.id("companies"),
    clientId: v.string(),
    name: v.string(),
    address: v.string(),
    city: v.string(),
    state: v.string(),
    zip: v.string(),
    email: v.string(),
    phone: v.string(),
    notes: v.string(),
    status: v.union(
      v.literal("Active"),
      v.literal("Archived"),
      v.literal("Lead")
    ),
    updatedAt: v.number(),
  })
    .index("by_company", ["companyId"])
    .index("by_company_client_id", ["companyId", "clientId"]),

  estimates: defineTable({
    companyId: v.id("companies"),
    clientId: v.string(),
    customerId: v.string(),
    date: v.string(),
    status: v.union(
      v.literal("Draft"),
      v.literal("Work Order"),
      v.literal("Invoiced"),
      v.literal("Paid"),
      v.literal("Archived")
    ),
    executionStatus: v.union(
      v.literal("Not Started"),
      v.literal("In Progress"),
      v.literal("Completed")
    ),
    totalValue: v.number(),
    invoiceNumber: v.optional(v.string()),
    pdfLink: v.optional(v.string()),
    workOrderSheetUrl: v.optional(v.string()),
    inventoryProcessed: v.optional(v.boolean()),
    lastModified: v.optional(v.string()),
    record: v.any(),
    updatedAt: v.number(),
  })
    .index("by_company", ["companyId"])
    .index("by_company_client_id", ["companyId", "clientId"]),

  warehouseItems: defineTable({
    companyId: v.id("companies"),
    clientId: v.string(),
    name: v.string(),
    quantity: v.number(),
    unit: v.string(),
    unitCost: v.number(),
    updatedAt: v.number(),
  })
    .index("by_company", ["companyId"])
    .index("by_company_client_id", ["companyId", "clientId"]),

  equipment: defineTable({
    companyId: v.id("companies"),
    clientId: v.string(),
    name: v.string(),
    status: v.union(
      v.literal("Available"),
      v.literal("In Use"),
      v.literal("Maintenance"),
      v.literal("Lost")
    ),
    lastSeen: v.optional(v.any()),
    updatedAt: v.number(),
  })
    .index("by_company", ["companyId"])
    .index("by_company_client_id", ["companyId", "clientId"]),

  materialLogs: defineTable({
    companyId: v.id("companies"),
    date: v.string(),
    jobId: v.optional(v.string()),
    customerName: v.string(),
    materialName: v.string(),
    quantity: v.number(),
    unit: v.string(),
    loggedBy: v.string(),
    createdAt: v.number(),
  }).index("by_company", ["companyId"]),

  crewTimeLogs: defineTable({
    companyId: v.id("companies"),
    estimateClientId: v.string(),
    user: v.string(),
    startTime: v.string(),
    endTime: v.optional(v.string()),
    durationHours: v.optional(v.number()),
    createdAt: v.number(),
  })
    .index("by_company", ["companyId"])
    .index("by_company_estimate", ["companyId", "estimateClientId"]),

  pnlRecords: defineTable({
    companyId: v.id("companies"),
    estimateClientId: v.string(),
    customerName: v.string(),
    invoiceNumber: v.optional(v.string()),
    revenue: v.number(),
    chemicalCost: v.number(),
    laborCost: v.number(),
    inventoryCost: v.number(),
    miscCost: v.number(),
    totalCOGS: v.number(),
    netProfit: v.number(),
    margin: v.number(),
    recordedAt: v.number(),
  })
    .index("by_company", ["companyId"])
    .index("by_company_estimate", ["companyId", "estimateClientId"]),

  trialSignups: defineTable({
    name: v.string(),
    email: v.string(),
    phone: v.string(),
    createdAt: v.number(),
  }),
});
