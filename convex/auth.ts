"use node";

import crypto from "node:crypto";
import { ConvexError, v } from "convex/values";
import { action } from "./_generated/server";
import { internal } from "./_generated/api";

const WORKOS_API_BASE = "https://api.workos.com";

function getWorkosEnv() {
  const clientId = (process.env.WORKOS_CLIENT_ID || "").trim();
  const apiKey = (process.env.WORKOS_API_KEY || "").trim();
  return { clientId, apiKey };
}

function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString("hex");
  const derived = crypto.scryptSync(password, salt, 64).toString("hex");
  return `${salt}:${derived}`;
}

function verifyPassword(password: string, storedHash: string | undefined): boolean {
  if (!storedHash) return false;
  const parts = String(storedHash).split(":");
  if (parts.length !== 2) return false;
  const [salt, expectedHex] = parts;
  const derived = crypto.scryptSync(password, salt, 64);
  const expected = Buffer.from(expectedHex, "hex");
  if (derived.length !== expected.length) return false;
  return crypto.timingSafeEqual(derived, expected);
}

function constantTimeStringEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a, "utf8");
  const bufB = Buffer.from(b, "utf8");
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function generateSessionToken(): { rawToken: string; tokenHash: string } {
  const rawToken = crypto.randomBytes(32).toString("hex");
  const tokenHash = crypto.createHash("sha256").update(rawToken).digest("hex");
  return { rawToken, tokenHash };
}

function formatWorkosError(data: any, fallback: string): string {
  if (!data) return fallback;
  if (data.code === "invalid_credentials") {
    return "Invalid email or password.";
  }
  if (data.code === "email_verification_required") {
    return "Please verify your email address before signing in.";
  }
  if (data.code === "password_reset_required") {
    return "Password reset required. Please use WorkOS AuthKit to reset your password.";
  }
  if (Array.isArray(data.errors) && data.errors.length > 0) {
    const first = data.errors[0];
    if (first?.message) return String(first.message);
  }
  if (typeof data.error_description === "string" && data.error_description) {
    return data.error_description;
  }
  if (typeof data.message === "string" && data.message) {
    return data.message;
  }
  return fallback;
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

export const workosExchangeCode = action({
  args: {
    code: v.string(),
    codeVerifier: v.optional(v.string()),
    companyName: v.optional(v.string()),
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
    if (!resp.ok || !data?.user?.id || !data?.user?.email) {
      throw new ConvexError(
        formatWorkosError(data, "WorkOS authentication failed. Please try again.")
      );
    }

    const workosUser = data.user;
    const derivedName =
      args.companyName?.trim() ||
      [workosUser.first_name, workosUser.last_name]
        .filter(Boolean)
        .join(" ")
        .trim() ||
      undefined;

    const crewPin = String(crypto.randomInt(1000, 10000));
    const { rawToken, tokenHash } = generateSessionToken();

    const workspace = await ctx.runMutation(
      internal.authInternal.findOrCreateWorkosCompanyAndSession,
      {
        workosUserId: String(workosUser.id),
        email: String(workosUser.email),
        companyName: derivedName,
        crewPin,
        tokenHash,
      }
    );

    return {
      username: workspace.username,
      companyName: workspace.companyName,
      email: workspace.email,
      spreadsheetId: String(workspace.companyId),
      folderId: String(workspace.companyId),
      role: "admin" as const,
      token: rawToken,
      authProvider: "workos" as const,
    };
  },
});

export const signup = action({
  args: {
    email: v.string(),
    password: v.string(),
    companyName: v.string(),
    username: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const { clientId, apiKey } = getWorkosEnv();
    const email = args.email.trim();
    const emailLower = email.toLowerCase();
    const companyName = args.companyName.trim();

    if (!email || !email.includes("@")) {
      throw new ConvexError("Please enter a valid work email address.");
    }
    if (!args.password || args.password.length < 8) {
      throw new ConvexError("Password must be at least 8 characters.");
    }
    if (!companyName) {
      throw new ConvexError("Company Name is required.");
    }

    const rawHandle = (args.username || email.split("@")[0] || "")
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9._-]/g, "");
    const username = rawHandle.length >= 2 ? rawHandle : `co_${crypto.randomInt(1000, 9999)}`;
    const usernameLower = username.toLowerCase();

    // Check username availability in Convex before creating WorkOS user
    const existingHandle = await ctx.runQuery(
      internal.authInternal.getCompanyByUsername,
      { usernameLower }
    );
    if (existingHandle) {
      throw new ConvexError(
        "That Company ID is already taken. Please choose another."
      );
    }

    const existingEmail = await ctx.runQuery(
      internal.authInternal.getCompanyByEmail,
      { emailLower }
    );
    if (existingEmail) {
      throw new ConvexError(
        "An account with this email already exists. Please log in instead."
      );
    }

    if (!clientId || !apiKey) {
      throw new ConvexError("WorkOS authentication is not configured on the server.");
    }

    // Create user in WorkOS User Management
    const createResp = await fetch(`${WORKOS_API_BASE}/user_management/users`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify({
        email,
        password: args.password,
        email_verified: true,
        first_name: companyName,
      }),
    });

    const createdUser: any = await createResp.json().catch(() => ({}));
    if (!createResp.ok || !createdUser?.id) {
      throw new ConvexError(
        formatWorkosError(createdUser, "Could not create WorkOS user account.")
      );
    }

    const crewPin = String(crypto.randomInt(1000, 10000));
    const { rawToken, tokenHash } = generateSessionToken();

    const { companyId } = await ctx.runMutation(
      internal.authInternal.createCompanyAndSession,
      {
        username,
        usernameLower,
        workosUserId: String(createdUser.id),
        companyName,
        email,
        emailLower,
        authProvider: "workos",
        crewPin,
        tokenHash,
      }
    );

    return {
      username,
      companyName,
      email,
      spreadsheetId: String(companyId),
      folderId: String(companyId),
      role: "admin" as const,
      token: rawToken,
      authProvider: "workos" as const,
      crewPin,
    };
  },
});

