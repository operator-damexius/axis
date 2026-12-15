import { updateProfile } from "@/app/actions";
import { getCurrentActor } from "@/lib/session";

export default async function ProfilePage() {
  const actor = await getCurrentActor();
  if (!actor) return null;

  return (
    <div className="portal-content narrow-content">
      <div className="page-heading">
        <div>
          <h1>Your profile</h1>
          <p className="page-subtitle">Manage the details other members see.</p>
        </div>
      </div>
      <section className="profile-panel">
        <div className="profile-identity">
          <span className="avatar avatar-large">
            {actor.name.split(/\s+/).map((part) => part[0]).join("").slice(0, 2).toUpperCase()}
          </span>
          <div>
            <h2>{actor.name}</h2>
            <p>{actor.email}</p>
            <span className={`role-chip role-${actor.role}`}>{actor.role}</span>
          </div>
        </div>
        <form action={updateProfile} className="form-stack profile-form">
          <label>
            Username
            <input
              name="username"
              defaultValue={actor.username ?? ""}
              placeholder="Your member handle"
              minLength={3}
              maxLength={24}
              pattern="[A-Za-z0-9_]+"
              aria-describedby="profile-username-hint"
              required
            />
            <small id="profile-username-hint">3–24 letters, numbers, or underscores.</small>
          </label>
          <label>
            Bio (optional)
            <textarea
              name="bio"
              defaultValue={actor.bio ?? ""}
              rows={4}
              maxLength={280}
              placeholder="What are you working on?"
              aria-describedby="profile-bio-hint"
            />
            <small id="profile-bio-hint">Up to 280 characters.</small>
          </label>
          <button className="button button-primary">Save profile</button>
          <p className="field-note">Access level and Calendar connection are managed by the system, not your profile.</p>
        </form>
      </section>
    </div>
  );
}
