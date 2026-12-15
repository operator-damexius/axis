import "server-only";

import { auth } from "googleapis/build/src/apis/calendar";

export const calendarScope = "https://www.googleapis.com/auth/calendar.events.owned";
export const calendarCookie = "axis-calendar-oauth";

export function calendarOAuthConfig() {
  const clientId = process.env.GOOGLE_CLIENT_ID;
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET;
  const redirectUri = process.env.GOOGLE_CALENDAR_REDIRECT_URI;
  if (!clientId || !clientSecret || !redirectUri) {
    throw new Error("Google Calendar OAuth is not configured.");
  }
  const url = new URL(redirectUri);
  if (
    (url.protocol !== "https:" &&
      !(url.protocol === "http:" && url.hostname === "localhost")) ||
    url.pathname !== "/api/calendar/callback" ||
    url.search ||
    url.hash ||
    url.username ||
    url.password
  ) {
    throw new Error("GOOGLE_CALENDAR_REDIRECT_URI is invalid.");
  }
  return { url, client: new auth.OAuth2(clientId, clientSecret, url.href) };
}
