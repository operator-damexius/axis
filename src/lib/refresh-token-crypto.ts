import "server-only";

const encoder = new TextEncoder();
const decoder = new TextDecoder();

function base64ToBytes(value: string) {
  return Uint8Array.from(atob(value), (character) => character.charCodeAt(0));
}

function bytesToBase64(value: Uint8Array) {
  let binary = "";
  for (const byte of value) binary += String.fromCharCode(byte);
  return btoa(binary);
}

export function getCalendarEncryptionKeyBytes() {
  const encoded = process.env.GOOGLE_TOKEN_ENCRYPTION_KEY;
  if (!encoded) {
    throw new Error("GOOGLE_TOKEN_ENCRYPTION_KEY is required for Calendar sync.");
  }

  const rawKey = base64ToBytes(encoded);
  if (rawKey.byteLength !== 32) {
    throw new Error("GOOGLE_TOKEN_ENCRYPTION_KEY must decode to 32 bytes.");
  }
  return rawKey;
}

async function getEncryptionKey() {
  return crypto.subtle.importKey("raw", getCalendarEncryptionKeyBytes(), "AES-GCM", false, [
    "encrypt",
    "decrypt",
  ]);
}

export async function encryptRefreshToken(value: string) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const encrypted = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv },
    await getEncryptionKey(),
    encoder.encode(value),
  );

  return `v1:${bytesToBase64(iv)}:${bytesToBase64(new Uint8Array(encrypted))}`;
}

export async function decryptRefreshToken(value: string) {
  const [version, encodedIv, encodedCiphertext, extra] = value.split(":");
  if (version !== "v1" || !encodedIv || !encodedCiphertext || extra) {
    throw new Error("Stored Google refresh token has an unsupported format.");
  }

  const decrypted = await crypto.subtle.decrypt(
    { name: "AES-GCM", iv: base64ToBytes(encodedIv) },
    await getEncryptionKey(),
    base64ToBytes(encodedCiphertext),
  );

  return decoder.decode(decrypted);
}
