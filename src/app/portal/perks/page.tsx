import { eq } from "drizzle-orm";
import { db } from "@/db";
import { perks } from "@/db/schema";
import { getCurrentActor } from "@/lib/session";

const roleRank = { member: 0, admin: 1, owner: 2 } as const;

export default async function PerksPage() {
  const actor = await getCurrentActor();
  if (!actor) return null;
  const allPerks = await db.select().from(perks).where(eq(perks.isActive, true));
  const available = allPerks.filter(
    (perk) => roleRank[actor.role] >= roleRank[perk.minRole],
  );

  return (
    <div className="portal-content narrow-content">
      <div className="page-heading">
        <div>
          <p className="eyebrow">Your access, kept in one place</p>
          <h1>Perks vault</h1>
          <p className="page-subtitle">Member benefits available to your current access level.</p>
        </div>
        <span className="vault-count">{available.length.toString().padStart(2, "0")} available</span>
      </div>
      {available.length ? (
        <div className="perk-grid">
          {available.map((perk) => (
            <article className="perk-card" key={perk.id}>
              <div className="perk-card-top">
                <span className="perk-mark">+</span>
                <span className="access-chip">{perk.minRole} access</span>
              </div>
              <h2>{perk.title}</h2>
              <p>{perk.description}</p>
              <div className="redeem-block">
                <span>Access detail</span>
                {/^https?:\/\//i.test(perk.redeemCodeOrUrl) ? (
                  <a
                    className="redeem-link"
                    href={perk.redeemCodeOrUrl}
                    target="_blank"
                    rel="noreferrer"
                  >
                    Open partner offer <span aria-hidden="true">↗</span>
                  </a>
                ) : (
                  <code>{perk.redeemCodeOrUrl}</code>
                )}
              </div>
            </article>
          ))}
        </div>
      ) : (
        <div className="empty-state">
          <span className="empty-glyph">+</span>
          <h2>Your vault is ready.</h2>
          <p>Benefits available to your role will appear here when the team adds them.</p>
        </div>
      )}
    </div>
  );
}
