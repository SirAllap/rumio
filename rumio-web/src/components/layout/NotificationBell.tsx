"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  Bell,
  ChevronRight,
  CloudRain,
  MessageSquare,
  Star,
  Trophy,
  UserPlus,
} from "lucide-react";

import {
  getUnreadCount,
  listNotifications,
  markNotificationsRead,
} from "@/lib/api";
import { useAuth } from "@/lib/auth";
import type { Notification } from "@/lib/types";

const POLL_MS = 60_000;

function timeAgo(iso: string): string {
  const seconds = Math.floor((Date.now() - new Date(iso).getTime()) / 1000);
  if (seconds < 60) return "just now";
  const mins = Math.floor(seconds / 60);
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `${days}d ago`;
  return new Date(iso).toLocaleDateString();
}

function VerbIcon({ verb }: { verb: string }) {
  const cls = "h-4 w-4 shrink-0 text-muted-foreground";
  if (verb.includes("follow")) return <UserPlus className={cls} />;
  if (verb.includes("comment")) return <MessageSquare className={cls} />;
  if (verb.includes("review")) return <Star className={cls} />;
  if (verb.includes("condition")) return <CloudRain className={cls} />;
  if (verb.includes("challenge")) return <Trophy className={cls} />;
  return <Bell className={cls} />;
}

export function NotificationBell() {
  const { user } = useAuth();
  const [count, setCount] = useState(0);
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<Notification[]>([]);
  const [loading, setLoading] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  const refreshCount = useCallback(async () => {
    try {
      const data = await getUnreadCount();
      setCount(data.count);
    } catch {
      /* transient — ignore */
    }
  }, []);

  // Only poll while authenticated; reset the badge when logged out.
  useEffect(() => {
    if (!user) {
      setCount(0);
      setItems([]);
      return;
    }
    refreshCount();
    const id = setInterval(refreshCount, POLL_MS);
    return () => clearInterval(id);
  }, [user, refreshCount]);

  useEffect(() => {
    if (!open) return;
    function onClick(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) {
        setOpen(false);
      }
    }
    document.addEventListener("mousedown", onClick);
    return () => document.removeEventListener("mousedown", onClick);
  }, [open]);

  async function toggle() {
    const next = !open;
    setOpen(next);
    if (!next) return;
    setLoading(true);
    try {
      const data = await listNotifications();
      setItems(data.results);
      // Decide from the freshly fetched items (not the cached badge count,
      // which a 60s poll can change between renders) whether anything is
      // unread, then reconcile the badge with reality (#149).
      const hasUnread = data.results.some((n) => !n.read);
      if (hasUnread) {
        await markNotificationsRead();
      }
      setCount(0);
    } catch {
      /* ignore */
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="relative" ref={ref}>
      <button
        type="button"
        onClick={toggle}
        aria-label="Notifications"
        className="relative flex h-8 w-8 items-center justify-center rounded-md hover:bg-accent"
      >
        <Bell className="h-5 w-5" />
        {count > 0 && (
          <span className="absolute -right-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-primary px-1 text-[10px] font-bold text-primary-foreground">
            {count > 9 ? "9+" : count}
          </span>
        )}
      </button>

      {open && (
        <div className="absolute right-0 mt-2 w-80 max-w-[90vw] overflow-hidden rounded-md border bg-background shadow-lg">
          <div className="border-b px-4 py-2 text-sm font-semibold">
            Notifications
          </div>
          <div className="max-h-96 overflow-y-auto">
            {loading ? (
              <p className="px-4 py-6 text-center text-sm text-muted-foreground">
                Loading…
              </p>
            ) : items.length === 0 ? (
              <p className="px-4 py-6 text-center text-sm text-muted-foreground">
                No notifications yet.
              </p>
            ) : (
              items.map((n) => {
                const content = (
                  <div
                    className={`flex items-start gap-3 px-4 py-3 text-sm ${
                      n.read ? "" : "bg-accent/40"
                    }`}
                  >
                    <VerbIcon verb={n.verb} />
                    <div className="flex-1">
                      <span>
                        <span className="font-semibold">{n.actor}</span>{" "}
                        {n.verb_label}
                        {n.route_title ? (
                          <span className="font-medium"> &ldquo;{n.route_title}&rdquo;</span>
                        ) : null}
                      </span>
                      <div className="mt-0.5 text-xs text-muted-foreground">
                        {timeAgo(n.created_at)}
                      </div>
                    </div>
                    {n.route_id && (
                      <ChevronRight className="h-4 w-4 shrink-0 self-center text-muted-foreground" />
                    )}
                  </div>
                );
                return n.route_id ? (
                  <Link
                    key={n.id}
                    href={`/routes/${n.route_id}`}
                    onClick={() => setOpen(false)}
                    className="block hover:bg-accent"
                  >
                    {content}
                  </Link>
                ) : (
                  <div key={n.id}>{content}</div>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
}
