export const calendarScope = "https://www.googleapis.com/auth/calendar.events.owned";

export function calendarAuthorizationProblem(tokens: {
  refresh_token?: string | null;
  scope?: string | null;
}) {
  if (!tokens.scope?.split(" ").includes(calendarScope)) return "denied";
  if (!tokens.refresh_token) return "missing_refresh_token";
  return null;
}
