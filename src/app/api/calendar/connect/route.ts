import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { calendarCookie, calendarOAuthConfig, calendarScope } from "@/lib/calendar-oauth";
import { createCalendarOAuthState } from "@/lib/calendar-oauth-state";
import { getCalendarEncryptionKeyBytes } from "@/lib/refresh-token-crypto";
import { getCurrentActor } from "@/lib/session";

export async function POST(request: Request) {
  const actor = await getCurrentActor();
  if (!actor) return new Response("Sign in is required.", { status: 401 });

  try {
    const { url, client } = calendarOAuthConfig();
    if (new URL(request.url).origin !== url.origin || request.headers.get("origin") !== url.origin) {
      return new Response("Invalid request origin.", { status: 403 });
    }
    if (actor.calendarConnected) {
      return NextResponse.redirect(new URL("/portal", url), 303);
    }
    const { state, challenge, cookie } = await createCalendarOAuthState(
      actor.id,
      getCalendarEncryptionKeyBytes(),
    );
    (await cookies()).set(calendarCookie, cookie, {
      httpOnly: true,
      secure: url.protocol === "https:",
      sameSite: "lax",
      path: "/",
      maxAge: 600,
    });
    const authorizationUrl = new URL(client.generateAuthUrl({
      access_type: "offline",
      prompt: "consent",
      scope: [calendarScope],
      state,
    }));
    authorizationUrl.searchParams.set("code_challenge_method", "S256");
    authorizationUrl.searchParams.set("code_challenge", challenge);
    return NextResponse.redirect(authorizationUrl, 303);
  } catch (error) {
    console.error("Axis Calendar connection could not start", error instanceof Error ? error.name : "UnknownError");
    return NextResponse.redirect(new URL("/portal?calendar=unavailable", request.url), 303);
  }
}
