"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { Plus } from "lucide-react";

import { AccountMenu } from "@/components/layout/AccountMenu";
import { NotificationBell } from "@/components/layout/NotificationBell";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/lib/auth";
import { cn } from "@/lib/utils";

const NAV_LINKS = [
  { href: "/explore", label: "Explore" },
  { href: "/heatmap", label: "Heatmap" },
  { href: "/challenges", label: "Challenges" },
  { href: "/pricing", label: "Premium" },
];

export function Navbar() {
  const { user, loading } = useAuth();
  const router = useRouter();
  const pathname = usePathname();

  return (
    <header data-global-chrome className="sticky top-0 z-30 border-b bg-background/95 backdrop-blur">
      <div className="container flex h-14 items-center justify-between gap-2">
        <Link href="/" className="flex items-center gap-2 font-bold text-foreground">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/icon.png" alt="" width={28} height={28} className="h-7 w-7 rounded-lg" />
          Rumio
        </Link>

        {/* Desktop: inline primary links. */}
        <nav className="hidden items-center gap-1 md:flex">
          {NAV_LINKS.map((l) => (
            <Link
              key={l.href}
              href={l.href}
              className={cn(
                "px-3 py-2 text-sm font-medium hover:text-primary",
                pathname.startsWith(l.href) ? "text-primary" : "text-foreground",
              )}
            >
              {l.label}
            </Link>
          ))}
          {!loading && user?.can_moderate && (
            <Link
              href="/moderation"
              className={cn(
                "px-3 py-2 text-sm font-medium hover:text-primary",
                pathname.startsWith("/moderation") ? "text-primary" : "text-foreground",
              )}
            >
              Moderation
            </Link>
          )}
        </nav>

        {/* Actions. On mobile the primary links live in the bottom nav, so the
            top bar stays uncluttered: just notifications + account. */}
        <div className="flex items-center gap-1 sm:gap-2">
          {!loading && user && (
            <Button
              size="sm"
              className="hidden md:inline-flex"
              onClick={() => router.push("/routes/new")}
            >
              <Plus className="h-4 w-4" /> Upload
            </Button>
          )}
          {!loading && user && <NotificationBell />}
          <AccountMenu />
        </div>
      </div>
    </header>
  );
}
