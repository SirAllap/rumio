"use client";

import { useEffect, useState } from "react";

import { getUserStats } from "@/lib/api";
import type { UserStats } from "@/lib/types";
import {
  ACTIVITY_LABELS,
  formatDistance,
  formatElevation,
} from "@/lib/utils";

export function ProfileStats({ username }: { username: string }) {
  const [stats, setStats] = useState<UserStats | null>(null);

  useEffect(() => {
    getUserStats(username)
      .then(setStats)
      .catch(() => setStats(null));
  }, [username]);

  if (!stats) return null;

  if (stats.total_activities === 0) {
    return (
      <div className="mb-8">
        <p className="text-sm text-muted-foreground">No activities logged yet.</p>
      </div>
    );
  }

  const cards = [
    { label: "Routes done", value: String(stats.routes_completed) },
    { label: "Activities", value: String(stats.total_activities) },
    { label: "Distance", value: formatDistance(stats.total_distance_km) },
    { label: "Elevation", value: formatElevation(stats.total_elevation_m) },
  ];

  return (
    <div className="mb-8">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {cards.map((c) => (
          <div key={c.label} className="rounded-lg border bg-card p-3 text-center">
            <div className="text-xl font-bold text-primary">{c.value}</div>
            <div className="text-xs text-muted-foreground">{c.label}</div>
          </div>
        ))}
      </div>
      {stats.by_activity.length > 0 && (
        <div className="mt-3 flex flex-wrap gap-2">
          {stats.by_activity.map((a) => (
            <span
              key={a.activity_type}
              className="rounded-full bg-muted px-3 py-1 text-xs text-muted-foreground"
            >
              {ACTIVITY_LABELS[a.activity_type] ?? a.activity_type} · {a.count}
            </span>
          ))}
        </div>
      )}
    </div>
  );
}
