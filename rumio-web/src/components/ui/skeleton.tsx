import { cn } from "@/lib/utils";

/**
 * Neutral placeholder block used while content loads. Reserve the same space the
 * real content will occupy so the page doesn't jump (layout shift) once data
 * arrives — important on slow connections where the gap is visible for a while.
 */
export function Skeleton({
  className,
  ...props
}: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn("animate-pulse rounded-md bg-muted", className)}
      {...props}
    />
  );
}
