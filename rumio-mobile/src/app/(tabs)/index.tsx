import { Ionicons } from "@expo/vector-icons";
import * as Location from "expo-location";
import { useFocusEffect } from "expo-router";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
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

import { useSafeAreaInsets } from "react-native-safe-area-context";

import { EdgeFade } from "@/components/EdgeFade";
import { useHideServerWakeBar } from "@/components/ServerWakeBar";
import { AdBanner } from "@/components/AdBanner";
import { HeaderBell } from "@/components/HeaderBell";
import { HeaderMapButton } from "@/components/HeaderMapButton";
import { getPrefs } from "@/lib/prefs";
import { FilterSheet } from "@/components/FilterSheet";
import { PopularRoutes } from "@/components/PopularRoutes";
import { formatDriveTime, RouteCard } from "@/components/RouteCard";
import { RoutesMap } from "@/components/RoutesMap";
import { SponsoredRow } from "@/components/SponsoredRow";
import { listRoutes, NetworkError, peek } from "@/lib/api";
import { DOG_FILTERS, dogFilterCount } from "@/lib/dogFilters";
import { geocodePlace } from "@/lib/geocode";
import { t, useLang, tx } from "@/lib/i18n";
import { haversine } from "@/lib/gpx";
import { routeMinutes } from "@/lib/format";
import { tripAdvice } from "@/lib/tripTiming";
import { driveFor, lastKnownPos, reachKm, useDriveTimes } from "@/lib/useDriveTimes";
import { listOfflineRoutes } from "@/lib/offline";
import { TodayCard } from "@/components/TodayCard";
import { FeaturedRoutes } from "@/components/FeaturedRoutes";
import { PROVINCE_LABELS } from "@/lib/regions";
import { colors, radius, spacing } from "@/lib/theme";
import {
  ACTIVITY_LABELS,
  DIFFICULTY_LABELS,
  MONTHS,
  ROUTE_TAGS,
  type RouteFilters,
  type RouteListItem,
} from "@/lib/types";

// Insert a banner ad after every Nth route in the list (free users only; the
// banner self-hides for Premium / when ads are unavailable).
const AD_INTERVAL = 8;

