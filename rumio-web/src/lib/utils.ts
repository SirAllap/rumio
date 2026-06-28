import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

import { ApiError } from "@/lib/api";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

/** Flatten a DRF error response into a readable sentence for the user. */
export function formatApiError(
  err: unknown,
  fallback = "Something went wrong. Please try again."
): string {
  if (err instanceof ApiError && err.data && typeof err.data === "object") {
    const values = Object.values(err.data as Record<string, unknown>).flat();
    const msg = values.map(String).filter(Boolean).join(" ");
    if (msg) return msg;
  }
  return fallback;
}

export function formatDuration(minutes: number): string {
  const total = Math.round(minutes);
  const h = Math.floor(total / 60);
  const m = total % 60;
  return h > 0 ? `${h}h ${m}min` : `${m}min`;
}

/** Distance: metres under 1 km, otherwise km with two decimals. */
export function formatDistance(km: number): string {
  return km < 1 ? `${Math.round(km * 1000)} m` : `${km.toFixed(2)} km`;
}

/** Elevation gain in whole metres. */
export function formatElevation(meters: number): string {
  return `${Math.round(meters)} m`;
}

export const DIFFICULTY_LABELS: Record<string, string> = {
  easy: "Easy",
  moderate: "Moderate",
  hard: "Hard",
  very_hard: "Very hard",
};

export const CONDITION_LABELS: Record<string, string> = {
  good: "Good / clear",
  dry: "Dry",
  muddy: "Muddy",
  wet: "Wet",
  snow: "Snow",
  icy: "Icy",
  overgrown: "Overgrown",
  flooded: "Flooded",
  closed: "Closed",
};

export const ROUTE_TAGS: Record<string, string> = {
  dog_friendly: "Dog-friendly",
  kid_friendly: "Kid-friendly",
  wheelchair: "Wheelchair-friendly",
  paved: "Paved",
  forest: "Forest",
  waterfall: "Waterfall",
  lake: "Lake",
  river: "River",
  coastal: "Coastal",
  mountain: "Mountain",
  scenic: "Scenic views",
  wildlife: "Wildlife",
  historic: "Historic",
  camping: "Camping",
  swimming: "Swimming",
  no_shade: "No shade",
};

export const ROUTE_TYPE_LABELS: Record<string, string> = {
  loop: "Loop",
  out_and_back: "Out & back",
  point_to_point: "Point to point",
};

export function formatRelativeTime(iso: string): string {
  const seconds = Math.floor((Date.now() - new Date(iso).getTime()) / 1000);
  if (seconds < 60) return "just now";
  const mins = Math.floor(seconds / 60);
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  if (days < 30) return `${days}d ago`;
  const months = Math.floor(days / 30);
  if (months < 12) return `${months}mo ago`;
  return `${Math.floor(months / 12)}y ago`;
}

export const ACTIVITY_LABELS: Record<string, string> = {
  hiking: "Hiking",
  cycling: "Cycling",
  trail_running: "Trail running",
  mountain_biking: "Mountain biking",
  walking: "Walking",
};
