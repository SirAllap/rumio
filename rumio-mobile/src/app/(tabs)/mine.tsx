import { Ionicons } from "@expo/vector-icons";
import { useFocusEffect, useRouter } from "expo-router";
import { useCallback, useMemo, useState } from "react";
import { FlatList, Pressable, RefreshControl, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { NextOuting } from "@/components/outing/NextOuting";
import { useNow } from "@/lib/useNow";
import { usePlanner } from "@/components/outing/usePlanner";
import { RouteRow } from "@/components/RouteRow";
import { Button, LoadingState } from "@/components/ui";
import { useAuth } from "@/lib/auth";
import { formatDistance, formatDuration, routeMinutes } from "@/lib/format";
import { totalsOf } from "@/lib/history";
import { tx, useLang } from "@/lib/i18n";
import { listOfflineRoutes } from "@/lib/offline";
import { upcoming, useOutings } from "@/lib/outings";
import type { Reason } from "@/lib/pickForDay";
import { hasWater } from "@/lib/pickForDay";
import { getPrefs } from "@/lib/prefs";
import { colors, getBrandText, getLinkText, radius, spacing } from "@/lib/theme";
import type { RouteListItem } from "@/lib/types";
import { driveFor, useDriveTimes } from "@/lib/useDriveTimes";
import { useMyLists, usePos } from "@/lib/useRoutePool";

type Tab = "todo" | "done" | "phone";
type Sort = "recent" | "near" | "short";

const EMPTY: RouteListItem[] = [];

/** Everything of yours in one place: to do, done, and what's on the phone. */
export default function MyRoutesScreen() {
  useLang();
  const { user, loading: authLoading } = useAuth();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const lists = useMyLists();
  const outings = useOutings();
  const planner = usePlanner();
  const { pos } = usePos();
  const now = useNow();
  const [tab, setTab] = useState<Tab>("todo");
  const [sort, setSort] = useState<Sort>("recent");
  const [phone, setPhone] = useState<RouteListItem[]>(EMPTY);
  const [refreshing, setRefreshing] = useState(false);

  useFocusEffect(
    useCallback(() => {
      let alive = true;
      void listOfflineRoutes()
        .then((l) => alive && setPhone(l))
        .catch(() => undefined);
      return () => {
        alive = false;
      };
    }, []),
  );

  const { mine, saved, done } = lists;
  const todo = useMemo(() => {
    const finished = new Set(done.map((r) => r.id));
    const seen = new Set<number>();
    return [...mine, ...saved].filter((r) => !finished.has(r.id) && !seen.has(r.id) && !!seen.add(r.id));
  }, [mine, saved, done]);
  const list = tab === "todo" ? todo : tab === "done" ? done : phone;
  const drives = useDriveTimes(pos ?? null, tab === "todo" ? todo : EMPTY);
  const sorted = useMemo(() => {
    if (tab !== "todo" || sort === "recent") return list;
    const val = (r: RouteListItem) => (sort === "short" ? routeMinutes(r) : ((pos && driveFor(pos, r)?.min) ?? Infinity));
    return [...list].sort((a, b) => val(a) - val(b));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [list, tab, sort, pos, drives]);

  const onPhone = useMemo(() => new Set(phone.map((r) => r.id)), [phone]);
  const dogs = getPrefs().dogs;
  const reasonsOf = (r: RouteListItem): Reason[] => {
    if (tab !== "todo") return [];
    const out: Reason[] = [];
    if (dogs > 0 && r.dogs?.banned) out.push({ icon: "ban-outline", text: tx("No dogs", "Perros no"), tone: "warn" });
    const d = pos ? driveFor(pos, r) : null;
    if (d) out.push({ icon: "car-outline", text: formatDuration(d.min), tone: "plain" });
    if (hasWater(r)) out.push({ icon: "water-outline", text: tx("River or water", "Río o agua"), tone: "good" });
    if (onPhone.has(r.id)) out.push({ icon: "cloud-done-outline", text: tx("On the phone", "En el móvil"), tone: "plain" });
    return out;
  };

  const planned = upcoming(outings, now);
  const totals = totalsOf(done);
  const needsLogin = !user && !authLoading && tab !== "phone";

  return (
    <View style={styles.screen}>
      <FlatList
        data={needsLogin ? [] : sorted}
        keyExtractor={(r) => String(r.id)}
        contentContainerStyle={{ paddingTop: insets.top + spacing.lg, paddingHorizontal: spacing.xl, paddingBottom: spacing.xxl }}
        ItemSeparatorComponent={Separator}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => {
              setRefreshing(true);
              void lists.reload().finally(() => setRefreshing(false));
            }}
          />
        }
        renderItem={({ item }) => (
          <RouteRow
            route={item}
            reasons={reasonsOf(item)}
            right={
              tab === "todo" ? (
                <Pressable
                  onPress={() => planner.plan(item)}
                  style={({ pressed }) => [styles.planBtn, pressed && { opacity: 0.6 }]}
                  accessibilityRole="button"
                  accessibilityLabel={tx(`Plan ${item.title}`, `Planear ${item.title}`)}
                >
                  <Ionicons name="calendar-outline" size={22} color={getBrandText()} />
                </Pressable>
              ) : undefined
            }
          />
        )}
        ListHeaderComponent={
          <View>
            <View style={styles.head}>
              <Text style={styles.h1} accessibilityRole="header">
                {tx("My routes", "Mis rutas")}
              </Text>
              <Button title={tx("Import GPX", "Importar GPX")} icon="add" variant="secondary" onPress={() => router.push("/import-gpx")} />
            </View>

            {planned.length ? (
              <View style={{ gap: spacing.md, marginBottom: spacing.xl }}>
                {planned.map((o) => (
                  <NextOuting key={o.id} outing={o} now={now} />
                ))}
              </View>
            ) : null}

            <View style={styles.segment} accessibilityRole="tablist">
              {(
                [
                  ["todo", tx("To do", "Por hacer"), user ? todo.length : 0],
                  ["done", tx("Done", "Hechas"), user ? done.length : 0],
                  ["phone", tx("On the phone", "En el móvil"), phone.length],
                ] as [Tab, string, number][]
              ).map(([key, label, n]) => {
                const on = key === tab;
                return (
                  <Pressable key={key} onPress={() => setTab(key)} style={[styles.seg, on && { backgroundColor: colors.ink }]} accessibilityRole="tab" accessibilityState={{ selected: on }}>
                    <Text style={[styles.segText, { color: on ? colors.onInk : colors.textMuted }]} numberOfLines={1}>
                      {label}
                      {n ? ` ${n}` : ""}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            {tab === "todo" && todo.length > 2 ? (
              <View style={styles.sorts}>
                {(
                  [
                    ["recent", tx("Newest", "Últimas")],
                    ...(pos ? [["near", tx("Closest", "Más cerca")]] : []),
                    ["short", tx("Shortest", "Más cortas")],
                  ] as [Sort, string][]
                ).map(([key, label]) => (
                  <Pressable key={key} onPress={() => setSort(key)} hitSlop={8} style={styles.sort} accessibilityRole="button" accessibilityState={{ selected: sort === key }}>
                    <Text style={[styles.sortText, sort === key && { color: getLinkText(), fontWeight: "800" }]}>{label}</Text>
                  </Pressable>
                ))}
              </View>
            ) : null}

            {tab === "done" && done.length ? (
              <Pressable style={styles.totals} onPress={() => router.push("/history")} accessibilityRole="button">
                <Text style={styles.totalsText}>
                  {tx(
                    `${formatDistance(totals.km)} walked on ${done.length} route(s)`,
                    `${formatDistance(totals.km)} andados en ${done.length} ${done.length === 1 ? "ruta" : "rutas"}`,
                  )}
                </Text>
                <Text style={styles.link}>{tx("History", "Historial")}</Text>
              </Pressable>
            ) : null}
          </View>
        }
        ListEmptyComponent={
          lists.loading && tab !== "phone" ? (
            <LoadingState fill={false} />
          ) : (
            <Empty tab={tab} login={needsLogin} failed={lists.failed} />
          )
        }
      />
      {planner.sheet}
    </View>
  );
}

const Separator = () => <View style={styles.sep} />;

function Empty({ tab, login, failed }: { tab: Tab; login: boolean; failed: boolean }) {
  const router = useRouter();
  const text = login
    ? tx("Log in to see the routes you've saved and done.", "Entra en tu cuenta para ver tus rutas guardadas y hechas.")
    : failed && tab !== "phone"
      ? tx("No connection. Look in On the phone.", "Sin conexión. Mira en la pestaña En el móvil.")
      : tab === "todo"
        ? tx("Save a route or import a GPX and it will wait for you here.", "Guarda una ruta o importa un GPX y te esperará aquí.")
        : tab === "done"
          ? tx("The routes you finish show up here.", "Aquí aparecen las rutas que vais terminando.")
          : tx("Download a route from its page and it will open with no signal.", "Descarga una ruta desde su ficha y se abrirá sin cobertura.");
  return (
    <View style={styles.empty}>
      <Text style={styles.emptyText}>{text}</Text>
      {login ? (
        <Button title={tx("Log in", "Entrar")} onPress={() => router.push("/login")} />
      ) : (
        <Button title={tx("Find routes", "Buscar rutas")} variant="secondary" onPress={() => router.push("/explore")} />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  head: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: spacing.lg, marginBottom: spacing.xl },
  h1: { flex: 1, fontSize: 28, fontWeight: "800", letterSpacing: -0.5, color: colors.text },
  segment: { flexDirection: "row", backgroundColor: colors.chipBg, borderRadius: radius.lg, padding: 4, gap: 2 },
  seg: { flex: 1, minHeight: 48, alignItems: "center", justifyContent: "center", borderRadius: radius.md },
  segText: { fontSize: 14, fontWeight: "700" },
  sorts: { flexDirection: "row", gap: spacing.xl, marginTop: spacing.lg },
  sort: { minHeight: 32, justifyContent: "center" },
  sortText: { fontSize: 14, fontWeight: "600", color: colors.textMuted },
  totals: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", minHeight: 48, marginTop: spacing.md },
  totalsText: { fontSize: 15, color: colors.text, fontWeight: "600" },
  link: { fontSize: 15, fontWeight: "700", color: "#8e3a1f" },
  planBtn: { width: 48, height: 48, borderRadius: 24, alignItems: "center", justifyContent: "center", backgroundColor: colors.primarySurface },
  sep: { height: 1, backgroundColor: colors.border },
  empty: { alignItems: "center", gap: spacing.xl, paddingVertical: 48, paddingHorizontal: spacing.lg },
  emptyText: { fontSize: 16, lineHeight: 23, color: colors.textMuted, textAlign: "center" },
});
