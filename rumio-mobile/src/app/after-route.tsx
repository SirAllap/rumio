import { Ionicons } from "@expo/vector-icons";
import { Stack, useLocalSearchParams } from "expo-router";
import { useEffect, useMemo, useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";

import { PlaceCard } from "@/components/PlaceCard";
import { DogsAfter } from "@/components/DogsAfter";
import { TypicalHere } from "@/components/TypicalHere";
import { Chip, EmptyState, LoadingState } from "@/components/ui";
import {
  buildSuggestions,
  localMinutes,
  minutesToClock,
  partyAsk,
  whereAt,
  slotAt,
  slotHeadline,
  type Kind,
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
  const [result, setResult] = useState<{ key: string; data: PlacesSearch } | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [tries, setTries] = useState(0);

  // Search on open, when the range changes, and again once the signal returns.
  // Meanwhile (or with no signal) show the last search saved for this spot.
  const spot = `${lat},${lng},${maxMin}`;
  const data = (result?.key === spot ? result.data : undefined) ?? cachedSearch(lat, lng, maxMin);
  const error = failed === `${spot}:${tries}`;
  const loading = PLACES_ENABLED && !data && !error && !offline;
  useEffect(() => {
    if (!PLACES_ENABLED || !Number.isFinite(lat) || offline) return;
    let alive = true;
    const key = `${lat},${lng},${maxMin}`;
    searchAround(lat, lng, maxMin)
      .then((r) => alive && setResult({ key, data: r }))
      .catch(() => alive && setFailed(`${key}:${tries}`));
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
  const here = useMemo(() => (data ? whereAt(data.places, { lat, lng }) : null), [data, lat, lng]);
  const origin = useMemo(() => ({ lat, lng }), [lat, lng]);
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

      <DogsAfter lat={lat} lng={lng} />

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
          {here && (
            <TypicalHere
              town={here.town}
              km={here.km}
              province={here.province}
              region={here.region}
              origin={origin}
              readyAt={readyAt}
              maxMin={maxMin}
              offline={offline}
            />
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
  footer: { fontSize: 11, color: colors.textFaint, marginTop: spacing.lg, textAlign: "center" },
});
