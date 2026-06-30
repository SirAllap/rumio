import { Ionicons } from "@expo/vector-icons";
import * as Location from "expo-location";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Linking,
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
import { listOfflineRoutes } from "@/lib/offline";
import {
  ACTIVITY_LABELS,
  DIFFICULTY_LABELS,
  ROUTE_ORDERING,
  ROUTE_TAGS,
  ROUTE_TYPE_LABELS,
  type RouteFilters,
  type RouteListItem,
} from "@/lib/types";

const RATINGS = [3, 4] as const;

export default function ExploreScreen() {
  const [routes, setRoutes] = useState<RouteListItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [page, setPage] = useState(1);
  const [hasNext, setHasNext] = useState(false);
  const [error, setError] = useState(false);
  const [offlineMode, setOfflineMode] = useState(false);

  // Monotonic request id: lets us ignore responses from superseded queries so a
  // slow earlier request can't clobber the results of a newer one.
  const reqId = useRef(0);

  // Input state (numeric fields are applied via the Apply button)
  const [searchText, setSearchText] = useState("");
  const [minDist, setMinDist] = useState("");
  const [maxDist, setMaxDist] = useState("");
  const [minElev, setMinElev] = useState("");
  const [maxElev, setMaxElev] = useState("");
  const [showMore, setShowMore] = useState(false);
  // Applied filters (drive the query). Default sort matches the API default.
  const [filters, setFilters] = useState<RouteFilters>({ ordering: "recent" });
  const [mapView, setMapView] = useState(false);
  const [nearMe, setNearMe] = useState(false);
  const [locating, setLocating] = useState(false);

  async function toggleNearMe() {
    if (nearMe) {
      setNearMe(false);
      setFilters((f) => {
        const { near, radius_km, ...rest } = f;
        return rest;
      });
      return;
    }
    setLocating(true);
    try {
      const { status, canAskAgain } =
        await Location.requestForegroundPermissionsAsync();
      if (status !== "granted") {
        if (!canAskAgain) {
          Alert.alert(
            "Location is off",
            "Enable location access for Rumio in Settings to find trails near you.",
            [
              { text: "Not now", style: "cancel" },
              { text: "Open settings", onPress: () => Linking.openSettings() },
            ],
          );
        }
        return;
      }
      const loc = await Location.getCurrentPositionAsync({
        accuracy: Location.Accuracy.Balanced,
      });
      setNearMe(true);
      setFilters((f) => ({
        ...f,
        near: `${loc.coords.longitude},${loc.coords.latitude}`,
        radius_km: 25,
      }));
    } catch {
      Alert.alert("Location error", "Couldn't get your location. Try again.");
    } finally {
      setLocating(false);
    }
  }

  const selectedTags = filters.tags ? filters.tags.split(",") : [];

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
        setOfflineMode(false);
      } catch {
        if (id !== reqId.current) return;
        if (reset) {
          // Offline fallback: show downloaded routes so the app stays useful
          // and the user can reach their offline-saved trails with no signal.
          const downloads = await listOfflineRoutes().catch(() => []);
          if (id !== reqId.current) return;
          if (downloads.length > 0) {
            setRoutes(downloads);
            setOfflineMode(true);
            setError(false);
            setHasNext(false);
          } else {
            setRoutes([]);
            setError(true);
          }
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

  function num(v: string): number | undefined {
    return v ? Number(v) : undefined;
  }

  function applyTextFilters() {
    setFilters((f) => ({
      ...f,
      search: searchText || undefined,
      min_distance: num(minDist),
      max_distance: num(maxDist),
      min_elevation: num(minElev),
      max_elevation: num(maxElev),
    }));
  }

  function setChip(
    key: "activity_type" | "difficulty" | "route_type",
    value?: string
  ) {
    setFilters((f) => ({ ...f, [key]: f[key] === value ? undefined : value }));
  }

  function setRating(value: number) {
    setFilters((f) => ({
      ...f,
      min_rating: f.min_rating === value ? undefined : value,
    }));
  }

  function toggleTag(slug: string) {
    setFilters((f) => {
      const current = f.tags ? f.tags.split(",") : [];
      const next = current.includes(slug)
        ? current.filter((t) => t !== slug)
        : [...current, slug];
      return { ...f, tags: next.length ? next.join(",") : undefined };
    });
  }

  function setOrdering(value: string) {
    setFilters((f) => ({ ...f, ordering: value }));
  }

  // Count of active "More filters" selections, for the toggle badge.
  const advancedCount =
    (filters.route_type ? 1 : 0) +
    (filters.min_rating ? 1 : 0) +
    selectedTags.length +
    (filters.min_distance != null || filters.max_distance != null ? 1 : 0) +
    (filters.min_elevation != null || filters.max_elevation != null ? 1 : 0);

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
            style={[styles.viewToggle, nearMe && styles.viewToggleActive]}
            onPress={toggleNearMe}
            accessibilityRole="button"
            accessibilityState={{ selected: nearMe }}
            accessibilityLabel="Trails near me"
          >
            {locating ? (
              <ActivityIndicator size="small" color="#15803d" />
            ) : (
              <Ionicons
                name="locate"
                size={20}
                color={nearMe ? "#fff" : "#15803d"}
              />
            )}
          </Pressable>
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

        <View style={styles.sortRow}>
          <Ionicons name="swap-vertical" size={14} color="#6b7280" />
          <ScrollView horizontal showsHorizontalScrollIndicator={false}>
            {ROUTE_ORDERING.map((o) => (
              <Chip
                key={o.value}
                label={o.label}
                active={(filters.ordering ?? "recent") === o.value}
                onPress={() => setOrdering(o.value)}
              />
            ))}
          </ScrollView>
        </View>

        <Pressable
          style={styles.moreToggle}
          onPress={() => setShowMore((s) => !s)}
          accessibilityRole="button"
          accessibilityState={{ expanded: showMore }}
          accessibilityLabel="Toggle more filters"
        >
          <Ionicons
            name={showMore ? "chevron-up" : "chevron-down"}
            size={16}
            color="#15803d"
          />
          <Text style={styles.moreText}>
            More filters{advancedCount > 0 ? ` (${advancedCount})` : ""}
          </Text>
        </Pressable>

        {showMore && (
          <View style={styles.more}>
            <Text style={styles.groupLabel}>Route type</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.chips}>
              {Object.entries(ROUTE_TYPE_LABELS).map(([k, label]) => (
                <Chip
                  key={k}
                  label={label}
                  active={filters.route_type === k}
                  onPress={() => setChip("route_type", k)}
                />
              ))}
            </ScrollView>

            <Text style={styles.groupLabel}>Minimum rating</Text>
            <View style={styles.chipsWrap}>
              {RATINGS.map((r) => (
                <Chip
                  key={r}
                  label={`${r}★+`}
                  active={filters.min_rating === r}
                  onPress={() => setRating(r)}
                />
              ))}
            </View>

            <Text style={styles.groupLabel}>Tags</Text>
            <View style={styles.chipsWrap}>
              {Object.entries(ROUTE_TAGS).map(([k, label]) => (
                <Chip
                  key={k}
                  label={label}
                  active={selectedTags.includes(k)}
                  onPress={() => toggleTag(k)}
                />
              ))}
            </View>

            <Text style={styles.groupLabel}>Distance (km)</Text>
            <View style={styles.rangeRow}>
              <TextInput
                style={styles.range}
                placeholder="Min"
                keyboardType="numeric"
                value={minDist}
                onChangeText={setMinDist}
              />
              <TextInput
                style={styles.range}
                placeholder="Max"
                keyboardType="numeric"
                value={maxDist}
                onChangeText={setMaxDist}
              />
            </View>

            <Text style={styles.groupLabel}>Elevation gain (m)</Text>
            <View style={styles.rangeRow}>
              <TextInput
                style={styles.range}
                placeholder="Min"
                keyboardType="numeric"
                value={minElev}
                onChangeText={setMinElev}
              />
              <TextInput
                style={styles.range}
                placeholder="Max"
                keyboardType="numeric"
                value={maxElev}
                onChangeText={setMaxElev}
              />
              <Pressable style={styles.apply} onPress={applyTextFilters}>
                <Text style={styles.applyText}>Apply</Text>
              </Pressable>
            </View>
          </View>
        )}
      </View>

      {offlineMode && (
        <Text style={styles.offlineBanner}>
          You&apos;re offline — showing your downloaded routes.
        </Text>
      )}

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
  viewToggleActive: { backgroundColor: "#15803d" },
  chips: { paddingHorizontal: 12, paddingVertical: 6 },
  chipsWrap: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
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
  sortRow: { flexDirection: "row", alignItems: "center", gap: 4, paddingLeft: 12 },
  moreToggle: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  moreText: { color: "#15803d", fontWeight: "600", fontSize: 13 },
  more: { paddingBottom: 8, borderTopWidth: 1, borderTopColor: "#f3f4f6" },
  groupLabel: {
    fontSize: 12,
    fontWeight: "700",
    color: "#6b7280",
    paddingHorizontal: 12,
    marginTop: 8,
  },
  rangeRow: { flexDirection: "row", gap: 8, paddingHorizontal: 12, paddingVertical: 6 },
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
  offlineBanner: {
    backgroundColor: "#fef3c7",
    color: "#92400e",
    fontSize: 13,
    fontWeight: "600",
    textAlign: "center",
    paddingVertical: 8,
    paddingHorizontal: 16,
  },
  empty: { textAlign: "center", color: "#6b7280", marginTop: 40 },
  emptyBox: { alignItems: "center", gap: 12, marginTop: 40 },
});
