import { Ionicons } from "@expo/vector-icons";
import * as Location from "expo-location";
import { useRouter } from "expo-router";
import { useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  View,
} from "react-native";

import { useSafeAreaInsets } from "react-native-safe-area-context";

import { RangeSlider } from "@/components/RangeSlider";
import { listRoutes } from "@/lib/api";
import { DOG_FILTERS, dogFilterCount, isHotDay, processionaryPeak, type DogFilterKey } from "@/lib/dogFilters";
import { getLanguage, t, tx, useLang } from "@/lib/i18n";
import { getPrefs } from "@/lib/prefs";
import { getWeather } from "@/lib/weather";
import { usePremium } from "@/lib/premium";
import { colors, radius, spacing } from "@/lib/theme";
import {
  ACTIVITY_ICONS,
  ACTIVITY_LABELS,
  DIFFICULTY_LABELS,
  DISTANCE_MAX_KM,
  ELEVATION_MAX_M,
  MONTHS,
  ROUTE_ORDERING,
  ROUTE_TAGS,
  type RouteFilters,
} from "@/lib/types";

const RATINGS = [3, 4] as const;
/** "Cerca de ti": how far the start may be from where you are. */
export const NEAR_RADII = [25, 50, 100, 200] as const;

type Props = {
  visible: boolean;
  initial: RouteFilters;
  onClose: () => void;
  onApply: (filters: RouteFilters) => void;
};

/**
 * Wikiloc-style full-screen filter sheet: activity, distance/elevation range
 * sliders, difficulty grid, "only loops", tags, rating, sort, plus the
 * premium-gated "authors you follow" and "time of year" filters. Edits a local
 * draft and only commits on Apply; the footer shows a live result count.
 */
