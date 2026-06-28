import { useMemo } from "react";
import { StyleSheet, Text, View } from "react-native";

import { formatElevation } from "@/lib/format";

const BARS = 40;
const CHART_HEIGHT = 90;

/**
 * Lightweight elevation profile drawn with plain Views (no SVG/chart deps).
 * `profile` is the API's `elevation_profile`: [distance_km, elevation_m] pairs.
 */
export function ElevationProfile({ profile }: { profile: [number, number][] }) {
  const { bars, min, max } = useMemo(() => {
    const elevations = profile.map((p) => p[1]).filter((n) => Number.isFinite(n));
    if (elevations.length < 2) return { bars: [] as number[], min: 0, max: 0 };

    const lo = Math.min(...elevations);
    const hi = Math.max(...elevations);
    const span = hi - lo || 1;

    // Downsample to a fixed number of bars so the chart stays readable
    // regardless of how many points the track has.
    const step = elevations.length / BARS;
    const sampled: number[] = [];
    for (let i = 0; i < BARS; i++) {
      const v = elevations[Math.floor(i * step)];
      sampled.push((v - lo) / span);
    }
    return { bars: sampled, min: lo, max: hi };
  }, [profile]);

  if (bars.length === 0) return null;

  return (
    <View style={styles.wrap}>
      <View style={styles.chart} accessibilityLabel="Elevation profile">
        {bars.map((h, i) => (
          <View
            key={i}
            style={[styles.bar, { height: Math.max(2, h * CHART_HEIGHT) }]}
          />
        ))}
      </View>
      <View style={styles.axis}>
        <Text style={styles.axisText}>{formatElevation(min)}</Text>
        <Text style={styles.axisText}>{formatElevation(max)}</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { marginTop: 8 },
  chart: {
    flexDirection: "row",
    alignItems: "flex-end",
    height: CHART_HEIGHT,
    gap: 2,
    backgroundColor: "#f0fdf4",
    borderRadius: 8,
    padding: 6,
  },
  bar: { flex: 1, backgroundColor: "#15803d", borderRadius: 1 },
  axis: { flexDirection: "row", justifyContent: "space-between", marginTop: 4 },
  axisText: { fontSize: 11, color: "#6b7280" },
});
