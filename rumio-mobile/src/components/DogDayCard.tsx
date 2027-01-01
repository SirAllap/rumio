import { Ionicons } from "@expo/vector-icons";
import { StyleSheet, Text, View } from "react-native";

import { dogNames, type Dog } from "@/lib/dogs";
import { tx } from "@/lib/i18n";
import { bestDogStart, groupSensitivity, heatAdvice, heatRank, hotGround, hourlyDogHeat, worstLevel, type HeatLevel } from "@/lib/petCare";
import type { HourlyPoint, TripForecast } from "@/lib/weather";
import { colors, getBrandText } from "@/lib/theme";

export const HEAT_COLORS: Record<HeatLevel, string> = {
  ok: "#3f8a5c",
  attention: "#b98a10",
  caution: "#d98207",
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
export const heatLabel = (l: HeatLevel) => tx(...LABEL[l]);

/**
 * That day for your dogs: how hot it'll be for the most sensitive one, a better
 * time to start if there is one and when the ground burns. Their water is in
 * the backpack.
 */
export function DogDayCard({
  dogs,
  forecast,
  date,
  window,
  durationMin,
  shade,
  hotSurfaces,
  onStart,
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
  /** Move the outing to this time. */
  onStart: (time: string) => void;
}) {
  if (!dogs.length || !window.length) return null;
  const who = dogNames(dogs);
  const level = worstLevel(hourlyDogHeat(window, dogs, shade));
  const advice = heatAdvice(level, dogs);
  const sens = groupSensitivity(dogs);
  const best = bestDogStart(forecast.hours, dogs, date, durationMin, shade);
  const better = best && best.time !== window[0].time && heatRank(best.level) < heatRank(level) ? best : null;
  const noGoodTime = best && heatRank(best.level) >= heatRank("high") && heatRank(level) >= heatRank("high");
  const ground = hotGround(forecast.hours, date);
  const burns = ground && window.some((h) => h.time.slice(11, 16) >= ground.from && h.time.slice(11, 16) < ground.to);

  return (
    <View style={styles.wrap}>
      <Line
        icon="paw"
        color={HEAT_COLORS[level]}
        title={advice.title}
        text={
          level === "ok"
            ? undefined
            : advice.todo +
              (sens.who?.name && sens.deg > 0 ? tx(` Worked out for ${sens.who.name}, who feels the heat the most.`, ` Calculado para ${sens.who.name}, que es quien peor lleva el calor.`) : "")
        }
      />
      {noGoodTime ? (
        <Line
          icon="alert-circle-outline"
          color={colors.diffHard}
          title={tx("No good time for them that day", "Ese día no hay buena hora para ellos")}
          text={tx("Pick a shorter, shady route or let them stay home.", "Elegid una ruta más corta y con sombra, o que se queden en casa.")}
        />
      ) : better ? (
        <Line
          icon="time-outline"
          title={tx(`Better for ${who} at ${better.time.slice(11, 16)}`, `Mejor para ${who} a las ${better.time.slice(11, 16)}`)}
          action={tx("Change the start to that time", "Cambiar la salida a esa hora")}
          onPress={() => onStart(better.time.slice(11, 16))}
        />
      ) : null}
      {burns && ground ? (
        <Line
          icon="flame-outline"
          color={colors.diffHard}
          title={tx(`The ground burns from ${ground.from} to ${ground.to}`, `El suelo quema de ${ground.from} a ${ground.to}`)}
          text={
            tx(`Tarmac in the sun reaches about ${ground.max} °C.`, `El asfalto al sol llega a unos ${ground.max} °C.`) +
            (hotSurfaces ? tx(` On this route: ${hotSurfaces}.`, ` En esta ruta: ${hotSurfaces}.`) : "")
          }
        />
      ) : null}
    </View>
  );
}

function Line({ icon, color, title, text, action, onPress }: { icon: keyof typeof Ionicons.glyphMap; color?: string; title: string; text?: string; action?: string; onPress?: () => void }) {
  return (
    <View style={styles.line}>
      <Ionicons name={icon} size={20} color={color ?? getBrandText()} style={{ marginTop: 1 }} />
      <View style={{ flex: 1 }}>
        <Text style={styles.title}>{title}</Text>
        {text ? <Text style={styles.text}>{text}</Text> : null}
        {action ? (
          <Text style={styles.action} onPress={onPress} accessibilityRole="button">
            {action}
          </Text>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 12 },
  line: { flexDirection: "row", gap: 12 },
  title: { fontSize: 15, lineHeight: 21, fontWeight: "600", color: colors.text },
  text: { fontSize: 14, lineHeight: 20, color: colors.textMuted, marginTop: 1 },
  action: { fontSize: 15, fontWeight: "700", color: "#8e3a1f", paddingVertical: 12 },
});