export function FilterSheet({ visible, initial, onClose, onApply }: Props) {
  // The header used a fixed top padding: on phones with a tall status bar the
  // close and reset buttons ended up under it and couldn't be tapped.
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const isPremium = usePremium();
  useLang();
  const [draft, setDraft] = useState<RouteFilters>(initial);

  // Reset the draft to the live filters each time the sheet opens. Done with
  // the "store previous prop" render-time pattern (not an effect) so the draft
  // is correct on the first render after opening, with no extra paint.
  const [wasVisible, setWasVisible] = useState(visible);
  if (visible !== wasVisible) {
    setWasVisible(visible);
    if (visible) setDraft(initial);
  }

  const distLower = draft.min_distance ?? 0;
  const distUpper = draft.max_distance ?? DISTANCE_MAX_KM;
  const elevLower = draft.min_elevation ?? 0;
  const elevUpper = draft.max_elevation ?? ELEVATION_MAX_M;
  const selectedTags = draft.tags ? draft.tags.split(",") : [];
  const selectedMonths = draft.month
    ? draft.month.split(",").map(Number)
    : [];

  function patch(p: Partial<RouteFilters>) {
    setDraft((d) => ({ ...d, ...p }));
  }

  function setDistance(lo: number, hi: number) {
    patch({
      min_distance: lo > 0 ? lo : undefined,
      max_distance: hi < DISTANCE_MAX_KM ? hi : undefined,
    });
  }
  // "Cerca de ti" is how far the route is from you — a different thing from
  // the route's own length above it (people set 0–100 km there expecting this).
  const [locating, setLocating] = useState(false);
  async function setNear(km: number | null) {
    if (km == null) {
      setDraft((d) => {
        const { near, radius_km, ...rest } = d;
        void near;
        void radius_km;
        return { ...rest, ordering: rest.ordering === "near" ? "recent" : rest.ordering };
      });
      return;
    }
    let near = draft.near;
    if (!near) {
      setLocating(true);
      try {
        const { status } = await Location.requestForegroundPermissionsAsync();
        if (status !== "granted") return;
        const loc = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
        near = `${loc.coords.longitude},${loc.coords.latitude}`;
      } catch {
        return;
      } finally {
        setLocating(false);
      }
    }
    patch({ near, radius_km: km, ordering: "near" });
  }

  function setElevation(lo: number, hi: number) {
    patch({
      min_elevation: lo > 0 ? lo : undefined,
      max_elevation: hi < ELEVATION_MAX_M ? hi : undefined,
    });
  }

  function toggleSingle(key: "activity_type" | "difficulty" | "route_type", value: string) {
    patch({ [key]: draft[key] === value ? undefined : value } as Partial<RouteFilters>);
  }
  function toggleTag(slug: string) {
    const next = selectedTags.includes(slug)
      ? selectedTags.filter((t) => t !== slug)
      : [...selectedTags, slug];
    patch({ tags: next.length ? next.join(",") : undefined });
  }
  function toggleMonth(m: number) {
    const next = selectedMonths.includes(m)
      ? selectedMonths.filter((x) => x !== m)
      : [...selectedMonths, m].sort((a, b) => a - b);
    patch({ month: next.length ? next.join(",") : undefined });
  }

  // A premium-gated control: if the user isn't premium, bounce to the upsell
  // instead of toggling. Returns true when the action should proceed.
  function gate(): boolean {
    if (isPremium) return true;
    onClose();
    router.push("/(tabs)/premium");
    return false;
  }

  function toggleDog(key: DogFilterKey) {
    const on = !draft[key];
    if (key !== "dogs_today") return patch({ [key]: on || undefined });
    patch({ dogs_today: on || undefined, dogs_hot: undefined });
    if (!on) return;
    // "Apta hoy" asks for water when it's hot: today's temperature where you are.
    void (async () => {
      try {
        const { status } = await Location.getForegroundPermissionsAsync();
        if (status !== "granted") return;
        const pos = await Location.getLastKnownPositionAsync();
        if (!pos) return;
        const w = await getWeather(pos.coords.latitude, pos.coords.longitude);
        if (w) setDraft((d) => (d.dogs_today ? { ...d, dogs_hot: isHotDay(new Date(), w.temperature) } : d));
      } catch {
        // Fall back to the month (isHotDay without a temperature).
      }
    })();
  }

  function reset() {
    setDraft({ ordering: draft.ordering ?? "recent" });
  }

  // Live result count for the Apply button — debounced so dragging a slider
  // doesn't spam the API. Ignores stale responses via a monotonic id.
  const [count, setCount] = useState<number | null>(null);
  const [counting, setCounting] = useState(false);
  const reqId = useRef(0);
  useEffect(() => {
    if (!visible) return;
    const id = ++reqId.current;
    const t = setTimeout(async () => {
      if (id === reqId.current) setCounting(true);
      try {
        const data = await listRoutes({ ...draft, page: 1 });
        if (id === reqId.current) setCount(data.count);
      } catch {
        if (id === reqId.current) setCount(null);
      } finally {
        if (id === reqId.current) setCounting(false);
      }
    }, 350);
    return () => clearTimeout(t);
  }, [draft, visible]);

  // React Compiler memoizes this automatically; a manual useMemo over
  // render-created arrays trips preserve-manual-memoization.
  let activeCount = 0;
  if (draft.activity_type) activeCount++;
  if (draft.difficulty) activeCount++;
  if (draft.route_type) activeCount++;
  if (draft.min_rating) activeCount++;
  if (selectedTags.length) activeCount++;
  if (draft.min_distance != null || draft.max_distance != null) activeCount++;
  if (draft.near) activeCount++;
  if (draft.min_elevation != null || draft.max_elevation != null) activeCount++;
  if (draft.following) activeCount++;
  if (selectedMonths.length) activeCount++;
  activeCount += dogFilterCount(draft);
  const hasDogs = getPrefs().dogs > 0;
  const now = new Date();
  const todayHint = [
    tx("dogs allowed", "perros permitidos"),
    tx("no warnings from other walkers", "sin avisos de otros senderistas"),
    ...(draft.dogs_hot ?? isHotDay(now) ? [tx("water on the way (it's hot)", "agua en el camino (hace calor)")] : []),
    ...(processionaryPeak(now) ? [tx("no pine woods (processionary)", "sin pinar (procesionaria)")] : []),
  ].join(" · ");

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <View style={styles.container}>
        <View style={[styles.header, { paddingTop: Math.max(insets.top, spacing.lg) + spacing.md }]}>
          <Pressable
            onPress={onClose}
            hitSlop={12}
            accessibilityRole="button"
            accessibilityLabel={t("f.close")}
          >
            <Ionicons name="close" size={26} color={colors.text} />
          </Pressable>
          <Text style={styles.headerTitle}>{t("f.title")}</Text>
          <Pressable onPress={reset} hitSlop={12} accessibilityRole="button">
            <Text style={styles.reset}>{t("f.reset")}</Text>
          </Pressable>
        </View>

        <ScrollView contentContainerStyle={styles.body}>
          {/* Activity */}
          <Section title={t("f.activity")}>
            <View style={styles.grid}>
              {Object.entries(ACTIVITY_LABELS).map(([k, label]) => {
                const active = draft.activity_type === k;
                return (
                  <Pressable
                    key={k}
                    onPress={() => toggleSingle("activity_type", k)}
                    style={[styles.gridItem, active && styles.gridItemActive]}
                    accessibilityRole="button"
                    accessibilityState={{ selected: active }}
                  >
                    <Ionicons
                      name={ACTIVITY_ICONS[k] ?? "navigate-outline"}
                      size={18}
                      color={active ? colors.primary : colors.textMuted}
                    />
                    <Text
                      style={[styles.gridText, active && styles.gridTextActive]}
                    >
                      {label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </Section>

          {/* How far from you */}
          <Section title={tx("Near you", "Cerca de ti")}>
            <View style={styles.wrap}>
              {[null, ...NEAR_RADII].map((km) => {
                const active = km == null ? !draft.near : Boolean(draft.near) && draft.radius_km === km;
                return (
                  <Pressable
                    key={km ?? "any"}
                    onPress={() => void setNear(km)}
                    disabled={locating}
                    style={[styles.chip, active && styles.chipActive]}
                    accessibilityRole="button"
                    accessibilityState={{ selected: active }}
                  >
                    <Text style={[styles.chipText, active && styles.chipTextActive]}>
                      {km == null ? tx("Anywhere", "Da igual") : tx(`Up to ${km} km`, `A ≤${km} km`)}
                    </Text>
                  </Pressable>
                );
              })}
              {locating ? <ActivityIndicator color={colors.primary} /> : null}
            </View>
          </Section>

          {/* Route length */}
          <Section title={t("f.distance")}>
            <RangeSlider
              min={0}
              max={DISTANCE_MAX_KM}
              step={5}
              lower={distLower}
              upper={distUpper}
              onChange={setDistance}
              formatValue={(v, isMax) =>
                `${isMax ? "+" : ""}${v} km`
              }
            />
          </Section>

          {/* Elevation gain */}
          <Section title={t("f.gain")}>
            <RangeSlider
              min={0}
              max={ELEVATION_MAX_M}
              step={50}
              lower={elevLower}
              upper={elevUpper}
              onChange={setElevation}
              formatValue={(v, isMax) =>
                `${isMax ? "+" : ""}${v.toLocaleString(getLanguage() === "es" ? "es-ES" : "en-GB")} m`
              }
            />
          </Section>

          {/* Difficulty */}
          <Section title={t("f.difficulty")}>
            <View style={styles.row4}>
              {Object.entries(DIFFICULTY_LABELS).map(([k, label]) => {
                const active = draft.difficulty === k;
                return (
                  <Pressable
                    key={k}
                    onPress={() => toggleSingle("difficulty", k)}
                    style={[styles.diff, active && styles.diffActive]}
                    accessibilityRole="button"
                    accessibilityState={{ selected: active }}
                  >
                    <Text
                      style={[styles.diffText, active && styles.diffTextActive]}
                    >
                      {label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </Section>

          {/* Route type */}
          <Section title={t("filter.type")}>
            <View style={styles.wrap}>
              {(["loop", "out_and_back", "point_to_point"] as const).map((k) => {
                const active = draft.route_type === k;
                return (
                  <Pressable
                    key={k}
                    onPress={() => toggleSingle("route_type", k)}
                    style={[styles.chip, active && styles.chipActive]}
                    accessibilityRole="button"
                    accessibilityState={{ selected: active }}
                  >
                    <Text style={[styles.chipText, active && styles.chipTextActive]}>
                      {t(`filter.type.${k}`)}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </Section>

          {/* Tags */}
          <Section title={t("f.features")}>
            <View style={styles.wrap}>
              {Object.entries(ROUTE_TAGS).map(([k, label]) => {
                const active = selectedTags.includes(k);
                return (
                  <Pressable
                    key={k}
                    onPress={() => toggleTag(k)}
                    style={[styles.chip, active && styles.chipActive]}
                    accessibilityRole="button"
                    accessibilityState={{ selected: active }}
                  >
                    <Text
                      style={[styles.chipText, active && styles.chipTextActive]}
                    >
                      {label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </Section>

          {/* With dogs: facts from OpenStreetMap stored per route */}
          <Section title={hasDogs ? tx("🐾 With your dogs", "🐾 Con tus perros") : tx("🐾 With dogs", "🐾 Con perros")}>
            <View style={styles.wrap}>
              {DOG_FILTERS.map((d) => {
                const active = Boolean(draft[d.key]);
                return (
                  <Pressable
                    key={d.key}
                    onPress={() => toggleDog(d.key)}
                    style={[styles.chip, active && styles.chipActive]}
                    accessibilityRole="button"
                    accessibilityState={{ selected: active }}
                  >
                    <Text style={[styles.chipText, active && styles.chipTextActive]}>
                      {d.icon} {d.label()}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
            <Text style={styles.dogHint}>
              {draft.dogs_today
                ? `${tx("Good today", "Apta hoy")}: ${todayHint}.`
                : tx(
                    "From the map (OpenStreetMap): routes not checked yet only show without these filters.",
                    "Según el mapa (OpenStreetMap): las rutas aún sin revisar solo salen sin estos filtros.",
                  )}
            </Text>
          </Section>

          {/* Minimum rating */}
          <Section title={t("f.rating")}>
            <View style={styles.wrap}>
              {RATINGS.map((r) => {
                const active = draft.min_rating === r;
                return (
                  <Pressable
                    key={r}
                    onPress={() =>
                      patch({ min_rating: active ? undefined : r })
                    }
                    style={[styles.chip, active && styles.chipActive]}
                    accessibilityRole="button"
                    accessibilityState={{ selected: active }}
                  >
                    <Text
                      style={[styles.chipText, active && styles.chipTextActive]}
                    >
                      {r}★+
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </Section>

          {/* Sort */}
          <Section title={t("f.sort")}>
            <View style={styles.wrap}>
              {[
                ...(draft.near ? [{ value: "near", label: tx("Closest", "Más cerca") }] : []),
                ...ROUTE_ORDERING,
              ].map((o) => {
                const active = (draft.ordering ?? "recent") === o.value;
                return (
                  <Pressable
                    key={o.value}
                    onPress={() => patch({ ordering: o.value })}
                    style={[styles.chip, active && styles.chipActive]}
                    accessibilityRole="button"
                    accessibilityState={{ selected: active }}
                  >
                    <Text
                      style={[styles.chipText, active && styles.chipTextActive]}
                    >
                      {o.label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </Section>

          {/* Premium: authors you follow */}
          <View style={styles.premiumCard}>
            {!isPremium && (
              <View style={styles.premiumBadge}>
                <Text style={styles.premiumBadgeText}>PREMIUM</Text>
              </View>
            )}
            <View style={styles.switchRow}>
              <Text style={styles.switchLabel}>{t("f.onlyFollowed")}</Text>
              <Switch
                accessibilityLabel={t("f.onlyFollowed")}
                value={Boolean(draft.following)}
                onValueChange={(on) => {
                  if (!on) return patch({ following: undefined });
                  if (gate()) patch({ following: true });
                }}
                trackColor={{ true: colors.primary, false: colors.border }}
                thumbColor="#ffffff"
              />
            </View>
          </View>

          {/* Premium: time of year */}
          <View style={styles.premiumCard}>
            {!isPremium && (
              <View style={styles.premiumBadge}>
                <Text style={styles.premiumBadgeText}>PREMIUM</Text>
              </View>
            )}
            <Text style={styles.sectionTitle}>{t("f.timeOfYear")}</Text>
            <View style={styles.months}>
              {MONTHS.map((m) => {
                const active = selectedMonths.includes(m.value);
                return (
                  <Pressable
                    key={m.value}
                    onPress={() => {
                      if (active) return toggleMonth(m.value);
                      if (gate()) toggleMonth(m.value);
                    }}
                    style={[styles.month, active && styles.monthActive]}
                    accessibilityRole="button"
                    accessibilityState={{ selected: active }}
                  >
                    <Text
                      style={[
                        styles.monthText,
                        active && styles.monthTextActive,
                      ]}
                    >
                      {m.label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </View>
        </ScrollView>

        <View style={[styles.footer, { paddingBottom: Math.max(insets.bottom, spacing.md) + spacing.md }]}>
          <Pressable
            style={styles.applyBtn}
            onPress={() => {
              onApply(draft);
              onClose();
            }}
            accessibilityRole="button"
          >
            {counting ? (
              <ActivityIndicator color={colors.white} />
            ) : (
              <Text style={styles.applyText}>
                {count != null
                  ? t("f.showN", {
                      n: count.toLocaleString(getLanguage() === "es" ? "es-ES" : "en-GB"),
                      unit: count === 1 ? t("f.trail") : t("f.trails"),
                    })
                  : t("f.showResults")}
                {activeCount > 0 ? ` · ${activeCount === 1 ? t("f.active1") : t("f.activeN", { n: activeCount })}` : ""}
              </Text>
            )}
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}

function Section({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <View style={styles.section}>
      <Text style={styles.sectionTitle}>{title}</Text>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bg },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: spacing.xl,
    paddingBottom: spacing.lg,
    backgroundColor: colors.surface,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  headerTitle: { fontSize: 18, fontWeight: "800", color: colors.text },
  reset: { fontSize: 15, fontWeight: "700", color: colors.primary },
  body: { padding: spacing.xl, gap: spacing.lg, paddingBottom: spacing.xxl },
  dogHint: { fontSize: 12, color: colors.textMuted, marginTop: spacing.sm, lineHeight: 17 },
  section: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    padding: spacing.xl,
    gap: spacing.md,
  },
  sectionTitle: { fontSize: 16, fontWeight: "800", color: colors.text },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: spacing.md },
  gridItem: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.chipBg,
  },
  gridItemActive: {
    backgroundColor: colors.primarySurface,
    borderColor: colors.primary,
  },
  gridText: { fontSize: 14, color: colors.textMuted, fontWeight: "600" },
  gridTextActive: { color: colors.primary, fontWeight: "700" },
  row4: { flexDirection: "row", gap: spacing.sm },
  diff: {
    flex: 1,
    paddingVertical: spacing.lg,
    borderRadius: radius.md,
    backgroundColor: colors.chipBg,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: "center",
  },
  diffActive: {
    backgroundColor: colors.primarySurface,
    borderColor: colors.primary,
  },
  diffText: {
    fontSize: 12,
    fontWeight: "700",
    color: colors.textMuted,
    textAlign: "center",
  },
  diffTextActive: { color: colors.primary },
  switchRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    paddingHorizontal: spacing.xl,
    paddingVertical: spacing.lg,
  },
  switchLabel: { fontSize: 16, fontWeight: "700", color: colors.text },
  wrap: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm },
  chip: {
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    backgroundColor: colors.surface,
  },
  chipActive: {
    backgroundColor: colors.primarySurface,
    borderColor: colors.primary,
  },
  chipText: { color: colors.textMuted, fontSize: 13, fontWeight: "600" },
  chipTextActive: { color: colors.primary, fontWeight: "700" },
  premiumCard: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: 1.5,
    borderColor: colors.accent,
    padding: spacing.xl,
    gap: spacing.md,
  },
  premiumBadge: {
    alignSelf: "flex-start",
    backgroundColor: colors.accent,
    borderRadius: radius.sm,
    paddingHorizontal: spacing.md,
    paddingVertical: 3,
  },
  premiumBadgeText: {
    color: colors.white,
    fontSize: 11,
    fontWeight: "800",
    letterSpacing: 0.5,
  },
  months: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm },
  month: {
    width: "23%",
    paddingVertical: spacing.lg,
    borderRadius: radius.md,
    backgroundColor: colors.chipBg,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: "center",
  },
  monthActive: {
    backgroundColor: colors.primarySurface,
    borderColor: colors.primary,
  },
  monthText: { fontSize: 13, fontWeight: "600", color: colors.textMuted },
  monthTextActive: { color: colors.primary, fontWeight: "700" },
  footer: {
    padding: spacing.xl,
    backgroundColor: colors.surface,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  applyBtn: {
    backgroundColor: colors.primary,
    borderRadius: radius.pill,
    paddingVertical: spacing.lg + 2,
    alignItems: "center",
    justifyContent: "center",
  },
  applyText: { color: colors.white, fontSize: 16, fontWeight: "800" },
});
