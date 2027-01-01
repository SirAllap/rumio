import { useFocusEffect, useRouter } from "expo-router";
import { tx } from "@/lib/i18n";
import { useCallback, useState } from "react";
import { FlatList, StyleSheet, View } from "react-native";

import { RouteCard } from "@/components/RouteCard";
import { EmptyState } from "@/components/ui";
import { listOfflineRoutes } from "@/lib/offline";
import { colors, spacing } from "@/lib/theme";
import type { RouteListItem } from "@/lib/types";

export default function OfflineScreen() {
  const router = useRouter();
  const [routes, setRoutes] = useState<RouteListItem[]>([]);

  useFocusEffect(
    useCallback(() => {
      listOfflineRoutes()
        .then(setRoutes)
        .catch(() => setRoutes([]));
    }, []),
  );

  return (
    <FlatList
      style={styles.container}
      data={routes}
      keyExtractor={(r) => String(r.id)}
      renderItem={({ item }) => (
        <View style={styles.item}>
          <RouteCard route={item} />
        </View>
      )}
      contentContainerStyle={{ paddingVertical: spacing.lg }}
      ListEmptyComponent={
        <EmptyState
          icon="cloud-download-outline"
          title={tx("No downloads yet", "Aún no hay descargas")}
          subtitle={tx("Open a route and tap “Download for offline” to keep it here for no-signal trips.", "Abre una ruta y pulsa «Descargar para usar sin conexión» para tenerla aquí cuando no haya cobertura.")}
          action={{ label: tx("Explore routes", "Explorar rutas"), onPress: () => router.push("/explore") }}
        />
      }
    />
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bg },
  item: { paddingHorizontal: spacing.xl },
});
