export const calendarScope = "https://www.googleapis.com/auth/calendar.events.owned";

export async function resolveCalendarGrantedScopes(
  tokens: { access_token?: string | null; scope?: string | null },
  clientId: string,
  getTokenInfo: (accessToken: string) => Promise<{ aud: string; scopes: string[] }>,
) {
  if (tokens.scope?.split(" ").includes(calendarScope) || !tokens.access_token) {
    return tokens.scope ?? "";
  }

  const info = await getTokenInfo(tokens.access_token);
  if (info.aud !== clientId) throw new Error("Google access token audience does not match.");
  return info.scopes.join(" ");
}

export function calendarAuthorizationProblem(tokens: {
  refresh_token?: string | null;
  scope?: string | null;
}) {
  if (!tokens.scope?.split(" ").includes(calendarScope)) return "denied";
  if (!tokens.refresh_token) return "missing_refresh_token";
  return null;
}
