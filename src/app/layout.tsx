import type { Metadata } from "next";
import { Inter, Manrope } from "next/font/google";
import "./globals.css";

const inter = Inter({
  variable: "--font-inter",
  subsets: ["latin"],
  weight: ["400", "500", "600"],
  display: "swap",
});

const manrope = Manrope({
  variable: "--font-manrope",
  subsets: ["latin"],
  weight: ["600", "700"],
  display: "swap",
});

export const metadata: Metadata = {
  title: {
    default: "Axis | Pivot Protocol",
    template: "%s | Axis",
  },
  description:
    "The member space for Pivot Protocol: conversations, schedules, and member benefits in one place.",
  icons: {
    icon: "/axis-logo.png",
    apple: "/axis-logo.png",
  },
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html className={`${inter.variable} ${manrope.variable}`} lang="en">
      <body>{children}</body>
    </html>
  );
}
