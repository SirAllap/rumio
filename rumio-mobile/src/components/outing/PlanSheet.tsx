import { displayTitle } from "@/lib/routeText";
import { Ionicons } from "@expo/vector-icons";
import { useMemo, useState } from "react";
import { Modal, Pressable, ScrollView, StyleSheet, Switch, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { DayStrip } from "@/components/DayStrip";
import { Button } from "@/components/ui";
import { FORECAST_DAYS } from "@/lib/dayForecasts";
import { clock } from "@/lib/dayPlan";
import { formatDuration } from "@/lib/format";
import { tx } from "@/lib/i18n";
import { sunsetUtc } from "@/lib/navigation";
import { type Outing, startOf } from "@/lib/outings";
import { dayPhrase, defaultDay, fromIso, nextDays, weatherLine } from "@/lib/pickForDay";
import { roughPlan } from "@/lib/planRoute";
import { colors, getBrandText, radius, spacing } from "@/lib/theme";
import { idealStart } from "@/lib/tripTiming";
import type { RouteListItem } from "@/lib/types";
import { useDays } from "@/lib/useRoutePool";

const hhmm = (min: number) => `${String(Math.floor(min / 60)).padStart(2, "0")}:${String(min % 60).padStart(2, "0")}`;
const minutesOf = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3));
const STEP = 15;

export interface PlanChoice {
  date: string;
  time: string;
  outAndBack: boolean;
  remind: boolean;
}

/** Choose the day and the time for a route: weather of each day, when you'd finish, and whether there's light. */
export function PlanSheet({
  route,
  initial,
  day,
  onClose,
  onSave,
}: {
  route: RouteListItem;
  /** Changing one that's already planned. */
  initial?: Outing;
  /** Day to open on, when planning a new one. */
  day?: string;
  onClose: () => void;
  onSave: (c: PlanChoice) => void;
}) {
  const insets = useSafeAreaInsets();
  const [now] = useState(() => new Date());
  const c = route.start_point?.coordinates;
  const lat = c?.[1] ?? 37;
  const lng = c?.[0] ?? -5.5;
  const at = useMemo(() => (c ? { latitude: lat, longitude: lng } : null), [c, lat, lng]);
  const forecast = useDays(at);

  const ideal = (iso: string) => {
    const d = idealStart(fromIso(iso), lat, lng);
    // Today, already past that: the next quarter of an hour, with time to get there.
    const soon = new Date(now.getTime() + 60 * 60_000);
    if (iso === nextDays(now, 1)[0] && soon.getDate() !== now.getDate()) return 22 * 60;
    const from = d < soon && iso === nextDays(now, 1)[0] ? soon : d;
    return Math.min(22 * 60, Math.ceil((from.getHours() * 60 + from.getMinutes()) / STEP) * STEP);
  };
  const [date, setDate] = useState(() => initial?.date ?? day ?? defaultDay(now));
  const [picked, setPicked] = useState<number | null>(() => (initial ? minutesOf(initial.time) : null));
  const start = picked ?? ideal(date);
  const linear = route.route_type === "point_to_point";
  const [back, setBack] = useState(initial?.outAndBack ?? linear);
  const [remind, setRemind] = useState(initial?.remind ?? true);

  const time = hhmm(start);
  const startAt = startOf({ date, time });
  const plan = roughPlan(route, startAt, linear && back);
  const end = plan.end;
  const sunset = sunsetUtc(lat, lng, startAt);
  const light = sunset ? Math.round((sunset.getTime() - end.getTime()) / 60_000) : null;
  const f = forecast?.find((d) => d.date === date);
  const weather = f ? weatherLine(f) : null;

  return (
    <Modal visible transparent animationType="slide" onRequestClose={onClose} statusBarTranslucent>
      <Pressable style={styles.shade} onPress={onClose} accessibilityLabel={tx("Close", "Cerrar")} accessibilityRole="button" />
      <View style={[styles.sheet, { paddingBottom: Math.max(insets.bottom, 12) }]}>
        <ScrollView contentContainerStyle={{ paddingBottom: spacing.lg }} bounces={false}>
          <View style={styles.head}>
            <View style={{ flex: 1 }}>
              <Text style={styles.title}>{initial ? tx("Change the day", "Cambiar el día") : tx("When are you going?", "¿Cuándo vais?")}</Text>
              <Text style={styles.sub} numberOfLines={1}>
                {displayTitle(route.title)}
              </Text>
            </View>
            <Pressable onPress={onClose} hitSlop={12} accessibilityRole="button" accessibilityLabel={tx("Close", "Cerrar")}>
              <Ionicons name="close" size={24} color={colors.textMuted} />
            </Pressable>
          </View>

          <DayStrip days={nextDays(now, FORECAST_DAYS)} value={date} onChange={setDate} forecast={forecast} now={now} />

          <View style={[styles.pad, { paddingTop: spacing.lg }]}>
            <View style={styles.line}>
              <Text style={styles.label}>{tx("Start walking", "Empezar a andar")}</Text>
              <View style={styles.stepper}>
                <Step icon="remove" label={tx("Earlier", "Antes")} onPress={() => setPicked(Math.max(5 * 60, start - STEP))} />
                <Text style={styles.time} accessibilityLiveRegion="polite">
                  {time.replace(/^0/, "")}
                </Text>
                <Step icon="add" label={tx("Later", "Más tarde")} onPress={() => setPicked(Math.min(22 * 60, start + STEP))} />
              </View>
            </View>
            {linear ? (
              <View style={styles.line}>
                <Text style={styles.label}>{tx("Walk back the same way", "Volver por el mismo camino")}</Text>
                <Switch value={back} onValueChange={setBack} trackColor={{ true: "#bf4e2a", false: "#d9cfc2" }} thumbColor="#ffffff" accessibilityLabel={tx("Walk back the same way", "Volver por el mismo camino")} />
              </View>
            ) : null}
            <View style={styles.line}>
              <Text style={styles.label}>{tx("Remind me the evening before", "Avisarme la víspera")}</Text>
              <Switch value={remind} onValueChange={setRemind} trackColor={{ true: "#bf4e2a", false: "#d9cfc2" }} thumbColor="#ffffff" accessibilityLabel={tx("Remind me the evening before", "Avisarme la víspera")} />
            </View>

            <View style={styles.summary}>
              <Line
                icon="flag-outline"
                text={
                  tx(`You finish around ${clock(end)}: ${formatDuration(plan.walkMin)} walking`, `Termináis hacia las ${clock(end)}: ${formatDuration(plan.walkMin)} andando`) +
                  (plan.stopMin ? tx(` and ${formatDuration(plan.stopMin)} of stops`, ` y ${formatDuration(plan.stopMin)} de paradas`) : "")
                }
              />
              {light != null ? (
                <Line
                  icon={light < 45 ? "moon-outline" : "sunny-outline"}
                  warn={light < 45}
                  text={
                    light < 0
                      ? tx("After sunset: start earlier", "Ya de noche: empezad antes")
                      : light < 45
                        ? tx(`Only ${light} min of light left: better earlier`, `Con solo ${light} min de luz de margen: mejor antes`)
                        : tx(`${formatDuration(light)} of light to spare`, `Con ${formatDuration(light)} de luz de sobra`)
                  }
                />
              ) : null}
              {weather && f ? (
                <Line
                  icon={weather.icon as keyof typeof Ionicons.glyphMap}
                  warn={weather.tone === "warn"}
                  text={`${weather.text} · ${tx("wind to", "viento hasta")} ${Math.round(f.windMax)} km/h`}
                />
              ) : null}
            </View>
          </View>
        </ScrollView>
        <View style={styles.pad}>
          <Button
            title={
              initial
                ? tx("Save changes", "Guardar cambios")
                : tx(`Plan it for ${dayPhrase(date, now)}`, `Planear para ${dayPhrase(date, now)}`)
            }
            size="lg"
            fullWidth
            onPress={() => onSave({ date, time, outAndBack: linear && back, remind })}
          />
        </View>
      </View>
    </Modal>
  );
}

