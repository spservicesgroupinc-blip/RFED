import crypto from "node:crypto";

export const OAUTH_STATE_TTL_MS = 10 * 60 * 1000; // 10 minutes
export const JWT_REFRESH_BUFFER_MS = 60 * 1000; // Refresh 60s before JWT expiry
export const MAX_CACHED_JWT_SESSIONS = 500;

export interface CachedWorkosUser {
  id: string;
  email: string;
  emailVerified: boolean;
  displayName: string;
}

export interface CachedJwtSession {
  accessToken: string;
  expiresAt: number;
  user: CachedWorkosUser;
}

const g = globalThis as typeof globalThis & {
  __rfeCachedJwtSessions?: Map<string, CachedJwtSession>;
};

export function getJwtCacheMap(): Map<string, CachedJwtSession> {
  if (!g.__rfeCachedJwtSessions) {
    g.__rfeCachedJwtSessions = new Map<string, CachedJwtSession>();
  }
  return g.__rfeCachedJwtSessions;
}

export function sha256Hex(value: string): string {
  return crypto.createHash("sha256").update(value, "utf8").digest("hex");
}

export function normalizeBaseUrl(raw: string | undefined, fallback: string): string {
  const cleaned = (raw || "").trim().replace(/\/+$/, "");
  return cleaned || fallback;
}

export function getAppUrl(envAppUrl?: string): string {
  const deployed = process.env.VERCEL_PROJECT_PRODUCTION_URL || process.env.VERCEL_URL;
  const raw = (envAppUrl ?? process.env.APP_URL ?? (deployed ? "https://" + deployed : "")).trim();
  if (!raw) {
    return `http://localhost:${process.env.PORT || 3000}`;
  }
  const url = new URL(raw);
  const loopback = ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
  if ((url.protocol !== "https:" && !(loopback && url.protocol === "http:")) ||
      url.pathname !== "/" || url.search || url.hash || url.username || url.password) {
    throw new Error("APP_URL must be an HTTPS origin or a local development origin.");
  }
  return url.origin;
}

export function getRedirectUri(
  pathname: string = "/auth/callback",
  envAppUrl?: string
): string {
  const base = getAppUrl(envAppUrl);
  const normalizedPath = pathname.startsWith("/") ? pathname : `/${pathname}`;
  return `${base}${normalizedPath}`;
}

export function createOAuthStateWithPkce(now: number = Date.now()): {
  state: string;
  nonce: string;
  codeChallenge: string;
} {
  // A different function instance can receive the callback. Only the browser's
  // short-lived HttpOnly cookie carries the verifier. Never put it in a URL.
  const codeVerifier = crypto.randomBytes(32).toString("base64url");
  const nonce = `${now + OAUTH_STATE_TTL_MS}.${codeVerifier}`;
  const state = sha256Hex("rfe-oauth:" + nonce);
  const codeChallenge = crypto.createHash("sha256").update(codeVerifier, "ascii").digest("base64url");
  return { state, nonce, codeChallenge };
}

// The handler consumes the cookie on every callback. WorkOS redeems the
// authorization code only once, including across concurrent function instances.
export function consumeOAuthStateAndVerifier(
  state: string | undefined,
  nonce: string | undefined,
  now: number = Date.now()
): { ok: true; codeVerifier: string } | { ok: false; reason: string } {
  const match = /^(\d{13})\.([A-Za-z0-9_-]{43})$/.exec(nonce ?? "");
  if (!match || !state || !/^[a-f0-9]{64}$/.test(state)) {
    return { ok: false, reason: "Missing sign-in verification. Please start again." };
  }
  const expected = Buffer.from(sha256Hex("rfe-oauth:" + nonce), "hex");
  if (!crypto.timingSafeEqual(expected, Buffer.from(state, "hex"))) {
    return { ok: false, reason: "Browser verification failed. Please sign in again." };
  }
  const expiresAt = Number(match[1]);
  if (expiresAt <= now || expiresAt > now + OAUTH_STATE_TTL_MS) {
    return { ok: false, reason: "Sign-in expired. Please start again." };
  }
  return { ok: true, codeVerifier: match[2] };
}

