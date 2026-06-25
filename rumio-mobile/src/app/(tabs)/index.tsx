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
  const [search, setSearch] = useState("");

  const load = useCallback(async (q?: string) => {
    try {
      const data = await listRoutes({ search: q || undefined });
      setRoutes(data.results);
    } catch {
      setRoutes([]);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      load(search);
    }, [load, search])
  );

  return (
    <View style={styles.container}>
      <TextInput
        style={styles.search}
        placeholder="Search routes…"
        value={search}
        onChangeText={setSearch}
        onSubmitEditing={() => load(search)}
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
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => {
                setRefreshing(true);
                load(search);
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
