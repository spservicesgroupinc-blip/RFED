import { ConvexError, v } from "convex/values";
import { mutation, query } from "./_generated/server";
import { INVITE_TTL_MS, sha256Hex } from "./lib/helpers";
import {
  canLinkLegacyCompanyByEmail,
  requireMember,
  requireVerifiedIdentity,
} from "./lib/rbac";

function generateRandomTokenHex(byteLen = 24): string {
  const bytes = new Uint8Array(byteLen);
  crypto.getRandomValues(bytes);
  let hex = "";
  for (let i = 0; i < bytes.length; i++) {
    hex += bytes[i].toString(16).padStart(2, "0");
  }
  return hex;
}

/**
 * Resolves the signed-in WorkOS user's workspace membership, pending invitations,
 * or onboarding requirement via native Convex JWT auth (`ctx.auth.getUserIdentity()`).
 */
export const getWorkspaceContext = query({
  args: {},
  handler: async (ctx) => {
    const identity = await requireVerifiedIdentity(ctx);

    if (!identity.emailVerified) {
      return { status: "needs_onboarding" as const, identity, emailVerificationRequired: true, claimableCompany: null };
    }

    // 1. Check existing companyMembers rows by immutable workosUserId
    const memberships = await ctx.db
      .query("companyMembers")
      .withIndex("by_workos_user_id", (q) =>
        q.eq("workosUserId", identity.workosUserId)
      )
      .collect();

    const activeMember = memberships.find((m) => m.status === "active");
    if (activeMember) {
      const company = await ctx.db.get(activeMember.companyId);
      if (company) {
        return {
          status: "active" as const,
          identity,
          role: activeMember.role,
          memberId: String(activeMember._id),
          company: {
            id: String(company._id),
            companyName: company.companyName,
            username: company.username,
          },
        };
      }
    }

    if (memberships.some((m) => m.status === "revoked")) {
      return {
        status: "revoked" as const,
        identity,
      };
    }

    // 2. Check existing company owned directly by this exact workosUserId (migration)
    const ownedCompany = await ctx.db
      .query("companies")
      .withIndex("by_workos_user_id", (q) =>
        q.eq("workosUserId", identity.workosUserId)
      )
      .unique();

    if (ownedCompany) {
      return {
        status: "migrate_owner" as const,
        identity,
        company: {
          id: String(ownedCompany._id),
          companyName: ownedCompany.companyName,
          username: ownedCompany.username,
        },
      };
    }

    // 3. Check pending invitations matching this user's verified email
    if (identity.emailVerified && identity.emailLower) {
      const now = Date.now();
      const invites = await ctx.db
        .query("crewInvites")
        .withIndex("by_email_lower", (q) =>
          q.eq("emailLower", identity.emailLower)
        )
        .collect();

      const validPending = [];
      for (const inv of invites) {
        if (inv.status === "pending" && inv.expiresAt > now) {
          const comp = await ctx.db.get(inv.companyId);
          if (comp) {
            validPending.push({
              inviteId: inv._id,
              companyName: comp.companyName,
              role: inv.role,
              displayName: inv.displayName,
              expiresAt: inv.expiresAt,
            });
          }
        }
      }

      if (validPending.length > 0) {
        return {
          status: "invited" as const,
          identity,
          pendingInvites: validPending,
        };
      }
    }

    // 4. Safe check for unlinked legacy company with matching verified email (no conflict)
    let claimableCompany: { id: string; companyName: string } | null = null;
    if (identity.emailVerified && identity.emailLower) {
      const candidate = await ctx.db
        .query("companies")
        .withIndex("by_email_lower", (q) =>
          q.eq("emailLower", identity.emailLower)
        )
        .first();
      if (
        candidate &&
        canLinkLegacyCompanyByEmail({
          companyWorkosUserId: candidate.workosUserId,
          companyEmailLower: candidate.emailLower,
          incomingWorkosUserId: identity.workosUserId,
          incomingEmailLower: identity.emailLower,
          incomingEmailVerified: identity.emailVerified,
        }).allowed
      ) {
        claimableCompany = {
          id: String(candidate._id),
          companyName: candidate.companyName,
        };
      }
    }

    return {
      status: "needs_onboarding" as const,
      identity,
      emailVerificationRequired: !identity.emailVerified,
      claimableCompany,
    };
  },
});

/**
 * Idempotently creates an active admin membership row for an existing company owner
 * whose `companies.workosUserId` already matches `identity.workosUserId`.
 */
