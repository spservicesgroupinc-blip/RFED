import assert from "node:assert/strict";
import test from "node:test";

// Set a deterministic client ID before the config module is evaluated
process.env.WORKOS_CLIENT_ID = "test_client_123";

// Clear any cached module so the env var is picked up on import
const config = (await import("../auth.config")).default;

test("auth.config exposes a single customJwt provider with the correct WorkOS AuthKit issuer", () => {
  assert.ok(config.providers);
  assert.equal(config.providers.length, 1);

  const provider = config.providers[0];
  assert.equal(provider.type, "customJwt");
  assert.equal(provider.algorithm, "RS256");
  assert.equal(
    provider.issuer,
    "https://api.workos.com/user_management/test_client_123",
    "WorkOS AuthKit JWTs are issued by /user_management/{clientId}"
  );
  assert.equal(
    provider.jwks,
    "https://api.workos.com/sso/jwks/test_client_123"
  );
});

test("auth.config does not include the stale/incorrect https://api.workos.com/ issuer", () => {
  const wrongIssuer = config.providers.some(
    (p: { issuer: string }) => p.issuer === "https://api.workos.com/"
  );
  assert.equal(wrongIssuer, false);
});
