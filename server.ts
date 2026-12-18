import fs from "node:fs";
import path from "node:path";
import express from "express";
import cookieParser from "cookie-parser";
import { ConvexHttpClient } from "convex/browser";
import { api } from "./convex/_generated/api";
import {
  consumeOAuthStateAndVerifier,
  createOAuthStateWithPkce,
  evictCachedJwtSession,
  getCachedJwtSession,
  getAppUrl,
  getRedirectUri,
  isAllowedRequestOrigin,
  renderOAuthCallbackHtml,
  setCachedJwtSession,
  type CachedJwtSession,
} from "./server/oauthHelpers";

function loadLocalEnvFiles(): void {
  const candidates = [".env.local", ".env"];
  for (const filename of candidates) {
    const filePath = path.resolve(process.cwd(), filename);
    if (!fs.existsSync(filePath)) continue;
    try {
      const lines = fs.readFileSync(filePath, "utf8").split(/\r?\n/);
      for (const rawLine of lines) {
        const line = rawLine.trim();
        if (!line || line.startsWith("#")) continue;
        const eqIdx = line.indexOf("=");
        if (eqIdx <= 0) continue;
        const key = line.slice(0, eqIdx).trim();
        let val = line.slice(eqIdx + 1).trim();
        if (
          (val.startsWith('"') && val.endsWith('"')) ||
          (val.startsWith("'") && val.endsWith("'"))
        ) {
          val = val.slice(1, -1);
        }
        if (key && process.env[key] === undefined) {
          process.env[key] = val;
        }
      }
    } catch {
      // Ignore unreadable env files
    }
  }
}

loadLocalEnvFiles();

const CONVEX_URL =
  process.env.VITE_CONVEX_URL ||
  process.env.CONVEX_URL ||
  "https://flippant-dachshund-246.convex.cloud";

const convexClient = new ConvexHttpClient(CONVEX_URL);

const OAUTH_NONCE_COOKIE = "rfe_oauth_nonce";
const SESSION_COOKIE = "rfe_auth_session";
const SESSION_COOKIE_MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000; // 30 days
const OAUTH_NONCE_MAX_AGE_MS = 10 * 60 * 1000; // 10 minutes

const BASE_COOKIE_OPTIONS = {
  httpOnly: true,
  secure: getAppUrl().startsWith("https://"),
  sameSite: "lax" as const,
};

let cachedWorkosConfig: {
  enabled: boolean;
  clientId: string | null;
  fetchedAt: number;
} | null = null;

async function getWorkosConfigCached(): Promise<{
  enabled: boolean;
  clientId: string | null;
}> {
  const now = Date.now();
  if (
    cachedWorkosConfig &&
    cachedWorkosConfig.enabled &&
    now - cachedWorkosConfig.fetchedAt < 5 * 60 * 1000
  ) {
    return {
      enabled: cachedWorkosConfig.enabled,
      clientId: cachedWorkosConfig.clientId,
    };
  }

  const cfg = await convexClient.action(api.auth.getWorkosConfig, {});
  cachedWorkosConfig = {
    enabled: Boolean(cfg?.enabled),
    clientId: cfg?.clientId || null,
    fetchedAt: now,
  };
  return {
    enabled: cachedWorkosConfig.enabled,
    clientId: cachedWorkosConfig.clientId,
  };
}

// Deduplicate concurrent refresh requests per sessionHandle
const inFlightRefreshes = new Map<
  string,
  Promise<{ authenticated: false } | ({ authenticated: true } & CachedJwtSession)>
>();

function extractErrorMessage(err: any, fallback: string): string {
  if (!err) return fallback;
  if (typeof err.data === "string" && err.data.trim()) return err.data.trim();
  if (err.data && typeof err.data.message === "string" && err.data.message.trim()) {
    return err.data.message.trim();
  }
  if (typeof err.message === "string" && err.message.trim()) {
    const cleaned = err.message
      .replace(/^\[CONVEX[^\]]*\]\s*/i, "")
      .replace(/^Uncaught ConvexError:\s*/i, "")
      .replace(/^Server Error\s*/i, "")
      .trim();
    if (cleaned) return cleaned;
  }
  return fallback;
}

async function resolveSession(
  sessionHandle: string,
  forceRefresh: boolean
): Promise<
  { authenticated: false } | ({ authenticated: true } & CachedJwtSession)
