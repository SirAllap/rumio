"use client";

import { useState } from "react";
import { Star } from "lucide-react";

import { cn } from "@/lib/utils";

/** Read-only star display. Supports fractional values via a clipped overlay. */
export function StarRatingDisplay({
  value,
  count,
  className,
  size = 16,
}: {
  value: number | null;
  count?: number;
  className?: string;
  size?: number;
}) {
  if (value == null) {
    return (
      <span className={cn("text-xs text-muted-foreground", className)}>
        No ratings yet
      </span>
    );
  }
  const pct = Math.max(0, Math.min(100, (value / 5) * 100));
  return (
    <span className={cn("inline-flex items-center gap-1", className)}>
      <span className="relative inline-block" style={{ height: size }}>
        <span className="flex text-muted-foreground/40">
          {[0, 1, 2, 3, 4].map((i) => (
            <Star key={i} style={{ width: size, height: size }} aria-hidden="true" />
          ))}
        </span>
        <span
          className="absolute left-0 top-0 flex overflow-hidden text-amber-500"
          style={{ width: `${pct}%` }}
        >
          {[0, 1, 2, 3, 4].map((i) => (
            <Star
              key={i}
              className="fill-current"
              style={{ width: size, height: size, flex: "0 0 auto" }}
              aria-hidden="true"
            />
          ))}
        </span>
      </span>
      <span className="text-sm font-medium">{value.toFixed(1)}</span>
      {count != null && (
        <span className="text-xs text-muted-foreground">({count})</span>
      )}
    </span>
  );
}

/** Interactive 1–5 star input. */
export function StarRatingInput({
  value,
  onChange,
  size = 28,
  disabled,
}: {
  value: number;
  onChange: (v: number) => void;
  size?: number;
  disabled?: boolean;
}) {
  const [hover, setHover] = useState(0);
  const shown = hover || value;
  return (
    <div className="flex items-center gap-1" role="radiogroup" aria-label="Your rating">
      {[1, 2, 3, 4, 5].map((n) => (
        <button
          key={n}
          type="button"
          disabled={disabled}
          aria-label={`${n} star${n > 1 ? "s" : ""}`}
          aria-pressed={value === n}
          onMouseEnter={() => setHover(n)}
          onMouseLeave={() => setHover(0)}
          onClick={() => onChange(n)}
          className="transition-transform hover:scale-110 disabled:opacity-50"
        >
          <Star
            className={cn(
              n <= shown ? "fill-amber-500 text-amber-500" : "text-muted-foreground/40"
            )}
            style={{ width: size, height: size }}
            aria-hidden="true"
          />
        </button>
      ))}
    </div>
  );
}
