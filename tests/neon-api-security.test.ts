import assert from "node:assert/strict";
import test from "node:test";
import {
  isAllowedOrigin,
  parseAllowedOrigins,
  parseBearerToken,
} from "../src/neon-api/security.ts";

test("parses only a single bearer token", () => {
  assert.equal(parseBearerToken("Bearer abc.def.ghi"), "abc.def.ghi");
  assert.equal(parseBearerToken("bEaReR token"), "token");
  assert.equal(parseBearerToken("Basic token"), null);
  assert.equal(parseBearerToken("Bearer token extra"), null);
  assert.equal(parseBearerToken(null), null);
});

test("CORS origins must exactly match the configured allowlist", () => {
  const allowedOrigins = parseAllowedOrigins(
    "https://portal.example.com, http://localhost:3000",
  );

  assert.equal(isAllowedOrigin("https://portal.example.com", allowedOrigins), true);
  assert.equal(isAllowedOrigin("https://portal.example.com.attacker.test", allowedOrigins), false);
  assert.equal(isAllowedOrigin(null, allowedOrigins), true);
});
