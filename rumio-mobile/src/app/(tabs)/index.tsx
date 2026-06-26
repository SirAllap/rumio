import { useCallback, useState } from "react";
import { useFocusEffect } from "expo-router";
import {
  ActivityIndicator,
  FlatList,
  RefreshControl,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";

import { RouteCard } from "@/components/RouteCard";
import { listRoutes } from "@/lib/api";
import type { RouteListItem } from "@/lib/types";

export default function ExploreScreen() {
  const [routes, setRoutes] = useState<RouteListItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [page, setPage] = useState(1);
  const [hasNext, setHasNext] = useState(false);
  const [search, setSearch] = useState("");

  const load = useCallback(async (q: string, nextPage: number) => {
    const reset = nextPage === 1;
    if (reset) setLoading(true);
    else setLoadingMore(true);
    try {
      const data = await listRoutes({ search: q || undefined, page: nextPage });
      setRoutes((prev) => (reset ? data.results : [...prev, ...data.results]));
      setHasNext(Boolean(data.next));
      setPage(nextPage);
    } catch {
      if (reset) setRoutes([]);
    } finally {
      setLoading(false);
      setLoadingMore(false);
      setRefreshing(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      load(search, 1);
    }, [load, search])
  );

  function loadMore() {
    if (hasNext && !loadingMore && !loading) load(search, page + 1);
  }

  return (
    <View style={styles.container}>
      <TextInput
        style={styles.search}
        placeholder="Search routes…"
        value={search}
        onChangeText={setSearch}
        onSubmitEditing={() => load(search, 1)}
        returnKeyType="search"
      />
      {loading ? (
        <ActivityIndicator style={{ marginTop: 32 }} color="#15803d" />
      ) : (
        <FlatList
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
                load(search, 1);
              }}
            />
          }
          ListEmptyComponent={
            <Text style={styles.empty}>No routes found. Record one!</Text>
          }
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#f9fafb" },
  search: {
    margin: 12,
    marginBottom: 4,
    height: 44,
    borderWidth: 1,
    borderColor: "#e5e7eb",
    borderRadius: 10,
    paddingHorizontal: 14,
    backgroundColor: "#fff",
    fontSize: 15,
  },
  list: { padding: 12 },
  empty: { textAlign: "center", color: "#6b7280", marginTop: 40 },
});