export const login = action({
  args: {
    username: v.string(),
    password: v.string(),
  },
  handler: async (ctx, args) => {
    const { clientId, apiKey } = getWorkosEnv();
    const identifier = args.username.trim();
    const identifierLower = identifier.toLowerCase();

    if (!identifierLower || !args.password) {
      throw new ConvexError("Email and password are required.");
    }

    // Resolve company record (by email or Company ID username)
    let company = identifierLower.includes("@")
      ? await ctx.runQuery(internal.authInternal.getCompanyByEmail, {
          emailLower: identifierLower,
        })
      : await ctx.runQuery(internal.authInternal.getCompanyByUsername, {
          usernameLower: identifierLower,
        });

    const workosEmail = identifierLower.includes("@")
      ? identifier
      : (company?.email || "").trim();

    // Primary path: WorkOS User Management password authentication
    if (clientId && apiKey && workosEmail && workosEmail.includes("@")) {
      const authResp = await fetch(
        `${WORKOS_API_BASE}/user_management/authenticate`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Accept: "application/json",
          },
          body: JSON.stringify({
            grant_type: "password",
            client_id: clientId,
            client_secret: apiKey,
            email: workosEmail,
            password: args.password,
          }),
        }
      );

      const authData: any = await authResp.json().catch(() => ({}));
      if (authResp.ok && authData?.user?.id) {
        const workosUser = authData.user;
        const crewPin = String(crypto.randomInt(1000, 10000));
        const { rawToken, tokenHash } = generateSessionToken();

        const workspace = await ctx.runMutation(
          internal.authInternal.findOrCreateWorkosCompanyAndSession,
          {
            workosUserId: String(workosUser.id),
            email: String(workosUser.email || workosEmail),
            companyName:
              company?.companyName ||
              [workosUser.first_name, workosUser.last_name]
                .filter(Boolean)
                .join(" ")
                .trim() ||
              undefined,
            crewPin,
            tokenHash,
          }
        );

        return {
          username: workspace.username,
          companyName: workspace.companyName,
          email: workspace.email,
          spreadsheetId: String(workspace.companyId),
          folderId: String(workspace.companyId),
          role: "admin" as const,
          token: rawToken,
          authProvider: "workos" as const,
        };
      }

      // If this account is WorkOS-backed or user entered an email, surface WorkOS error
      if (!company || company.workosUserId || !company.passwordHash) {
        throw new ConvexError(
          formatWorkosError(authData, "Invalid email or password.")
        );
      }
    }

    // Legacy fallback ONLY for non-WorkOS accounts that still hold a local passwordHash
    if (!company || !verifyPassword(args.password, company.passwordHash)) {
      throw new ConvexError("Invalid email or password.");
    }

    const { rawToken, tokenHash } = generateSessionToken();
    await ctx.runMutation(internal.authInternal.createSession, {
      tokenHash,
      companyId: company._id,
      username: company.username,
      role: "admin",
    });

    return {
      username: company.username,
      companyName: company.companyName,
      email: company.email,
      spreadsheetId: String(company._id),
      folderId: String(company._id),
      role: "admin" as const,
      token: rawToken,
      authProvider: "local" as const,
    };
  },
});

