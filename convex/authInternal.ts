import { ConvexError, v } from "convex/values";
import { internalMutation, internalQuery } from "./_generated/server";
import { cleanPin, requireSession, SESSION_TTL_MS } from "./lib/helpers";

export const getCompanyByUsername = internalQuery({
  args: { usernameLower: v.string() },
  handler: async (ctx, args) => {
    return await ctx.db
      .query("companies")
      .withIndex("by_username_lower", (q) =>
        q.eq("usernameLower", args.usernameLower)
      )
      .unique();
  },
});

export const getCompanyByEmail = internalQuery({
  args: { emailLower: v.string() },
  handler: async (ctx, args) => {
    return await ctx.db
      .query("companies")
      .withIndex("by_email_lower", (q) => q.eq("emailLower", args.emailLower))
      .first();
  },
});

export const getCompanyByWorkosUserId = internalQuery({
  args: { workosUserId: v.string() },
  handler: async (ctx, args) => {
    return await ctx.db
      .query("companies")
      .withIndex("by_workos_user_id", (q) =>
        q.eq("workosUserId", args.workosUserId)
      )
      .unique();
  },
});

export const verifySessionInternal = internalQuery({
  args: {
    token: v.string(),
    requiredRole: v.optional(v.union(v.literal("admin"), v.literal("crew"))),
  },
  handler: async (ctx, args) => {
    return await requireSession(ctx, args.token, args.requiredRole);
  },
});

function buildDefaultCompanyFields(args: {
  username: string;
  usernameLower: string;
  companyName: string;
  email: string;
  emailLower?: string;
  crewPin: string;
  workosUserId?: string;
  passwordHash?: string;
  authProvider: string;
}) {
  const now = Date.now();
  const cleanedPin = cleanPin(args.crewPin);
  return {
    username: args.username,
    usernameLower: args.usernameLower,
    passwordHash: args.passwordHash,
    workosUserId: args.workosUserId,
    emailLower: args.emailLower,
    authProvider: args.authProvider,
    companyName: args.companyName,
    email: args.email,
    crewPin: cleanedPin,
    companyProfile: {
      companyName: args.companyName,
      addressLine1: "",
      addressLine2: "",
      city: "",
      state: "",
      zip: "",
      phone: "",
      email: args.email,
      website: "",
      logoUrl: "",
      crewAccessPin: cleanedPin,
    },
    yields: {
      openCell: 16000,
      closedCell: 4000,
      openCellStrokes: 6600,
      closedCellStrokes: 6600,
    },
    costs: {
      openCell: 2000,
      closedCell: 2600,
      laborRate: 85,
    },
    warehouseCounts: {
      openCellSets: 0,
      closedCellSets: 0,
    },
    lifetimeUsage: {
      openCell: 0,
      closedCell: 0,
    },
    purchaseOrders: [],
    createdAt: now,
    updatedAt: now,
  };
}

export const createCompanyAndSession = internalMutation({
  args: {
    username: v.string(),
    usernameLower: v.string(),
    passwordHash: v.optional(v.string()),
    workosUserId: v.optional(v.string()),
    companyName: v.string(),
    email: v.string(),
    emailLower: v.optional(v.string()),
    authProvider: v.optional(v.string()),
    crewPin: v.string(),
    tokenHash: v.string(),
  },
  handler: async (ctx, args) => {
    const existing = await ctx.db
      .query("companies")
      .withIndex("by_username_lower", (q) =>
        q.eq("usernameLower", args.usernameLower)
      )
      .unique();

    if (existing) {
      throw new ConvexError("Company ID / Username is already taken.");
    }

    if (args.emailLower) {
      const existingEmail = await ctx.db
        .query("companies")
        .withIndex("by_email_lower", (q) =>
          q.eq("emailLower", args.emailLower!)
        )
        .first();
      if (existingEmail) {
        throw new ConvexError("An account with this email already exists.");
      }
    }

    const now = Date.now();
    const companyId = await ctx.db.insert(
      "companies",
      buildDefaultCompanyFields({
        username: args.username,
        usernameLower: args.usernameLower,
        passwordHash: args.passwordHash,
        workosUserId: args.workosUserId,
        companyName: args.companyName,
        email: args.email,
        emailLower: args.emailLower,
        authProvider: args.authProvider || "workos",
        crewPin: args.crewPin,
      })
    );

    await ctx.db.insert("sessions", {
      tokenHash: args.tokenHash,
      companyId,
      username: args.username,
      role: "admin",
      expiresAt: now + SESSION_TTL_MS,
      createdAt: now,
    });

    return { companyId };
  },
});