export const ensureLegacyOwnerMembership = mutation({
  args: {},
  handler: async (ctx) => {
    const identity = await requireVerifiedIdentity(ctx);

    const existingMember = await ctx.db
      .query("companyMembers")
      .withIndex("by_workos_user_id", (q) =>
        q.eq("workosUserId", identity.workosUserId)
      )
      .first();

    if (!identity.emailVerified || existingMember?.status === "revoked") {
      throw new ConvexError("Verified email and active access required.");
    }
    if (existingMember && existingMember.status === "active") {
      const company = await ctx.db.get(existingMember.companyId);
      return {
        companyId: String(existingMember.companyId),
        companyName: company?.companyName || "",
        username: company?.username || identity.email,
        role: existingMember.role,
      };
    }

    const ownedCompany = await ctx.db
      .query("companies")
      .withIndex("by_workos_user_id", (q) =>
        q.eq("workosUserId", identity.workosUserId)
      )
      .unique();

    if (!ownedCompany || (ownedCompany.emailLower && ownedCompany.emailLower !== identity.emailLower)) {
      throw new ConvexError("No existing company found for this WorkOS account.");
    }

    const now = Date.now();
    await ctx.db.insert("companyMembers", {
      companyId: ownedCompany._id,
      workosUserId: identity.workosUserId,
      email: identity.email || ownedCompany.email || "",
      emailLower: identity.emailLower || ownedCompany.emailLower || "",
      displayName: identity.displayName,
      role: "admin",
      status: "active",
      joinedAt: now,
      lastActiveAt: now,
    });

    return {
      companyId: String(ownedCompany._id),
      companyName: ownedCompany.companyName,
      username: ownedCompany.username,
      role: "admin" as const,
    };
  },
});

/**
 * Creates a brand-new company workspace for a verified WorkOS administrator,
 * or safely claims an unlinked legacy company when email is WorkOS-verified and unowned.
 */
