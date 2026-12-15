"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { Role } from "@/db/schema";

const navigation = [
  { href: "/portal", label: "Forum", detail: "Conversations" },
  { href: "/portal/schedule", label: "My schedule", detail: "Assignments" },
  { href: "/portal/perks", label: "Perks vault", detail: "Member benefits" },
  { href: "/portal/profile", label: "Profile", detail: "Your details" },
];

export function PortalNavigation({ role, chatEnabled }: { role: Role; chatEnabled: boolean }) {
  const pathname = usePathname();
  const memberNavigation = chatEnabled
    ? [navigation[0], { href: "/portal/messages", label: "Messages", detail: "Private chats" }, ...navigation.slice(1)]
    : navigation;
  const items =
    role === "member"
      ? memberNavigation
      : [
          ...memberNavigation,
          {
            href: "/portal/admin",
            label: "Command center",
            detail: "Admin access",
            className: "nav-item-command",
          },
        ];

  return (
    <nav aria-label="Member navigation">
      {items.map((item) => {
        const current =
          pathname === item.href ||
          (item.href !== "/portal" && pathname.startsWith(`${item.href}/`));
        return (
          <Link
            aria-current={current ? "page" : undefined}
            className={`nav-item ${"className" in item ? item.className : ""}`}
            href={item.href}
            key={item.href}
          >
            <span>{item.label}</span>
            <small>{item.detail}</small>
          </Link>
        );
      })}
    </nav>
  );
}
