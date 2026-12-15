import { redirect } from "next/navigation";
import { Suspense } from "react";
import type { ReactNode } from "react";
import { PortalFrame } from "@/components/portal-frame";
import { getCurrentActor } from "@/lib/session";

async function AuthenticatedPortal({ children }: { children: ReactNode }) {
  const actor = await getCurrentActor();
  if (!actor) redirect("/auth/sign-in");

  return <PortalFrame actor={actor}>{children}</PortalFrame>;
}

export default function PortalLayout({ children }: { children: ReactNode }) {
  return (
    <Suspense fallback={
      <div className="portal-loading" role="status">
        <div className="portal-loading-content">
          <span className="brand-name portal-loading-brand" aria-hidden="true">axis<span>/</span>pivot</span>
          <span className="portal-loading-indicator" aria-hidden="true" />
          <p>Opening your member space…</p>
        </div>
      </div>
    }>
      <AuthenticatedPortal>{children}</AuthenticatedPortal>
    </Suspense>
  );
}
