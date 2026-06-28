"use client";

import { useEffect, useState } from "react";

import { getUserBadges } from "@/lib/api";
import type { UserBadges } from "@/lib/types";
import { cn } from "@/lib/utils";

export function BadgeShelf({ username }: { username: string }) {
  const [data, setData] = useState<UserBadges | null>(null);

  useEffect(() => {
    getUserBadges(username)
      .then(setData)
      .catch(() => setData(null));
  }, [username]);

  if (!data) return null;

  if (data.earned_count === 0) {
    return (
      <div className="mb-8">
        <h2 className="mb-2 text-sm font-semibold text-muted-foreground">Achievements</h2>
        <p className="text-sm text-muted-foreground">No badges earned yet.</p>
      </div>
    );
  }

  return (
    <div className="mb-8">
      <h2 className="mb-3 text-sm font-semibold text-muted-foreground">
        Achievements · {data.earned_count}/{data.total_count}
      </h2>
      <div className="flex flex-wrap gap-2">
        {data.badges.map((b) => (
          <div
            key={b.slug}
            title={
              b.earned
                ? b.description
                : `${b.description} (${b.progress}/${b.target})`
            }
            className={cn(
              "flex items-center gap-2 rounded-full border px-3 py-1.5 text-sm",
              b.earned
                ? "border-primary/30 bg-primary/10"
                : "border-dashed opacity-50",
            )}
          >
            <span aria-hidden className="text-base">
              {b.icon}
            </span>
            <span className="font-medium">{b.name}</span>
            {!b.earned && (
              <span className="text-xs text-muted-foreground">
                {b.progress}/{b.target}
              </span>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
