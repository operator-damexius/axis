import Image from "next/image";
import Link from "next/link";
import { GoogleSignInButton } from "@/components/auth-buttons";

const pillars = [
  {
    title: "Conversations",
    copy: "Keep decisions, field notes, and questions together where members can find them.",
  },
  {
    title: "Assignments",
    copy: "Assignments stay visible to the people responsible for moving them forward.",
  },
  {
    title: "Member perks",
    copy: "Find partner benefits and access details in a space for members.",
  },
];

export default function Home() {
  return (
    <main className="landing">
      <header className="landing-nav">
        <Link className="brand-lockup" href="/" aria-label="Axis for Pivot Protocol">
          <span className="brand-symbol">
            <Image src="/axis-logo.png" alt="" width={50} height={50} priority />
          </span>
          <span className="brand-name">axis<span>/</span>pivot</span>
        </Link>
        <span className="landing-nav-note">A member space for Pivot Protocol</span>
        <Link className="text-button landing-member-link" href="/auth/sign-in">
          Sign in
        </Link>
      </header>

      <section className="hero">
        <div className="hero-copy">
          <p className="landing-kicker"><span aria-hidden="true" /> Your space for Pivot Protocol</p>
          <h1>Everything we do, together.</h1>
          <p className="hero-description">
            Conversations, assignments, and member perks. All in one place for
            the Pivot Protocol community.
          </p>
          <div className="hero-actions">
            <Link className="button button-primary" href="/auth/sign-up">
              Create an account
            </Link>
            <GoogleSignInButton className="button button-google" />
          </div>
          <p className="hero-action-note">
            For current Pivot Protocol members.{" "}
            <Link href="/auth/sign-in">Sign in instead</Link>
          </p>
        </div>
        <div className="hero-mark-panel">
          <div className="mark-heading">
            <span>Pivot Protocol</span>
            <span>Member space</span>
          </div>
          <Image
            src="/pivot-protocol.png"
            alt="Pivot Protocol angular crest"
            width={760}
            height={760}
            priority
            className="hero-mark"
          />
          <div className="mark-caption">
            <span>Built for the people behind the work.</span>
          </div>
        </div>
      </section>

      <section className="pillar-section" aria-labelledby="pillar-heading">
        <div className="section-intro">
          <p className="landing-section-label">Inside Axis</p>
          <h2 id="pillar-heading">A little more connected.</h2>
          <p className="section-description">
            Stay in the loop and find what you need to move forward.
          </p>
        </div>
        <div className="pillar-list">
          {pillars.map((pillar) => (
            <article className="pillar" key={pillar.title}>
              <h3>{pillar.title}</h3>
              <p>{pillar.copy}</p>
            </article>
          ))}
        </div>
      </section>

      <footer className="landing-footer">
        <span>Axis for Pivot Protocol</span>
        <span>Private by design. Useful by default.</span>
      </footer>
    </main>
  );
}