export const findOrCreateWorkosCompanyAndSession = internalMutation({
  args: {
    workosUserId: v.string(),
    email: v.string(),
    companyName: v.optional(v.string()),
    preferredUsername: v.optional(v.string()),
    crewPin: v.string(),
    tokenHash: v.string(),
  },
  handler: async (ctx, args) => {
    const now = Date.now();
    const email = args.email.trim();
    const emailLower = email.toLowerCase();

    // 1. Lookup by WorkOS User ID
    let company = await ctx.db
      .query("companies")
      .withIndex("by_workos_user_id", (q) =>
        q.eq("workosUserId", args.workosUserId)
      )
      .unique();

    // 2. Fallback: link existing company by verified email
    if (!company && emailLower) {
      const byEmail = await ctx.db
        .query("companies")
        .withIndex("by_email_lower", (q) => q.eq("emailLower", emailLower))
        .first();
      if (byEmail) {
        await ctx.db.patch(byEmail._id, {
          workosUserId: args.workosUserId,
          authProvider: "workos",
          updatedAt: now,
        });
        company = { ...byEmail, workosUserId: args.workosUserId };
      }
    }

    // 3. Auto-provision a new company workspace for this WorkOS user
    if (!company) {
      const rawBase =
        (args.preferredUsername || email.split("@")[0] || "contractor")
          .toLowerCase()
          .replace(/[^a-z0-9_-]/g, "")
          .slice(0, 24) || "contractor";

      let candidate = rawBase;
      for (let attempt = 0; attempt < 8; attempt++) {
        const collision = await ctx.db
          .query("companies")
          .withIndex("by_username_lower", (q) =>
            q.eq("usernameLower", candidate)
          )
          .unique();
        if (!collision) break;
        candidate = `${rawBase}${Math.floor(100 + Math.random() * 900)}`;
      }

      const displayCompanyName =
        (args.companyName || "").trim() ||
        `${candidate.charAt(0).toUpperCase()}${candidate.slice(1)} Insulation`;

      const companyId = await ctx.db.insert(
        "companies",
        buildDefaultCompanyFields({
          username: candidate,
          usernameLower: candidate.toLowerCase(),
          workosUserId: args.workosUserId,
          companyName: displayCompanyName,
          email,
          emailLower,
          authProvider: "workos",
          crewPin: args.crewPin,
        })
      );

      await ctx.db.insert("sessions", {
        tokenHash: args.tokenHash,
        companyId,
        username: candidate,
        role: "admin",
        expiresAt: now + SESSION_TTL_MS,
        createdAt: now,
      });

      return {
        companyId,
        username: candidate,
        companyName: displayCompanyName,
        email,
        crewPin: cleanPin(args.crewPin),
      };
    }

    await ctx.db.insert("sessions", {
      tokenHash: args.tokenHash,
      companyId: company._id,
      username: company.username,
      role: "admin",
      expiresAt: now + SESSION_TTL_MS,
      createdAt: now,
    });

    return {
      companyId: company._id,
      username: company.username,
      companyName: company.companyName,
      email: company.email || email,
      crewPin: company.crewPin,
    };
  },
});

export const createSession = internalMutation({
  args: {
    tokenHash: v.string(),
    companyId: v.id("companies"),
    username: v.string(),
    role: v.union(v.literal("admin"), v.literal("crew")),
  },
  handler: async (ctx, args) => {
    const now = Date.now();
    await ctx.db.insert("sessions", {
      tokenHash: args.tokenHash,
      companyId: args.companyId,
      username: args.username,
      role: args.role,
      expiresAt: now + SESSION_TTL_MS,
      createdAt: now,
    });
  },
});

export const revokeSession = internalMutation({
  args: { tokenHash: v.string() },
  handler: async (ctx, args) => {
    const existing = await ctx.db
      .query("sessions")
      .withIndex("by_token_hash", (q) => q.eq("tokenHash", args.tokenHash))
      .unique();
    if (existing) {
      await ctx.db.delete(existing._id);
    }
    return { success: true };
  },
});

export const updateCompanyPasswordHash = internalMutation({
  args: {
    companyId: v.id("companies"),
    passwordHash: v.string(),
  },
  handler: async (ctx, args) => {
    await ctx.db.patch(args.companyId, {
      passwordHash: args.passwordHash,
      updatedAt: Date.now(),
    });
    return { success: true };
  },
});

export const recordTrialSignup = internalMutation({
  args: {
    name: v.string(),
    email: v.string(),
    phone: v.string(),
  },
  handler: async (ctx, args) => {
    await ctx.db.insert("trialSignups", {
      name: args.name,
      email: args.email,
      phone: args.phone,
      createdAt: Date.now(),
    });
    return { success: true };
  },
});

export const attachPdfToEstimate = internalMutation({
  args: {
    companyId: v.id("companies"),
    estimateClientId: v.string(),
    pdfUrl: v.string(),
  },
  handler: async (ctx, args) => {
    const estDoc = await ctx.db
      .query("estimates")
      .withIndex("by_company_client_id", (q) =>
        q.eq("companyId", args.companyId).eq("clientId", args.estimateClientId)
      )
      .unique();

    if (!estDoc) return;

    const updatedRecord = {
      ...(estDoc.record || {}),
      pdfLink: args.pdfUrl,
      lastModified: new Date().toISOString(),
    };

    await ctx.db.patch(estDoc._id, {
      pdfLink: args.pdfUrl,
      lastModified: updatedRecord.lastModified,
      record: updatedRecord,
      updatedAt: Date.now(),
    });
  },
});