export default function ExploreScreen() {
  const insets = useSafeAreaInsets();
  const hasDogs = getPrefs().dogs > 0;
  const [todayLabel] = useState(() =>
    {
      const d = new Date().toLocaleDateString(tx("en-GB", "es-ES"), { weekday: "long", day: "numeric", month: "long" });
      return d.charAt(0).toUpperCase() + d.slice(1);
    },
  );
  useLang();
  const [routes, setRoutes] = useState<RouteListItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [page, setPage] = useState(1);
  const [hasNext, setHasNext] = useState(false);
  const [error, setError] = useState(false);
  // Why downloaded routes are showing instead of the live list: the server is
  // still waking up (free tier cold start), or there's really no connection.
  const [offlineMode, setOfflineMode] = useState<false | "waking" | "offline">(false);
  // Our own banner says it (with more detail): don't also show the app-wide bar.
  useHideServerWakeBar(offlineMode !== false);
  const [totalCount, setTotalCount] = useState<number | null>(null);

  // Monotonic request id: lets us ignore responses from superseded queries so a
  // slow earlier request can't clobber the results of a newer one.
  const reqId = useRef(0);

  // When a text search finds nothing we try it as a place name ("Andalucía") and
  // list the routes inside that area. Kept in a ref so "load more" keeps
  // paging the same area query.
  // The same mechanism widens "near me" when nothing is within 25 km, so the
  // button never leaves an empty list/map.
  const fallback = useRef<{ override: Partial<RouteFilters>; note: string } | null>(null);
  const [areaNote, setAreaNote] = useState<string | null>(null);

  const [searchText, setSearchText] = useState("");
  const [filtersOpen, setFiltersOpen] = useState(false);
  // Applied filters (drive the query). Default sort matches the API default.
  const [filters, setFilters] = useState<RouteFilters>({ ordering: "recent" });
  const [mapView, setMapView] = useState(false);
  const [nearMe, setNearMe] = useState(false);
  // Where the user is (when they've already allowed location), used to show how
  // far each route is. Read silently: asking is left to the "near me" button.
  const [myPos, setMyPos] = useState<{ latitude: number; longitude: number } | null>(null);
  const [locating, setLocating] = useState(false);
  // "Near me" from the chip may widen itself; a radius picked in Filters may not.
  const nearWiden = useRef(true);
  // How far you usually drive (Settings); re-read when coming back to the tab.
  const [maxDrive, setMaxDrive] = useState(getPrefs().maxDriveMin);
  useFocusEffect(useCallback(() => setMaxDrive(getPrefs().maxDriveMin), []));
  // Nothing asked for (no search, place or radius) and we know where you are:
  // recommend what's within your usual drive, closest first, instead of the
  // newest routes of the whole of Andalucía.
  const autoNear = Boolean(
    myPos && !filters.near && !filters.search && !filters.province && !filters.bbox && !filters.featured,
  );
  const query: RouteFilters = useMemo(
    () =>
      autoNear && myPos
        ? {
            ...filters,
            near: `${myPos.longitude.toFixed(3)},${myPos.latitude.toFixed(3)}`,
            radius_km: reachKm(maxDrive),
            ordering: (filters.ordering ?? "recent") === "recent" ? "near" : filters.ordering,
          }
        : filters,
    [autoNear, myPos, filters, maxDrive],
  );
  // Sort and split by "is the drive worth it?" when the list is about where you are.
  const nearMode = Boolean(query.near && myPos);

  // Pick up the user's last known position if location is already allowed, so
  // route cards can show a distance without asking for permission again.
  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const pos = await lastKnownPos();
        if (active && pos) setMyPos(pos);
      } catch {
        /* no position available: cards simply omit the distance */
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  async function toggleNearMe() {
    if (nearMe) {
      setNearMe(false);
      setFilters((f) => {
        const { near, radius_km, ...rest } = f;
        return { ...rest, ordering: rest.ordering === "near" ? "recent" : rest.ordering };
      });
      return;
    }
    setLocating(true);
    try {
      const { status, canAskAgain } =
        await Location.requestForegroundPermissionsAsync();
      if (status !== "granted") {
        if (!canAskAgain) {
          Alert.alert(t("r.locOff"), t("x.locOffNear"), [
            { text: t("r.notNow"), style: "cancel" },
            { text: t("r.openSettings"), onPress: () => Linking.openSettings() },
          ]);
        }
        return;
      }
      const loc = await Location.getCurrentPositionAsync({
        accuracy: Location.Accuracy.Balanced,
      });
      setNearMe(true);
      setMyPos({ latitude: loc.coords.latitude, longitude: loc.coords.longitude });
      setFilters((f) => ({
        ...f,
        near: `${loc.coords.longitude},${loc.coords.latitude}`,
        radius_km: 25,
        ordering: "near",
      }));
      nearWiden.current = true;
    } catch {
      Alert.alert(t("x.locError"), t("x.locErrorBody"));
    } finally {
      setLocating(false);
    }
  }

  const run = useCallback(
    async (nextPage: number) => {
      const reset = nextPage === 1;
      const id = ++reqId.current;
      // Same search as last time: show that list at once, refresh behind.
      const seen = reset ? peek(() => listRoutes({ ...query, page: 1 })) : undefined;
      if (seen) {
        setRoutes(seen.results);
        setHasNext(Boolean(seen.next));
        setTotalCount(seen.count);
        setError(false);
        setLoading(false);
      } else if (reset) {
        setLoading(true);
        setError(false);
      } else setLoadingMore(true);
      try {
        if (reset) {
          fallback.current = null;
          setAreaNote(null);
        }
        const fb = fallback.current;
        // Slow or no signal: after 4 s show the downloaded routes meanwhile, so
        // the app is usable at the trailhead; the real list replaces them if
        // the request does come back.
        const slow = reset && !seen
          ? setTimeout(() => {
              void listOfflineRoutes()
                .catch(() => [])
                .then((downloads) => {
                  if (id !== reqId.current || downloads.length === 0) return;
                  setRoutes(downloads);
                  setOfflineMode("waking");
                  setHasNext(false);
                  setLoading(false);
                });
            }, 4000)
          : null;
        let data;
        try {
          data = await listRoutes({ ...query, ...(fb?.override ?? {}), page: nextPage });
        } finally {
          if (slow) clearTimeout(slow);
        }
        if (id !== reqId.current) return; // superseded by a newer query
        if (reset && data.count === 0) {
          let found: { override: Partial<RouteFilters>; note: string } | null = null;
          let result = data;
          if (filters.search && !filters.bbox) {
            const place = await geocodePlace(filters.search);
            if (id !== reqId.current) return;
            if (place) {
              const override = { search: undefined, bbox: place.bbox };
              const inArea = await listRoutes({ ...filters, ...override, page: 1 });
              if (id !== reqId.current) return;
              if (inArea.count > 0) {
                found = { override, note: `in ${place.label}` };
                result = inArea;
              }
            }
          } else if (query.near && (autoNear || nearWiden.current)) {
            // Nothing within the default radius: widen until something shows up.
            // Not when the radius was chosen in Filters: that's a limit.
            for (const radius_km of [100, 300, 1000]) {
              if (radius_km <= (query.radius_km ?? 0)) continue;
              const wider = await listRoutes({ ...query, radius_km, page: 1 });
              if (id !== reqId.current) return;
              if (wider.count > 0) {
                found = { override: { radius_km }, note: `within ${radius_km} km` };
                result = wider;
                break;
              }
            }
          }
          if (found) {
            fallback.current = found;
            setAreaNote(found.note);
            data = result;
          }
        }
        setRoutes((prev) => (reset ? data.results : [...prev, ...data.results]));
        setHasNext(Boolean(data.next));
        setTotalCount(data.count);
        setPage(nextPage);
        setOfflineMode(false);
      } catch (err) {
        if (id !== reqId.current) return;
        // A timeout means we reached nothing in time (server asleep or very
        // slow); a hard network failure means the phone has no connection.
        const hardOffline = err instanceof NetworkError && !err.timeout;
        if (reset) {
          // Offline fallback: show downloaded routes so the app stays useful
          // and the user can reach their offline-saved trails with no signal.
          const downloads = await listOfflineRoutes().catch(() => []);
          if (id !== reqId.current) return;
          if (downloads.length > 0) {
            setRoutes(downloads);
            setOfflineMode(hardOffline ? "offline" : "waking");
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
    [filters, query, autoNear]
  );

  useEffect(() => {
    run(1);
  }, [run]);

  function applySearch(text: string = searchText) {
    const next = text.trim() || undefined;
    // No-op when unchanged so we don't re-query (and re-render) needlessly.
    setFilters((f) => (f.search === next ? f : { ...f, search: next }));
  }

  // Apply the quick search as the user types (debounced). Clearing the box
  // applies at once, so deleting the text always brings the full list back
  // instead of leaving the previous (possibly empty) result on screen.
  useEffect(() => {
    if (!searchText.trim()) {
      applySearch("");
      return;
    }
    const t = setTimeout(() => applySearch(searchText), 400);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchText]);

  function setProvince(value: string) {
    setFilters((f) => ({ ...f, province: f.province === value ? undefined : value }));
  }

  function setActivity(value: string) {
    setFilters((f) => ({
      ...f,
      activity_type: f.activity_type === value ? undefined : value,
    }));
  }

  // Number of applied filters beyond search/sort, for the Filters button badge.
  const advancedCount = useMemo(() => {
    let n = 0;
    if (filters.activity_type) n++;
    if (filters.difficulty) n++;
    if (filters.route_type) n++;
    if (filters.min_rating) n++;
    if (filters.tags) n++;
    if (filters.min_distance != null || filters.max_distance != null) n++;
    if (filters.min_elevation != null || filters.max_elevation != null) n++;
    if (filters.following) n++;
    if (filters.month) n++;
    n += dogFilterCount(filters);
    return n;
  }, [filters]);

  // Human-readable active-filter pills (with one-tap removal).
  const activePills = useMemo(() => buildPills(filters), [filters]);
  function removePill(p: Pill) {
    if (p.key === "near") setNearMe(false);
    setFilters((f) => ({ ...f, ...p.clear }));
  }

  function loadMore() {
    if (hasNext && !loadingMore && !loading) run(page + 1);
  }

  // Interleave banner ads into the route list (free users) without disturbing
  // the underlying route data shape.
  type Row =
    | { type: "route"; route: RouteListItem }
    | { type: "ad"; key: string }
    | { type: "notWorth"; n: number };
  const [showNotWorth, setShowNotWorth] = useState(false);
  const distanceFromMe = useCallback(
    (r: RouteListItem): number | null => {
      const c = r.start_point?.coordinates;
      if (!myPos || !c) return null;
      return haversine(myPos, { latitude: c[1], longitude: c[0] }) / 1000;
    },
    [myPos],
  );
  // Driving time from here to each route, and whether it still fits today.
  const driveVersion = useDriveTimes(myPos, routes);
  const tripFor = useCallback(
    (r: RouteListItem) => {
      const km = distanceFromMe(r);
      const c = r.start_point?.coordinates;
      if (km == null || !c) return null;
      const drive = myPos ? driveFor(myPos, r) : null;
      if (!drive) return null;
      const advice = tripAdvice({
        now: new Date(),
        driveMin: drive.min,
        driveTomorrowMin: drive.tomorrow,
        walkMin: routeMinutes(r),
        lat: c[1],
        lng: c[0],
        featured: r.featured_rank != null,
        maxDriveMin: maxDrive,
      });
      return {
        driveMin: drive.min,
        estimated: drive.estimated,
        advice: advice.text,
        today: advice.when === "today" && advice.worth === "ok",
        worth: advice.worth,
      };
    },
    // driveVersion: new drive times arrived.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [myPos, distanceFromMe, driveVersion, maxDrive],
  );
  const rows: Row[] = useMemo(() => {
    const out: Row[] = [];
    let ordered = routes;
    let notWorth: RouteListItem[] = [];
    if (nearMode) {
      // Closest first; what isn't worth the drive from here goes to a folded
      // section at the end instead of being recommended.
      const drive = (r: RouteListItem) => tripFor(r)?.driveMin ?? Infinity;
      const sorted = [...routes].sort((a, b) => drive(a) - drive(b));
      ordered = sorted.filter((r) => (tripFor(r)?.worth ?? "ok") === "ok");
      notWorth = sorted.filter((r) => (tripFor(r)?.worth ?? "ok") !== "ok");
    }
    ordered.forEach((r, i) => {
      out.push({ type: "route", route: r });
      if ((i + 1) % AD_INTERVAL === 0) out.push({ type: "ad", key: `ad-${i}` });
    });
    if (notWorth.length) {
      out.push({ type: "notWorth", n: notWorth.length });
      if (showNotWorth) notWorth.forEach((r) => out.push({ type: "route", route: r }));
    }
    return out;
  }, [routes, nearMode, tripFor, showNotWorth]);

  const noFilters = advancedCount === 0 && !filters.search && !nearMe;

  return (
    <View style={styles.container}>
      <View style={[styles.filters, { paddingTop: insets.top + spacing.md }]}>
        <View style={styles.hero}>
          <View style={{ flex: 1 }}>
            <Text style={styles.heroDate}>{todayLabel}</Text>
            <Text style={styles.heroTitle}>{tx("Where to today?", "¿A dónde vamos hoy?")}</Text>
          </View>
          <HeaderMapButton />
          <HeaderBell />
        </View>
        <View style={styles.searchRow}>
          <View style={styles.searchBox}>
            <Ionicons name="search" size={18} color={colors.textFaint} />
            <TextInput
              style={styles.search}
              placeholder={t("x.find")}
              placeholderTextColor={colors.textFaint}
              value={searchText}
              onChangeText={setSearchText}
              onSubmitEditing={() => applySearch()}
              returnKeyType="search"
            />
          </View>

          <Pressable
            style={styles.iconBtn}
            onPress={() => setMapView((m) => !m)}
            accessibilityRole="button"
            accessibilityLabel={mapView ? t("x.showList") : t("x.showMap")}
          >
            <Ionicons name={mapView ? "list" : "map-outline"} size={20} color={colors.text} />
          </Pressable>
          <Pressable
            style={[styles.iconBtn, advancedCount > 0 && styles.iconBtnActive]}
            onPress={() => setFiltersOpen(true)}
            accessibilityRole="button"
            accessibilityLabel={t("x.openFilters")}
          >
            <Ionicons
              name="options-outline"
              size={20}
              color={advancedCount > 0 ? colors.onInk : colors.text}
            />
            {advancedCount > 0 && (
              <View style={styles.badge}>
                <Text style={styles.badgeText}>{advancedCount}</Text>
              </View>
            )}
          </Pressable>
        </View>

        <View>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          style={styles.chips}
          contentContainerStyle={styles.chipsContent}
          keyboardShouldPersistTaps="handled"
        >
          <Chip
            label={tx("Near me", "Cerca de mí")}
            icon={locating ? undefined : "navigate"}
            loading={locating}
            active={nearMe}
            onPress={toggleNearMe}
          />
          {hasDogs ? (
            <Chip
              label={tx("🐾 Good for dogs today", "🐾 Apta hoy para perros")}
              active={Boolean(filters.dogs_today)}
              onPress={() => setFilters((f) => ({ ...f, dogs_today: f.dogs_today ? undefined : true, dogs_hot: undefined }))}
            />
          ) : null}
          {Object.entries(ACTIVITY_LABELS).map(([k, label]) => (
            <Chip
              key={k}
              label={label}
              active={filters.activity_type === k}
              onPress={() => setActivity(k)}
            />
          ))}
        </ScrollView>
        <EdgeFade />
        </View>

        {activePills.length > 0 && (
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            style={styles.pills}
            contentContainerStyle={styles.chipsContent}
          >
            {activePills.map((p) => (
              <Pressable
                key={p.key}
                style={styles.pill}
                onPress={() => removePill(p)}
                accessibilityRole="button"
                accessibilityLabel={tx(`Remove filter ${p.label}`, `Quitar filtro ${p.label}`)}
              >
                <Text style={styles.pillText}>{p.label}</Text>
                <Ionicons name="close" size={13} color={colors.primary} />
              </Pressable>
            ))}
          </ScrollView>
        )}
      </View>

      {offlineMode === "offline" && (
        <Text style={styles.offlineBanner}>{t("x.offline")}</Text>
      )}
      {offlineMode === "waking" && (
        <View style={styles.wakingBanner}>
          <ActivityIndicator size="small" color={colors.primary} />
          <Text style={styles.wakingText}>
            {tx(
              "Waking up the server (can take up to a minute) — your downloaded routes meanwhile.",
              "Despertando el servidor (puede tardar hasta un minuto). Mientras, tus rutas descargadas."
            )}
          </Text>
        </View>
      )}

      {loading ? (
        <ActivityIndicator style={{ marginTop: 32 }} color={colors.primary} />
      ) : mapView ? (
        <RoutesMap routes={routes} />
      ) : (
        <FlatList
          data={rows}
          keyExtractor={(row) =>
            row.type === "ad" ? row.key : row.type === "notWorth" ? "not-worth" : `r-${row.route.id}`
          }
          renderItem={({ item }) =>
            item.type === "ad" ? (
              <AdBanner />
            ) : item.type === "notWorth" ? (
              <Pressable
                style={styles.notWorth}
                onPress={() => setShowNotWorth((v) => !v)}
                accessibilityRole="button"
                accessibilityState={{ expanded: showNotWorth }}
              >
                <View style={{ flex: 1 }}>
                  <Text style={styles.notWorthTitle}>
                    {tx(`${item.n} more that aren't worth the drive`, `${item.n} más que no compensan desde aquí`)}
                  </Text>
                  <Text style={styles.notWorthSub}>
                    {tx(
                      `Too much driving for the walk, or beyond your ${formatDriveTime(maxDrive)} (Settings).`,
                      `Mucho coche para lo que se anda, o más lejos de tus ${formatDriveTime(maxDrive)} (Ajustes).`,
                    )}
                  </Text>
                </View>
                <Ionicons name={showNotWorth ? "chevron-up" : "chevron-down"} size={20} color={colors.textMuted} />
              </Pressable>
            ) : (
              <RouteCard
                route={item.route}
                distanceFromMeKm={distanceFromMe(item.route)}
                trip={tripFor(item.route)}
              />
            )
          }
          contentContainerStyle={styles.list}
          ListHeaderComponent={
            <View style={styles.listHeader}>
              <SponsoredRow />
              <Text style={styles.sectionLabel}>{tx("By province", "Por provincia")}</Text>
              {/* Edge to edge like the chips above (it used to be cut at the page margin). */}
              <View style={styles.provincesRow}>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.provinces}>
                  {Object.entries(PROVINCE_LABELS).map(([k, label]) => (
                    <Chip key={k} label={label} active={filters.province === k} onPress={() => setProvince(k)} />
                  ))}
                </ScrollView>
                <EdgeFade />
              </View>
              {noFilters ? (
                <>
                  <TodayCard />
                  <FeaturedRoutes />
                  <PopularRoutes />
                </>
              ) : null}
              {totalCount != null && !offlineMode && (
                <Text style={styles.count}>
                  {t("x.trails", { n: totalCount.toLocaleString() })}
                  {areaNote ? ` ${areaNote}` : ""}
                  {autoNear && !areaNote
                    ? tx(` · up to ${formatDriveTime(maxDrive)} by car`, ` · hasta ${formatDriveTime(maxDrive)} en coche`)
                    : ""}
                </Text>
              )}
            </View>
          }
          onEndReached={loadMore}
          onEndReachedThreshold={0.5}
          ListFooterComponent={
            loadingMore ? (
              <ActivityIndicator style={{ marginVertical: 16 }} color={colors.primary} />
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
                <Text style={styles.empty}>{t("x.loadError")}</Text>
                <Pressable accessibilityRole="button" style={styles.retry} onPress={() => run(1)}>
                  <Text style={styles.retryText}>{t("x.retry")}</Text>
                </Pressable>
              </View>
            ) : (
              <Text style={styles.empty}>{t("x.noMatch")}</Text>
            )
          }
        />
      )}

      <FilterSheet
        visible={filtersOpen}
        initial={filters}
        onClose={() => setFiltersOpen(false)}
        onApply={(next) => {
          setFilters(next);
          // Keep the quick search box in sync with the sheet's edits.
          setSearchText(next.search ?? "");
          // The sheet doesn't manage near-me; preserve whatever the toolbar set.
          setNearMe(Boolean(next.near));
          if (next.near && (next.near !== filters.near || next.radius_km !== filters.radius_km)) {
            nearWiden.current = false;
          }
          if (next.near) {
            const [lng, lat] = next.near.split(",").map(Number);
            if (Number.isFinite(lat) && Number.isFinite(lng)) setMyPos({ latitude: lat, longitude: lng });
          }
        }}
      />
    </View>
  );
}

type Pill = { key: string; label: string; clear: Partial<RouteFilters> };

// Build the removable summary pills from the applied filters.
function buildPills(f: RouteFilters): Pill[] {
  const pills: Pill[] = [];
  if (f.difficulty)
    pills.push({
      key: "difficulty",
      label: DIFFICULTY_LABELS[f.difficulty] ?? f.difficulty,
      clear: { difficulty: undefined },
    });
  if (f.route_type === "loop")
    pills.push({ key: "loop", label: t("x.loops"), clear: { route_type: undefined } });
  if (f.min_distance != null || f.max_distance != null)
    pills.push({
      key: "dist",
      label: tx(
        `Route ${f.min_distance ?? 0}–${f.max_distance ?? "200+"} km long`,
        `Ruta de ${f.min_distance ?? 0}–${f.max_distance ?? "200+"} km`,
      ),
      clear: { min_distance: undefined, max_distance: undefined },
    });
  if (f.near && f.radius_km)
    pills.push({
      key: "near",
      label: tx(`Within ${f.radius_km} km of you`, `A ≤${f.radius_km} km de ti`),
      clear: { near: undefined, radius_km: undefined, ordering: f.ordering === "near" ? "recent" : f.ordering },
    });
  if (f.min_elevation != null || f.max_elevation != null)
    pills.push({
      key: "elev",
      label: `${f.min_elevation ?? 0}–${f.max_elevation ?? "2000+"} m`,
      clear: { min_elevation: undefined, max_elevation: undefined },
    });
  if (f.min_rating)
    pills.push({
      key: "rating",
      label: `${f.min_rating}★+`,
      clear: { min_rating: undefined },
    });
  if (f.tags)
    f.tags.split(",").forEach((t) =>
      pills.push({
        key: `tag-${t}`,
        label: ROUTE_TAGS[t] ?? t,
        clear: {
          tags:
            f.tags!
              .split(",")
              .filter((x) => x !== t)
              .join(",") || undefined,
        },
      }),
    );
  if (f.following)
    pills.push({
      key: "following",
      label: t("x.following"),
      clear: { following: undefined },
    });
  for (const d of DOG_FILTERS)
    if (f[d.key])
      pills.push({
        key: d.key,
        label: `${d.icon} ${d.label()}`,
        clear: d.key === "dogs_today" ? { dogs_today: undefined, dogs_hot: undefined } : { [d.key]: undefined },
      });
  if (f.month) {
    const labels = f.month
      .split(",")
      .map((m) => MONTHS.find((x) => x.value === Number(m))?.label ?? m)
      .join(", ");
    pills.push({ key: "month", label: labels, clear: { month: undefined } });
  }
  return pills;
}

function Chip({
  label,
  active,
  onPress,
  icon,
  loading,
}: {
  label: string;
  active: boolean;
  onPress: () => void;
  icon?: keyof typeof Ionicons.glyphMap;
  loading?: boolean;
}) {
  return (
    <Pressable
      onPress={onPress}
      style={[styles.chip, active && styles.chipActive]}
      accessibilityRole="button"
      accessibilityState={{ selected: active }}
      accessibilityLabel={tx(`Filter by ${label}`, `Filtrar por ${label}`)}
    >
      {loading ? <ActivityIndicator size="small" color={active ? colors.onInk : colors.primary} /> : null}
      {icon ? <Ionicons name={icon} size={13} color={active ? colors.onInk : colors.primary} /> : null}
      <Text style={[styles.chipText, active && styles.chipTextActive]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  notWorth: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    padding: spacing.lg,
    marginBottom: spacing.lg,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderStyle: "dashed",
    borderColor: colors.border,
  },
  notWorthTitle: { fontSize: 15, fontWeight: "700", color: colors.text },
  notWorthSub: { fontSize: 12, color: colors.textMuted, marginTop: 2 },
  container: { flex: 1, backgroundColor: colors.bg },
  filters: { backgroundColor: colors.bg },
  hero: { flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: spacing.xl, paddingBottom: spacing.md },
  heroDate: { fontSize: 13, color: colors.textMuted, fontWeight: "600" },
  heroTitle: { fontSize: 23, fontWeight: "800", letterSpacing: -0.4, color: colors.text, marginTop: 1 },
  sectionLabel: { fontSize: 13, fontWeight: "800", color: colors.textMuted, textTransform: "uppercase", letterSpacing: 0.6, marginBottom: spacing.sm },
  provincesRow: { marginHorizontal: -spacing.xl, marginBottom: spacing.lg },
  provinces: { gap: spacing.sm, paddingHorizontal: spacing.xl },
  searchRow: {
    flexDirection: "row",
    gap: spacing.sm,
    paddingHorizontal: spacing.xl,
    alignItems: "center",
  },
  searchBox: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    height: 48,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md + 2,
    paddingHorizontal: spacing.lg,
    backgroundColor: colors.surface,
  },
  search: { flex: 1, fontSize: 15, color: colors.text },
  filterBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.xs,
    height: 44,
    paddingHorizontal: spacing.lg,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.primary,
    backgroundColor: colors.surface,
  },
  filterBtnActive: { backgroundColor: colors.primary },
  filterBtnText: { color: colors.primary, fontWeight: "700", fontSize: 14 },
  filterBtnTextActive: { color: colors.white },
  toolRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.md,
  },
  count: { fontSize: 13, color: colors.textFaint, fontWeight: "600", marginTop: spacing.md, marginBottom: spacing.sm },
  toolBtns: { flexDirection: "row", gap: spacing.md, marginLeft: "auto" },
  iconBtn: {
    width: 48,
    height: 48,
    borderRadius: radius.md + 2,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.surface,
  },
  badge: {
    position: "absolute",
    top: -4,
    right: -4,
    minWidth: 18,
    height: 18,
    borderRadius: 9,
    paddingHorizontal: 4,
    backgroundColor: colors.primary,
    alignItems: "center",
    justifyContent: "center",
  },
  badgeText: { color: colors.white, fontSize: 11, fontWeight: "800" },
  iconBtnActive: { backgroundColor: colors.ink, borderColor: colors.ink },
  chips: { paddingVertical: spacing.md, flexGrow: 0 },
  chipsContent: { paddingHorizontal: spacing.xl, gap: spacing.sm },
  chip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  chipActive: { backgroundColor: colors.ink, borderColor: colors.ink },
  chipText: { color: colors.text, fontSize: 13, fontWeight: "600" },
  chipTextActive: { color: colors.onInk, fontWeight: "700" },
  pills: { paddingBottom: spacing.md },
  pill: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.xs,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
    borderRadius: radius.pill,
    backgroundColor: colors.primarySurface,
    borderWidth: 1,
    borderColor: colors.primaryBorder,
  },
  pillText: { color: colors.primary, fontSize: 13, fontWeight: "700" },
  list: { paddingHorizontal: spacing.xl, paddingTop: spacing.sm, paddingBottom: spacing.xxl },
  // Keeps the header blocks (e.g. the "on your phone" carousel) off the first route card.
  listHeader: { marginBottom: spacing.lg },
  wakingBanner: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: spacing.sm,
    backgroundColor: colors.primarySurfaceFaint,
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.xl,
  },
  wakingText: { flexShrink: 1, color: colors.primary, fontSize: 13, fontWeight: "600" },
  offlineBanner: {
    backgroundColor: "#fef3c7",
    color: "#92400e",
    fontSize: 13,
    fontWeight: "600",
    textAlign: "center",
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.xl,
  },
  empty: { textAlign: "center", color: colors.textMuted, marginTop: 40 },
  emptyBox: { alignItems: "center", gap: spacing.lg, marginTop: 40 },
  retry: {
    height: 40,
    paddingHorizontal: 18,
    borderRadius: radius.md,
    backgroundColor: colors.primary,
    alignItems: "center",
    justifyContent: "center",
  },
  retryText: { color: colors.white, fontWeight: "700" },
});
