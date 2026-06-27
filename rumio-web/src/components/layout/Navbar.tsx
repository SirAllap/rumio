"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { Mountain, Plus } from "lucide-react";

import { NotificationBell } from "@/components/layout/NotificationBell";
import { ThemeToggle } from "@/components/layout/ThemeToggle";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/lib/auth";

export function Navbar() {
  const { user, logout, loading } = useAuth();
  const router = useRouter();

  return (
    <header className="sticky top-0 z-10 border-b bg-background/95 backdrop-blur">
      <div className="container flex h-14 items-center justify-between">
        <Link href="/" className="flex items-center gap-2 font-bold text-primary">
          <Mountain className="h-5 w-5" />
          Rumio
        </Link>

        <nav className="flex items-center gap-1 sm:gap-3">
          <Link href="/explore" className="px-2 text-sm font-medium hover:text-primary">
            Explore
          </Link>
          <Link href="/heatmap" className="hidden px-2 text-sm font-medium hover:text-primary sm:inline">
            Heatmap
          </Link>
          <Link href="/challenges" className="px-2 text-sm font-medium hover:text-primary">
            Challenges
          </Link>

          <ThemeToggle />

          {!loading && user ? (
            <>
              <NotificationBell />
              <Button size="sm" onClick={() => router.push("/routes/new")}>
                <Plus className="h-4 w-4" /> Upload
              </Button>
              <Link href="/saved" className="hidden px-2 text-sm font-medium hover:text-primary sm:inline">
                Saved
              </Link>
              <Link
                href={`/profile/${user.username}`}
                className="px-2 text-sm font-medium hover:text-primary"
              >
                {user.username}
              </Link>
              <Link href="/settings" className="px-2 text-sm font-medium hover:text-primary">
                Settings
              </Link>
              <Button size="sm" variant="ghost" onClick={logout}>
                Log out
              </Button>
            </>
          ) : (
            !loading && (
              <>
                <Link href="/login">
                  <Button size="sm" variant="ghost">
                    Log in
                  </Button>
                </Link>
                <Link href="/register">
                  <Button size="sm">Sign up</Button>
                </Link>
              </>
            )
          )}
        </nav>
      </div>
    </header>
  );
}
