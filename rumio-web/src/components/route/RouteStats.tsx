import type { RouteDetail } from "@/lib/types";
import {
  DIFFICULTY_LABELS,
  ROUTE_TYPE_LABELS,
  formatDistance,
  formatDuration,
  formatElevation,
} from "@/lib/utils";

/** Derive max/min elevation and total descent from the elevation profile. */
function elevationStats(profile: [number, number][]) {
  if (!profile || profile.length === 0) return null;
  let max = -Infinity;
  let min = Infinity;
  let loss = 0;
  for (let i = 0; i < profile.length; i++) {
    const e = profile[i][1];
    if (e > max) max = e;
    if (e < min) min = e;
    if (i > 0) {
      const delta = e - profile[i - 1][1];
      if (delta < 0) loss += -delta;
    }
  }
  return { max, min, loss };
}

export function RouteStats({ route }: { route: RouteDetail }) {
  const elev = elevationStats(route.elevation_profile);
  const coordinateCount = route.path?.coordinates?.length ?? 0;

  // Primary stats — the headline grid (label over big value).
  const primary: { label: string; value: string }[] = [
    { label: "Distance", value: formatDistance(route.distance_km) },
    { label: "Elevation gain", value: formatElevation(route.elevation_gain_m) },
    {
      label: "Difficulty",
      value: DIFFICULTY_LABELS[route.difficulty] ?? route.difficulty,
    },
  ];
  if (elev) primary.push({ label: "Elevation loss", value: formatElevation(elev.loss) });
  if (elev) primary.push({ label: "Max elevation", value: formatElevation(elev.max) });
  if (elev) primary.push({ label: "Min elevation", value: formatElevation(elev.min) });

  // Secondary stats — a quieter list below the divider.
  const secondary: { label: string; value: string }[] = [
    { label: "Time", value: formatDuration(route.duration_min) },
  ];
  if (route.route_type)
    secondary.push({
      label: "Trail type",
      value: ROUTE_TYPE_LABELS[route.route_type] ?? route.route_type,
    });
  if (coordinateCount)
    secondary.push({ label: "Coordinates", value: coordinateCount.toLocaleString() });
  secondary.push({
    label: "Uploaded",
    value: new Date(route.created_at).toLocaleDateString(undefined, {
      year: "numeric",
      month: "short",
      day: "numeric",
    }),
  });

  return (
    <section className="rounded-2xl border bg-card p-5 sm:p-6">
      <h2 className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
        Trail stats
      </h2>

      <dl className="mt-4 grid grid-cols-2 gap-x-6 gap-y-5 sm:grid-cols-3">
        {primary.map(({ label, value }) => (
          <div key={label}>
            <dt className="text-sm text-muted-foreground">{label}</dt>
            <dd className="mt-0.5 text-2xl font-bold tracking-tight">{value}</dd>
          </div>
        ))}
      </dl>

      <div className="mt-6 border-t pt-5">
        <dl className="grid grid-cols-2 gap-x-6 gap-y-4 sm:grid-cols-4">
          {secondary.map(({ label, value }) => (
            <div key={label}>
              <dt className="text-xs text-muted-foreground">{label}</dt>
              <dd className="mt-0.5 font-semibold">{value}</dd>
            </div>
          ))}
        </dl>
      </div>
    </section>
  );
}
