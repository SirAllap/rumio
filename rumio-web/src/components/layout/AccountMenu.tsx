"use client";

import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Bookmark, LogOut, Moon, Settings, Sun, User as UserIcon } from "lucide-react";

import { Button } from "@/components/ui/button";
import { useAuth } from "@/lib/auth";

export function AccountMenu() {
  const { user, logout, loading } = useAuth();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [dark, setDark] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setDark(document.documentElement.classList.contains("dark"));
  }, []);

  useEffect(() => {
    if (!open) return;
    function onClick(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    }
    document.addEventListener("mousedown", onClick);
    return () => document.removeEventListener("mousedown", onClick);
  }, [open]);

  function toggleTheme() {
    const next = !dark;
    setDark(next);
    document.documentElement.classList.toggle("dark", next);
    try {
      localStorage.setItem("rumio-theme", next ? "dark" : "light");
    } catch {
      /* storage unavailable */
    }
  }

  if (loading) return null;

  if (!user) {
    return (
      <div className="flex items-center gap-1">
        <Button size="icon" variant="ghost" onClick={toggleTheme} aria-label="Toggle dark mode">
          {dark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
        </Button>
        <Link href="/login">
          <Button size="sm" variant="ghost">
            Log in
          </Button>
        </Link>
        <Link href="/register">
          <Button size="sm">Sign up</Button>
        </Link>
      </div>
    );
  }

  return (
    <div className="relative" ref={ref}>
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-label="Account menu"
        aria-haspopup="menu"
        aria-expanded={open}
        className="relative flex h-9 w-9 items-center justify-center overflow-hidden rounded-full border bg-primary/10 text-sm font-bold text-primary hover:bg-primary/20"
      >
        {user.avatar ? (
          <Image
            src={user.avatar}
            alt={user.username}
            fill
            sizes="36px"
            className="object-cover"
          />
        ) : (
          user.username.charAt(0).toUpperCase()
        )}
      </button>

      {open && (
        <div
          role="menu"
          className="absolute right-0 mt-2 w-56 overflow-hidden rounded-md border bg-background py-1 shadow-lg"
        >
          <div className="border-b px-3 py-2">
            <p className="truncate text-sm font-semibold">{user.name || user.username}</p>
            <p className="truncate text-xs text-muted-foreground">@{user.username}</p>
          </div>
          <MenuLink href={`/profile/${user.username}`} onClick={() => setOpen(false)}>
            <UserIcon className="h-4 w-4" /> Profile
          </MenuLink>
          <MenuLink href="/saved" onClick={() => setOpen(false)}>
            <Bookmark className="h-4 w-4" /> Saved
          </MenuLink>
          <MenuLink href="/settings" onClick={() => setOpen(false)}>
            <Settings className="h-4 w-4" /> Settings
          </MenuLink>
          <button
            type="button"
            role="menuitem"
            onClick={toggleTheme}
            className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm hover:bg-accent"
          >
            {dark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            {dark ? "Light mode" : "Dark mode"}
          </button>
          <div className="my-1 border-t" />
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              setOpen(false);
              logout();
              router.push("/");
            }}
            className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm text-destructive hover:bg-accent"
          >
            <LogOut className="h-4 w-4" /> Log out
          </button>
        </div>
      )}
    </div>
  );
}

function MenuLink({
  href,
  onClick,
  children,
}: {
  href: string;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <Link
      href={href}
      role="menuitem"
      onClick={onClick}
      className="flex items-center gap-2 px-3 py-2 text-sm hover:bg-accent"
    >
      {children}
    </Link>
  );
}
