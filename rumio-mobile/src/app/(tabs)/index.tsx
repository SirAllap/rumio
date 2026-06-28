import { Ionicons } from "@expo/vector-icons";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";

import { PopularRoutes } from "@/components/PopularRoutes";
import { RouteCard } from "@/components/RouteCard";
import { RoutesMap } from "@/components/RoutesMap";
import { listRoutes } from "@/lib/api";
import {
  ACTIVITY_LABELS,
  DIFFICULTY_LABELS,
  type RouteFilters,
  type RouteListItem,
} from "@/lib/types";

export default function ExploreScreen() {
  const [routes, setRoutes] = useState<RouteListItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [page, setPage] = useState(1);
  const [hasNext, setHasNext] = useState(false);
  const [error, setError] = useState(false);

  // Monotonic request id: lets us ignore responses from superseded queries so a
  // slow earlier request can't clobber the results of a newer one.
  const reqId = useRef(0);

  // Input state
  const [searchText, setSearchText] = useState("");
  const [minDist, setMinDist] = useState("");
  const [maxDist, setMaxDist] = useState("");
  // Applied filters (drive the query)
  const [filters, setFilters] = useState<RouteFilters>({});
  const [mapView, setMapView] = useState(false);

  const run = useCallback(
    async (nextPage: number) => {
      const reset = nextPage === 1;
      const id = ++reqId.current;
      if (reset) {
        setLoading(true);
        setError(false);
      } else setLoadingMore(true);
      try {
        const data = await listRoutes({ ...filters, page: nextPage });
        if (id !== reqId.current) return; // superseded by a newer query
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
    [filters]
  );

  useEffect(() => {
    run(1);
  }, [run]);

  function applyTextFilters() {
    setFilters((f) => ({
      ...f,
      search: searchText || undefined,
      min_distance: minDist ? Number(minDist) : undefined,
      max_distance: maxDist ? Number(maxDist) : undefined,
    }));
  }

  function setChip(key: "activity_type" | "difficulty", value?: string) {
    setFilters((f) => ({ ...f, [key]: f[key] === value ? undefined : value }));
  }

  function loadMore() {
    if (hasNext && !loadingMore && !loading) run(page + 1);
  }

  return (
    <View style={styles.container}>
      <View style={styles.filters}>
        <View style={styles.searchRow}>
          <TextInput
            style={styles.search}
            placeholder="Search routes…"
            value={searchText}
            onChangeText={setSearchText}
            onSubmitEditing={applyTextFilters}
            returnKeyType="search"
          />
          <Pressable
            style={styles.viewToggle}
            onPress={() => setMapView((m) => !m)}
            accessibilityRole="button"
            accessibilityLabel={mapView ? "Show list view" : "Show map view"}
          >
            <Ionicons
              name={mapView ? "list" : "map"}
              size={20}
              color="#15803d"
            />
          </Pressable>
        </View>

        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.chips}>
          {Object.entries(ACTIVITY_LABELS).map(([k, label]) => (
            <Chip
              key={k}
              label={label}
              active={filters.activity_type === k}
              onPress={() => setChip("activity_type", k)}
            />
          ))}
        </ScrollView>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.chips}>
          {Object.entries(DIFFICULTY_LABELS).map(([k, label]) => (
            <Chip
              key={k}
              label={label}
              active={filters.difficulty === k}
              onPress={() => setChip("difficulty", k)}
            />
          ))}
        </ScrollView>

        <View style={styles.rangeRow}>
          <TextInput
            style={styles.range}
            placeholder="Min km"
            keyboardType="numeric"
            value={minDist}
            onChangeText={setMinDist}
          />
          <TextInput
            style={styles.range}
            placeholder="Max km"
            keyboardType="numeric"
            value={maxDist}
            onChangeText={setMaxDist}
          />
          <Pressable style={styles.apply} onPress={applyTextFilters}>
            <Text style={styles.applyText}>Apply</Text>
          </Pressable>
        </View>
      </View>

      {loading ? (
        <ActivityIndicator style={{ marginTop: 32 }} color="#15803d" />
      ) : mapView ? (
        <RoutesMap routes={routes} />
      ) : (
        <FlatList
          data={routes}
          keyExtractor={(r) => String(r.id)}
          renderItem={({ item }) => <RouteCard route={item} />}
          contentContainerStyle={styles.list}
          ListHeaderComponent={
            Object.keys(filters).length === 0 ? <PopularRoutes /> : null
          }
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
                <Text style={styles.empty}>Couldn&apos;t load routes.</Text>
                <Pressable style={styles.apply} onPress={() => run(1)}>
                  <Text style={styles.applyText}>Retry</Text>
                </Pressable>
              </View>
            ) : (
              <Text style={styles.empty}>No routes match these filters.</Text>
            )
          }
        />
      )}
    </View>
  );
}

function Chip({
  label,
  active,
  onPress,
}: {
  label: string;
  active: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      onPress={onPress}
      style={[styles.chip, active && styles.chipActive]}
      accessibilityRole="button"
      accessibilityState={{ selected: active }}
      accessibilityLabel={`Filter by ${label}`}
    >
      <Text style={[styles.chipText, active && styles.chipTextActive]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#f9fafb" },
  filters: { paddingTop: 8, backgroundColor: "#fff", borderBottomWidth: 1, borderBottomColor: "#e5e7eb" },
  searchRow: { flexDirection: "row", gap: 8, paddingHorizontal: 12, alignItems: "center" },
  search: {
    flex: 1,
    height: 44,
    borderWidth: 1,
    borderColor: "#e5e7eb",
    borderRadius: 10,
    paddingHorizontal: 14,
    backgroundColor: "#fff",
    fontSize: 15,
  },
  viewToggle: {
    width: 44,
    height: 44,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: "#15803d",
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#fff",
  },
  chips: { paddingHorizontal: 12, paddingVertical: 6 },
  chip: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: "#d1d5db",
    marginRight: 8,
  },
  chipActive: { backgroundColor: "#dcfce7", borderColor: "#15803d" },
  chipText: { color: "#4b5563", fontSize: 13 },
  chipTextActive: { color: "#15803d", fontWeight: "700" },
  rangeRow: { flexDirection: "row", gap: 8, paddingHorizontal: 12, paddingBottom: 10 },
  range: {
    flex: 1,
    height: 40,
    borderWidth: 1,
    borderColor: "#e5e7eb",
    borderRadius: 10,
    paddingHorizontal: 12,
  },
  apply: {
    height: 40,
    paddingHorizontal: 18,
    borderRadius: 10,
    backgroundColor: "#15803d",
    alignItems: "center",
    justifyContent: "center",
  },
  applyText: { color: "#fff", fontWeight: "700" },
  list: { padding: 12 },
  empty: { textAlign: "center", color: "#6b7280", marginTop: 40 },
  emptyBox: { alignItems: "center", gap: 12, marginTop: 40 },
});
