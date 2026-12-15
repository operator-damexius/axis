import Image from "next/image";
import Link from "next/link";
import type { ReactNode } from "react";
import type { Actor } from "@/lib/session";
import { SignOutButton } from "@/components/auth-buttons";
import { PortalNavigation } from "@/components/portal-navigation";

export function PortalFrame({
  actor,
  children,
}: {
  actor: Actor;
  children: ReactNode;
}) {
  const displayName = actor.username ? `@${actor.username}` : actor.name;
  const initials = actor.name
    .split(/\s+/)
    .map((part) => part[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();

  return (
    <div className="portal-frame">
      <header className="portal-topbar">
        <Link className="brand-lockup" href="/portal" aria-label="Axis member home">
          <span className="brand-symbol">
            <Image src="/axis-logo.png" alt="" width={54} height={54} priority />
          </span>
          <span className="brand-name">axis<span>/</span>pivot</span>
        </Link>
        <div className="topbar-status">Your member space</div>
        <div className="topbar-user">
          <span className="avatar">{initials}</span>
          <span className="topbar-user-name">{displayName}</span>
          <SignOutButton />
        </div>
      </header>

      <div className="portal-columns">
        <aside className="portal-sidebar">
          <p className="sidebar-heading">Member space</p>
          <PortalNavigation role={actor.role} chatEnabled={process.env.CHAT_ENABLED === "true"} />

          <div className="sidebar-bottom">
            <div className="role-stamp">
              <span className="role-stamp-label">Access level</span>
              <span>{actor.role}</span>
            </div>
            <p>Your space to stay connected with Pivot Protocol.</p>
          </div>
        </aside>

        <main className="portal-main">{children}</main>
      </div>
    </div>
  );
}
