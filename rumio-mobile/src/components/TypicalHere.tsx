import { Ionicons } from "@expo/vector-icons";
import { useEffect, useMemo, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { PlaceCard } from "@/components/PlaceCard";
import { LoadingState } from "@/components/ui";
import { buildSuggestions } from "@/lib/afterRoute";
import { tx } from "@/lib/i18n";
import { cachedSearchFor, searchFor, type TextSearch } from "@/lib/places";
import { typicalFallbackQuery, typicalFor, typicalQuery, type Typical, type TypicalKind } from "@/lib/typical";
import { colors, radius, spacing } from "@/lib/theme";

const ICON: Record<TypicalKind, keyof typeof Ionicons.glyphMap> = {
  sweet: "ice-cream-outline",
  charcuterie: "restaurant-outline",
  cheese: "restaurant-outline",
  dish: "restaurant-outline",
  drink: "wine-outline",
  product: "leaf-outline",
};

interface Props {
  town?: string;
  /** How far that town's nearest place is (km): over 5, you're "near" it. */
  km?: number;
  province?: string;
  region?: string;
  origin: { lat: number; lng: number };
  readyAt: Date;
  maxMin: number;
  offline: boolean;
}

/**
 * "Típico de aquí": the sweets, embutidos, cheeses and dishes of the town (or
 * province) where you finish, from a hand-curated list, and — when you ask —
 * where to get each one, open when you'd arrive.
 */
export function TypicalHere({ town, km, province, region, origin, readyAt, maxMin, offline }: Props) {
  const here = typicalFor(town, province, region);
  const [picked, setPicked] = useState<Typical | null>(null);
  if (!here) return null;
  return (
    <View style={styles.card}>
      <Text style={styles.title}>{here.local
          ? (km ?? 0) > 5
            ? tx(`Typical of the area (${here.place})`, `Típico de la zona`)
            : tx(`Typical of ${here.place}`, `Típico de ${here.place}`)
          : tx(`Typical of the province of ${here.place}`, `Típico de la provincia de ${here.place}`)}</Text>
      {town && (!here.local || (km ?? 0) > 5) ? (
        <Text style={styles.sub}>
          {(km ?? 0) > 5
            ? tx(`Nearest town: ${town} (${Math.round(km!)} km).`, `Pueblo más cercano: ${town} (${Math.round(km!)} km).`)
            : tx(`You finish in ${town}.`, `Terminas en ${town}.`)}
        </Text>
      ) : null}
      {here.items.map((it) => {
        const on = picked?.name === it.name;
        return (
          <View key={it.name}>
            <View style={styles.row}>
              <Ionicons name={ICON[it.kind]} size={22} color={colors.primary} />
              <View style={{ flex: 1 }}>
                <Text style={styles.name}>{it.name}</Text>
                <Text style={styles.note}>{it.note}</Text>
              </View>
              <Pressable
                onPress={() => setPicked(on ? null : it)}
                style={[styles.btn, on && styles.btnOn]}
                accessibilityRole="button"
                accessibilityLabel={tx(`Where to get ${it.name}`, `Dónde tomar ${it.name}`)}
                hitSlop={6}
              >
                <Ionicons name={on ? "close" : "search"} size={14} color={on ? "#fff" : colors.primary} />
                <Text style={[styles.btnText, on && { color: "#fff" }]}>{on ? tx("Close", "Cerrar") : tx("Where?", "¿Dónde?")}</Text>
              </Pressable>
            </View>
            {on && (
              <WhereToGet item={it} town={town} origin={origin} readyAt={readyAt} maxMin={maxMin} offline={offline} />
            )}
          </View>
        );
      })}
      <Text style={styles.source}>
        {tx(
          "From tourism offices and official quality labels (DOP/IGP).",
          "Según oficinas de turismo y sellos de calidad oficiales (DOP/IGP).",
        )}
      </Text>
    </View>
  );
}

function WhereToGet({ item, town, origin, readyAt, maxMin, offline }: { item: Typical; town?: string } & Omit<Props, "town" | "km" | "province" | "region">) {
  const query = typicalQuery(item, town);
  const [data, setData] = useState<TextSearch | undefined>(() => cachedSearchFor(query, origin.lat, origin.lng, maxMin));
  const [error, setError] = useState(false);
  const loading = !data && !error && !offline;

  useEffect(() => {
    if (offline) return;
    let alive = true;
    searchFor(query, origin.lat, origin.lng, maxMin, typicalFallbackQuery(item, town))
      .then((r) => alive && setData(r))
      .catch(() => alive && setError(true));
    return () => {
      alive = false;
    };
  }, [query, item, town, origin.lat, origin.lng, maxMin, offline]);

  const list = useMemo(
    () =>
      data
        ? buildSuggestions(data.places, { origin, readyAt, driveMin: {}, maxDriveMin: maxMin, withDogs: false, anyKind: true })
        : [],
    [data, origin, readyAt, maxMin],
  );

  if (loading) {
    return (
      <View style={{ paddingVertical: spacing.lg }}>
        <LoadingState fill={false} />
      </View>
    );
  }
  if (!data) {
    return (
      <Text style={styles.empty}>
        {offline
          ? tx("No connection: I'll look when there's signal.", "Sin conexión: lo busco cuando haya cobertura.")
          : tx("Couldn't search right now.", "No se pudo buscar ahora.")}
      </Text>
    );
  }
  return (
    <View style={styles.results}>
      {(offline || error) && (
        <Text style={styles.note}>{tx("Saved results.", "Resultados guardados.")}</Text>
      )}
      {list.length === 0 ? (
        <Text style={styles.empty}>
          {tx(
            "Nothing open nearby when you'd arrive. Ask at the bar: they'll know.",
            "Nada abierto cerca a tu hora. Pregunta en el bar: siempre saben dónde.",
          )}
        </Text>
      ) : (
        list.map((s) => <PlaceCard key={s.place.id} s={s} hideDogs />)
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { backgroundColor: colors.surface, borderRadius: radius.lg, padding: spacing.xl, borderWidth: 1, borderColor: colors.border, gap: spacing.md },
  title: { fontSize: 16, fontWeight: "800", color: colors.text },
  sub: { fontSize: 13, color: colors.textMuted, marginTop: -spacing.sm },
  row: { flexDirection: "row", alignItems: "center", gap: spacing.md },
  name: { fontSize: 15, fontWeight: "700", color: colors.text },
  note: { fontSize: 13, color: colors.textMuted },
  btn: { flexDirection: "row", alignItems: "center", gap: 4, paddingHorizontal: spacing.md, paddingVertical: 6, borderRadius: radius.pill, borderWidth: 1, borderColor: colors.primaryBorder },
  btnOn: { backgroundColor: colors.primary, borderColor: colors.primary },
  btnText: { color: colors.primary, fontWeight: "700", fontSize: 12 },
  results: { gap: spacing.md, marginTop: spacing.md },
  empty: { fontSize: 13, color: colors.textMuted, paddingVertical: spacing.md },
  source: { fontSize: 13, color: colors.textFaint },
});
