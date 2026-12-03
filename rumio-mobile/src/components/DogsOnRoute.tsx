import { StyleSheet, Text, View } from "react-native";

import { useTrailInfo, type PlanRoute } from "@/components/DayPlanCard";
import { useOffline } from "@/lib/connectivity";
import { dogSummary } from "@/lib/dogsOnRoute";
import { tx } from "@/lib/i18n";
import { getPrefs } from "@/lib/prefs";
import { colors, radius, spacing } from "@/lib/theme";

const k = (n: number) => n.toFixed(1).replace(".", tx(".", ","));
const span = (a: number, b: number) => (b - a < 0.2 ? `km ${k(a)}` : `km ${k(a)}–${k(b)}`);

/**
 * "Con los perros": water for them along the way, the stretches to watch and
 * the rules — shown when you go out with dogs (Settings → Con quién sales).
 */
export function DogsOnRoute({ route, totalKm }: { route?: PlanRoute; totalKm: number }) {
  const dogs = getPrefs().dogs;
  const info = useTrailInfo(dogs > 0 ? route : undefined);
  const offline = useOffline();
  if (dogs <= 0 || !route) return null;
  const they = dogs === 1 ? tx("your dog", "tu perro") : tx("the dogs", "los perros");

  let body: React.ReactNode;
  if (!info) {
    body = (
      <Text style={styles.muted}>
        {info === null
          ? tx("Couldn't check the map now. Carry water for them.", "No se pudo consultar el mapa ahora. Lleva agua para ellos.")
          : offline
          ? tx("No connection: I'll check the route when there's signal.", "Sin conexión: miro la ruta cuando haya cobertura.")
          : tx("Checking water and tricky bits on the map…", "Mirando en el mapa el agua y los tramos delicados…")}
      </Text>
    );
  } else {
    const d = dogSummary(info, totalKm);
    const lines: { icon: string; text: string; warn?: boolean }[] = [];
    if (d.water.points.length) {
      lines.push({
        icon: "💧",
        text: tx(
          `Water at km ${d.water.points.map(k).join(", ")}.`,
          `Agua en el km ${d.water.points.map(k).join(", ")}.`,
        ),
      });
    }
    for (const [a, b] of d.water.river) {
      lines.push({
        icon: "🏞️",
        text: tx(`A river or stream runs beside the path, ${span(a, b)}.`, `Río o arroyo junto al camino, ${span(a, b)}.`),
      });
    }
    if (d.water.longestDry) {
      const [a, b] = d.water.longestDry;
      lines.push({
        icon: "🥤",
        warn: true,
        text: tx(
          `No water ${span(a, b)} (${k(b - a)} km): carry water for ${they}.`,
          `Sin agua del km ${k(a)} al ${k(b)} (${k(b - a)} km): lleva agua para ${they}.`,
        ),
      });
    } else if (!d.water.points.length && !d.water.river.length) {
      lines.push({
        icon: "🥤",
        warn: true,
        text: tx(`No water marked on the map: carry enough for ${they}.`, `El mapa no marca agua: lleva suficiente para ${they}.`),
      });
    }
    for (const w of d.watch) {
      const where = span(w.fromKm, w.toKm);
      const name = w.name ? ` (${w.name})` : "";
      lines.push({
        icon: w.kind === "tunnel" ? "🔦" : w.kind === "metal" ? "⚠️" : "🧗",
        warn: true,
        text:
          w.kind === "metal"
            ? tx(
                `Metal grate or walkway${name}, ${where}: it can hurt their paws and scare them; go slowly or carry them.`,
                `Rejilla o pasarela metálica${name}, ${where}: puede dañarles las almohadillas y asustarles; despacio o en brazos.`,
              )
            : w.kind === "tunnel"
              ? tx(`Tunnel${name}, ${where}: dark, take a torch and keep them on the lead.`, `Túnel${name}, ${where}: oscuro; lleva linterna y llévalos atados.`)
              : tx(`Scramble${name}, ${where}: you may need to help them up.`, `Tramo con trepada${name}, ${where}: puede que tengas que ayudarles.`),
      });
    }
    for (const r of d.rules) {
      lines.push({
        icon: r.kind === "dogNo" ? "🚫" : "🦮",
        warn: true,
        text:
          r.kind === "dogNo"
            ? tx(`The map marks no dogs, ${span(r.fromKm, r.toKm)}. Check before going.`, `El mapa marca prohibido perros, ${span(r.fromKm, r.toKm)}. Compruébalo antes de ir.`)
            : tx(`Dogs on the lead, ${span(r.fromKm, r.toKm)}.`, `Perros atados, ${span(r.fromKm, r.toKm)}.`),
      });
    }
    if (d.area) {
      lines.push({
        icon: "🌲",
        text:
          d.area.dog === "no"
            ? tx(`${d.area.name}: dogs not allowed.`, `${d.area.name}: no se permiten perros.`)
            : tx(
                `${d.area.name}: protected area, usually dogs must be on a lead; check the park's rules (and livestock).`,
                `${d.area.name}: espacio protegido; lo normal es llevarlos atados. Consulta las normas del parque (y cuidado con el ganado).`,
              ),
      });
    }
    body = d.empty ? (
      <Text style={styles.muted}>
        {tx(
          "The map shows no water or tricky bits on this route. Carry water for them anyway.",
          "El mapa no marca agua ni tramos delicados en esta ruta. Lleva agua para ellos igualmente.",
        )}
      </Text>
    ) : (
      lines.map((l, i) => (
        <View key={i} style={styles.line}>
          <Text style={styles.icon}>{l.icon}</Text>
          <Text style={[styles.text, l.warn && styles.warn]}>{l.text}</Text>
        </View>
      ))
    );
  }

  return (
    <View style={styles.card}>
      <Text style={styles.title}>{tx(`🐕 With ${they}`, `🐕 Con ${they}`)}</Text>
      {body}
      <Text style={styles.source}>
        {tx("From OpenStreetMap: something may be missing.", "Datos de OpenStreetMap: puede faltar algo.")}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { marginTop: 18, backgroundColor: colors.surface, borderRadius: radius.lg, padding: spacing.xl, borderWidth: 1, borderColor: colors.border, gap: spacing.sm },
  title: { fontSize: 15, fontWeight: "800", color: colors.text },
  line: { flexDirection: "row", gap: spacing.sm },
  icon: { fontSize: 15, width: 22 },
  text: { flex: 1, fontSize: 13, color: colors.text, lineHeight: 18 },
  warn: { color: "#b45309" },
  muted: { fontSize: 13, color: colors.textMuted },
  source: { fontSize: 11, color: colors.textFaint },
});
