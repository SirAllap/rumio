import { Ionicons } from "@expo/vector-icons";
import { useEffect, useState } from "react";
import { Image, Linking, Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from "react-native";

import type { ViewerPhoto } from "@/components/PhotoViewer";
import { navAppLabel, openDirections } from "@/lib/directions";
import { tx } from "@/lib/i18n";
import { getPrefs } from "@/lib/prefs";
import { fetchGooglePlacePhotos, photoCredit } from "@/lib/poiPhotos";
import { type CarouselPhoto, hasGuide, hm, interleavePhotos, monthBars, type RouteDetailGuide } from "@/lib/routeGuide";
import type { RouteCrowd, RouteGuide, RouteVariant } from "@/lib/types";

export { hasGuide };

/**
 * A route's hand-written guide, like a good hiking blog's: photos at the top,
 * how to get started, the walk in stages, what to watch out for, practical
 * facts, the best months and the sources it was written from. Plus the
 * out-and-back / loop toggle and "lo que tarda la gente".
 */

export function useGuidePhotos(guide: RouteDetailGuide): CarouselPhoto[] | null {
  const ids = hasGuide(guide) ? (guide.photos ?? []).filter((p) => p.place_id) : [];
  const key = ids.map((p) => p.place_id).join(",");
  const [got, setGot] = useState<{ key: string; photos: CarouselPhoto[] } | null>(null);
  useEffect(() => {
    if (!key) return;
    let alive = true;
    void Promise.all(ids.map((p) => fetchGooglePlacePhotos(p.place_id).then((photos) => ({ caption: p.caption ?? "", photos })))).then(
      (groups) => alive && setGot({ key, photos: interleavePhotos(groups) }),
    );
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  if (!key) return [];
  return got?.key === key ? got.photos : null;
}

export function carouselToViewer(photos: CarouselPhoto[]): ViewerPhoto[] {
  return photos.map((p, i) => ({
    key: `${i}-${p.url}`,
    uri: p.url,
    caption: p.caption,
    credit: photoCredit(p),
    creditUrl: p.page || undefined,
  }));
}

/** Same height as the route page's map, so switching doesn't jump. */
export const HERO_H = 280;

/** "Fotos | Mapa" switch over the top of the route page. */
export function HeroSwitch({ value, onChange }: { value: "photos" | "map"; onChange: (v: "photos" | "map") => void }) {
  return (
    <View style={styles.heroSwitch} accessibilityRole="tablist">
      {(["photos", "map"] as const).map((v) => {
        const on = v === value;
        return (
          <Pressable
            key={v}
            onPress={() => onChange(v)}
            // Inline: over a photo it stays light in dark mode too.
            style={[styles.heroBtn, on && { backgroundColor: "#ffffff" }]}
            accessibilityRole="tab"
            accessibilityState={{ selected: on }}
          >
            <Ionicons name={v === "photos" ? "images-outline" : "map-outline"} size={14} color={on ? "#1c1a17" : "#ffffff"} />
            <Text style={[styles.heroText, { color: on ? "#1c1a17" : "#ffffff" }]}>{v === "photos" ? tx("Photos", "Fotos") : tx("Map", "Mapa")}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

/** Swipeable photos across the top of the route page. */
export function PhotoCarousel({ photos, onOpen }: { photos: CarouselPhoto[]; onOpen: (index: number) => void }) {
  const { width } = useWindowDimensions();
  const [page, setPage] = useState(0);
  if (!photos.length) return null;
  return (
    <View style={{ width, height: HERO_H }}>
      <ScrollView
        horizontal
        pagingEnabled
        showsHorizontalScrollIndicator={false}
        onMomentumScrollEnd={(e) => setPage(Math.round(e.nativeEvent.contentOffset.x / width))}
        onScroll={(e) => setPage(Math.round(e.nativeEvent.contentOffset.x / width))}
        scrollEventThrottle={64}
      >
        {photos.map((p, i) => (
          <Pressable
            key={p.url}
            onPress={() => onOpen(i)}
            accessibilityRole="imagebutton"
            accessibilityLabel={p.caption || tx("Photo", "Foto")}
          >
            <Image source={{ uri: p.url }} style={{ width, height: HERO_H }} resizeMode="cover" />
            <View style={styles.caption}>
              {p.caption ? <Text style={styles.captionText} numberOfLines={1}>{p.caption}</Text> : null}
              <Text style={styles.creditText} numberOfLines={1}>{photoCredit(p)}</Text>
            </View>
          </Pressable>
        ))}
      </ScrollView>
      <View style={styles.counter}>
        <Ionicons name="images-outline" size={12} color="#fff" />
        <Text style={styles.counterText}>
          {page + 1}/{photos.length}
        </Text>
      </View>
    </View>
  );
}

/** "Ida y vuelta | Circular" — one route, its variants as a toggle. */
export function VariantToggle({
  variants,
  currentId,
  onPick,
}: {
  variants: RouteVariant[];
  currentId: number;
  onPick: (id: number) => void;
}) {
  if (variants.length < 2) return null;
  return (
    <View style={{ marginTop: 10, gap: 6 }}>
      <View style={styles.segment} accessibilityRole="tablist">
        {variants.map((v) => {
          const on = v.id === currentId;
          return (
            <Pressable
              key={v.id}
              onPress={() => !on && onPick(v.id)}
              style={[styles.segBtn, on && styles.segBtnOn]}
              accessibilityRole="tab"
              accessibilityState={{ selected: on }}
            >
              <Text style={[styles.segText, on && styles.segTextOn]} numberOfLines={1}>
                {v.label}
              </Text>
              <Text style={[styles.segSub, on && styles.segSubOn]} numberOfLines={1}>
                {v.distance_km.toFixed(1).replace(".", ",")} km{v.popular ? ` · ${tx("most popular", "más popular")}` : ""}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const MONTHS_ES = ["E", "F", "M", "A", "M", "J", "J", "A", "S", "O", "N", "D"];
const MONTHS_EN = ["J", "F", "M", "A", "M", "J", "J", "A", "S", "O", "N", "D"];
const MONTH_NAMES_ES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
const MONTH_NAMES_EN = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

/** "Lo que tarda la gente" + the months people go. */
export function CrowdStats({ crowd, guide, es }: { crowd?: RouteCrowd; guide: RouteDetailGuide; es: boolean }) {
  const g = hasGuide(guide) ? guide : null;
  const median = crowd?.median_min ?? null;
  const bars = monthBars(crowd, g?.facts?.best_months);
  if (median == null && !g?.facts?.duration_text && !bars) return null;
  const max = bars ? Math.max(...bars.values, 1) : 1;
  const names = es ? MONTH_NAMES_ES : MONTH_NAMES_EN;
  const topMonths = bars
    ? bars.values
        .map((v, i) => [v, i] as const)
        .filter(([v]) => v > 0)
        .sort((a, b) => b[0] - a[0] || a[1] - b[1])
        .slice(0, bars.fromPeople ? 3 : 6)
        .sort((a, b) => a[1] - b[1])
        .map(([, i]) => names[i])
    : [];
  return (
    <View style={styles.card}>
      <Text style={styles.cardTitle}>{tx("HOW LONG PEOPLE TAKE", "LO QUE TARDA LA GENTE")}</Text>
      {median != null ? (
        <Text style={styles.big}>
          {hm(median)}
          <Text style={styles.bigSub}>
            {"  "}
            {tx(
              `typical time · ${crowd?.timed} walker${crowd?.timed === 1 ? "" : "s"} timed in Rumio`,
              `tiempo típico · ${crowd?.timed} ${crowd?.timed === 1 ? "persona cronometrada" : "personas cronometradas"} en Rumio`,
            )}
          </Text>
        </Text>
      ) : null}
      {g?.facts?.duration_text ? (
        <View style={styles.row}>
          <Ionicons name="time-outline" size={15} color="#8e3a1f" />
          <Text style={styles.body}>
            {median != null ? tx("Guides say: ", "Según las guías: ") : ""}
            {g.facts.duration_text}
          </Text>
        </View>
      ) : null}
      {bars ? (
        <>
          <Text style={[styles.sub, { marginTop: 10 }]}>
            {bars.fromPeople ? tx("When people go", "Cuándo va la gente") : tx("Best months", "Mejores meses")}
            {topMonths.length ? `: ${topMonths.join(", ")}` : ""}
          </Text>
          <View style={styles.bars} accessibilityLabel={topMonths.join(", ")}>
            {bars.values.map((v, i) => (
              <View key={i} style={styles.barCol}>
                <View style={[styles.bar, { height: 4 + (36 * v) / max, opacity: v ? 1 : 0.25 }]} />
                <Text style={styles.barLabel}>{(es ? MONTHS_ES : MONTHS_EN)[i]}</Text>
              </View>
            ))}
          </View>
        </>
      ) : null}
    </View>
  );
}

/** "Open in Waze" (the app chosen in Settings) plus the other two choices. */
export function DirectionsButtons({ lat, lng }: { lat: number; lng: number }) {
  const preferred = getPrefs().navApp;
  return (
    <>
      <Pressable
        onPress={() => void openDirections(lat, lng)}
        style={({ pressed }) => [styles.btn, pressed && { opacity: 0.7 }]}
        accessibilityRole="link"
      >
        <Ionicons name="navigate-outline" size={16} color="#fff" />
        <Text style={styles.btnText}>
          {preferred === "ask" ? tx("Get directions", "Cómo llegar") : tx(`Open in ${navAppLabel(preferred)}`, `Abrir en ${navAppLabel(preferred)}`)}
        </Text>
      </Pressable>
      <View style={styles.altRow}>
        {(["google", "waze", "ask"] as const)
          .filter((a) => a !== preferred)
          .map((a) => (
            <Pressable
              key={a}
              onPress={() => void openDirections(lat, lng, { app: a })}
              style={({ pressed }) => [styles.altBtn, pressed && { opacity: 0.7 }]}
              accessibilityRole="link"
            >
              <Text style={styles.altText}>{a === "ask" ? tx("Other app…", "Otra app…") : navAppLabel(a)}</Text>
            </Pressable>
          ))}
      </View>
    </>
  );
}

/** "How to get there" for routes without a guide: just directions to the start. */
export function GetThereCard({ lat, lng }: { lat: number; lng: number }) {
  return (
    <View style={styles.card}>
      <Text style={styles.cardTitle}>{tx("HOW TO GET THERE", "CÓMO LLEGAR")}</Text>
      <Text style={styles.body}>{tx("Directions by car to the start of the route.", "Indicaciones en coche hasta el inicio de la ruta.")}</Text>
      <DirectionsButtons lat={lat} lng={lng} />
    </View>
  );
}

function FactRow({ icon, label, value }: { icon: keyof typeof Ionicons.glyphMap; label: string; value: string }) {
  return (
    <View style={styles.factRow}>
      <Ionicons name={icon} size={16} color="#8e3a1f" style={{ marginTop: 1 }} />
      <Text style={styles.body}>
        <Text style={styles.bold}>{label}: </Text>
        {value}
      </Text>
    </View>
  );
}

const yesNo = (v: boolean | null | undefined, yes: string, no: string) => (v == null ? "" : v ? yes : no);

/**
 * The guide's body. ``part="practical"``: how to start (directions) and what to
 * watch out for — the first things to read before going. ``part="story"``: the
 * summary, the walk in stages, practical facts and sources.
 */
export function RouteGuideView({ guide, part }: { guide: RouteGuide; part: "practical" | "story" }) {
  const { start, stages = [], warnings = [], facts = {}, highlights = [], sources = [] } = guide;
  const hasStart = start?.lat != null && start?.lng != null;
  const signposted = yesNo(facts.signposted, tx("Yes", "Sí"), tx("No — take the track on your phone", "No: lleva el track en el móvil"));
  const camper = yesNo(facts.autocaravana, tx("Fits campervans", "Caben autocaravanas"), tx("Not for campervans", "No apto para autocaravanas"));
  return (
    <View style={{ gap: 4 }}>
      {part === "practical" ? (
        <>
      {start?.text ? (
        <View style={styles.card}>
          <Text style={styles.cardTitle}>{tx("HOW TO GET STARTED", "CÓMO EMPEZAR")}</Text>
          {start.parking ? (
            <View style={styles.row}>
              <Ionicons name="car-outline" size={16} color="#8e3a1f" style={{ marginTop: 1 }} />
              <Text style={[styles.body, styles.bold]}>{start.parking}</Text>
            </View>
          ) : null}
          <Text style={[styles.body, { marginTop: 4 }]}>{start.text}</Text>
          {hasStart ? (
            <DirectionsButtons lat={start.lat!} lng={start.lng!} />
          ) : null}
        </View>
      ) : null}

      {warnings.length ? (
        <View style={[styles.card, styles.warnCard]}>
          <Text style={[styles.cardTitle, { color: "#92400e" }]}>{tx("WATCH OUT", "OJO CON")}</Text>
          {warnings.map((w) => (
            <View key={w} style={styles.row}>
              <Ionicons name="alert-circle-outline" size={15} color="#b45309" style={{ marginTop: 2 }} />
              <Text style={styles.body}>{w}</Text>
            </View>
          ))}
        </View>
      ) : null}

        </>
      ) : (
        <>
      <Text style={styles.sectionTitle}>{tx("THE GUIDE", "LA GUÍA")}</Text>
      <Text style={styles.lead}>{guide.summary}</Text>
      {highlights.length ? (
        <View style={{ gap: 4, marginTop: 6 }}>
          {highlights.map((h) => (
            <View key={h} style={styles.row}>
              <Ionicons name="sparkles-outline" size={14} color="#bf4e2a" style={{ marginTop: 2 }} />
              <Text style={styles.body}>{h}</Text>
            </View>
          ))}
        </View>
      ) : null}

      {stages.length ? (
        <>
          <Text style={styles.sectionTitle}>{tx("THE WALK, STEP BY STEP", "LA RUTA, POR TRAMOS")}</Text>
          {stages.map((s, i) => (
            <View key={`${i}-${s.title}`} style={styles.stage}>
              <View style={styles.stageRail}>
                <View style={styles.stageDot}>
                  <Text style={styles.stageNum}>{i + 1}</Text>
                </View>
                {i < stages.length - 1 ? <View style={styles.stageLine} /> : null}
              </View>
              <View style={{ flex: 1, paddingBottom: 14 }}>
                <Text style={styles.stageTitle}>{s.title}</Text>
                <Text style={styles.body}>{s.text}</Text>
              </View>
            </View>
          ))}
        </>
      ) : null}

      <View style={styles.card}>
        <Text style={styles.cardTitle}>{tx("PRACTICAL FACTS", "DATOS PRÁCTICOS")}</Text>
        <View style={{ gap: 6 }}>
          {signposted ? <FactRow icon="flag-outline" label={tx("Signposted", "Señalizada")} value={signposted} /> : null}
          {facts.water ? <FactRow icon="water-outline" label={tx("Water", "Agua")} value={facts.water} /> : null}
          {facts.dogs ? <FactRow icon="paw-outline" label={tx("Dogs", "Perros")} value={facts.dogs} /> : null}
          {facts.permit ? <FactRow icon="document-text-outline" label={tx("Permit", "Permiso")} value={facts.permit} /> : null}
          {camper ? <FactRow icon="bus-outline" label={tx("Parking", "Aparcamiento")} value={camper} /> : null}
          {facts.season ? <FactRow icon="calendar-outline" label={tx("When", "Cuándo")} value={facts.season} /> : null}
        </View>
      </View>

      {sources.length ? (
        <View style={{ marginTop: 10, gap: 2 }}>
          <Text style={styles.sub}>{tx("Written from:", "Escrita a partir de:")}</Text>
          {sources.map((s) => (
            <Pressable key={s.url + s.title} onPress={() => void Linking.openURL(s.url).catch(() => undefined)} accessibilityRole="link">
              <Text style={styles.link}>{s.title}</Text>
            </Pressable>
          ))}
        </View>
      ) : null}
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  caption: { position: "absolute", left: 0, right: 0, bottom: 0, paddingLeft: 12, paddingRight: 170, paddingVertical: 8, backgroundColor: "rgba(0,0,0,0.45)" },
  heroSwitch: {
    position: "absolute",
    right: 12,
    bottom: 12,
    flexDirection: "row",
    padding: 3,
    gap: 2,
    borderRadius: 999,
    backgroundColor: "rgba(20,18,16,0.72)",
  },
  heroBtn: { flexDirection: "row", alignItems: "center", gap: 5, paddingHorizontal: 12, paddingVertical: 7, borderRadius: 999 },
  // Not in the dark-mode palette on purpose: it sits on a photo/map in both themes.
  heroText: { color: "#ffffff", fontSize: 13, fontWeight: "800" },
  captionText: { color: "#fff", fontWeight: "700", fontSize: 14 },
  creditText: { color: "rgba(255,255,255,0.85)", fontSize: 11 },
  counter: {
    position: "absolute",
    top: 10,
    left: 10,
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    backgroundColor: "rgba(0,0,0,0.55)",
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  counterText: { color: "#fff", fontSize: 12, fontWeight: "700" },
  segment: { flexDirection: "row", backgroundColor: "#efe8dd", borderRadius: 12, padding: 3, gap: 3 },
  segBtn: { flex: 1, paddingVertical: 8, paddingHorizontal: 6, borderRadius: 10, alignItems: "center" },
  segBtnOn: { backgroundColor: "#bf4e2a" },
  segText: { fontSize: 14, fontWeight: "800", color: "#5f574d" },
  segTextOn: { color: "#fff" },
  segSub: { fontSize: 11, color: "#746a5e", marginTop: 1 },
  segSubOn: { color: "rgba(255,255,255,0.9)" },
  sectionTitle: { fontSize: 12, fontWeight: "800", color: "#746a5e", letterSpacing: 0.8, marginTop: 22, marginBottom: 6 },
  lead: { fontSize: 15, lineHeight: 22, color: "#22201d" },
  body: { flex: 1, fontSize: 14, lineHeight: 20, color: "#423c35" },
  bold: { fontWeight: "700", color: "#22201d" },
  sub: { fontSize: 12.5, color: "#746a5e" },
  row: { flexDirection: "row", gap: 8, alignItems: "flex-start" },
  card: { marginTop: 14, padding: 14, borderRadius: 14, borderWidth: 1, borderColor: "#e8dfd2", backgroundColor: "#fff", gap: 4 },
  warnCard: { backgroundColor: "#fef3c7", borderColor: "#e8dfd2" },
  cardTitle: { fontSize: 12, fontWeight: "800", color: "#746a5e", letterSpacing: 0.8, marginBottom: 6 },
  btn: {
    marginTop: 10,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    backgroundColor: "#bf4e2a",
    borderRadius: 10,
    paddingVertical: 10,
  },
  btnText: { color: "#fff", fontWeight: "800", fontSize: 14 },
  altRow: { flexDirection: "row", gap: 8, marginTop: 8 },
  altBtn: { flex: 1, alignItems: "center", paddingVertical: 8, borderRadius: 10, borderWidth: 1, borderColor: "#e8dfd2" },
  altText: { fontSize: 13, fontWeight: "700", color: "#8e3a1f" },
  stage: { flexDirection: "row", gap: 10 },
  stageRail: { alignItems: "center", width: 24 },
  stageDot: { width: 24, height: 24, borderRadius: 12, backgroundColor: "#bf4e2a", alignItems: "center", justifyContent: "center" },
  stageNum: { color: "#fff", fontSize: 12, fontWeight: "800" },
  stageLine: { flex: 1, width: 2, backgroundColor: "#e8dfd2", marginTop: 2 },
  stageTitle: { fontSize: 14.5, fontWeight: "800", color: "#22201d", marginBottom: 2 },
  factRow: { flexDirection: "row", gap: 8, alignItems: "flex-start" },
  big: { fontSize: 24, fontWeight: "800", color: "#22201d" },
  bigSub: { fontSize: 12.5, fontWeight: "400", color: "#746a5e" },
  bars: { flexDirection: "row", alignItems: "flex-end", gap: 4, marginTop: 6, height: 58 },
  barCol: { flex: 1, alignItems: "center", justifyContent: "flex-end", gap: 3 },
  bar: { width: "70%", borderRadius: 3, backgroundColor: "#bf4e2a" },
  barLabel: { fontSize: 10, color: "#746a5e" },
  link: { fontSize: 13, color: "#8e3a1f", textDecorationLine: "underline" },
});
