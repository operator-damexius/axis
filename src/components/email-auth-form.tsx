"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { isAuthError } from "@neon/auth/next";
import { GoogleSignInButton } from "@/components/auth-buttons";
import { authClient } from "@/lib/auth-client";

type AuthMode = "sign-in" | "sign-up";

export function EmailAuthForm({ mode }: { mode: AuthMode }) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");
  const [notice, setNotice] = useState("");
  const isSignUp = mode === "sign-up";

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;

    setPending(true);
    setErrorMessage("");
    setNotice("");

    const formData = new FormData(event.currentTarget);
    const email = String(formData.get("email") ?? "").trim().toLowerCase();
    const password = String(formData.get("password") ?? "");

    try {
      if (isSignUp) {
        await authClient.signUp.email({
          name: String(formData.get("name") ?? "").trim(),
          email,
          password,
        });
      } else {
        await authClient.signIn.email({ email, password });
      }

      const { data: session, error } = await authClient.getSession();
      if (error) throw error;
      if (session?.user) {
        router.replace("/portal");
        router.refresh();
        return;
      }

      if (isSignUp) {
        setNotice("Account created. Check your email if verification is required, then sign in.");
      } else {
        throw new Error("Sign-in completed, but the session could not be confirmed. Try again.");
      }
    } catch (error) {
      if (isAuthError(error) && error.code === "invalid_credentials") {
        setErrorMessage("That email and password don’t match.");
      } else if (error instanceof Error) {
        setErrorMessage(error.message);
      } else {
        setErrorMessage(
          isSignUp
            ? "Your account could not be created. Check your details and try again."
            : "You could not be signed in. Check your details and try again.",
        );
      }
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="auth-form-content">
      <div className="auth-form-heading">
        <h1>{isSignUp ? "Create your account" : "Welcome back"}</h1>
        <p>
          {isSignUp
            ? "Set up your Axis account to join the conversation."
            : "Sign in to pick up where your team left off."}
        </p>
      </div>

      <GoogleSignInButton className="button button-google auth-google-button" />

      <div className="auth-divider"><span>or use email</span></div>

      <form className="auth-form" onSubmit={submit}>
        {isSignUp ? (
          <label htmlFor="auth-name">
            Full name
            <input
              autoComplete="name"
              id="auth-name"
              maxLength={120}
              minLength={2}
              name="name"
              required
            />
          </label>
        ) : null}
        <label htmlFor="auth-email">
          Email address
          <input
            autoComplete="email"
            id="auth-email"
            name="email"
            required
            type="email"
          />
        </label>
        <label htmlFor="auth-password">
          Password
          <input
            autoComplete={isSignUp ? "new-password" : "current-password"}
            id="auth-password"
            minLength={isSignUp ? 8 : undefined}
            name="password"
            required
            type="password"
          />
          {isSignUp ? <small>Use at least 8 characters.</small> : null}
        </label>

        {errorMessage ? (
          <p className="auth-feedback auth-feedback-error" role="alert">
            {errorMessage}
          </p>
        ) : null}
        {notice ? (
          <p className="auth-feedback auth-feedback-notice" role="status">
            {notice}
          </p>
        ) : null}

        <button className="button button-primary auth-submit" disabled={pending}>
          {pending
            ? isSignUp
              ? "Creating account…"
              : "Signing in…"
            : isSignUp
              ? "Create account"
              : "Sign in"}
        </button>
      </form>

      <p className="auth-switch">
        {isSignUp ? "Already have an account?" : "New to Axis?"}{" "}
        <Link href={isSignUp ? "/auth/sign-in" : "/auth/sign-up"}>
          {isSignUp ? "Sign in" : "Create an account"}
        </Link>
      </p>
    </div>
  );
}
