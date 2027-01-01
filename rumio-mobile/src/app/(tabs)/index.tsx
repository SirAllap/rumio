import { displayTitle } from "@/lib/routeText";
import { Ionicons } from "@expo/vector-icons";
import * as Location from "expo-location";
import { Image } from "expo-image";
import { useFocusEffect, useRouter } from "expo-router";
import { useCallback, useMemo, useState } from "react";
import { Linking, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { DayStrip } from "@/components/DayStrip";
import { FeaturedRoutes } from "@/components/FeaturedRoutes";
import { HeaderBell } from "@/components/HeaderBell";
import { NextOuting } from "@/components/outing/NextOuting";
import { usePlanner } from "@/components/outing/usePlanner";
import { Reasons, RouteRow, routeFacts } from "@/components/RouteRow";
import { UpdateBanner } from "@/components/UpdateBanner";
import { Button, LoadingState } from "@/components/ui";
import { type ActiveNav, loadActiveNav } from "@/lib/activeNav";
import { formatDistance, formatDuration, routeMinutes } from "@/lib/format";
import { tx, useLang } from "@/lib/i18n";
import { upcoming, useOutings } from "@/lib/outings";
import { listAllPending } from "@/lib/pendingPhotos";
import { dayName, dayPhrase, dedupe, defaultDay, matchesWants, nextDays, type DayPick, rankForDay, type Want, WANTS, weatherLine } from "@/lib/pickForDay";
import { colors, getBrandText, radius, spacing } from "@/lib/theme";
import { useNow } from "@/lib/useNow";
import { bestDay } from "@/lib/weekend";
import { useDays, useMyLists, usePos, useRoutePool } from "@/lib/useRoutePool";

const PER_PAGE = 3;

/**
 * Home: decides for you. What you have planned or under way, and for the day
 * you choose, the three walks that suit it best from here, saying why.
 */
export default function HomeScreen() {
  useLang();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const now = useNow();
  const [chosen, setDay] = useState<string | null>(null);
  // Left open overnight: yesterday can't be planned.
  const day = chosen && chosen >= nextDays(now, 1)[0] ? chosen : defaultDay(now);
  const [wants, setWants] = useState<Want[]>([]);
  const [page, setPage] = useState(0);
  const [active, setActive] = useState<ActiveNav | null>(null);
  const [pending, setPending] = useState(0);
  const [refreshing, setRefreshing] = useState(false);
  const outings = useOutings();
  const lists = useMyLists();
  const { pos, refresh: refreshPos } = usePos();
  const pool = useRoutePool(pos, lists);
  const here = useDays(pos);
  const planner = usePlanner();

  useFocusEffect(
    useCallback(() => {
      let alive = true;
      void loadActiveNav().then((a) => alive && setActive(a));
      void listAllPending().then((l) => alive && setPending(l.length));
      return () => {
        alive = false;
      };
    }, []),
  );

  const { poolFor, dogs, maxDriveMin } = pool;
  const picks = useMemo<DayPick[]>(
    () => dedupe(rankForDay(poolFor(day).filter((p) => matchesWants(p.route, wants)), { dogs, maxDriveMin })),
    [poolFor, day, wants, dogs, maxDriveMin],
  );
  const pages = Math.max(1, Math.ceil(Math.min(picks.length, PER_PAGE * 5) / PER_PAGE));
  const shown = picks.slice((page % pages) * PER_PAGE, (page % pages) * PER_PAGE + PER_PAGE);
  const [top, ...rest] = shown;
  const next = upcoming(outings, now).slice(0, 2);
  const warnDay = picks.length > 0 && !!picks[0].day && picks.slice(0, 3).every((p) => p.reasons[0]?.tone === "warn");
  const other = warnDay ? bestDay(here, now, day) : null;
  const betterDay = other && other.date !== day && weatherLine(other).tone !== "warn" ? other : null;

  const choose = (d: string) => {
    setDay(d);
    setPage(0);
  };
  const toggle = (w: Want) => {
    setWants((cur) =>
      cur.includes(w) ? cur.filter((x) => x !== w) : [...cur.filter((x) => !(w === "short" && x === "long") && !(w === "long" && x === "short")), w],
    );
    setPage(0);
  };

  async function allowLocation() {
    const r = await Location.requestForegroundPermissionsAsync().catch(() => null);
    if (r?.status === "granted") refreshPos();
    else if (r && !r.canAskAgain) void Linking.openSettings();
  }

  return (
    <View style={styles.screen}>
      <ScrollView
        contentContainerStyle={{ paddingTop: insets.top + spacing.lg, paddingBottom: spacing.xxl }}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => {
              setRefreshing(true);
              refreshPos();
              pool.refresh();
              void lists.reload().finally(() => setRefreshing(false));
            }}
          />
        }
      >
        <View style={styles.head}>
          <Text style={styles.h1} accessibilityRole="header">
            {tx("When are you going out?", "¿Cuándo salís?")}
          </Text>
          <HeaderBell />
        </View>

        <View style={styles.padX}>
          <UpdateBanner />
        </View>

        {active ? (
          <Pressable style={[styles.pad, styles.active]} onPress={() => router.push(`/route/${active.routeId}/navigate`)} accessibilityRole="button">
            <Ionicons name="play-circle" size={32} color="#ffffff" />
            <View style={{ flex: 1 }}>
              <Text style={styles.activeTitle}>{tx("Continue your route", "Continuar la ruta")}</Text>
              <Text style={styles.activeSub} numberOfLines={1}>
                {active.title} · {formatDistance(active.movedM / 1000)}
              </Text>
            </View>
          </Pressable>
        ) : null}

        <DayStrip days={nextDays(now, 7)} value={day} onChange={choose} forecast={here} now={now} />

        {next.length ? (
          <View style={[styles.padX, { gap: spacing.md, marginTop: spacing.xl }]}>
            {next.map((o) => (
              <NextOuting key={o.id} outing={o} now={now} />
            ))}
          </View>
        ) : null}

        <View style={[styles.padX, styles.section]}>
          <Text style={styles.h2} accessibilityRole="header">
            {titleFor(day, now)}
          </Text>
          {betterDay ? (
            <Pressable style={[styles.locate, { marginTop: spacing.md, marginBottom: 0 }]} onPress={() => choose(betterDay.date)} accessibilityRole="button">
              <Ionicons name={weatherLine(betterDay).icon as keyof typeof Ionicons.glyphMap} size={20} color={getBrandText()} />
              <Text style={styles.locateText}>
                {tx(`Bad weather. Better ${dayPhrase(betterDay.date, now)}: ${weatherLine(betterDay).text.toLowerCase()}`, `Mal tiempo. Mejor ${dayPhrase(betterDay.date, now)}: ${weatherLine(betterDay).text.toLowerCase()}`)}
              </Text>
              <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
            </Pressable>
          ) : warnDay ? (
            <Text style={styles.sub}>{tx("Bad weather for walking this day.", "Mal tiempo para andar ese día.")}</Text>
          ) : null}
        </View>

        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.wants}>
          {WANTS.map((w) => {
            const on = wants.includes(w.key);
            return (
              <Pressable
                key={w.key}
                onPress={() => toggle(w.key)}
                style={[styles.want, { backgroundColor: on ? colors.ink : colors.surface, borderColor: on ? colors.ink : colors.borderStrong }]}
                accessibilityRole="button"
                accessibilityState={{ selected: on }}
              >
                <Ionicons name={w.icon as keyof typeof Ionicons.glyphMap} size={17} color={on ? colors.onInk : getBrandText()} />
                <Text style={[styles.wantText, { color: on ? colors.onInk : colors.text }]}>{w.label()}</Text>
              </Pressable>
            );
          })}
        </ScrollView>

        <View style={styles.padX}>
          {pos === null ? (
            <Pressable style={styles.locate} onPress={allowLocation} accessibilityRole="button">
              <Ionicons name="navigate-outline" size={20} color={getBrandText()} />
              <Text style={styles.locateText}>
                {tx("Turn on location to see what's near you", "Activa la ubicación para ver lo que tenéis cerca")}
              </Text>
              <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
            </Pressable>
          ) : null}

          {top ? (
            <>
              <TopPick pick={top} onPlan={() => planner.plan(top.route, day)} />
              {rest.map((p, i) => (
                <View key={p.route.id} style={i < rest.length - 1 && styles.divider}>
                  <RouteRow route={p.route} reasons={p.reasons} />
                </View>
              ))}
              {pages > 1 ? (
                <Button
                  title={tx("Show me others", "Ver otras")}
                  icon="refresh"
                  variant="secondary"
                  fullWidth
                  onPress={() => setPage((n) => n + 1)}
                  style={{ marginTop: spacing.md }}
                />
              ) : null}
            </>
          ) : pool.loading ? (
            <LoadingState fill={false} />
          ) : (
            <View style={styles.none}>
              <Text style={styles.noneText}>
                {pool.failed
                  ? tx("No connection. Your downloaded routes are in My routes.", "Sin conexión. Tus rutas descargadas están en Mis rutas.")
                  : wants.length
                    ? tx("Nothing near you has all of that.", "No hay nada cerca con todo eso.")
                    : tx(`Nothing within ${formatDuration(maxDriveMin)} by car.`, `No hay nada a menos de ${formatDuration(maxDriveMin)} en coche.`)}
              </Text>
              {pool.failed ? (
                <Button title={tx("Go to My routes", "Ir a Mis rutas")} variant="secondary" onPress={() => router.push("/mine")} />
              ) : wants.length ? (
                <Button title={tx("Clear filters", "Quitar filtros")} variant="secondary" onPress={() => setWants([])} />
              ) : (
                <Button title={tx("Explore all routes", "Explorar todas")} variant="secondary" onPress={() => router.push("/explore")} />
              )}
            </View>
          )}

          {pending > 0 ? (
            <Pressable style={[styles.locate, { marginTop: spacing.xl }]} onPress={() => router.push("/pending-photos")} accessibilityRole="button">
              <Ionicons name="images-outline" size={20} color={getBrandText()} />
              <Text style={styles.locateText}>
                {pending === 1 ? tx("1 photo waiting to upload", "1 foto pendiente de subir") : tx(`${pending} photos waiting to upload`, `${pending} fotos pendientes de subir`)}
              </Text>
              <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
            </Pressable>
          ) : null}
        </View>

        <View style={{ marginTop: spacing.xxl }}>
          <FeaturedRoutes />
        </View>
      </ScrollView>
      {planner.sheet}
    </View>
  );
}