export function setCachedJwtSession(
  sessionHandle: string,
  session: CachedJwtSession
): void {
  const cache = getJwtCacheMap();
  const key = sha256Hex(sessionHandle);

  while (cache.size >= MAX_CACHED_JWT_SESSIONS) {
    const oldestKey = cache.keys().next().value;
    if (!oldestKey) break;
    cache.delete(oldestKey);
  }

  cache.set(key, session);
}

export function getCachedJwtSession(
  sessionHandle: string,
  now: number = Date.now()
): CachedJwtSession | null {
  const cache = getJwtCacheMap();
  const key = sha256Hex(sessionHandle);
  const entry = cache.get(key);
  if (!entry) return null;

  if (now + JWT_REFRESH_BUFFER_MS >= entry.expiresAt) {
    cache.delete(key);
    return null;
  }

  return entry;
}

export function evictCachedJwtSession(sessionHandle: string): void {
  if (!sessionHandle) return;
  getJwtCacheMap().delete(sha256Hex(sessionHandle));
}

export function isAllowedRequestOrigin(
  originHeader: string | undefined,
  envAppUrl?: string
): boolean {
  if (!originHeader || typeof originHeader !== "string") {
    return false;
  }
  try {
    const allowedOrigin = new URL(getAppUrl(envAppUrl)).origin;
    const requestOrigin = new URL(originHeader.trim()).origin;
    return requestOrigin === allowedOrigin;
  } catch {
    return false;
  }
}

export function escapeHtml(input: string): string {
  return input
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/**
 * Renders the WorkOS OAuth callback popup completion page.
 * Posts ONLY a non-sensitive completion signal (`OAUTH_AUTH_SUCCESS` or `OAUTH_AUTH_ERROR`)
 * to `window.opener` using exact `window.location.origin` — never passes tokens in postMessage.
 */
export function renderOAuthCallbackHtml(
  success: boolean,
  errorMessage?: string
): string {
  const safeMessage = success
    ? "Sign-in complete. Returning to RFE Foam Pro…"
    : errorMessage || "Sign-in could not be completed. Please try again.";

  const payloadJson = JSON.stringify(
    success
      ? { type: "OAUTH_AUTH_SUCCESS" }
      : { type: "OAUTH_AUTH_ERROR", error: safeMessage }
  ).replace(/</g, "\\u003c");

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>RFE Foam Pro — Sign In</title>
  <style>
    body {
      margin: 0;
      min-height: 100vh;
      display: flex;
      align-items: center;
      justify-content: center;
      background: #f8fafc;
      color: #0f172a;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
      padding: 24px;
      box-sizing: border-box;
    }
    .card {
      max-width: 380px;
      width: 100%;
      background: #ffffff;
      border: 1px solid #e2e8f0;
      border-radius: 16px;
      padding: 28px 24px;
      text-align: center;
      box-shadow: 0 10px 25px rgba(15, 23, 42, 0.06);
    }
    h1 {
      margin: 0 0 8px;
      font-size: 18px;
      font-weight: 700;
    }
    p {
      margin: 0;
      font-size: 14px;
      color: #475569;
      line-height: 1.5;
    }
    .err {
      color: #b91c1c;
    }
  </style>
</head>
<body>
  <div class="card">
    <h1>${success ? "Signed in to RFE Foam Pro" : "Sign-in unsuccessful"}</h1>
    <p class="${success ? "" : "err"}">${escapeHtml(safeMessage)}</p>
  </div>
  <script>
    (function () {
      var payload = ${payloadJson};
      try {
        if (window.opener && !window.opener.closed) {
          window.opener.postMessage(payload, window.location.origin);
          window.close();
          return;
        }
      } catch (e) {}
      if (payload.type === "OAUTH_AUTH_SUCCESS") {
        window.location.replace("/");
      }
    })();
  </script>
</body>
</html>`;
}
