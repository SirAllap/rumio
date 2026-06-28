import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  View,
} from "react-native";

import { RouteCard } from "@/components/RouteCard";
import { getFeed } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import type { RouteListItem } from "@/lib/types";

export default function FeedScreen() {
  const { user } = useAuth();
  const router = useRouter();
  const [routes, setRoutes] = useState<RouteListItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [page, setPage] = useState(1);
  const [hasNext, setHasNext] = useState(false);
  const [error, setError] = useState(false);

  // Ignore responses from superseded queries (see Explore screen).
  const reqId = useRef(0);

  const run = useCallback(
    async (nextPage: number) => {
      const reset = nextPage === 1;
      const id = ++reqId.current;
      if (reset) {
        setLoading(true);
        setError(false);
      } else setLoadingMore(true);
      try {
        const data = await getFeed(nextPage);
        if (id !== reqId.current) return;
        setRoutes((prev) => (reset ? data.results : [...prev, ...data.results]));
        setHasNext(Boolean(data.next));
        setPage(nextPage);
      } catch {
        if (id !== reqId.current) return;
        if (reset) {
          setRoutes([]);
          setError(true);
        }
      } finally {
        if (id === reqId.current) {
          setLoading(false);
          setLoadingMore(false);
          setRefreshing(false);
        }
      }
    },
    [],
  );

  useEffect(() => {
    if (user) run(1);
    else setLoading(false);
  }, [run, user]);

  function loadMore() {
    if (hasNext && !loadingMore && !loading) run(page + 1);
  }

  if (!user) {
    return (
      <View style={styles.center}>
        <Ionicons name="people-outline" size={40} color="#9ca3af" />
        <Text style={styles.gateText}>
          Log in to see routes from people you follow.
        </Text>
        <Pressable style={styles.primaryBtn} onPress={() => router.push("/login")}>
          <Text style={styles.primaryBtnText}>Log in</Text>
        </Pressable>
      </View>
    );
  }

  if (loading) {
    return <ActivityIndicator style={{ flex: 1 }} color="#15803d" />;
  }

  return (
    <FlatList
      style={styles.container}
      data={routes}
      keyExtractor={(r) => String(r.id)}
      renderItem={({ item }) => <RouteCard route={item} />}
      contentContainerStyle={styles.list}
      onEndReached={loadMore}
      onEndReachedThreshold={0.5}
      ListFooterComponent={
        loadingMore ? (
          <ActivityIndicator style={{ marginVertical: 16 }} color="#15803d" />
        ) : null
      }
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={() => {
            setRefreshing(true);
            run(1);
          }}
        />
      }
      ListEmptyComponent={
        error ? (
          <View style={styles.emptyBox}>
            <Text style={styles.empty}>Couldn&apos;t load your feed.</Text>
            <Pressable style={styles.apply} onPress={() => run(1)}>
              <Text style={styles.applyText}>Retry</Text>
            </Pressable>
          </View>
        ) : (
          <View style={styles.emptyBox}>
            <Ionicons name="compass-outline" size={36} color="#9ca3af" />
            <Text style={styles.empty}>
              Your feed is empty. Follow other explorers to see their latest
              routes here.
            </Text>
            <Pressable
              style={styles.apply}
              onPress={() => router.push("/(tabs)")}
            >
              <Text style={styles.applyText}>Explore routes</Text>
            </Pressable>
          </View>
        )
      }
    />
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#f9fafb" },
  list: { padding: 12, flexGrow: 1 },
  center: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: 12,
    padding: 24,
  },
  gateText: { color: "#4b5563", fontSize: 16, textAlign: "center" },
  emptyBox: { alignItems: "center", gap: 12, marginTop: 60, paddingHorizontal: 24 },
  empty: { textAlign: "center", color: "#6b7280" },
  primaryBtn: {
    flexDirection: "row",
    gap: 8,
    backgroundColor: "#15803d",
    paddingVertical: 14,
    paddingHorizontal: 28,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
  },
  primaryBtnText: { color: "#fff", fontWeight: "700", fontSize: 16 },
  apply: {
    height: 40,
    paddingHorizontal: 18,
    borderRadius: 10,
    backgroundColor: "#15803d",
    alignItems: "center",
    justifyContent: "center",
  },
  applyText: { color: "#fff", fontWeight: "700" },
});
