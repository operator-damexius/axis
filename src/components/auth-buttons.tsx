"use client";

import Image from "next/image";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { authClient } from "@/lib/auth-client";

export function GoogleSignInButton({
  className = "button button-google",
}: {
  className?: string;
}) {
  const [message, setMessage] = useState("");
  const [pending, setPending] = useState(false);

  async function signIn() {
    setMessage("");
    setPending(true);
    try {
      await authClient.signIn.social({
        provider: "google",
        callbackURL: "/portal",
      });
    } catch (error) {
      setMessage(
        error instanceof Error
          ? error.message
          : "Google sign-in could not start. Try again.",
      );
      setPending(false);
    }
  }

  return (
    <div className="sign-in-wrap">
      <button className={className} onClick={signIn} disabled={pending}>
        <Image
          alt=""
          aria-hidden="true"
          className="google-mark"
          height={20}
          src="/google-logo.svg"
          unoptimized
          width={20}
        />
        Continue with Google
      </button>
      {message ? <p className="form-message form-message-error" role="status">{message}</p> : null}
    </div>
  );
}

export function SignOutButton() {
  const [message, setMessage] = useState("");
  const [pending, setPending] = useState(false);
  const router = useRouter();

  async function signOut() {
    setMessage("");
    setPending(true);
    try {
      await authClient.signOut();
      router.replace("/");
      router.refresh();
    } catch {
      setMessage("Sign out failed. Refresh the page and try again.");
      setPending(false);
    }
  }

  return (
    <div>
      <button className="text-button" onClick={signOut} disabled={pending}>
        {pending ? "Signing out…" : "Sign out"}
      </button>
      {message ? <span className="sr-only" role="status">{message}</span> : null}
    </div>
  );
}
