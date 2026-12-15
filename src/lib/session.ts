import "server-only";

import { eq } from "drizzle-orm";
import { db } from "@/db";
import { users, type Role } from "@/db/schema";
import { auth } from "@/lib/auth/server";
import { resolveProfile } from "@/lib/profile-identity";

export type Actor = {
  id: string;
  name: string;
  email: string;
  username: string | null;
  bio: string | null;
  avatarUrl: string | null;
  role: Role;
  calendarConnected: boolean;
};

export async function getCurrentActor(): Promise<Actor | null> {
  const { data: session, error } = await auth.getSession();
  if (error) {
    console.error("Axis Managed Auth session lookup failed", error.message);
    throw error;
  }
  if (!session?.user) return null;

  const email = session.user.email.trim().toLowerCase();
  const columns = {
    id: users.id,
    name: users.name,
    email: users.email,
    username: users.username,
    bio: users.bio,
    avatarUrl: users.avatarUrl,
    role: users.role,
    calendarConnected: users.calendarConnected,
  };
  return resolveProfile(
    { id: session.user.id, email, emailVerified: session.user.emailVerified },
    process.env.INITIAL_OWNER_EMAIL,
    {
      async findById(id) {
        const [profile] = await db.select(columns).from(users).where(eq(users.id, id)).limit(1);
        return profile;
      },
      async create(role) {
        const [profile] = await db
          .insert(users)
          .values({
            id: session.user.id,
            name: session.user.name,
            email,
            emailVerified: session.user.emailVerified,
            avatarUrl: session.user.image ?? null,
            role,
          })
          .onConflictDoNothing()
          .returning(columns);
        return profile;
      },
    },
  );
}

export async function requireActor() {
  const actor = await getCurrentActor();
  if (!actor) throw new Error("Sign in is required for this action.");
  return actor;
}

export async function requireRole(...roles: Role[]) {
  const actor = await requireActor();
  if (!roles.includes(actor.role)) {
    throw new Error("Your current account role does not allow this action.");
  }
  return actor;
}
