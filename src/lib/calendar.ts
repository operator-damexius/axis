import "server-only";

import { auth, calendar } from "googleapis/build/src/apis/calendar";
import { and, desc, eq, inArray, sql } from "drizzle-orm";
import { db } from "@/db";
import { oauthAccounts } from "@/db/schema";
import { decryptRefreshToken } from "@/lib/refresh-token-crypto";

type CalendarAssignment = {
  id: string;
  assignedTo: string;
  title: string;
  description: string;
  startTime: Date;
  endTime: Date;
  googleEventId: string | null;
};

async function getCalendarClient(userId: string) {
  const [account] = await db
    .select({ refreshToken: oauthAccounts.encryptedRefreshToken })
    .from(oauthAccounts)
    .where(
      and(
        eq(oauthAccounts.userId, userId),
        inArray(oauthAccounts.provider, ["google-calendar", "google"]),
      ),
    )
    .orderBy(desc(sql`${oauthAccounts.provider} = 'google-calendar'`))
    .limit(1);

  if (!account?.refreshToken) return null;

  const clientId = process.env.GOOGLE_CLIENT_ID;
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET;
  if (!clientId || !clientSecret) {
    throw new Error("Google OAuth credentials are required for Calendar sync.");
  }

  const authClient = new auth.OAuth2(clientId, clientSecret);
  authClient.setCredentials({
    refresh_token: await decryptRefreshToken(account.refreshToken),
  });

  return calendar({ version: "v3", auth: authClient });
}

export async function upsertCalendarAssignment(
  assignment: CalendarAssignment,
) {
  const calendar = await getCalendarClient(assignment.assignedTo);
  if (!calendar) return { connected: false, eventId: null };

  const event = {
    summary: assignment.title,
    description: assignment.description,
    start: { dateTime: assignment.startTime.toISOString() },
    end: { dateTime: assignment.endTime.toISOString() },
  };

  if (assignment.googleEventId) {
    await calendar.events.update({
      calendarId: "primary",
      eventId: assignment.googleEventId,
      requestBody: event,
    });
    return { connected: true, eventId: assignment.googleEventId };
  }

  const response = await calendar.events.insert({
    calendarId: "primary",
    requestBody: event,
  });
  if (!response.data.id) {
    throw new Error("Google Calendar did not return an event ID.");
  }

  return { connected: true, eventId: response.data.id };
}

export async function deleteCalendarAssignment(
  userId: string,
  eventId: string | null,
) {
  if (!eventId) return { connected: false };
  const calendar = await getCalendarClient(userId);
  if (!calendar) return { connected: false };

  await calendar.events.delete({ calendarId: "primary", eventId });
  return { connected: true };
}
