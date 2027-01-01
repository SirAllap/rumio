import { useRouter } from "expo-router";
import { useEffect } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { useTrailInfo, type PlanRoute } from "@/components/DayPlanCard";
import { DogReports } from "@/components/DogReports";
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
import { colors, radius, spacing } from "@/lib/theme";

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

type Line = { icon: string; text: string; warn?: boolean; sub?: string };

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
 * "🐾 Con Luna y Toby": everything about this route for your dogs — rules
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
  if (comfort) lines.push({ icon: "🦵", warn: true, text: comfort });

  if (info) {
    const d = dogSummary(info, totalKm);
    const rule = areaRule(d.area, now);
    const osmNo = d.rules.find((r) => r.kind === "dogNo");
    if (rule?.level === "no" && !banner) banner = rule;
    note = dogNote(d, !!banner);

    if (rule && rule.level !== "no") lines.push({ icon: rule.level === "leash" ? "🦮" : "🌲", text: `${rule.title}. ${rule.text}`, sub: rule.source });
    if (osmNo)
      lines.push({
        icon: "🚫",
        warn: true,
        text: tx(`The map marks no dogs, ${span(osmNo.fromKm, osmNo.toKm)}. Check before going.`, `El mapa marca prohibido perros, ${span(osmNo.fromKm, osmNo.toKm)}. Compruébalo antes de ir.`),
      });
    for (const r of d.rules.filter((x) => x.kind === "dogLeashed"))
      lines.push({ icon: "🦮", text: tx(`Dogs on the leash, ${span(r.fromKm, r.toKm)}.`, `Perros atados, ${span(r.fromKm, r.toKm)}.`) });

    if (d.water.points.length)
      lines.push({ icon: "💧", text: tx(`Water at km ${d.water.points.map(k).join(", ")}.`, `Agua en el km ${d.water.points.map(k).join(", ")}.`), sub: tx("Fountains can be dry in summer.", "En verano alguna fuente puede estar seca.") });
    for (const [a, b] of d.water.river)
      lines.push({ icon: "🏞️", text: tx(`A river or stream beside the path, ${span(a, b)}.`, `Río o arroyo junto al camino, ${span(a, b)}.`) });
    if (d.water.longestDry) {
      const [a, b] = d.water.longestDry;
      lines.push({
        icon: "🥤",
        warn: true,
        text: tx(`No water from km ${k(a)} to ${k(b)} (${k(b - a)} km): carry water for ${who}.`, `Sin agua del km ${k(a)} al ${k(b)} (${k(b - a)} km): lleva agua para ${who}.`),
      });
    } else if (!d.water.points.length && !d.water.river.length) {
      lines.push({ icon: "🥤", warn: true, text: tx(`No water marked on the map: carry enough for ${who}.`, `El mapa no marca agua: lleva suficiente para ${who}.`) });
    }

    for (const s of d.spots) {
      const a = spotAdvice(s, dogs, count);
      const where = span(s.fromM / 1000, s.toM / 1000);
      lines.push({ icon: a.icon, warn: s.kind !== "paved" && s.kind !== "rocky", text: `${a.title}${s.name ? ` (${s.name})` : ""}, ${where}: ${a.todo.charAt(0).toLowerCase()}${a.todo.slice(1)}` });
    }
    if (d.terrain.pasture) lines.push({ icon: "🐄", warn: true, text: livestockAdvice(dogs, count) });

    // The route's own name often says it ("Pinar de…") when the map has no forest drawn.
    const named = /\bpin(ar|o|os|sapo|sapar)\b/i.test(route.name);
    for (const r of seasonRisks(now, { ...d.terrain, pine: d.terrain.pine || named, maxEleM: max }))
      season.push({ icon: r.level === "warn" ? "⚠️" : "📅", warn: r.level === "warn", text: `${r.title}: ${r.why} ${r.todo}` });
  }

  const start = route.track[0];
  return (
    <View style={styles.card}>
      <Text style={styles.title}>🐾 {tx(`With ${who}`, `Con ${who}`)}</Text>
      {banner ? (
        <View style={styles.banner} accessibilityRole="alert">
          <Text style={styles.bannerTitle}>🚫 {banner.title}</Text>
          <Text style={styles.bannerText}>{banner.text}</Text>
          <Text style={styles.bannerSource}>{banner.source}</Text>
        </View>
      ) : null}
      {note ? <Text style={[styles.note, note.good && styles.good]}>{note.good ? "🐾 " : ""}{note.text}</Text> : null}
      {!info ? (
        <Text style={styles.muted}>
          {info === null
            ? tx("Couldn't check the map now. Carry water for them.", "No se pudo consultar el mapa ahora. Lleva agua para ellos.")
            : offline
            ? tx("No connection: I'll check the route when there's signal.", "Sin conexión: miro la ruta cuando haya cobertura.")
            : tx("Checking water, tricky spots and rules on the map…", "Mirando en el mapa el agua, los pasos delicados y las normas…")}
        </Text>
      ) : null}
      {lines.map((l, i) => (
        <View key={i} style={styles.line}>
          <Text style={styles.icon}>{l.icon}</Text>
          <View style={{ flex: 1 }}>
            <Text style={[styles.text, l.warn && styles.warn]}>{l.text}</Text>
            {l.sub ? <Text style={styles.sub}>{l.sub}</Text> : null}
          </View>
        </View>
      ))}
      {season.length ? (
        <>
          <Text style={styles.section}>{tx("This season", "Esta temporada")}</Text>
          {season.map((l, i) => (
            <View key={i} style={styles.line}>
              <Text style={styles.icon}>{l.icon}</Text>
              <Text style={[styles.text, l.warn && styles.warn]}>{l.text}</Text>
            </View>
          ))}
        </>
      ) : null}
      {info ? (
        <Text style={styles.source}>
          {tx(
            "Map data from OpenStreetMap: something may be missing, it never means there's no danger.",
            "Datos del mapa de OpenStreetMap: puede faltar algo; no significa que no haya peligro.",
          )}
        </Text>
      ) : null}
      {typeof route.id === "number" ? <DogReports routeId={route.id} track={route.track} /> : null}
      {start ? <VetNearby lat={start.latitude} lng={start.longitude} auto={false} compact /> : null}
      <Pressable style={styles.aid} onPress={() => router.push("/pet-first-aid")} accessibilityRole="button">
        <Text style={styles.aidText}>🩹 {tx("First aid and kit (works offline)", "Primeros auxilios y botiquín (sin conexión)")}</Text>
      </Pressable>
      <Pressable
        style={styles.aid}
        onPress={() => router.push({ pathname: "/lost-dog", params: { route: route.name, lat: start ? String(start.latitude) : "", lng: start ? String(start.longitude) : "" } })}
        accessibilityRole="button"
      >
        <Text style={styles.aidText}>🆘 {tx("Lost dog? What to do now", "¿Perro perdido? Qué hacer ya")}</Text>
      </Pressable>
      {!dogs.some((d) => d.name || d.weightKg) ? (
        <Pressable onPress={() => router.push("/dogs")} accessibilityRole="button">
          <Text style={styles.fill}>
            {tx("Add their name, weight and age to get advice for each one →", "Pon su nombre, peso y edad para avisos a medida de cada uno →")}
          </Text>
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { marginTop: 18, backgroundColor: colors.surface, borderRadius: radius.lg, padding: spacing.xl, borderWidth: 1, borderColor: colors.border, gap: spacing.sm },
  title: { fontSize: 15, fontWeight: "800", color: colors.text },
  banner: { backgroundColor: "#fef2f2", borderColor: "#fca5a5", borderWidth: 1, borderRadius: radius.md, padding: 12, gap: 4 },
  bannerTitle: { color: "#b91c1c", fontSize: 16, fontWeight: "900" },
  bannerText: { color: "#7f1d1d", fontSize: 13, lineHeight: 18 },
  bannerSource: { color: "#991b1b", fontSize: 11 },
  note: { fontSize: 13, fontWeight: "700", color: colors.textMuted },
  good: { color: colors.primary },
  line: { flexDirection: "row", gap: spacing.sm },
  icon: { fontSize: 15, width: 22 },
  text: { flex: 1, fontSize: 13, color: colors.text, lineHeight: 18 },
  sub: { fontSize: 11, color: colors.textFaint, marginTop: 1 },
  warn: { color: "#b45309" },
  section: { fontSize: 12, fontWeight: "800", color: colors.textMuted, textTransform: "uppercase", letterSpacing: 0.6, marginTop: 6 },
  muted: { fontSize: 13, color: colors.textMuted },
  source: { fontSize: 11, color: colors.textFaint },
  aid: { borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, padding: 10, marginTop: 4 },
  aidText: { fontSize: 13, fontWeight: "700", color: colors.text },
  fill: { fontSize: 12, color: colors.primary, fontWeight: "700" },
});

/** 🐾 next to the route name when it looks good for your dogs (water, no blockers, allowed). */
export function DogBadge({ route, totalKm, banned: official }: { route?: PlanRoute; totalKm: number; banned?: boolean }) {
  const count = getPrefs().dogs;
  const info = useTrailInfo(count > 0 ? route : undefined);
  if (count <= 0 || !info) return null;
  const d = dogSummary(info, totalKm);
  const banned = !!official || areaRule(d.area, new Date())?.level === "no" || d.rules.some((r) => r.kind === "dogNo");
  const note = dogNote(d, banned);
  if (!note.good && !banned) return null;
  return (
    <Text style={[badge.text, banned ? badge.no : badge.ok]} accessibilityLabel={note.text}>
      {banned ? tx("🚫 No dogs", "🚫 Sin perros") : tx("🐾 Good for dogs", "🐾 Buena para perros")}
    </Text>
  );
}

const badge = StyleSheet.create({
  text: { alignSelf: "flex-start", fontSize: 12, fontWeight: "800", paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999, overflow: "hidden", marginTop: 4 },
  ok: { backgroundColor: colors.primarySurface, color: colors.primary },
  no: { backgroundColor: "#fef2f2", color: "#b91c1c" },
});
