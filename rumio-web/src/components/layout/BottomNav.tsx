"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  Bookmark,
  Compass,
  Flame,
  LogIn,
  Plus,
  Trophy,
  User as UserIcon,
} from "lucide-react";

import { useAuth } from "@/lib/auth";
import { cn } from "@/lib/utils";

type Item = {
  href: string;
  label: string;
  icon: typeof Compass;
  match: (path: string) => boolean;
};

export function BottomNav() {
  const { user, loading } = useAuth();
  const pathname = usePathname();
  const router = useRouter();

  if (loading) return null;

  // Hide on auth screens so the tab bar doesn't fight the form.
  if (pathname === "/login" || pathname === "/register") return null;

  const items: Item[] = user
    ? [
        { href: "/explore", label: "Explore", icon: Compass, match: (p) => p.startsWith("/explore") },
        { href: "/saved", label: "Saved", icon: Bookmark, match: (p) => p.startsWith("/saved") },
        { href: "/challenges", label: "Challenges", icon: Trophy, match: (p) => p.startsWith("/challenges") },
        { href: `/profile/${user.username}`, label: "Profile", icon: UserIcon, match: (p) => p.startsWith("/profile") },
      ]
    : [
        { href: "/explore", label: "Explore", icon: Compass, match: (p) => p.startsWith("/explore") },
        { href: "/heatmap", label: "Heatmap", icon: Flame, match: (p) => p.startsWith("/heatmap") },
        { href: "/challenges", label: "Challenges", icon: Trophy, match: (p) => p.startsWith("/challenges") },
        { href: "/login", label: "Log in", icon: LogIn, match: (p) => p === "/login" },
      ];

  // Split items around a central Upload action for an app-like layout.
  const left = items.slice(0, 2);
  const right = items.slice(2);

  return (
    <nav data-global-chrome
      className="fixed inset-x-0 bottom-0 z-20 border-t bg-background/95 backdrop-blur md:hidden"
      style={{ paddingBottom: "env(safe-area-inset-bottom)" }}
      aria-label="Primary"
    >
      <div className="mx-auto flex h-14 max-w-md items-stretch justify-around">
        {left.map((it) => (
          <NavTab key={it.href} item={it} active={it.match(pathname)} />
        ))}

        <button
          type="button"
          onClick={() => router.push(user ? "/routes/new" : "/login")}
          aria-label="Add a route"
          className="flex flex-1 flex-col items-center justify-center"
        >
          <span className="flex h-11 w-11 -translate-y-3 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-lg">
            <Plus className="h-6 w-6" />
          </span>
        </button>

        {right.map((it) => (
          <NavTab key={it.href} item={it} active={it.match(pathname)} />
        ))}
      </div>
    </nav>
  );
}

function NavTab({ item, active }: { item: Item; active: boolean }) {
  const Icon = item.icon;
  return (
    <Link
      href={item.href}
      className={cn(
        "flex flex-1 flex-col items-center justify-center gap-0.5 text-[10px] font-medium",
        active ? "text-primary" : "text-muted-foreground",
      )}
      aria-current={active ? "page" : undefined}
    >
      <Icon className="h-5 w-5" aria-hidden="true" />
      {item.label}
    </Link>
  );
}
