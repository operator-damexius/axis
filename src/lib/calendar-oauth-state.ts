import { EncryptJWT, jwtDecrypt } from "jose";

function randomString() {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  return btoa(String.fromCharCode(...bytes))
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replaceAll("=", "");
}

export async function createCalendarOAuthState(userId: string, key: Uint8Array) {
  const state = randomString();
  const verifier = randomString();
  const digest = new Uint8Array(
    await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier)),
  );
  const challenge = btoa(String.fromCharCode(...digest))
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replaceAll("=", "");
  const cookie = await new EncryptJWT({ state, verifier })
    .setProtectedHeader({ alg: "dir", enc: "A256GCM" })
    .setSubject(userId)
    .setIssuedAt()
    .setExpirationTime("10m")
    .encrypt(key);
  return { state, challenge, cookie };
}

export async function verifyCalendarOAuthState(
  cookie: string,
  state: string,
  userId: string,
  key: Uint8Array,
) {
  const { payload } = await jwtDecrypt(cookie, key, {
    keyManagementAlgorithms: ["dir"],
    contentEncryptionAlgorithms: ["A256GCM"],
  });
  if (
    payload.sub !== userId ||
    typeof payload.state !== "string" ||
    payload.state !== state ||
    typeof payload.verifier !== "string"
  ) {
    throw new Error("Invalid Calendar authorization state.");
  }
  return payload.verifier;
}
