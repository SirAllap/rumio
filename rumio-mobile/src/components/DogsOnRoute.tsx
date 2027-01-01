import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import { useEffect, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { useTrailInfo, type PlanRoute } from "@/components/DayPlanCard";
import { DogReports } from "@/components/DogReports";
import { InfoRow } from "@/components/InfoRow";
import { hasSession, postDogInfo } from "@/lib/api";
import { VetNearby } from "@/components/VetNearby";
import { useOffline } from "@/lib/connectivity";
import { dogNames } from "@/lib/dogs";
import { dogNote, dogSummary, livestockAdvice, serverDogInfo, spotAdvice } from "@/lib/dogsOnRoute";
import type { OfficialBan } from "@/lib/types";
import type { TrailInfo } from "@/lib/trailPois";
import { tx } from "@/lib/i18n";
import { areaRule, overComfort, seasonRisks } from "@/lib/petCare";
import { getPrefs } from "@/lib/prefs";
import { colors, getBrandText, radius, spacing } from "@/lib/theme";

const k = (n: number) => n.toFixed(1).replace(".", tx(".", ","));
const span = (a: number, b: number) => (b - a < 0.2 ? `km ${k(a)}` : `km ${k(a)}–${k(b)}`);

function climb(profile: [number, number][]): { up: number; max: number } {
  let up = 0;
  let max = profile[0]?.[1] ?? 0;
  for (let i = 1; i < profile.length; i++) {
    up += Math.max(0, profile[i][1] - profile[i - 1][1]);
    max = Math.max(max, profile[i][1]);
  }
  return { up, max };
}

type Line = { icon: keyof typeof Ionicons.glyphMap; text: string; warn?: boolean; sub?: string };

// Routes whose map facts this phone already shared this session.
const shared = new Set<number>();

/**
 * Share what the map says for dogs on this route (only the condensed facts —
 * nothing about your dogs), so Explore can filter routes nobody batch-checked.
 */
function useShareDogInfo(routeId: string | number | undefined, info: TrailInfo | null | undefined, totalKm: number) {
  useEffect(() => {
    if (typeof routeId !== "number" || !info || shared.has(routeId) || !hasSession()) return;
    shared.add(routeId);
    const d = dogSummary(info, totalKm);
    const banned = areaRule(d.area, new Date())?.level === "no";
    postDogInfo(routeId, { ...serverDogInfo(d, banned) }).catch(() => shared.delete(routeId));
  }, [routeId, info, totalKm]);
}

/**
 * "Con Luna y Toby": everything about this route for your dogs — rules
 * (with a big banner if they can't go), water, every spot to watch with what
 * to do, livestock, the season's risks, vets nearby and first aid. Shown when
 * you go out with dogs (Settings → Tus perros).
 */
export function DogsOnRoute({ route, totalKm, ban }: { route?: PlanRoute; totalKm: number; /** The park's own ban, known by the server. */ ban?: OfficialBan | null }) {
  const prefs = getPrefs();
  const dogs = prefs.dogsInfo;
  const count = prefs.dogs;
  const info = useTrailInfo(count > 0 ? route : undefined);
  const offline = useOffline();
  const router = useRouter();
  const [all, setAll] = useState(false);
  useShareDogInfo(count > 0 ? route?.id : undefined, info, totalKm);
  if (count <= 0 || !route) return null;
  const who = dogNames(dogs, count);
  const now = new Date();

  let banner: { title: string; text: string; source: string } | null = null;
  let note: { good: boolean; text: string } | null = null;
  if (ban) banner = { title: tx("No dogs, not even on a leash", "Perros prohibidos, tampoco atados"), text: ban.trail, source: ban.source };
  const lines: Line[] = [];
  const season: Line[] = [];
  const { up, max } = climb(route.profile);
  const comfort = overComfort(dogs, totalKm, up);
  if (comfort) lines.push({ icon: "alert-circle-outline", warn: true, text: comfort });

  if (info) {
    const d = dogSummary(info, totalKm);
    const rule = areaRule(d.area, now);
    const osmNo = d.rules.find((r) => r.kind === "dogNo");
    if (rule?.level === "no" && !banner) banner = rule;
    note = dogNote(d, !!banner);

    if (rule && rule.level !== "no") lines.push({ icon: rule.level === "leash" ? "link-outline" : "leaf-outline", text: `${rule.title}. ${rule.text}`, sub: rule.source });
    if (osmNo)
      lines.push({
        icon: "ban-outline",
        warn: true,
        text: tx(`The map marks no dogs, ${span(osmNo.fromKm, osmNo.toKm)}. Check before going.`, `El mapa marca prohibido perros, ${span(osmNo.fromKm, osmNo.toKm)}. Compruébalo antes de ir.`),
      });
    for (const r of d.rules.filter((x) => x.kind === "dogLeashed"))
      lines.push({ icon: "link-outline", text: tx(`Dogs on the leash, ${span(r.fromKm, r.toKm)}.`, `Perros atados, ${span(r.fromKm, r.toKm)}.`) });

    if (d.water.points.length)
      lines.push({ icon: "water-outline", text: tx(`Water at km ${d.water.points.map(k).join(", ")}.`, `Agua en el km ${d.water.points.map(k).join(", ")}.`), sub: tx("Fountains can be dry in summer.", "En verano alguna fuente puede estar seca.") });
    for (const [a, b] of d.water.river)
      lines.push({ icon: "water-outline", text: tx(`A river or stream beside the path, ${span(a, b)}.`, `Río o arroyo junto al camino, ${span(a, b)}.`) });
    if (d.water.longestDry) {
      const [a, b] = d.water.longestDry;
      lines.push({
        icon: "water-outline",
        warn: true,
        text: a < 0.3 && b > totalKm - 0.3 ? tx(`No water marked on the way: carry it for ${who}.`, `El mapa no marca agua en toda la ruta: llevadla para ${who}.`) : tx(`No water from km ${k(a)} to ${k(b)} (${k(b - a)} km): carry water for ${who}.`, `Sin agua del km ${k(a)} al ${k(b)} (${k(b - a)} km): lleva agua para ${who}.`),
      });
    } else if (!d.water.points.length && !d.water.river.length) {
      lines.push({ icon: "water-outline", warn: true, text: tx(`No water marked on the map: carry enough for ${who}.`, `El mapa no marca agua: lleva suficiente para ${who}.`) });
    }

    for (const s of d.spots) {
      const a = spotAdvice(s, dogs, count);
      const where = span(s.fromM / 1000, s.toM / 1000);
      lines.push({ icon: s.kind !== "paved" && s.kind !== "rocky" ? "alert-circle-outline" : "footsteps-outline", warn: s.kind !== "paved" && s.kind !== "rocky", text: `${a.title}${s.name ? ` (${s.name})` : ""}, ${where}: ${a.todo.charAt(0).toLowerCase()}${a.todo.slice(1)}` });
    }
    if (d.terrain.pasture) lines.push({ icon: "alert-circle-outline", warn: true, text: livestockAdvice(dogs, count) });

    // The route's own name often says it ("Pinar de…") when the map has no forest drawn.
    const named = /\bpin(ar|o|os|sapo|sapar)\b/i.test(route.name);
    for (const r of seasonRisks(now, { ...d.terrain, pine: d.terrain.pine || named, maxEleM: max }))
      season.push({ icon: r.level === "warn" ? "alert-circle-outline" : "calendar-outline", warn: r.level === "warn", text: `${r.title}: ${r.why} ${r.todo}` });
  }

  const start = route.track[0];
  // One left over isn't worth a button.
  const open = all || lines.length + season.length <= LINES_SHOWN + 1;
  const shown = open ? lines : lines.slice(0, LINES_SHOWN);
  const more = open ? 0 : lines.length - shown.length + season.length;
  const row = (l: Line, i: number) => (
    <View key={i} style={styles.line}>
      <Ionicons name={l.icon} size={20} color={l.warn ? colors.diffHard : getBrandText()} style={{ marginTop: 1 }} />
      <View style={{ flex: 1 }}>
        <Text style={styles.text}>{l.text}</Text>
        {l.sub ? <Text style={styles.sub}>{l.sub}</Text> : null}
      </View>
    </View>
  );
  return (
    <View style={styles.wrap}>
      <Text style={styles.title}>{tx(`With ${who}`, `Con ${who}`)}</Text>
      {/* A ban is already said at the top of the page. */}
      {banner && !ban ? (
        <View style={styles.banner} accessibilityRole="alert">
          <Text style={styles.bannerTitle}>{banner.title}</Text>
          <Text style={styles.text}>{banner.text}</Text>
          <Text style={styles.sub}>{banner.source}</Text>
        </View>
      ) : null}
      {note ? <Text style={styles.text}>{note.text}</Text> : null}
      {!info ? (
        <Text style={styles.sub}>
          {info === null
            ? tx("Couldn't check the map now. Carry water for them.", "No se pudo consultar el mapa ahora. Lleva agua para ellos.")
            : offline
              ? tx("No connection: I'll check the route when there's signal.", "Sin conexión: miro la ruta cuando haya cobertura.")
              : tx("Checking water, tricky spots and rules on the map…", "Mirando en el mapa el agua, los pasos delicados y las normas…")}
        </Text>
      ) : null}
      {shown.map(row)}
      {open && season.length ? (
        <>
          <Text style={styles.section}>{tx("This season", "Esta temporada")}</Text>
          {season.map(row)}
          <Text style={styles.sub}>
            {tx("Map data from OpenStreetMap: something may be missing.", "Datos del mapa de OpenStreetMap: puede faltar algo.")}
          </Text>
        </>
      ) : null}
      {more > 0 ? (
        <Pressable style={styles.more} onPress={() => setAll(true)} accessibilityRole="button">
          <Text style={styles.moreText}>{tx(`See ${more} more tips for them`, `Ver ${more} avisos más para ellos`)}</Text>
        </Pressable>
      ) : null}
      <View>
      {typeof route.id === "number" ? <DogReports routeId={route.id} track={route.track} /> : null}
      {start ? <VetNearby lat={start.latitude} lng={start.longitude} auto={false} compact /> : null}
        <InfoRow
          icon="medkit-outline"
          title={tx("First aid for dogs", "Primeros auxilios para perros")}
          sub={tx("Works without signal", "Funciona sin cobertura")}
          go="chevron-forward"
          onPress={() => router.push("/pet-first-aid")}
        />
        <InfoRow
          icon="search-outline"
          title={tx("Lost dog: what to do", "Perro perdido: qué hacer")}
          go="chevron-forward"
          onPress={() => router.push({ pathname: "/lost-dog", params: { route: route.name, lat: start ? String(start.latitude) : "", lng: start ? String(start.longitude) : "" } })}
        />
        {!dogs.some((d) => d.name || d.weightKg) ? (
          <InfoRow
            icon="paw-outline"
            title={tx("Tell us about your dogs", "Pon los datos de tus perros")}
            sub={tx("Name, weight and age, for advice that fits each one", "Nombre, peso y edad, para avisos a medida de cada uno")}
            go="chevron-forward"
            onPress={() => router.push("/dogs")}
          />
        ) : null}
      </View>
    </View>
  );
}

/** Tips listed before "see more". */
const LINES_SHOWN = 4;

const styles = StyleSheet.create({
  wrap: { gap: 12 },
  title: { fontSize: 20, fontWeight: "800", color: colors.text },
  banner: { borderColor: colors.diffHard, borderWidth: 1.5, backgroundColor: colors.surface, borderRadius: radius.lg, padding: spacing.lg, gap: 4 },
  bannerTitle: { color: colors.diffHard, fontSize: 16, fontWeight: "800" },
  line: { flexDirection: "row", gap: 12 },
  text: { fontSize: 15, lineHeight: 21, color: colors.text },
  sub: { fontSize: 14, lineHeight: 19, color: colors.textMuted },
  section: { fontSize: 16, fontWeight: "800", color: colors.text, marginTop: 8 },
  more: { minHeight: 48, justifyContent: "center" },
  moreText: { fontSize: 15, fontWeight: "700", color: "#8e3a1f" },
});

/** What the map says for your dogs, in one line for the top of the page; null if there's nothing worth saying. */
export function useDogVerdict(route: PlanRoute | undefined, totalKm: number): string | null {
  const count = getPrefs().dogs;
  const info = useTrailInfo(count > 0 ? route : undefined);
  if (count <= 0 || !info) return null;
  const d = dogSummary(info, totalKm);
  if (areaRule(d.area, new Date())?.level === "no" || d.rules.some((r) => r.kind === "dogNo"))
    return tx("The map marks no dogs on part of it", "El mapa marca perros prohibidos en algún tramo");
  const note = dogNote(d, false);
  return note.good ? tx("Good for your dogs", "Buena para vuestros perros") : null;
}
