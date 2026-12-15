import { eq } from "drizzle-orm";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { db } from "@/db";
import { oauthAccounts, users } from "@/db/schema";
import { calendarCookie, calendarOAuthConfig } from "@/lib/calendar-oauth";
import { calendarAuthorizationProblem, resolveCalendarGrantedScopes } from "@/lib/calendar-oauth-result";
import { verifyCalendarOAuthState } from "@/lib/calendar-oauth-state";
import { encryptRefreshToken, getCalendarEncryptionKeyBytes } from "@/lib/refresh-token-crypto";
import { getCurrentActor } from "@/lib/session";

export async function GET(request: Request) {
  const requestUrl = new URL(request.url);
  const cookieStore = await cookies();
  const cookie = cookieStore.get(calendarCookie)?.value;
  cookieStore.delete(calendarCookie);
  const respond = (result: string) => {
    const response = NextResponse.redirect(new URL(`/portal?calendar=${result}`, request.url), 303);
    response.headers.set("Cache-Control", "no-store");
    response.headers.set("Referrer-Policy", "no-referrer");
    return response;
  };

  try {
    const { url, clientId, client } = calendarOAuthConfig();
    if (requestUrl.origin !== url.origin) return new Response("Invalid request origin.", { status: 403 });
    const actor = await getCurrentActor();
    const state = requestUrl.searchParams.get("state");
    if (!actor || !cookie || !state) return respond("invalid");
    const verifier = await verifyCalendarOAuthState(cookie, state, actor.id, getCalendarEncryptionKeyBytes());
    if (requestUrl.searchParams.get("error")) return respond("cancelled");
    const code = requestUrl.searchParams.get("code");
    if (!code || actor.calendarConnected) return respond("invalid");

    const { tokens } = await client.getToken({ code, codeVerifier: verifier });
    const scopes = await resolveCalendarGrantedScopes(tokens, clientId, (accessToken) =>
      client.getTokenInfo(accessToken),
    );
    const problem = calendarAuthorizationProblem({ ...tokens, scope: scopes });
    if (problem) {
      console.error("Axis Calendar authorization incomplete", problem);
      return respond(problem);
    }
    if (!tokens.refresh_token || !scopes) throw new Error("Missing Calendar authorization data.");
    const encryptedRefreshToken = await encryptRefreshToken(tokens.refresh_token);
    await db.batch([
      db.insert(oauthAccounts).values({
        id: crypto.randomUUID(),
        userId: actor.id,
        accountId: actor.id,
        provider: "google-calendar",
        encryptedRefreshToken,
        scopes,
      }).onConflictDoUpdate({
        target: [oauthAccounts.provider, oauthAccounts.accountId],
        set: { encryptedRefreshToken, scopes, updatedAt: new Date() },
      }),
      db.update(users).set({ calendarConnected: true, updatedAt: new Date() }).where(eq(users.id, actor.id)),
    ]);
    return respond("connected");
  } catch (error) {
    console.error("Axis Calendar authorization failed", error instanceof Error ? error.name : "UnknownError");
    return respond("failed");
  }
}