function Step({ icon, label, onPress }: { icon: "add" | "remove"; label: string; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} style={({ pressed }) => [styles.step, pressed && { opacity: 0.6 }]} accessibilityRole="button" accessibilityLabel={label}>
      <Ionicons name={icon} size={22} color={colors.text} />
    </Pressable>
  );
}

function Line({ icon, text, warn }: { icon: keyof typeof Ionicons.glyphMap; text: string; warn?: boolean }) {
  return (
    <View style={styles.sumRow}>
      <Ionicons name={icon} size={18} color={warn ? colors.diffHard : getBrandText()} />
      <Text style={[styles.sumText, warn && { color: colors.diffHard }]}>{text}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  shade: { flex: 1, backgroundColor: "rgba(0,0,0,0.45)" },
  sheet: { maxHeight: "88%", backgroundColor: colors.bg, borderTopLeftRadius: 24, borderTopRightRadius: 24, marginTop: -24 },
  head: { flexDirection: "row", alignItems: "flex-start", gap: spacing.lg, padding: spacing.xl, paddingBottom: spacing.lg },
  title: { fontSize: 20, fontWeight: "800", color: colors.text },
  sub: { fontSize: 14, color: colors.textMuted, marginTop: 2 },
  pad: { paddingHorizontal: spacing.xl },
  line: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", minHeight: 56, gap: spacing.lg },
  label: { flex: 1, fontSize: 16, fontWeight: "600", color: colors.text },
  stepper: { flexDirection: "row", alignItems: "center", gap: 4, backgroundColor: colors.chipBg, borderRadius: radius.pill, padding: 4 },
  step: { width: 48, height: 48, borderRadius: 24, alignItems: "center", justifyContent: "center", backgroundColor: colors.surface },
  time: { minWidth: 70, textAlign: "center", fontSize: 20, fontWeight: "800", color: colors.text },
  summary: { gap: 10, marginTop: spacing.md, paddingTop: spacing.xl, borderTopWidth: 1, borderTopColor: colors.border },
  sumRow: { flexDirection: "row", alignItems: "center", gap: 10 },
  sumText: { flex: 1, fontSize: 15, color: colors.text },
});
