import { Ionicons } from "@expo/vector-icons";
import { Stack, useLocalSearchParams } from "expo-router";
import { useEffect, useMemo, useState } from "react";
import { Linking, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";

import { Chip, EmptyState, LoadingState } from "@/components/ui";
import {
  buildSuggestions,
  localMinutes,
  minutesToClock,
  partyAsk,
  slotAt,
  slotHeadline,
  type Kind,
  type Suggestion,
} from "@/lib/afterRoute";
import { useOffline } from "@/lib/connectivity";
import { tx } from "@/lib/i18n";
import { getPrefs } from "@/lib/prefs";
import { cachedSearch, PLACES_ENABLED, searchAround, type PlacesSearch } from "@/lib/places";
import { colors, radius, spacing } from "@/lib/theme";

type Filter = "all" | Kind;
const RANGES = [15, 30, 45, 60];

/**
 * "¿Y ahora qué?": after the walk, where to eat, have a beer with something to
 * nibble or a coffee with a pastry — open when you get there, best rated first,
 * walking distance first, with a terrace or dogs allowed.
 */
export default function AfterRouteScreen() {
  const params = useLocalSearchParams<{ lat: string; lng: string; at?: string; name?: string }>();
  const lat = Number(params.lat);
  const lng = Number(params.lng);
  const offline = useOffline();

  const [readyAt, setReadyAt] = useState(() => {
    const at = Number(params.at);
    return Number.isFinite(at) && at > 0 ? new Date(at) : new Date();
  });
  const [maxMin, setMaxMin] = useState(30);
  // You set who you go with in Settings: with dogs, terrace/dogs filter on.
  const party = getPrefs();
  const [withDogs, setWithDogs] = useState(party.dogs > 0);
  const ask = partyAsk(party.people, party.dogs);
  const [filter, setFilter] = useState<Filter>("all");
  const [data, setData] = useState<PlacesSearch | undefined>(() => cachedSearch(lat, lng, 30));
  const [loading, setLoading] = useState(!data);
  const [error, setError] = useState(false);
  const [tries, setTries] = useState(0);

  // Search on open, when the range changes, and again once the signal returns.
  useEffect(() => {
    if (!PLACES_ENABLED || !Number.isFinite(lat)) return;
    let alive = true;
    const cached = cachedSearch(lat, lng, maxMin);
    if (cached) setData(cached);
    if (offline) {
      setLoading(false);
      return;
    }
    setLoading(!cached);
    setError(false);
    searchAround(lat, lng, maxMin)
      .then((r) => alive && setData(r))
      .catch(() => alive && setError(true))
      .finally(() => alive && setLoading(false));
    return () => {
      alive = false;
    };
  }, [lat, lng, maxMin, offline, tries]);

  const all = useMemo(
    () =>
      data
        ? buildSuggestions(data.places, {
            origin: { lat, lng },
            readyAt,
            driveMin: data.driveMin,
            maxDriveMin: maxMin,
            withDogs,
          })
        : [],
    [data, lat, lng, readyAt, maxMin, withDogs],
  );
  const shown = filter === "all" ? all : all.filter((s) => s.kinds.includes(filter));
  const walk = shown.filter((s) => s.walk);
  const drive = shown.filter((s) => !s.walk);
  const slot = slotAt(localMinutes(readyAt));
  const head = slotHeadline(slot);
  const openNow = all.filter((s) => s.open.kind === "open").length;

  const shift = (min: number) => setReadyAt((d) => new Date(d.getTime() + min * 60_000));

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      <Stack.Screen options={{ title: tx("What now?", "¿Y ahora qué?") }} />

      <View style={styles.card}>
        {params.name ? <Text style={styles.route}>{params.name}</Text> : null}
        <View style={styles.timeRow}>
          <Pressable onPress={() => shift(-30)} hitSlop={8} accessibilityRole="button"
            accessibilityLabel={tx("30 minutes earlier", "30 minutos antes")} style={styles.timeBtn}>
            <Ionicons name="remove" size={20} color={colors.primary} />
          </Pressable>
          <View style={{ alignItems: "center", flex: 1 }}>
            <Text style={styles.timeLabel}>{tx("You finish at", "Terminas a las")}</Text>
            <Text style={styles.time}>{minutesToClock(localMinutes(readyAt))}</Text>
          </View>
          <Pressable onPress={() => shift(30)} hitSlop={8} accessibilityRole="button"
            accessibilityLabel={tx("30 minutes later", "30 minutos después")} style={styles.timeBtn}>
            <Ionicons name="add" size={20} color={colors.primary} />
          </Pressable>
        </View>
        <Pressable onPress={() => setReadyAt(new Date())} accessibilityRole="button">
          <Text style={styles.nowLink}>{tx("Use the time now", "Usar la hora actual")}</Text>
        </Pressable>
        <Text style={styles.headline}>{tx(head.en, head.es)}</Text>
      </View>

      <View style={styles.chips}>
        <Chip label={tx("🐕 Terrace / dogs", "🐕 Terraza / perros")} selected={withDogs} onPress={() => setWithDogs((v) => !v)} />
      </View>
      <View style={[styles.chips, { alignItems: "center" }]}>
        <Text style={styles.chipsLabel}>{tx("Drive up to", "En coche, hasta")}</Text>
        {RANGES.map((r) => (
          <Chip key={r} label={`${r} min`} selected={maxMin === r} onPress={() => setMaxMin(r)}
            accessibilityLabel={tx(`Up to ${r} minutes by car`, `Hasta ${r} minutos en coche`)} />
        ))}
      </View>
      <View style={styles.chips}>
        {(
          [
            ["all", tx("All", "Todo")],
            ["eat", tx("Eat", "Comer")],
            ["tapas", tx("Beer & tapas", "Cerveza y tapa")],
            ["coffee", tx("Coffee & sweets", "Café y dulce")],
          ] as [Filter, string][]
        ).map(([k, label]) => (
          <Chip key={k} label={label} selected={filter === k} onPress={() => setFilter(k)} />
        ))}
      </View>

      {!PLACES_ENABLED ? (
        <EmptyState icon="restaurant-outline" title={tx("Not available in this build", "No disponible en esta versión")}
          subtitle={tx("The Google key is missing.", "Falta la clave de Google en esta versión de la app.")} />
      ) : loading ? (
        <View style={{ paddingVertical: spacing.xxl }}>
          <LoadingState />
          <Text style={styles.muted}>{tx("Looking around…", "Buscando sitios alrededor…")}</Text>
        </View>
      ) : !data ? (
        <EmptyState
          icon={offline ? "cloud-offline-outline" : "alert-circle-outline"}
          title={offline ? tx("No connection", "Sin conexión") : tx("Couldn't search", "No se pudo buscar")}
          subtitle={
            offline
              ? tx("I'll search as soon as there's signal.", "Buscaré en cuanto vuelva la cobertura.")
              : tx("Try again in a moment.", "Inténtalo de nuevo en un momento.")
          }
          action={offline ? undefined : { label: tx("Retry", "Reintentar"), onPress: () => setTries((n) => n + 1) }}
        />
      ) : (
        <>
          {(offline || error) && (
            <Text style={styles.note}>
              {tx(
                `Saved results from ${minutesToClock(localMinutes(new Date(data.fetchedAt)))}: hours are still checked for your time.`,
                `Resultados guardados de las ${minutesToClock(localMinutes(new Date(data.fetchedAt)))}: el horario se comprueba igual para tu hora.`,
              )}
            </Text>
          )}
          {openNow === 0 && (
            <Text style={styles.warn}>
              {tx(
                "Nothing of this is open when you'd arrive. Below, what opens later.",
                "A la hora a la que llegarías no hay nada abierto de esto. Abajo, lo que abre más tarde.",
              )}
            </Text>
          )}
          {ask && (
            <Text style={styles.note}>
              {tx(`📞 When you call: ${ask.en}`, `📞 Al llamar: ${ask.es.charAt(0).toLowerCase()}${ask.es.slice(1)}`)}
            </Text>
          )}
          {walk.length > 0 && (
            <>
              <Text style={styles.section}>{tx("On foot", "Andando")}</Text>
              {walk.map((s) => <PlaceCard key={s.place.id} s={s} />)}
            </>
          )}
          {drive.length > 0 && (
            <>
              <Text style={styles.section}>{tx(`By car (up to ${maxMin} min)`, `En coche (hasta ${maxMin} min)`)}</Text>
              {drive.map((s) => <PlaceCard key={s.place.id} s={s} />)}
            </>
          )}
          {shown.length === 0 && (
            <EmptyState icon="restaurant-outline" title={tx("Nothing found", "No hay sitios")}
              subtitle={tx("Try a longer drive or remove the terrace filter.", "Prueba con más minutos en coche o quita el filtro de terraza.")} />
          )}
          <Text style={styles.footer}>
            {tx(
              "Ratings, hours and phone numbers from Google. Kitchens may close before the place does: call if it's late.",
              "Valoraciones, horarios y teléfonos de Google. La cocina puede cerrar antes que el local: si es tarde, llama.",
            )}
          </Text>
        </>
      )}
    </ScrollView>
  );
}

