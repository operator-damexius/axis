export function parseBearerToken(value: string | null): string | null {
  if (!value) return null;

  const match = /^Bearer\s+([^\s]+)$/i.exec(value.trim());
  return match?.[1] ?? null;
}

export function parseAllowedOrigins(value: string | undefined) {
  return new Set(
    (value ?? "http://localhost:3000")
      .split(",")
      .map((origin) => origin.trim())
      .filter(Boolean),
  );
}

export function isAllowedOrigin(
  origin: string | null,
  allowedOrigins: ReadonlySet<string>,
) {
  return origin === null || allowedOrigins.has(origin);
}
