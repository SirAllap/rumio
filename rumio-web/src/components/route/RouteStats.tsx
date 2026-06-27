import { Clock, Gauge, Mountain, Route as RouteIcon } from "lucide-react";

import type { RouteDetail } from "@/lib/types";
import {
  DIFFICULTY_LABELS,
  formatDistance,
  formatDuration,
  formatElevation,
} from "@/lib/utils";

export function RouteStats({ route }: { route: RouteDetail }) {
  const items = [
    { icon: RouteIcon, label: "Distance", value: formatDistance(route.distance_km) },
    { icon: Mountain, label: "Elevation gain", value: formatElevation(route.elevation_gain_m) },
    { icon: Clock, label: "Duration", value: formatDuration(route.duration_min) },
    {
      icon: Gauge,
      label: "Difficulty",
      value: DIFFICULTY_LABELS[route.difficulty] ?? route.difficulty,
    },
  ];
  return (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
      {items.map(({ icon: Icon, label, value }) => (
        <div key={label} className="rounded-lg border p-3">
          <Icon className="mb-1 h-5 w-5 text-primary" />
          <div className="text-xs text-muted-foreground">{label}</div>
          <div className="font-semibold">{value}</div>
        </div>
      ))}
    </div>
  );
}