export const createCompanyWorkspace = mutation({
  args: {
    companyName: v.string(),
    claimExistingCompanyId: v.optional(v.id("companies")),
  },
  handler: async (ctx, args) => {
    const identity = await requireVerifiedIdentity(ctx);

    if (!identity.emailVerified) {
      throw new ConvexError(
        "Please verify your email address in WorkOS before creating a company workspace."
      );
    }

    const existingMemberships = await ctx.db
      .query("companyMembers")
      .withIndex("by_workos_user_id", (q) =>
        q.eq("workosUserId", identity.workosUserId)
      )
      .collect();

    if (existingMemberships.length) {
      throw new ConvexError("You already belong to an active workspace.");
    }

    const now = Date.now();

    const owner = await ctx.db.query("companies")
      .withIndex("by_workos_user_id", q => q.eq("workosUserId", identity.workosUserId)).first();
    if (owner) throw new ConvexError("Open your existing company workspace.");

    // Optional explicit claim of an unlinked legacy company (strictly guarded)
    if (args.claimExistingCompanyId) {
      const legacy = await ctx.db.get(args.claimExistingCompanyId);
      if (!legacy) {
        throw new ConvexError("Company workspace not found.");
      }
      const check = canLinkLegacyCompanyByEmail({
        companyWorkosUserId: legacy.workosUserId,
        companyEmailLower: legacy.emailLower,
        incomingWorkosUserId: identity.workosUserId,
        incomingEmailLower: identity.emailLower,
        incomingEmailVerified: identity.emailVerified,
      });
      if (!check.allowed) {
        throw new ConvexError(check.reason || "Cannot link this company account.");
      }

      await ctx.db.patch(legacy._id, {
        workosUserId: identity.workosUserId,
        authProvider: "workos",
        updatedAt: now,
      });

      await ctx.db.insert("companyMembers", {
        companyId: legacy._id,
        workosUserId: identity.workosUserId,
        email: identity.email,
        emailLower: identity.emailLower,
        displayName: identity.displayName,
        role: "admin",
        status: "active",
        joinedAt: now,
        lastActiveAt: now,
      });

      return {
        companyId: String(legacy._id),
        companyName: legacy.companyName,
        username: legacy.username,
        role: "admin" as const,
      };
    }

    const companyName = args.companyName.trim();
    if (!companyName || companyName.length < 2) {
      throw new ConvexError("Company name must be at least 2 characters.");
    }

    const rawHandle = (identity.email.split("@")[0] || companyName)
      .toLowerCase()
      .replace(/[^a-z0-9_-]/g, "")
      .slice(0, 24) || "company";

    let username = rawHandle;
    for (let i = 0; i < 8; i++) {
      const collision = await ctx.db
        .query("companies")
        .withIndex("by_username_lower", (q) => q.eq("usernameLower", username))
        .unique();
      if (!collision) break;
      username = `${rawHandle}-${Math.floor(100 + Math.random() * 900)}`;
    }

    const companyId = await ctx.db.insert("companies", {
      username,
      usernameLower: username.toLowerCase(),
      workosUserId: identity.workosUserId,
      email: identity.email,
      emailLower: identity.emailLower,
      authProvider: "workos",
      companyName,
      companyProfile: {
        companyName,
        addressLine1: "",
        addressLine2: "",
        city: "",
        state: "",
        zip: "",
        phone: "",
        email: identity.email,
        website: "",
        logoUrl: "",
        crewAccessPin: "",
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
    });

    await ctx.db.insert("companyMembers", {
      companyId,
      workosUserId: identity.workosUserId,
      email: identity.email,
      emailLower: identity.emailLower,
      displayName: identity.displayName,
      role: "admin",
      status: "active",
      joinedAt: now,
      lastActiveAt: now,
    });

    return {
      companyId: String(companyId),
      companyName,
      username,
      role: "admin" as const,
    };
  },
});

/**
 * Accepts a pending admin-issued invitation for a verified WorkOS identity.
 */
export const acceptInvitation = mutation({
  args: {
    inviteId: v.optional(v.id("crewInvites")),
    inviteToken: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const identity = await requireVerifiedIdentity(ctx);

    if (!identity.emailVerified) {
      throw new ConvexError(
        "Please verify your email address in WorkOS before accepting an invitation."
      );
    }

    let invite = args.inviteId ? await ctx.db.get(args.inviteId) : null;

    if (!invite && args.inviteToken) {
      const tokenHash = await sha256Hex(args.inviteToken.trim());
      invite = await ctx.db
        .query("crewInvites")
        .withIndex("by_token_hash", (q) => q.eq("tokenHash", tokenHash))
        .unique();
    }

    if (!invite) {
      throw new ConvexError("Invitation not found or invalid.");
    }

    if (invite.status !== "pending") {
      throw new ConvexError("This invitation is no longer active.");
    }

    if (Date.now() > invite.expiresAt) {
      throw new ConvexError("This invitation has expired. Ask your admin for a new invite.");
    }

    if (invite.emailLower !== identity.emailLower) {
      throw new ConvexError(
        `This invitation was issued for ${invite.email}. Sign in with that verified email to accept it.`
      );
    }

    const company = await ctx.db.get(invite.companyId);
    if (!company) {
      throw new ConvexError("Company workspace no longer exists.");
    }

    const now = Date.now();
    const prior = await ctx.db.query("companyMembers")
      .withIndex("by_workos_user_id", q => q.eq("workosUserId", identity.workosUserId)).first();
    if (prior) throw new ConvexError("Membership already exists. Ask your administrator to manage access.");
    const owned = await ctx.db.query("companies")
      .withIndex("by_workos_user_id", q => q.eq("workosUserId", identity.workosUserId)).first();
    if (owned) throw new ConvexError("You already own a workspace.");

      await ctx.db.insert("companyMembers", {
        companyId: invite.companyId,
        workosUserId: identity.workosUserId,
        email: identity.email,
        emailLower: identity.emailLower,
        displayName: invite.displayName || identity.displayName,
        role: invite.role,
        status: "active",
        invitedByWorkosUserId: invite.invitedByWorkosUserId,
        joinedAt: now,
        lastActiveAt: now,
      });

    await ctx.db.patch(invite._id, {
      status: "accepted",
      acceptedAt: now,
    });

    return {
      companyId: String(company._id),
      companyName: company.companyName,
      username: company.username,
      role: invite.role,
    };
  },
});

/**
 * Admin-only: lists all team members, pending invitations, and recent crew activity.
 */
export const listTeamAndActivity = query({
  args: {},
  handler: async (ctx) => {
    const admin = await requireMember(ctx, "admin");

    const [members, invites, timeLogs, materialLogs] = await Promise.all([
      ctx.db
        .query("companyMembers")
        .withIndex("by_company", (q) => q.eq("companyId", admin.companyId))
        .collect(),
      ctx.db
        .query("crewInvites")
        .withIndex("by_company", (q) => q.eq("companyId", admin.companyId))
        .collect(),
      ctx.db
        .query("crewTimeLogs")
        .withIndex("by_company", (q) => q.eq("companyId", admin.companyId))
        .collect(),
      ctx.db
        .query("materialLogs")
        .withIndex("by_company", (q) => q.eq("companyId", admin.companyId))
        .collect(),
    ]);

    const now = Date.now();

    return {
      members: members
        .sort((a, b) => a.joinedAt - b.joinedAt)
        .map((m) => ({
          id: String(m._id),
          workosUserId: m.workosUserId,
          email: m.email,
          displayName: m.displayName,
          role: m.role,
          status: m.status,
          joinedAt: m.joinedAt,
          lastActiveAt: m.lastActiveAt,
          revokedAt: m.revokedAt,
          isSelf: m.workosUserId === admin.identity.workosUserId,
        })),
      invites: invites
        .filter((inv) => inv.status === "pending" && inv.expiresAt > now)
        .sort((a, b) => b.createdAt - a.createdAt)
        .map((inv) => ({
          id: String(inv._id),
          email: inv.email,
          displayName: inv.displayName,
          role: inv.role,
          createdAt: inv.createdAt,
          expiresAt: inv.expiresAt,
        })),
      recentActivity: [
        ...timeLogs.slice(-20).map((t) => ({
          id: `time_${t._id}`,
          type: "time_log" as const,
          actor: t.user,
          summary: `Logged ${t.durationHours ?? 0}h on WO #${t.estimateClientId.slice(0, 8).toUpperCase()}`,
          timestamp: t.createdAt,
        })),
        ...materialLogs.slice(-20).map((m) => ({
          id: `mat_${m._id}`,
          type: "material_log" as const,
          actor: m.loggedBy,
          summary: `Recorded ${m.quantity} ${m.unit} ${m.materialName} (${m.customerName})`,
          timestamp: m.createdAt,
        })),
      ]
        .sort((a, b) => b.timestamp - a.timestamp)
        .slice(0, 25),
    };
  },
});

/**
 * Admin-only: invites an individual crew member (or co-admin) by email.
 */
export const inviteMember = mutation({
  args: {
    email: v.string(),
    displayName: v.string(),
    role: v.union(v.literal("crew"), v.literal("admin")),
  },
  handler: async (ctx, args) => {
    const admin = await requireMember(ctx, "admin");
    const email = args.email.trim();
    const emailLower = email.toLowerCase();
    const displayName = args.displayName.trim() || email.split("@")[0];

    if (!email || !email.includes("@")) {
      throw new ConvexError("Please enter a valid email address.");
    }

    const existingMember = await ctx.db
      .query("companyMembers")
      .withIndex("by_company_email", (q) =>
        q.eq("companyId", admin.companyId).eq("emailLower", emailLower)
      )
      .first();

    if (existingMember && existingMember.status === "active") {
      throw new ConvexError("This user is already an active member of your workspace.");
    }

    // Revoke any older pending invites for the same email in this company
    const oldInvites = await ctx.db
      .query("crewInvites")
      .withIndex("by_email_lower", (q) => q.eq("emailLower", emailLower))
      .collect();
    for (const old of oldInvites) {
      if (old.companyId === admin.companyId && old.status === "pending") {
        await ctx.db.patch(old._id, { status: "revoked" });
      }
    }

    const rawToken = generateRandomTokenHex(24);
    const tokenHash = await sha256Hex(rawToken);
    const now = Date.now();
    const expiresAt = now + INVITE_TTL_MS;

    const inviteId = await ctx.db.insert("crewInvites", {
      companyId: admin.companyId,
      email,
      emailLower,
      displayName,
      role: args.role,
      tokenHash,
      invitedByWorkosUserId: admin.identity.workosUserId,
      status: "pending",
      expiresAt,
      createdAt: now,
    });

    return {
      inviteId: String(inviteId),
      inviteToken: rawToken,
      email,
      displayName,
      role: args.role,
      expiresAt,
    };
  },
});

export const revokeInvite = mutation({
  args: {
    inviteId: v.id("crewInvites"),
  },
  handler: async (ctx, args) => {
    const admin = await requireMember(ctx, "admin");
    const invite = await ctx.db.get(args.inviteId);
    if (!invite || invite.companyId !== admin.companyId) {
      throw new ConvexError("Invitation not found.");
    }
    await ctx.db.patch(invite._id, { status: "revoked" });
    return { success: true };
  },
});

export const revokeMember = mutation({
  args: {
    memberId: v.id("companyMembers"),
  },
  handler: async (ctx, args) => {
    const admin = await requireMember(ctx, "admin");
    const target = await ctx.db.get(args.memberId);
    if (!target || target.companyId !== admin.companyId) {
      throw new ConvexError("Team member not found.");
    }

    if (target.workosUserId === admin.identity.workosUserId) {
      throw new ConvexError("You cannot revoke your own administrator access.");
    }

    await ctx.db.patch(target._id, {
      status: "revoked",
      revokedAt: Date.now(),
    });

    // Immediately purge server-side refresh sessions for the revoked worker
    const refreshSessions = await ctx.db
      .query("authRefreshSessions")
      .withIndex("by_workos_user_id", (q) =>
        q.eq("workosUserId", target.workosUserId)
      )
      .collect();
    for (const rs of refreshSessions) {
      await ctx.db.delete(rs._id);
    }

    return { success: true };
  },
});

export const restoreMember = mutation({
  args: {
    memberId: v.id("companyMembers"),
  },
  handler: async (ctx, args) => {
    const admin = await requireMember(ctx, "admin");
    const target = await ctx.db.get(args.memberId);
    if (!target || target.companyId !== admin.companyId) {
      throw new ConvexError("Team member not found.");
    }
    await ctx.db.patch(target._id, {
      status: "active",
      revokedAt: undefined,
    });
    return { success: true };
  },
});