> {
  if (!forceRefresh) {
    const cached = getCachedJwtSession(sessionHandle);
    if (cached) {
      return { authenticated: true, ...cached };
    }
  }

  const existingPromise = inFlightRefreshes.get(sessionHandle);
  if (existingPromise) {
    return existingPromise;
  }

  const refreshPromise = (async () => {
    try {
      const result = await convexClient.action(api.auth.refreshAuthSession, {
        sessionHandle,
      });

      if (!result || !result.authenticated) {
        evictCachedJwtSession(sessionHandle);
        return { authenticated: false as const };
      }

      const sessionData: CachedJwtSession = {
        accessToken: result.accessToken,
        expiresAt: result.expiresAt,
        user: result.user,
      };
      setCachedJwtSession(sessionHandle, sessionData);
      return { authenticated: true as const, ...sessionData };
    } catch (err) {
      console.error("[Auth] Session refresh failed:", extractErrorMessage(err, "Refresh error"));
      throw new Error("Session service temporarily unavailable.");
    } finally {
      inFlightRefreshes.delete(sessionHandle);
    }
  })();

  inFlightRefreshes.set(sessionHandle, refreshPromise);
  return refreshPromise;
}

export function createAuthApp() {
  const app = express();
  app.set("trust proxy", 1);
  app.use(express.json({ limit: "1mb" }));
  app.use(cookieParser());

  app.get("/api/health", (_req, res) => {
    res.json({ ok: true });
  });

  /**
   * Generates a PKCE + CSRF-protected WorkOS AuthKit authorization URL.
   * Sets a short-lived HttpOnly SameSite=Lax nonce cookie bound to the server-side state.
   */
  app.get("/api/auth/url", async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    try {
      const cfg = await getWorkosConfigCached();
      if (!cfg.enabled || !cfg.clientId) {
        return res.status(500).json({
          error: "WorkOS authentication is not configured.",
        });
      }

      const { state, nonce, codeChallenge } = createOAuthStateWithPkce();
      const redirectUri = getRedirectUri("/auth/callback");

      const params = new URLSearchParams({
        client_id: cfg.clientId,
        redirect_uri: redirectUri,
        response_type: "code",
        provider: "authkit",
        state,
        code_challenge: codeChallenge,
        code_challenge_method: "S256",
      });

      const screenHint = String(req.query.screen_hint || "").trim();
      if (screenHint === "sign-in" || screenHint === "sign-up") {
        params.set("screen_hint", screenHint);
      }

      res.cookie(OAUTH_NONCE_COOKIE, nonce, {
        ...BASE_COOKIE_OPTIONS,
        path: "/auth/callback",
        maxAge: OAUTH_NONCE_MAX_AGE_MS,
      });

      const url = `https://api.workos.com/user_management/authorize?${params.toString()}`;
      return res.json({ url, enabled: true });
    } catch (err) {
      return res.status(500).json({
        error: extractErrorMessage(err, "Unable to initialize WorkOS sign-in."),
      });
    }
  });

  /**
   * WorkOS AuthKit OAuth callback handler.
   * Registers both /auth/callback and /auth/callback/ to avoid trailing-slash mismatches.
   */
  app.get(["/auth/callback", "/auth/callback/"], async (req, res) => {
    res.setHeader("Cache-Control", "no-store");

    const nonceCookie =
      typeof req.cookies?.[OAUTH_NONCE_COOKIE] === "string"
        ? req.cookies[OAUTH_NONCE_COOKIE]
        : undefined;

    res.clearCookie(OAUTH_NONCE_COOKIE, {
      ...BASE_COOKIE_OPTIONS,
      path: "/auth/callback",
    });

    const oauthError =
      typeof req.query.error_description === "string"
        ? req.query.error_description
        : typeof req.query.error === "string"
          ? req.query.error
          : null;

    if (oauthError) {
      return res
        .status(400)
        .type("html")
        .send(renderOAuthCallbackHtml(false, oauthError));
    }

    const code = typeof req.query.code === "string" ? req.query.code.trim() : "";
    const state =
      typeof req.query.state === "string" ? req.query.state.trim() : "";

    const stateCheck = consumeOAuthStateAndVerifier(state, nonceCookie);
    if (!stateCheck.ok) {
      const reason =
        "reason" in stateCheck
          ? stateCheck.reason
          : "Sign-in verification failed. Please try again.";
      return res
        .status(400)
        .type("html")
        .send(renderOAuthCallbackHtml(false, reason));
    }

    if (!code) {
      return res
        .status(400)
        .type("html")
        .send(renderOAuthCallbackHtml(false, "Missing authorization code from WorkOS."));
    }

    try {
      const exchanged = await convexClient.action(api.auth.exchangeAuthCode, {
        code,
        codeVerifier: stateCheck.codeVerifier,
      });

      setCachedJwtSession(exchanged.sessionHandle, {
        accessToken: exchanged.accessToken,
        expiresAt: exchanged.expiresAt,
        user: exchanged.user,
      });

      res.cookie(SESSION_COOKIE, exchanged.sessionHandle, {
        ...BASE_COOKIE_OPTIONS,
        path: "/",
        maxAge: SESSION_COOKIE_MAX_AGE_MS,
      });

      return res.redirect(303, "/");
    } catch (err) {
      const msg = extractErrorMessage(
        err,
        "WorkOS sign-in failed while exchanging the authorization code."
      );
      return res
        .status(400)
        .type("html")
        .send(renderOAuthCallbackHtml(false, msg));
    }
  });

  /**
   * Returns a fresh short-lived WorkOS JWT for Convex native authentication.
   * Automatically renews using the server-stored refresh token when needed.
   */
  const handleSessionOrToken = async (
    req: express.Request,
    res: express.Response
  ) => {
    res.setHeader("Cache-Control", "no-store");
    const sessionHandle =
      typeof req.cookies?.[SESSION_COOKIE] === "string"
        ? req.cookies[SESSION_COOKIE].trim()
        : "";

    if (!sessionHandle) {
      return res.json({ authenticated: false });
    }

    const forceRefresh =
      req.query.force === "1" || req.query.force === "true";

    const resolved = await resolveSession(sessionHandle, forceRefresh).catch(() => null);
    if (!resolved) return res.status(503).json({ error: "Session service unavailable. Retry shortly." });
    if (!resolved.authenticated) {
      res.clearCookie(SESSION_COOKIE, {
        ...BASE_COOKIE_OPTIONS,
        path: "/",
      });
      return res.json({ authenticated: false });
    }

    return res.json({
      authenticated: true,
      accessToken: resolved.accessToken,
      expiresAt: resolved.expiresAt,
      user: resolved.user,
    });
  };

  app.get("/api/auth/session", handleSessionOrToken);
  app.get("/api/auth/token", handleSessionOrToken);

  /**
   * Revokes the server-side refresh session and upstream WorkOS session,
   * then clears the HttpOnly session cookie. Enforces exact Origin validation.
   */
  app.post("/api/auth/logout", async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!isAllowedRequestOrigin(req.headers.origin)) {
      return res.status(403).json({ error: "Forbidden request origin." });
    }

    const sessionHandle =
      typeof req.cookies?.[SESSION_COOKIE] === "string"
        ? req.cookies[SESSION_COOKIE].trim()
        : "";

    res.clearCookie(SESSION_COOKIE, {
      ...BASE_COOKIE_OPTIONS,
      path: "/",
    });

    if (sessionHandle) {
      evictCachedJwtSession(sessionHandle);
      try {
        await convexClient.action(api.auth.revokeAuthSession, {
          sessionHandle,
        });
      } catch {
        // Best-effort upstream revocation
      }
    }

    return res.json({ ok: true });
  });

  return app;
}

async function startServer() {
  const app = createAuthApp();
  const isProd = process.env.NODE_ENV === "production" || process.argv.includes("--production");

  if (!isProd) {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      configLoader: "runner",
      server: { middlewareMode: true },
      appType: "spa",
      configFile: path.resolve(process.cwd(), "vite.config.ts"),
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), "dist");
    app.use(express.static(distDir));
    app.get(/^\/(?!api\/|auth\/).*/, (_req, res) => {
      res.sendFile(path.join(distDir, "index.html"));
    });
  }

  const port = Number(process.env.PORT || 3000);
  const host = process.env.HOST || (isProd ? "0.0.0.0" : new URL(getAppUrl()).hostname);
  app.listen(port, host, () => {
    console.log(`RFE Foam Pro server running at ${getAppUrl()}`);
  });
}

// Only start listening when executed directly as the server entry point
const isMainModule =
  typeof process !== "undefined" &&
  process.argv[1] &&
  path.resolve(process.argv[1]) === path.resolve(process.cwd(), "server.ts");

if (isMainModule || process.env.RFE_START_SERVER === "1") {
  startServer().catch((err) => {
    console.error("Failed to start RFE Foam Pro server:", err);
    process.exit(1);
  });
}