function titleFor(day: string, now: Date): string {
  const n = dayName(day, now).toLowerCase();
  return tx(`For ${n}`, n === "hoy" || n === "mañana" ? `Para ${n}` : `Para el ${n}`);
}

const roundQuarter = (min: number) => Math.round(min / 15) * 15;

/** The best one: a big picture, why, and "plan it". */
function TopPick({ pick, onPlan }: { pick: DayPick; onPlan: () => void }) {
  const router = useRouter();
  const r = pick.route;
  return (
    <View style={styles.top}>
      <Pressable onPress={() => router.push(`/route/${r.id}`)} accessibilityRole="button" accessibilityLabel={`${r.title}, ${routeFacts(r)}`}>
        {r.thumbnail ? (
          <Image key={r.id} recyclingKey={String(r.id)} source={{ uri: r.thumbnail }} style={styles.topImg} contentFit="cover" transition={150} />
        ) : (
          <View style={[styles.topImg, styles.topEmpty]}>
            <Ionicons name="map-outline" size={40} color={colors.icon} />
          </View>
        )}
        <View style={styles.topBody}>
          <Text style={styles.topTitle} numberOfLines={2}>
            {displayTitle(r.title)}
          </Text>
          <Text style={styles.topFacts}>{routeFacts(r)}</Text>
          <Reasons list={pick.reasons} max={5} />
          {pick.driveMin != null ? (
            <Text style={styles.topAway}>
              {tx("Away from home: about", "Fuera de casa: unas")} {formatDuration(roundQuarter(pick.driveMin * 2 + routeMinutes(r)))}
            </Text>
          ) : null}
        </View>
      </Pressable>
      <Button title={tx("Plan it", "Planear")} icon="calendar-outline" size="lg" fullWidth onPress={onPlan} style={{ marginHorizontal: spacing.lg, marginBottom: spacing.lg }} />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  padX: { paddingHorizontal: spacing.xl },
  pad: { marginHorizontal: spacing.xl, marginBottom: spacing.xl },
  head: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingLeft: spacing.xl, marginBottom: spacing.lg },
  h1: { flex: 1, fontSize: 28, fontWeight: "800", letterSpacing: -0.5, color: colors.text },
  section: { marginTop: spacing.xxl, marginBottom: spacing.lg },
  h2: { fontSize: 20, fontWeight: "800", letterSpacing: -0.3, color: colors.text },
  sub: { fontSize: 15, color: colors.textMuted, marginTop: 4 },
  active: { flexDirection: "row", alignItems: "center", gap: spacing.lg, padding: spacing.lg, borderRadius: radius.xl, backgroundColor: colors.primary },
  activeTitle: { fontSize: 17, fontWeight: "800", color: "#ffffff" },
  activeSub: { fontSize: 14, color: "#ffffff", marginTop: 2 },
  wants: { gap: 8, paddingHorizontal: spacing.xl, paddingBottom: spacing.xl },
  want: { flexDirection: "row", alignItems: "center", gap: 6, minHeight: 48, paddingHorizontal: 14, borderRadius: radius.pill, borderWidth: 1 },
  wantText: { fontSize: 14, fontWeight: "600" },
  locate: { flexDirection: "row", alignItems: "center", gap: 10, padding: spacing.lg, marginBottom: spacing.lg, borderRadius: radius.lg, backgroundColor: colors.primarySurface },
  locateText: { flex: 1, fontSize: 15, fontWeight: "600", color: colors.text },
  top: { borderRadius: radius.xl, overflow: "hidden", backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border },
  topImg: { width: "100%", height: 180, backgroundColor: colors.thumb },
  topEmpty: { alignItems: "center", justifyContent: "center" },
  topBody: { padding: spacing.lg, gap: 6 },
  topTitle: { fontSize: 20, fontWeight: "800", color: colors.text, lineHeight: 25 },
  topAway: { fontSize: 14, color: colors.textMuted },
  topFacts: { fontSize: 15, color: colors.textMuted },
  divider: { borderBottomWidth: 1, borderBottomColor: colors.border },
  none: { gap: spacing.lg, paddingVertical: spacing.xl, alignItems: "center" },
  noneText: { fontSize: 16, color: colors.textMuted, textAlign: "center" },
});
