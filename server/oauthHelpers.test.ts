import assert from "node:assert/strict";
import crypto from "node:crypto";
import test from "node:test";
import {
  consumeOAuthStateAndVerifier,
  createOAuthStateWithPkce,
  evictCachedJwtSession,
  getCachedJwtSession,
  getRedirectUri,
  isAllowedRequestOrigin,
  normalizeBaseUrl,
  OAUTH_STATE_TTL_MS,
  renderOAuthCallbackHtml,
  setCachedJwtSession,
} from "./oauthHelpers";

test("normalizeBaseUrl strips trailing slashes and whitespace from Convex URLs", () => {
  assert.equal(
    normalizeBaseUrl("https://flippant-dachshund-246.convex.cloud/", "https://fallback.example"),
    "https://flippant-dachshund-246.convex.cloud"
  );
  assert.equal(
    normalizeBaseUrl("  https://flippant-dachshund-246.convex.cloud///  ", "https://fallback.example"),
    "https://flippant-dachshund-246.convex.cloud"
  );
  assert.equal(
    normalizeBaseUrl(undefined, "https://fallback.example"),
    "https://fallback.example"
  );
});

test("getRedirectUri builds callback URI strictly from APP_URL without trailing slash duplication", () => {
  assert.equal(
    getRedirectUri("/auth/callback", "https://app.example.com/"),
    "https://app.example.com/auth/callback"
  );
  assert.equal(
    getRedirectUri("auth/callback", "https://app.example.com"),
    "https://app.example.com/auth/callback"
  );
});

test("createOAuthStateWithPkce + consumeOAuthStateAndVerifier enforces PKCE S256, cookie binding and expiry", () => {
  const now = 1_700_000_000_000;
  const { state, nonce, codeChallenge } = createOAuthStateWithPkce(now);

  assert.ok(state.length >= 24);
  assert.ok(nonce.length >= 24);
  assert.ok(codeChallenge.length >= 40);

  // A valid cookie from a different login must fail
  const wrongNonceBundle = createOAuthStateWithPkce(now);
  const wrongResult = consumeOAuthStateAndVerifier(
    wrongNonceBundle.state,
    nonce,
    now + 1000
  );
  assert.equal(wrongResult.ok, false);

  // Valid state + nonce succeeds and returns matching PKCE verifier
  const validResult = consumeOAuthStateAndVerifier(state, nonce, now + 1000);
  assert.equal(validResult.ok, true);
  if (validResult.ok) {
    const recomputedChallenge = crypto
      .createHash("sha256")
      .update(validResult.codeVerifier, "ascii")
      .digest("base64url");
    assert.equal(recomputedChallenge, codeChallenge);
  }

  // A callback without its consumed cookie fails
  const replayResult = consumeOAuthStateAndVerifier(state, undefined, now + 2000);
  assert.equal(replayResult.ok, false);

  // Expired state fails
  const expiredBundle = createOAuthStateWithPkce(now);
  const expiredResult = consumeOAuthStateAndVerifier(
    expiredBundle.state,
    expiredBundle.nonce,
    now + OAUTH_STATE_TTL_MS + 1
  );
  assert.equal(expiredResult.ok, false);
});

test("isAllowedRequestOrigin enforces exact APP_URL origin match", () => {
  const appUrl = "https://ais-dev-example.us-east1.run.app";
  assert.equal(isAllowedRequestOrigin(appUrl, appUrl), true);
  assert.equal(isAllowedRequestOrigin(`${appUrl}/some/path`, appUrl), true);
  assert.equal(isAllowedRequestOrigin("https://evil.example.com", appUrl), false);
  assert.equal(isAllowedRequestOrigin("http://ais-dev-example.us-east1.run.app", appUrl), false);
  assert.equal(isAllowedRequestOrigin(undefined, appUrl), false);
});

test("JWT cache respects 60s expiry buffer and eviction", () => {
  const now = 1_700_000_000_000;
  const handle = "session-handle-abc";

  setCachedJwtSession(handle, {
    accessToken: "jwt-123",
    expiresAt: now + 5 * 60 * 1000,
    user: {
      id: "user_1",
      email: "admin@acme.com",
      emailVerified: true,
      displayName: "Admin",
    },
  });

  // Valid well before expiry
  assert.equal(getCachedJwtSession(handle, now + 60_000)?.accessToken, "jwt-123");

  // Evicts automatically within 60s refresh buffer
  assert.equal(getCachedJwtSession(handle, now + 4 * 60 * 1000 + 5_000), null);

  // Explicit eviction works
  setCachedJwtSession(handle, {
    accessToken: "jwt-456",
    expiresAt: now + 5 * 60 * 1000,
    user: {
      id: "user_1",
      email: "admin@acme.com",
      emailVerified: true,
      displayName: "Admin",
    },
  });
  evictCachedJwtSession(handle);
  assert.equal(getCachedJwtSession(handle, now), null);
});

test("renderOAuthCallbackHtml escapes error HTML and never emits wildcard postMessage or tokens", () => {
  const successHtml = renderOAuthCallbackHtml(true);
  assert.ok(successHtml.includes("OAUTH_AUTH_SUCCESS"));
  assert.ok(successHtml.includes("window.location.origin"));
  assert.equal(successHtml.includes("'*'"), false);
  assert.equal(successHtml.includes("accessToken"), false);

  const errorHtml = renderOAuthCallbackHtml(false, '<script>alert("xss")</script>');
  assert.ok(errorHtml.includes("OAUTH_AUTH_ERROR"));
  assert.equal(errorHtml.includes('<script>alert("xss")</script>'), false);
  assert.ok(errorHtml.includes("&lt;script&gt;alert(&quot;xss&quot;)&lt;/script&gt;"));
});
