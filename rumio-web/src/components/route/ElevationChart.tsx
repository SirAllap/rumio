"use client";

import {
  Area,
  AreaChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

export function ElevationChart({
  profile,
}: {
  profile: [number, number][];
}) {
  if (!profile || profile.length < 2) {
    return (
      <p className="text-sm text-muted-foreground">
        No elevation data available for this route.
      </p>
    );
  }

  const data = profile.map(([distance, elevation]) => ({ distance, elevation }));

  return (
    <div className="h-56 w-full">
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: -16 }}>
          <defs>
            <linearGradient id="elev" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#22c55e" stopOpacity={0.6} />
              <stop offset="100%" stopColor="#22c55e" stopOpacity={0.05} />
            </linearGradient>
          </defs>
          <XAxis
            dataKey="distance"
            type="number"
            domain={["dataMin", "dataMax"]}
            tickFormatter={(v) => `${v} km`}
            tick={{ fontSize: 12 }}
          />
          <YAxis
            tickFormatter={(v) => `${v} m`}
            tick={{ fontSize: 12 }}
            width={56}
          />
          <Tooltip
            formatter={(value) => [`${value} m`, "Elevation"]}
            labelFormatter={(label) => `${label} km`}
          />
          <Area
            type="monotone"
            dataKey="elevation"
            stroke="#15803d"
            strokeWidth={2}
            fill="url(#elev)"
          />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}
