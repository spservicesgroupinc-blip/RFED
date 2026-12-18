"use node";

import crypto from "node:crypto";
import { ConvexError, v } from "convex/values";
import { action } from "./_generated/server";
import { internal } from "./_generated/api";
import { REFRESH_SESSION_TTL_MS } from "./lib/helpers";

const WORKOS_API_BASE = "https://api.workos.com";

function getWorkosEnv() {
  const clientId = (process.env.WORKOS_CLIENT_ID || "").trim();
  const apiKey = (process.env.WORKOS_API_KEY || "").trim();
  return { clientId, apiKey };
}

function sha256(value: string): string {
  return crypto.createHash("sha256").update(value, "utf8").digest("hex");
}

function parseJwtMetadata(jwt: string): { expMs: number; sid?: string } {
  try {
    const parts = jwt.split(".");
    if (parts.length < 2) {
      return { expMs: Date.now() + 5 * 60 * 1000 };
    }
    const payloadJson = Buffer.from(parts[1], "base64url").toString("utf8");
    const payload = JSON.parse(payloadJson);
    const expMs =
      typeof payload.exp === "number"
        ? payload.exp * 1000
        : Date.now() + 5 * 60 * 1000;
    const sid = typeof payload.sid === "string" ? payload.sid : undefined;
    return { expMs, sid };
  } catch {
    return { expMs: Date.now() + 5 * 60 * 1000 };
  }
}

function formatWorkosError(data: any, fallback: string): string {
  if (!data) return fallback;
  if (typeof data.error_description === "string" && data.error_description) {
    return data.error_description;
  }
  if (typeof data.message === "string" && data.message) {
    return data.message;
  }
  if (Array.isArray(data.errors) && data.errors[0]?.message) {
    return String(data.errors[0].message);
  }
  return fallback;
}

function buildDisplayName(user: {
  first_name?: string | null;
  last_name?: string | null;
  email?: string | null;
}): string {
  const joined = [user.first_name, user.last_name].filter(Boolean).join(" ").trim();
  if (joined) return joined;
  if (user.email) return user.email.split("@")[0];
  return "User";
}

export const getWorkosConfig = action({
  args: {},
  handler: async () => {
    const { clientId, apiKey } = getWorkosEnv();
    return {
      enabled: Boolean(clientId && apiKey),
      clientId: clientId || null,
    };
  },
});

/**
 * Server-side WorkOS AuthKit code exchange (Authorization Code + PKCE).
 * Stores the WorkOS refresh_token strictly in Convex (`authRefreshSessions`)
 * keyed by the SHA-256 hash of a random sessionHandle held in an HttpOnly cookie.
 */
export const exchangeAuthCode = action({
  args: {
    code: v.string(),
    codeVerifier: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const { clientId, apiKey } = getWorkosEnv();
    if (!clientId || !apiKey) {
      throw new ConvexError("WorkOS authentication is not configured on the server.");
    }

    const code = args.code.trim();
    if (!code) {
      throw new ConvexError("Missing WorkOS authorization code.");
    }

    const body: Record<string, string> = {
      grant_type: "authorization_code",
      client_id: clientId,
      client_secret: apiKey,
      code,
    };
    if (args.codeVerifier && args.codeVerifier.trim()) {
      body.code_verifier = args.codeVerifier.trim();
    }

    const resp = await fetch(`${WORKOS_API_BASE}/user_management/authenticate`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify(body),
    });

    const data: any = await resp.json().catch(() => ({}));
    if (
      !resp.ok ||
      !data?.user?.id ||
      !data?.user?.email ||
      !data?.access_token ||
      !data?.refresh_token
    ) {
      throw new ConvexError(
        formatWorkosError(data, "WorkOS authentication failed. Please try again.")
      );
    }

    const workosUser = data.user;
    const displayName = buildDisplayName(workosUser);
    const email = String(workosUser.email).trim();
    // Respect WorkOS's authoritative email_verified status — never force true
    const emailVerified = Boolean(workosUser.email_verified);
    const { expMs, sid } = parseJwtMetadata(String(data.access_token));

    await ctx.runMutation(internal.authInternal.upsertWorkosUser, {
      workosUserId: String(workosUser.id),
      email,
      emailVerified,
      authenticationMethod: data.impersonator ? undefined : data.authentication_method,
      firstName: workosUser.first_name ? String(workosUser.first_name) : undefined,
      lastName: workosUser.last_name ? String(workosUser.last_name) : undefined,
      displayName,
    });

    const sessionHandle = crypto.randomBytes(32).toString("hex");
    const sessionHash = sha256(sessionHandle);

    await ctx.runMutation(internal.authInternal.saveRefreshSession, {
      sessionHash,
      workosUserId: String(workosUser.id),
      workosSessionId: sid,
      email,
      emailVerified,
      displayName,
      refreshToken: String(data.refresh_token),
      expiresAt: Date.now() + REFRESH_SESSION_TTL_MS,
    });

    return {
      sessionHandle,
      accessToken: String(data.access_token),
      expiresAt: expMs,
      user: {
        id: String(workosUser.id),
        email,
        emailVerified,
        displayName,
      },
    };
  },
});