function openText(s: Suggestion): { text: string; color: string } {
  const o = s.open;
  const arr = minutesToClock(localMinutes(s.arrival, s.place.utcOffset));
  if (o.kind === "open") {
    if (o.closesAt == null) return { text: tx("Open 24 h", "Abierto 24 h"), color: colors.primary };
    const close = minutesToClock(o.closesAt);
    return s.closingSoon
      ? { text: tx(`Closes at ${close} — you arrive ${arr}`, `Cierra a las ${close}; llegas a las ${arr}`), color: "#b45309" }
      : { text: tx(`Open until ${close}`, `Abierto hasta las ${close}`), color: colors.primary };
  }
  if (o.kind === "opensLater") return { text: tx(`Opens at ${minutesToClock(o.opensAt)}`, `Abre a las ${minutesToClock(o.opensAt)}`), color: "#b45309" };
  return { text: tx("Hours unknown: call first", "Horario no disponible: llama antes"), color: colors.textFaint };
}

function PlaceCard({ s }: { s: Suggestion }) {
  const p = s.place;
  const open = openText(s);
  const travel = s.walk
    ? tx(`🚶 ${s.travelMin} min walk`, `🚶 ${s.travelMin} min andando`)
    : tx(`🚗 ${s.travelMin} min · ${(s.distanceM / 1000).toFixed(1)} km`, `🚗 ${s.travelMin} min · ${(s.distanceM / 1000).toFixed(1).replace(".", ",")} km`);
  const dogs =
    p.dogs ? tx("🐕 Dogs welcome", "🐕 Admite perros") : p.terrace ? tx("☀️ Terrace", "☀️ Terraza") : s.dogFriendly === null ? tx("Terrace: no data", "Terraza: sin datos") : null;
  const directions = `https://www.google.com/maps/dir/?api=1&destination=${p.lat},${p.lng}&destination_place_id=${p.id}`;
  return (
    <View style={styles.place}>
      <View style={{ flexDirection: "row", justifyContent: "space-between", gap: spacing.md }}>
        <View style={{ flex: 1 }}>
          <Text style={styles.name}>{p.name}</Text>
          <Text style={styles.meta} numberOfLines={1}>
            {[p.typeLabel, p.address].filter(Boolean).join(" · ")}
          </Text>
        </View>
        {p.rating != null && (
          <View style={{ alignItems: "flex-end" }}>
            <Text style={styles.rating}>★ {p.rating.toFixed(1).replace(".", ",")}</Text>
            <Text style={styles.meta}>
              {tx(`${p.ratings ?? 0} reviews`, `${p.ratings ?? 0} reseñas`)}
              {p.price ? ` · ${"€".repeat(p.price)}` : ""}
            </Text>
          </View>
        )}
      </View>
      <Text style={[styles.open, { color: open.color }]}>{open.text}</Text>
      {s.callFirst && (
        <Text style={styles.callFirst}>
          {tx("Late for lunch: call to check they're still serving.", "Vas justo para comer: llama para confirmar que aún dan de comer.")}
        </Text>
      )}
      <Text style={styles.meta}>
        {travel}
        {dogs ? `   ${dogs}` : ""}
      </Text>
      <View style={styles.actions}>
        {p.phone ? (
          <Action icon="call-outline" label={tx("Call", "Llamar")} onPress={() => Linking.openURL(`tel:${p.phone!.replace(/\s/g, "")}`)} />
        ) : null}
        <Action icon="navigate-outline" label={tx("Directions", "Cómo llegar")} onPress={() => Linking.openURL(directions)} />
        {p.mapsUri ? <Action icon="map-outline" label={tx("See in Maps", "Ver en Maps")} onPress={() => Linking.openURL(p.mapsUri!)} /> : null}
      </View>
    </View>
  );
}

