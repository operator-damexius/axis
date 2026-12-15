export type ProfileIdentity = {
  id: string;
  email: string;
  emailVerified: boolean;
};

export async function resolveProfile<T>(
  identity: ProfileIdentity,
  initialOwnerEmail: string | undefined,
  store: {
    findById: (id: string) => Promise<T | undefined>;
    create: (role: "owner" | "member") => Promise<T | undefined>;
  },
): Promise<T> {
  const existing = await store.findById(identity.id);
  if (existing) return existing;

  const email = identity.email.trim().toLowerCase();
  const ownerEmail = initialOwnerEmail?.trim().toLowerCase();
  const isInitialOwner = Boolean(ownerEmail) && ownerEmail === email;
  if (isInitialOwner && !identity.emailVerified) {
    throw new Error("Verify your email address before creating the owner profile.");
  }

  const created = await store.create(isInitialOwner ? "owner" : "member");
  if (created) return created;

  const concurrentProfile = await store.findById(identity.id);
  if (concurrentProfile) return concurrentProfile;

  throw new Error(
    "Axis could not create a profile for this account. Contact an administrator.",
  );
}
