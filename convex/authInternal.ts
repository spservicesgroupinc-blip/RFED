import { v } from "convex/values";
import { internalMutation, internalQuery } from "./_generated/server";
import { canRetireLegacyPin, requireMember } from "./lib/rbac";

export const verifyMemberInternal = internalQuery({
  args: {
    requiredRole: v.optional(v.union(v.literal("admin"), v.literal("crew"))),
  },
  handler: async (ctx, args) => {
    return await requireMember(ctx, args.requiredRole);
  },
});

export const upsertWorkosUser = internalMutation({
  args: {
    workosUserId: v.string(),
    email: v.string(),
    emailVerified: v.boolean(),
    authenticationMethod: v.optional(v.string()),
    firstName: v.optional(v.string()),
    lastName: v.optional(v.string()),
    displayName: v.string(),
  },
  handler: async (ctx, args) => {
    const email = args.email.trim();
    const emailLower = email.toLowerCase();
    const now = Date.now();

    // Only the initial WorkOS code exchange supplies a sign-in method. Refresh
    // tokens and the old forced email_verified flag cannot establish ownership.
    if (args.authenticationMethod && args.emailVerified) {
      const company = await ctx.db.query("companies")
        .withIndex("by_workos_user_id", q => q.eq("workosUserId", args.workosUserId))
        .unique();
      if (company?.crewPin && canRetireLegacyPin(company.emailLower, emailLower, args.authenticationMethod)) {
        await ctx.db.patch(company._id, {
          crewPin: undefined,
          companyProfile: { ...company.companyProfile, crewAccessPin: "" },
        });
      }
    }

    const existing = await ctx.db
      .query("workosUsers")
      .withIndex("by_workos_user_id", (q) =>
        q.eq("workosUserId", args.workosUserId)
      )
      .unique();

    const fields = {
      email,
      emailLower,
      emailVerified: args.emailVerified,
      firstName: args.firstName,
      lastName: args.lastName,
      displayName: args.displayName,
      updatedAt: now,
    };

    if (existing) {
      await ctx.db.patch(existing._id, fields);
      return existing._id;
    }

    return await ctx.db.insert("workosUsers", {
      workosUserId: args.workosUserId,
      ...fields,
    });
  },
});

export const saveRefreshSession = internalMutation({
  args: {
    sessionHash: v.string(),
    workosUserId: v.string(),
    workosSessionId: v.optional(v.string()),
    email: v.string(),
    emailVerified: v.boolean(),
    displayName: v.string(),
    refreshToken: v.string(),
    expiresAt: v.number(),
  },
  handler: async (ctx, args) => {
    const now = Date.now();
    await ctx.db.insert("authRefreshSessions", {
      sessionHash: args.sessionHash,
      workosUserId: args.workosUserId,
      workosSessionId: args.workosSessionId,
      email: args.email,
      emailVerified: args.emailVerified,
      displayName: args.displayName,
      refreshToken: args.refreshToken,
      expiresAt: args.expiresAt,
      createdAt: now,
      lastRefreshedAt: now,
    });
  },
});

export const getRefreshSessionByHash = internalQuery({
  args: { sessionHash: v.string() },
  handler: async (ctx, args) => {
    return await ctx.db
      .query("authRefreshSessions")
      .withIndex("by_session_hash", (q) => q.eq("sessionHash", args.sessionHash))
      .unique();
  },
});

export const rotateRefreshSession = internalMutation({
  args: {
    sessionId: v.id("authRefreshSessions"),
    refreshToken: v.string(),
    workosSessionId: v.optional(v.string()),
    email: v.optional(v.string()),
    emailVerified: v.optional(v.boolean()),
    displayName: v.optional(v.string()),
    expiresAt: v.number(),
  },
  handler: async (ctx, args) => {
    const patch: Record<string, any> = {
      refreshToken: args.refreshToken,
      lastRefreshedAt: Date.now(),
      expiresAt: args.expiresAt,
    };
    if (args.workosSessionId !== undefined) patch.workosSessionId = args.workosSessionId;
    if (args.email !== undefined) patch.email = args.email;
    if (args.emailVerified !== undefined) patch.emailVerified = args.emailVerified;
    if (args.displayName !== undefined) patch.displayName = args.displayName;
    await ctx.db.patch(args.sessionId, patch);
  },
});

export const deleteRefreshSessionByHash = internalMutation({
  args: { sessionHash: v.string() },
  handler: async (ctx, args) => {
    const existing = await ctx.db
      .query("authRefreshSessions")
      .withIndex("by_session_hash", (q) => q.eq("sessionHash", args.sessionHash))
      .unique();
    if (!existing) return { workosSessionId: undefined };
    const workosSessionId = existing.workosSessionId;
    await ctx.db.delete(existing._id);
    return { workosSessionId };
  },
});

export const deleteRefreshSessionsForUser = internalMutation({
  args: { workosUserId: v.string() },
  handler: async (ctx, args) => {
    const rows = await ctx.db
      .query("authRefreshSessions")
      .withIndex("by_workos_user_id", (q) =>
        q.eq("workosUserId", args.workosUserId)
      )
      .collect();
    for (const row of rows) {
      await ctx.db.delete(row._id);
    }
    return { revokedCount: rows.length };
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
