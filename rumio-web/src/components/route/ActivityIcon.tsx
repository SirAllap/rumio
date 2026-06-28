import {
  Bike,
  Footprints,
  Mountain,
  PersonStanding,
  Route as RouteIcon,
  type LucideIcon,
} from "lucide-react";

import { cn } from "@/lib/utils";

const ACTIVITY_ICONS: Record<string, LucideIcon> = {
  hiking: Mountain,
  cycling: Bike,
  mountain_biking: Bike,
  trail_running: Footprints,
  walking: PersonStanding,
};

export function activityIcon(activityType: string): LucideIcon {
  return ACTIVITY_ICONS[activityType] ?? RouteIcon;
}

/** Activity glyph inside a soft brand-tinted circle. */
export function ActivityIcon({
  activityType,
  className,
  iconClassName,
}: {
  activityType: string;
  className?: string;
  iconClassName?: string;
}) {
  const Icon = activityIcon(activityType);
  return (
    <span
      className={cn(
        "inline-flex shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary",
        className
      )}
    >
      <Icon className={cn("h-5 w-5", iconClassName)} aria-hidden="true" />
    </span>
  );
}
