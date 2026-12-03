import { useEffect, useState } from "react";
import { StyleSheet, Text, View } from "react-native";

import { getUserStats, peek } from "@/lib/api";
import { formatDistance, formatElevation } from "@/lib/format";
import type { UserStats } from "@/lib/types";
import { tx } from "@/lib/i18n";

export function ProfileStats({ username }: { username: string }) {
  const [stats, setStats] = useState<UserStats | null>(() => peek(() => getUserStats(username)) ?? null);

  useEffect(() => {
    let active = true;
    getUserStats(username)
      .then((s) => active && setStats(s))
      .catch(() => undefined); // keep the last-seen numbers
    return () => {
      active = false;
    };
  }, [username]);

  if (!stats || stats.total_activities === 0) return null;

  const cards = [
    { label: tx("Routes done", "Rutas hechas"), value: String(stats.routes_completed) },
    { label: tx("Activities", "Actividades"), value: String(stats.total_activities) },
    { label: tx("Distance", "Distancia"), value: formatDistance(stats.total_distance_km) },
    { label: tx("Elevation", "Desnivel"), value: formatElevation(stats.total_elevation_m) },
  ];

  return (
    <View style={styles.row}>
      {cards.map((c) => (
        <View key={c.label} style={styles.card}>
          <Text style={styles.value}>{c.value}</Text>
          <Text style={styles.label}>{c.label}</Text>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    gap: 8,
    marginTop: 14,
    alignSelf: "stretch",
  },
  card: {
    flex: 1,
    borderWidth: 1,
    borderColor: "#e5e7eb",
    borderRadius: 10,
    paddingVertical: 10,
    alignItems: "center",
    backgroundColor: "#fff",
  },
  value: { fontSize: 16, fontWeight: "800", color: "#15803d" },
  label: { fontSize: 10, color: "#6b7280", marginTop: 2 },
});
