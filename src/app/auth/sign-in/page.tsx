import type { Metadata } from "next";
import { EmailAuthForm } from "@/components/email-auth-form";

export const metadata: Metadata = {
  title: "Sign in",
};

export default function SignInPage() {
  return <EmailAuthForm mode="sign-in" />;
}