function Action({ icon, label, onPress }: { icon: keyof typeof Ionicons.glyphMap; label: string; onPress: () => void }) {
  return (
    <Pressable style={styles.action} onPress={() => void Promise.resolve(onPress()).catch(() => undefined)} accessibilityRole="button" accessibilityLabel={label}>
      <Ionicons name={icon} size={16} color={colors.primary} />
      <Text style={styles.actionText}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bg },
  content: { padding: spacing.xl, gap: spacing.lg, paddingBottom: 48 },
  card: { backgroundColor: colors.surface, borderRadius: radius.lg, padding: spacing.xl, borderWidth: 1, borderColor: colors.border, gap: spacing.sm },
  route: { fontSize: 13, color: colors.textMuted, textAlign: "center" },
  timeRow: { flexDirection: "row", alignItems: "center" },
  timeBtn: { width: 40, height: 40, borderRadius: 20, borderWidth: 1, borderColor: colors.primaryBorder, alignItems: "center", justifyContent: "center" },
  timeLabel: { fontSize: 12, color: colors.textMuted },
  time: { fontSize: 30, fontWeight: "800", color: colors.text },
  nowLink: { textAlign: "center", color: colors.primary, fontWeight: "600", fontSize: 13 },
  headline: { fontSize: 14, color: colors.text, textAlign: "center", marginTop: spacing.sm },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm },
  chipsLabel: { fontSize: 13, color: colors.textMuted, marginRight: 2 },
  muted: { textAlign: "center", color: colors.textMuted, marginTop: spacing.md },
  note: { fontSize: 12, color: colors.textMuted },
  warn: { fontSize: 13, color: "#b45309", fontWeight: "600" },
  section: { fontSize: 12, fontWeight: "800", color: colors.textMuted, textTransform: "uppercase", letterSpacing: 0.6, marginTop: spacing.md },
  place: { backgroundColor: colors.surface, borderRadius: radius.lg, padding: spacing.xl, borderWidth: 1, borderColor: colors.border, gap: 4 },
  name: { fontSize: 16, fontWeight: "700", color: colors.text },
  meta: { fontSize: 12, color: colors.textMuted },
  rating: { fontSize: 16, fontWeight: "800", color: "#b45309" },
  open: { fontSize: 13, fontWeight: "700", marginTop: 2 },
  callFirst: { fontSize: 12, color: "#b45309" },
  actions: { flexDirection: "row", flexWrap: "wrap", gap: spacing.md, marginTop: spacing.md },
  action: { flexDirection: "row", alignItems: "center", gap: 4, paddingHorizontal: spacing.lg, paddingVertical: spacing.sm, borderRadius: radius.pill, borderWidth: 1, borderColor: colors.primaryBorder },
  actionText: { color: colors.primary, fontWeight: "700", fontSize: 13 },
  footer: { fontSize: 11, color: colors.textFaint, marginTop: spacing.lg, textAlign: "center" },
});
