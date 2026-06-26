import { useRouter } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
  FlatList,
  StyleSheet,
  Text,
  View,
} from "react-native";

import { RouteCard } from "@/components/RouteCard";
import { getSaved } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import type { RouteListItem } from "@/lib/types";

export default function SavedScreen() {
  const { user, loading: authLoading } = useAuth();
  const router = useRouter();
  const [routes, setRoutes] = useState<RouteListItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [page, setPage] = useState(1);
  const [hasNext, setHasNext] = useState(false);

  const load = useCallback(async (nextPage: number) => {
    const reset = nextPage === 1;
    if (reset) setLoading(true);
    else setLoadingMore(true);
    try {
      const data = await getSaved(nextPage);
      setRoutes((prev) => (reset ? data.results : [...prev, ...data.results]));
      setHasNext(Boolean(data.next));
      setPage(nextPage);
    } catch {
      if (reset) setRoutes([]);
    } finally {
      setLoading(false);
      setLoadingMore(false);
    }
  }, []);

  useEffect(() => {
    if (!authLoading && !user) {
      router.replace("/login");
      return;
    }
    if (user) load(1);
  }, [authLoading, user, load, router]);

  if (authLoading || !user) return null;
  if (loading) return <ActivityIndicator style={{ flex: 1 }} color="#15803d" />;

  return (
    <FlatList
      style={styles.container}
      data={routes}
      keyExtractor={(r) => String(r.id)}
      renderItem={({ item }) => <RouteCard route={item} />}
      contentContainerStyle={{ padding: 12 }}
      onEndReached={() => {
        if (hasNext && !loadingMore) load(page + 1);
      }}
      onEndReachedThreshold={0.5}
      ListFooterComponent={
        loadingMore ? (
          <ActivityIndicator style={{ marginVertical: 16 }} color="#15803d" />
        ) : null
      }
      ListEmptyComponent={
        <Text style={styles.empty}>You haven&apos;t saved any routes yet.</Text>
      }
    />
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#f9fafb" },
  empty: { textAlign: "center", color: "#6b7280", marginTop: 40 },
});
