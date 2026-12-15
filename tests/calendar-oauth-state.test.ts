import assert from "node:assert/strict";
import test from "node:test";
import { EncryptJWT } from "jose";
import {
  createCalendarOAuthState,
  verifyCalendarOAuthState,
} from "../src/lib/calendar-oauth-state.ts";
import {
  calendarAuthorizationProblem,
  calendarScope,
  resolveCalendarGrantedScopes,
} from "../src/lib/calendar-oauth-result.ts";

test("Calendar authorization identifies missing permission or refresh token", () => {
  assert.equal(calendarAuthorizationProblem({ scope: calendarScope, refresh_token: "token" }), null);
  assert.equal(calendarAuthorizationProblem({ scope: calendarScope }), "missing_refresh_token");
  assert.equal(calendarAuthorizationProblem({ scope: "other", refresh_token: "token" }), "denied");
  assert.equal(calendarAuthorizationProblem({}), "denied");
});

test("Calendar authorization verifies missing token scopes with Google", async () => {
  const getTokenInfo = async () => ({ aud: "client", scopes: [calendarScope] });
  assert.equal(await resolveCalendarGrantedScopes({ access_token: "token" }, "client", getTokenInfo), calendarScope);
  assert.equal(await resolveCalendarGrantedScopes({ scope: calendarScope }, "client", async () => {
    throw new Error("Unexpected token lookup");
  }), calendarScope);
  assert.equal(await resolveCalendarGrantedScopes({}, "client", getTokenInfo), "");
  assert.equal(await resolveCalendarGrantedScopes({ access_token: "token" }, "client", async () => ({
    aud: "client",
    scopes: ["other"],
  })), "other");
  await assert.rejects(resolveCalendarGrantedScopes({ access_token: "token" }, "other-client", getTokenInfo));
  await assert.rejects(resolveCalendarGrantedScopes({ access_token: "token" }, "client", async () => {
    throw new Error("Google token verification failed");
  }));
});

test("Calendar authorization state binds the PKCE verifier to the initiating user", async () => {
  const key = crypto.getRandomValues(new Uint8Array(32));
  const { state, challenge, cookie } = await createCalendarOAuthState("member", key);
  const verifier = await verifyCalendarOAuthState(cookie, state, "member", key);
  const digest = Buffer.from(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier)));
  assert.equal(digest.toString("base64url"), challenge);
  await assert.rejects(verifyCalendarOAuthState(cookie, state, "other-member", key));
  await assert.rejects(verifyCalendarOAuthState(cookie, "wrong-state", "member", key));
  await assert.rejects(
    verifyCalendarOAuthState(cookie, state, "member", crypto.getRandomValues(new Uint8Array(32))),
  );
});

test("expired Calendar authorization state is rejected", async () => {
  const key = crypto.getRandomValues(new Uint8Array(32));
  const cookie = await new EncryptJWT({ state: "state", verifier: "verifier" })
    .setProtectedHeader({ alg: "dir", enc: "A256GCM" })
    .setSubject("member")
    .setExpirationTime("1 second ago")
    .encrypt(key);
  await assert.rejects(verifyCalendarOAuthState(cookie, "state", "member", key));
});