/**
 * Automatic WorkOS session renewal using the server-stored refresh token.
 * Rotates the refresh token in Convex and fetches fresh user verification status.
 */
export const refreshAuthSession = action({
  args: {
    sessionHandle: v.string(),
  },
  // Break the type inference cycle through the generated internal API.
  handler: async (ctx, args): Promise<
    | { authenticated: false }
    | {
        authenticated: true;
        accessToken: string;
        expiresAt: number;
        user: { id: string; email: string; emailVerified: boolean; displayName: string };
      }
  > => {
    const rawHandle = args.sessionHandle.trim();
    if (!rawHandle) {
      return { authenticated: false as const };
    }

    const { clientId, apiKey } = getWorkosEnv();
    if (!clientId || !apiKey) {
      return { authenticated: false as const };
    }

    const sessionHash = sha256(rawHandle);
    const existing = await ctx.runQuery(
      internal.authInternal.getRefreshSessionByHash,
      { sessionHash }
    );

    if (!existing || Date.now() > existing.expiresAt) {
      if (existing) {
        await ctx.runMutation(internal.authInternal.deleteRefreshSessionByHash, {
          sessionHash,
        });
      }
      return { authenticated: false as const };
    }

    const resp = await fetch(`${WORKOS_API_BASE}/user_management/authenticate`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify({
        grant_type: "refresh_token",
        client_id: clientId,
        client_secret: apiKey,
        refresh_token: existing.refreshToken,
      }),
    });

    const data: any = await resp.json().catch(() => ({}));
    if (!resp.ok || !data?.access_token) {
      if (resp.status !== 400 && resp.status !== 401) {
        throw new ConvexError("Session renewal temporarily unavailable.");
      }
      // Refresh token expired or revoked in WorkOS — clean up local session
      await ctx.runMutation(internal.authInternal.deleteRefreshSessionByHash, {
        sessionHash,
      });
      return { authenticated: false as const };
    }

    const { expMs, sid } = parseJwtMetadata(String(data.access_token));
    const nextRefreshToken = String(data.refresh_token || existing.refreshToken);

    // Pull authoritative user profile from WorkOS (picks up newly verified emails)
    let email = existing.email;
    let emailVerified = existing.emailVerified;
    let displayName = existing.displayName;
    let firstName: string | undefined;
    let lastName: string | undefined;

    try {
      const userResp = await fetch(
        `${WORKOS_API_BASE}/user_management/users/${encodeURIComponent(
          existing.workosUserId
        )}`,
        {
          headers: {
            Authorization: `Bearer ${apiKey}`,
            Accept: "application/json",
          },
        }
      );
      if (userResp.ok) {
        const u: any = await userResp.json();
        if (u?.email) email = String(u.email).trim();
        if (typeof u?.email_verified === "boolean") {
          emailVerified = u.email_verified;
        }
        firstName = u?.first_name ? String(u.first_name) : undefined;
        lastName = u?.last_name ? String(u.last_name) : undefined;
        displayName = buildDisplayName(u);
      }
    } catch {
      // Fall back to last known WorkOS profile on transient fetch errors
    }

    await ctx.runMutation(internal.authInternal.upsertWorkosUser, {
      workosUserId: existing.workosUserId,
      email,
      emailVerified,
      firstName,
      lastName,
      displayName,
    });

    await ctx.runMutation(internal.authInternal.rotateRefreshSession, {
      sessionId: existing._id,
      refreshToken: nextRefreshToken,
      workosSessionId: sid || existing.workosSessionId,
      email,
      emailVerified,
      displayName,
      expiresAt: Date.now() + REFRESH_SESSION_TTL_MS,
    });

    return {
      authenticated: true as const,
      accessToken: String(data.access_token),
      expiresAt: expMs,
      user: {
        id: existing.workosUserId,
        email,
        emailVerified,
        displayName,
      },
    };
  },
});

export const revokeAuthSession = action({
  args: {
    sessionHandle: v.string(),
  },
  handler: async (ctx, args) => {
    const rawHandle = args.sessionHandle.trim();
    if (!rawHandle) return { success: true };

    const sessionHash = sha256(rawHandle);
    const { workosSessionId } = await ctx.runMutation(
      internal.authInternal.deleteRefreshSessionByHash,
      { sessionHash }
    );

    // Best-effort revoke WorkOS upstream session
    const { apiKey } = getWorkosEnv();
    if (apiKey && workosSessionId) {
      try {
        const result = await fetch(`${WORKOS_API_BASE}/user_management/sessions/revoke`, {
          method: "POST",
          headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
          body: JSON.stringify({ session_id: workosSessionId }),
        });
        if (!result.ok) console.warn("WorkOS revocation failed", result.status);
      } catch {
        // Ignore upstream revocation failure; local refresh session is already deleted
      }
    }

    return { success: true };
  },
});

export const submitTrial = action({
  args: {
    name: v.string(),
    email: v.string(),
    phone: v.string(),
  },
  handler: async (ctx, args) => {
    await ctx.runMutation(internal.authInternal.recordTrialSignup, {
      name: args.name.trim(),
      email: args.email.trim(),
      phone: args.phone.trim(),
    });
    return { success: true };
  },
});
