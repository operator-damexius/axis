import Image from "next/image";
import Link from "next/link";
import type { ReactNode } from "react";

export default function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <main className="auth-page">
      <header className="auth-topbar">
        <Link className="brand-lockup" href="/" aria-label="Axis for Pivot Protocol">
          <span className="brand-symbol">
            <Image src="/axis-logo.png" alt="" width={50} height={50} priority />
          </span>
          <span className="brand-name">axis<span>/</span>pivot</span>
        </Link>
        <Link className="text-button auth-back-link" href="/">Back to Axis</Link>
      </header>

      <div className="auth-layout">
        <section className="auth-card" aria-label="Account access">
          {children}
        </section>

        <section className="auth-story" aria-label="About Axis">
          <div className="auth-story-mark">
            <Image
              src="/axis-logo.png"
              alt="Axis logo"
              width={118}
              height={118}
              priority
            />
          </div>
          <div className="auth-story-copy">
            <p className="auth-story-label">Your member space</p>
            <h2>Everything we do, together.</h2>
            <p>
              Conversations, assignments, and member perks for the Pivot
              Protocol community.
            </p>
          </div>
          <div className="auth-story-footer">
            <span>Private member space</span>
            <span>Axis for Pivot Protocol</span>
          </div>
        </section>

      </div>

      <footer className="auth-footer">
        <span>Axis for Pivot Protocol</span>
        <span>Private by design. Useful by default.</span>
      </footer>
    </main>
  );
}