export const crewLogin = action({
  args: {
    username: v.string(),
    pin: v.string(),
  },
  handler: async (ctx, args) => {
    const identifierLower = args.username.trim().toLowerCase();
    const enteredPin = String(args.pin || "").trim();
    if (!identifierLower || !enteredPin) {
      throw new ConvexError("Company ID and Crew PIN are required.");
    }

    const company = identifierLower.includes("@")
      ? await ctx.runQuery(internal.authInternal.getCompanyByEmail, {
          emailLower: identifierLower,
        })
      : await ctx.runQuery(internal.authInternal.getCompanyByUsername, {
          usernameLower: identifierLower,
        });

    if (!company) {
      throw new ConvexError("Invalid Company ID or PIN.");
    }

    const activePin = String(
      company.companyProfile?.crewAccessPin || company.crewPin || ""
    ).trim();

    if (!activePin || !constantTimeStringEqual(activePin, enteredPin)) {
      throw new ConvexError("Invalid Company ID or PIN.");
    }

    const { rawToken, tokenHash } = generateSessionToken();
    await ctx.runMutation(internal.authInternal.createSession, {
      tokenHash,
      companyId: company._id,
      username: company.username,
      role: "crew",
    });

    return {
      username: company.username,
      companyName: company.companyName,
      spreadsheetId: String(company._id),
      folderId: String(company._id),
      role: "crew" as const,
      token: rawToken,
    };
  },
});

export const logout = action({
  args: { token: v.string() },
  handler: async (ctx, args) => {
    if (!args.token) return { success: true };
    const tokenHash = crypto
      .createHash("sha256")
      .update(args.token.trim())
      .digest("hex");
    await ctx.runMutation(internal.authInternal.revokeSession, { tokenHash });
    return { success: true };
  },
});

export const updatePassword = action({
  args: {
    token: v.string(),
    currentPassword: v.string(),
    newPassword: v.string(),
  },
  handler: async (ctx, args) => {
    const session = await ctx.runQuery(
      internal.authInternal.verifySessionInternal,
      { token: args.token, requiredRole: "admin" }
    );

    if (!args.newPassword || args.newPassword.length < 8) {
      throw new ConvexError("New password must be at least 8 characters.");
    }

    const company = await ctx.runQuery(
      internal.authInternal.getCompanyByUsername,
      { usernameLower: session.username.toLowerCase() }
    );

    if (!company) {
      throw new ConvexError("Account not found.");
    }

    if (company.workosUserId) {
      const { apiKey } = getWorkosEnv();
      if (!apiKey) {
        throw new ConvexError("WorkOS is not configured on the server.");
      }
      const updateResp = await fetch(
        `${WORKOS_API_BASE}/user_management/users/${encodeURIComponent(
          company.workosUserId
        )}`,
        {
          method: "PUT",
          headers: {
            Authorization: `Bearer ${apiKey}`,
            "Content-Type": "application/json",
            Accept: "application/json",
          },
          body: JSON.stringify({
            password: args.newPassword,
          }),
        }
      );
      const data: any = await updateResp.json().catch(() => ({}));
      if (!updateResp.ok) {
        throw new ConvexError(
          formatWorkosError(data, "Could not update password in WorkOS.")
        );
      }
      return { success: true };
    }

    if (!verifyPassword(args.currentPassword, company.passwordHash)) {
      throw new ConvexError("Incorrect current password.");
    }

    const newHash = hashPassword(args.newPassword);
    await ctx.runMutation(internal.authInternal.updateCompanyPasswordHash, {
      companyId: company._id,
      passwordHash: newHash,
    });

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
