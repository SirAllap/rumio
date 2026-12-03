import { ScrollView, StyleSheet, Text, View } from "react-native";

import { dogNames, type Dog } from "@/lib/dogs";
import { tx } from "@/lib/i18n";
import {
  bestDogStart,
  groupSensitivity,
  heatAdvice,
  heatRank,
  hotGround,
  hourlyDogHeat,
  waterFor,
  waterText,
  worstLevel,
  type HeatLevel,
} from "@/lib/petCare";
import type { HourlyPoint, TripForecast } from "@/lib/weather";
import { colors, radius, spacing } from "@/lib/theme";

export const HEAT_COLORS: Record<HeatLevel, string> = {
  ok: "#16a34a",
  attention: "#65a30d",
  caution: "#f59e0b",
  high: "#ea580c",
  stop: "#dc2626",
};
const LABEL: Record<HeatLevel, [string, string]> = {
  ok: ["Fine", "Bien"],
  attention: ["Watch", "Atención"],
  caution: ["Caution", "Precaución"],
  high: ["High", "Alto"],
  stop: ["Don't go", "No salir"],
};
const label = (l: HeatLevel) => tx(...LABEL[l]);

/**
 * The day for your dogs, in the planner: heat by the hour adjusted to the most
 * sensitive one, the best start for them, when the ground burns, and the water
 * to carry. From the forecast (Open-Meteo) for the chosen day.
 */
export function DogDayCard({
  dogs,
  forecast,
  date,
  window,
  durationMin,
  shade,
  hotSurfaces,
  waterOnRoute,
}: {
  dogs: Dog[];
  forecast: TripForecast;
  date: string;
  window: HourlyPoint[];
  durationMin: number;
  /** 0–1: wooded route. */
  shade: number;
  /** Km of tarmac, concrete or metal on the route, if the map knows. */
  hotSurfaces?: string;
  /** Fountains or a river along the way (the map says). */
  waterOnRoute?: boolean;
}) {
  if (!dogs.length || !window.length) return null;
  const who = dogNames(dogs);
  const hours = hourlyDogHeat(window, dogs, shade);
  const level = worstLevel(hours);
  const advice = heatAdvice(level, dogs);
  const sens = groupSensitivity(dogs);
  const best = bestDogStart(forecast.hours, dogs, date, durationMin, shade);
  const startTime = window[0].time;
  const better = best && best.time !== startTime && heatRank(best.level) < heatRank(level);
  const ground = hotGround(forecast.hours, date);
  const groundInWalk = ground && window.some((h) => {
    const t = h.time.slice(11, 16);
    return t >= ground.from && t < ground.to;
  });
  const tempMax = Math.max(...window.map((h) => h.temperature));
  const water = waterFor(dogs, durationMin / 60, tempMax);

  return (
    <View style={[styles.card, { borderColor: HEAT_COLORS[level] }]}>
      <Text style={[styles.title, { color: HEAT_COLORS[level] }]}>
        🐾 {advice.title} · {label(level)}
      </Text>
      <Text style={styles.text}>{advice.todo}</Text>
      {sens.who && sens.deg > 0 ? (
        <Text style={styles.small}>
          {tx(
            `Adjusted to ${sens.who.name || "the most sensitive"} (${sens.why.join(", ")}): warnings ${sens.deg} °C earlier.`,
            `Ajustado a ${sens.who.name || "el más sensible"} (${sens.why.join(", ")}): aviso ${sens.deg} °C antes.`,
          )}
        </Text>
      ) : null}

      {hours.length > 1 && (
        <ScrollView horizontal showsHorizontalScrollIndicator={false}>
          <View style={styles.strip}>
            {hours.map((h) => (
              <View key={h.time} style={styles.cell}>
                <Text style={styles.cellTime}>{h.time.slice(11, 16)}</Text>
                <View style={[styles.dot, { backgroundColor: HEAT_COLORS[h.level] }]} />
                <Text style={styles.cellLabel}>{label(h.level)}</Text>
              </View>
            ))}
          </View>
        </ScrollView>
      )}

      {best && heatRank(best.level) >= heatRank("high") && heatRank(level) >= heatRank("high") ? (
        <Text style={[styles.text, styles.warn]}>
          ⏰{" "}
          {tx(
            `No good time today for a walk this long with ${who}: pick a shorter, shady one or let them stay home.`,
            `Hoy no hay buena hora para una ruta tan larga con ${who}: elige una más corta y con sombra, o que se queden en casa.`,
          )}
        </Text>
      ) : better && best ? (
        <Text style={styles.text}>
          ⏰{" "}
          {tx(
            `Better for ${who}: start at ${best.time.slice(11, 16)} (${label(best.level).toLowerCase()}).`,
            `Mejor para ${who}: salir a las ${best.time.slice(11, 16)} (${label(best.level).toLowerCase()}).`,
          )}
        </Text>
      ) : null}

      {ground ? (
        <Text style={[styles.text, groundInWalk && styles.warn]}>
          🔥{" "}
          {tx(
            `Ground that burns from ${ground.from} to ${ground.to}: tarmac in the sun up to ~${ground.max} °C.`,
            `Suelo que quema de ${ground.from} a ${ground.to}: asfalto al sol hasta ~${ground.max} °C.`,
          )}
          {hotSurfaces ? tx(` On this route: ${hotSurfaces}.`, ` En esta ruta: ${hotSurfaces}.`) : ""}
          {tx(
            " Hand on the ground 7 seconds: if you can't, neither can their pads.",
            " Mano en el suelo 7 segundos: si no aguantas, sus almohadillas tampoco.",
          )}
        </Text>
      ) : null}

      <Text style={styles.text}>
        💧 {waterText(water, dogs)}
        {waterOnRoute
          ? tx(
              " There's water on the way: you can carry part and refill (in summer some fountains run dry).",
              " Hay agua por el camino: puedes llevar parte y rellenar (en verano alguna fuente se seca).",
            )
          : ""}
      </Text>
      {level !== "ok" ? (
        <Text style={styles.text}>
          🚗{" "}
          {tx(
            "Never leave them in the car: it turns into an oven in minutes.",
            "Nunca los dejes en el coche: en minutos es un horno.",
          )}
        </Text>
      ) : null}
      <Text style={styles.source}>
        {tx(
          "Forecast from Open-Meteo; temperature, humidity and sun adjusted for each dog. Their panting tells you more than any number.",
          "Previsión de Open-Meteo; temperatura, humedad y sol ajustados a cada perro. Su jadeo te dice más que cualquier número.",
        )}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderWidth: 1.5, borderRadius: radius.lg, padding: spacing.lg, gap: 6, marginTop: spacing.md, backgroundColor: colors.surface },
  title: { fontSize: 15, fontWeight: "800" },
  text: { fontSize: 13, color: colors.text, lineHeight: 18 },
  warn: { color: "#b45309", fontWeight: "600" },
  small: { fontSize: 12, color: colors.textMuted },
  strip: { flexDirection: "row", gap: 6, paddingVertical: 4 },
  cell: { alignItems: "center", width: 54, gap: 3 },
  cellTime: { fontSize: 11, color: colors.textMuted },
  dot: { width: 14, height: 14, borderRadius: 7 },
  cellLabel: { fontSize: 10, color: colors.textMuted },
  source: { fontSize: 11, color: colors.textFaint },
});
