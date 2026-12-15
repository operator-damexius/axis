import assert from "node:assert/strict";
import test from "node:test";
import { resolveProfile, type ProfileIdentity } from "../src/lib/profile-identity.ts";

type Profile = { id: string; email: string; role: "owner" | "member" };

function fakeStore(identity: ProfileIdentity, profiles: Profile[]) {
  return {
    async findById(id: string) {
      return profiles.find((profile) => profile.id === id);
    },
    async create(role: Profile["role"]) {
      if (profiles.some((profile) => profile.email === identity.email)) return undefined;
      const profile = { id: identity.id, email: identity.email, role };
      profiles.push(profile);
      return profile;
    },
  };
}

test("a matching email never links a different authenticated identity", async () => {
  const identity = { id: "new-id", email: "member@example.test", emailVerified: true };
  const profiles: Profile[] = [{ id: "old-id", email: identity.email, role: "owner" }];
  await assert.rejects(
    resolveProfile(identity, undefined, fakeStore(identity, profiles)),
    /could not create a profile/,
  );
  assert.equal(profiles.length, 1);
});

test("an existing profile is resolved by ID even if the session email changes", async () => {
  const identity = { id: "existing", email: "changed@example.test", emailVerified: false };
  const profile: Profile = { id: identity.id, email: "previous@example.test", role: "member" };
  assert.equal(await resolveProfile(identity, undefined, fakeStore(identity, [profile])), profile);
});

test("owner bootstrap requires a verified email", async () => {
  const identity = { id: "owner", email: "owner@example.test", emailVerified: false };
  const profiles: Profile[] = [];
  await assert.rejects(
    resolveProfile(identity, " OWNER@example.test ", fakeStore(identity, profiles)),
    /Verify your email/,
  );
  assert.equal(profiles.length, 0);
  const verified = { ...identity, emailVerified: true };
  assert.equal(
    (await resolveProfile(verified, " OWNER@example.test ", fakeStore(verified, profiles))).role,
    "owner",
  );
});

test("concurrent creation only returns the profile with the authenticated ID", async () => {
  const identity = { id: "new-id", email: "member@example.test", emailVerified: true };
  const profile = { id: identity.id, role: "member" as const };
  let lookups = 0;
  const result = await resolveProfile(identity, undefined, {
    async findById(id) {
      assert.equal(id, identity.id);
      return ++lookups === 1 ? undefined : profile;
    },
    async create() {
      return undefined;
    },
  });
  assert.equal(result, profile);
});
