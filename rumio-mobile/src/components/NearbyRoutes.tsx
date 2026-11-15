import { useEffect, useState } from "react";
import { StyleSheet, Text, View } from "react-native";

import { RouteCard } from "@/components/RouteCard";
import { getNearbyRoutes } from "@/lib/api";
import type { RouteListItem } from "@/lib/types";
import { tx } from "@/lib/i18n";

export function NearbyRoutes({ routeId }: { routeId: number }) {
  const [routes, setRoutes] = useState<RouteListItem[]>([]);

  useEffect(() => {
    let active = true;
    getNearbyRoutes(routeId)
      .then((r) => active && setRoutes(r))
      .catch(() => active && setRoutes([]));
    return () => {
      active = false;
    };
  }, [routeId]);

  if (routes.length === 0) return null;

  return (
    <View>
      <Text style={styles.title}>{tx("More routes nearby", "Más rutas cerca")}</Text>
      {routes.map((r) => (
        <RouteCard key={r.id} route={r} />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  title: { fontSize: 16, fontWeight: "700", color: "#111827", marginTop: 18, marginBottom: 4 },
});
