import { getPrefs } from "@/lib/prefs";
import { Ionicons } from "@expo/vector-icons";
import DateTimePicker, {
  type DateTimePickerEvent,
} from "@react-native-community/datetimepicker";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";

import { DayPlanSection, useTrailInfo, type PlanRoute } from "@/components/DayPlanCard";
import { DogDayCard } from "@/components/DogDayCard";
import { buildDayPlan } from "@/lib/dayPlan";
import { formatDuration } from "@/lib/format";
import { FRESH_MS, readForecast, writeForecast } from "@/lib/forecastCache";
import {
  addDaysIso,
  buildRecommendations,
  FORECAST_MAX_DAYS,
  getTripForecast,
  isoToday,
  localTimeLabel,
  sliceWindow,
  suggestBestStart,
  summarizeWindow,
  weatherDescription,
  weatherEmoji,
  type Recommendation,
  type TripForecast,
  type WindowSummary,
} from "@/lib/weather";
import { tx } from "@/lib/i18n";

const WEEKDAYS_EN = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const WEEKDAYS_ES = ["dom", "lun", "mar", "mié", "jue", "vie", "sáb"];

/** "2026-06-29" → "Mon 29" for compact per-day labels. */
function dayLabel(date: string): string {
  const [y, m, d] = date.split("-").map(Number);
  const wd = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  return `${tx(WEEKDAYS_EN[wd], WEEKDAYS_ES[wd])} ${d}`;
}

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

/** A local Date → "YYYY-MM-DD". */
function dateToIso(d: Date): string {
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

/** "YYYY-MM-DD" + "HH:MM" → a local Date for seeding the native pickers. */
function toDate(date: string, time: string): Date {
  const [y, m, d] = date.split("-").map(Number);
  const [h, min] = time.split(":").map(Number);
  return new Date(y, m - 1, d, h, min);
}

const LEVEL_COLORS: Record<Recommendation["level"], string> = {
  good: "#10b981",
  info: "#0ea5e9",
  warn: "#f59e0b",
  danger: "#ef4444",
};

/**
 * Plan a future outing and see the weather across its whole duration — not just
 * "right now at the start". A React-Native port of the web app's
 * TripWeatherPlanner; the forecasting logic in lib/weather.ts is shared.
 */
export function TripWeatherPlanner({
  lat,
  lng,
  durationMin: routeMin,
  route,
}: {
  lat: number | null;
  lng: number | null;
  durationMin: number;
  /** With the track: a full day plan (stops, finish, reminders). */
  route?: PlanRoute;
}) {
  const minDate = useMemo(() => isoToday(), []);
  const maxIso = useMemo(() => addDaysIso(minDate, FORECAST_MAX_DAYS), [minDate]);
  const [date, setDate] = useState(() => addDaysIso(minDate, 1)); // default: tomorrow
  const [time, setTime] = useState("09:00");
  const [picker, setPicker] = useState<"date" | "time" | null>(null);

  const [forecast, setForecast] = useState<TripForecast | null>(null);
  const [loading, setLoading] = useState(false);
  const [offline, setOffline] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showHourly, setShowHourly] = useState(false);

  // Day plan: stops with a view/water, lunch, finish time.
  const trail = useTrailInfo(route);
  const [outAndBack, setOutAndBack] = useState(route?.outAndBackDefault ?? false);
  const plan = useMemo(
    () =>
      route && lat != null && lng != null && route.profile.length > 1
        ? buildDayPlan({
            start: toDate(date, time),
            profile: route.profile,
            oneWayWalkMin: route.oneWayWalkMin,
            outAndBack: route.linear && outAndBack,
            pois: trail?.pois ?? [],
            lat,
            lng,
            pace: getPrefs().pace,
          })
        : null,
    [route, lat, lng, date, time, outAndBack, trail],
  );
  // The weather covers the whole outing, stops included.
  const durationMin = plan ? plan.walkMin + plan.stopMin : routeMin;

  const load = useCallback(
    async (d: string, isStale: () => boolean) => {
      if (lat == null || lng == null) return;
      const cached = await readForecast(lat, lng, d);
      // Serve a fresh cache instantly without hitting the network (also lets a
      // previously-planned trip work fully offline at the trailhead).
      if (cached && Date.now() - cached.fetchedAt < FRESH_MS) {
        if (isStale()) return;
        setForecast(cached);
        setOffline(false);
        setError(null);
        return;
      }
      if (isStale()) return;
      setLoading(true);
      setError(null);
      const fresh = await getTripForecast(lat, lng, d, durationMin);
      // A newer date selection (or unmount) superseded this request — drop it so
      // we never display a forecast for the wrong day or set state after unmount.
      if (isStale()) return;
      if (fresh) {
        writeForecast(lat, lng, d, fresh);
        setForecast(fresh);
        setOffline(false);
      } else if (cached) {
        // Network failed but we have a saved forecast — use it, flag offline.
        setForecast(cached);
        setOffline(true);
      } else {
        setForecast(null);
        setError(tx("Couldn't load the forecast. Check your connection and retry.", "No se pudo cargar la previsión. Revisa la conexión y vuelve a intentarlo."));
      }
      setLoading(false);
    },
    [lat, lng, durationMin]
  );

  useEffect(() => {
    let cancelled = false;
    void load(date, () => cancelled);
    return () => {
      cancelled = true;
    };
  }, [date, load]);

  const startIso = `${date}T${time}`;
  const day = forecast?.days.find((dd) => dd.date === date) ?? forecast?.days[0];

  const window = useMemo(
    () => (forecast ? sliceWindow(forecast, startIso, durationMin) : []),
    [forecast, startIso, durationMin]
  );
  const summary = summarizeWindow(window);
  const best = forecast ? suggestBestStart(forecast, date, durationMin) : null;
  const recommendations = summary
    ? buildRecommendations({ summary, day, date, lat: lat ?? 0, startIso, durationMin, best, dogs: 0 })
    : [];

  // The dogs: shade from woods on the route, and where the ground gets hot.
  const dogs = getPrefs().dogsInfo;
  const shade = trail?.terrain?.wood ? 0.5 : 0;
  const hotSurfaces = useMemo(() => {
    const km = (m: number) => (m / 1000).toFixed(1).replace(".", tx(".", ","));
    const parts = (trail?.stretches ?? [])
      .filter((s) => s.kind === "paved" || s.kind === "metal")
      .slice(0, 4)
      .map((s) => `${s.kind === "paved" ? tx("tarmac", "asfalto") : tx("metal", "metal")} km ${km(s.fromM)}–${km(s.toM)}`);
    return parts.length ? parts.join(", ") : undefined;
  }, [trail]);

  const endLabel = useMemo(() => {
    const [h, m] = time.split(":").map(Number);
    const totalMin = h * 60 + m + durationMin;
    const dayMin = 24 * 60;
    const dayOffset = Math.floor(totalMin / dayMin);
    const eh = Math.floor((totalMin % dayMin) / 60);
    const em = Math.round(totalMin % 60);
    const hhmm = `${pad2(eh)}:${pad2(em)}`;
    // A multi-day trip finishes on a later day — say so, otherwise "20:35" reads
    // as the same evening.
    return dayOffset > 0 ? `${hhmm} (+${dayOffset}d)` : hhmm;
  }, [time, durationMin]);

  // Group the trip window by calendar day so a multi-day outing gets a readable
  // per-day breakdown instead of a 130-cell hourly strip.
  const windowDays = useMemo(() => {
    const byDate = new Map<string, typeof window>();
    for (const h of window) {
      const d = h.time.slice(0, 10);
      const bucket = byDate.get(d);
      if (bucket) bucket.push(h);
      else byDate.set(d, [h]);
    }
    return Array.from(byDate.entries())
      .map(([d, hours]) => ({ date: d, summary: summarizeWindow(hours) }))
      .filter((x): x is { date: string; summary: WindowSummary } =>
        Boolean(x.summary)
      );
  }, [window]);
  const multiDay = windowDays.length > 1;

  const onChangeDate = (e: DateTimePickerEvent, picked?: Date) => {
    if (Platform.OS !== "ios") setPicker(null);
    if (e.type !== "dismissed" && picked) {
      const iso = dateToIso(picked);
      // Stay within the forecast horizon the picker advertises.
      setDate(iso < minDate ? minDate : iso > maxIso ? maxIso : iso);
    }
  };

  const onChangeTime = (e: DateTimePickerEvent, picked?: Date) => {
    if (Platform.OS !== "ios") setPicker(null);
    if (e.type !== "dismissed" && picked) {
      setTime(`${pad2(picked.getHours())}:${pad2(picked.getMinutes())}`);
    }
  };

  if (lat == null || lng == null) return null;

  return (
    <View style={styles.card}>
      <View style={styles.header}>
        <Ionicons name="calendar-outline" size={15} color="#15803d" />
        <Text style={styles.headerText}>{tx("Plan ahead", "Planifica")}</Text>
      </View>

      <View style={styles.body}>
        <Text style={styles.intro}>
          {tx(
            `Pick a day and start time and we'll forecast the weather across the whole ${formatDuration(durationMin)} trip.`,
            `Elige día y hora de salida y te damos el tiempo durante las ${formatDuration(durationMin)} de ruta.`,
          )}
        </Text>

        <View style={styles.inputRow}>
          <Pressable
            style={styles.field}
            onPress={() => setPicker((p) => (p === "date" ? null : "date"))}
            accessibilityRole="button"
            accessibilityLabel={tx("Choose trip date", "Elegir día")}
          >
            <Text style={styles.fieldLabel}>{tx("Date", "Día")}</Text>
            <Text style={styles.fieldValue}>{dayLabel(date)}</Text>
          </Pressable>
          <Pressable
            style={styles.field}
            onPress={() => setPicker((p) => (p === "time" ? null : "time"))}
            accessibilityRole="button"
            accessibilityLabel={tx("Choose start time", "Elegir hora de salida")}
          >
            <Text style={styles.fieldLabel}>{tx("Start", "Salida")}</Text>
            <Text style={styles.fieldValue}>{time}</Text>
          </Pressable>
        </View>

        {picker === "date" && (
          <View>
            <DateTimePicker
              value={toDate(date, "00:00")}
              mode="date"
              display="default"
              minimumDate={toDate(minDate, "00:00")}
              maximumDate={toDate(maxIso, "00:00")}
              onChange={onChangeDate}
            />
            {Platform.OS === "ios" && (
              <Pressable accessibilityRole="button" style={styles.pickerDone} onPress={() => setPicker(null)}>
                <Text style={styles.pickerDoneText}>{tx("Done", "Listo")}</Text>
              </Pressable>
            )}
          </View>
        )}
        {picker === "time" && (
          <View>
            <DateTimePicker
              value={toDate(date, time)}
              mode="time"
              display="default"
              onChange={onChangeTime}
            />
            {Platform.OS === "ios" && (
              <Pressable accessibilityRole="button" style={styles.pickerDone} onPress={() => setPicker(null)}>
                <Text style={styles.pickerDoneText}>{tx("Done", "Listo")}</Text>
              </Pressable>
            )}
          </View>
        )}

        {plan && route ? (
          <DayPlanSection
            plan={plan}
            route={route}
            outAndBack={route.linear && outAndBack}
            setOutAndBack={setOutAndBack}
            startPt={{ lat: lat!, lng: lng! }}
            endPt={
              route.linear && outAndBack
                ? { lat: lat!, lng: lng! }
                : { lat: route.track[route.track.length - 1].latitude, lng: route.track[route.track.length - 1].longitude }
            }
          />
        ) : (
          <Text style={styles.finish}>
            {tx("Estimated finish around ", "Llegada estimada hacia las ")}<Text style={styles.finishBold}>{endLabel}</Text>.
          </Text>
        )}

        {offline && (
          <View style={styles.offline}>
            <Ionicons name="cloud-offline-outline" size={14} color="#6b7280" />
            <Text style={styles.offlineText}>{tx("Showing a saved forecast (offline).", "Previsión guardada (sin conexión).")}</Text>
          </View>
        )}

        {loading && !summary && (
          <ActivityIndicator style={{ paddingVertical: 18 }} color="#15803d" />
        )}

        {error && !summary && <Text style={styles.errorText}>{error}</Text>}

        {summary && (
          <>
            {/* Average across the trip window */}
            <View style={styles.summary}>
              <Text style={styles.summaryEmoji}>{weatherEmoji(summary.dominantCode)}</Text>
              <View style={styles.summaryBody}>
                <Text style={styles.summaryTemp}>
                  {Math.round(summary.tempAvg)}°C
                  <Text style={styles.summaryTempSub}>
                    {"  "}{tx("avg · feels", "de media · sensación")} {Math.round(summary.apparentAvg)}°C
                  </Text>
                </Text>
                <Text style={styles.summaryDesc}>
                  {weatherDescription(summary.dominantCode)} ·{" "}
                  {Math.round(summary.tempMin)}–{Math.round(summary.tempMax)}°C
                </Text>
                <Text style={styles.summaryMeta}>
                  {tx("Wind to", "Viento hasta")} {summary.windMax} km/h · {summary.precipProbMax}% {tx("rain", "lluvia")}
                  {summary.precipTotal > 0 ? ` · ~${summary.precipTotal}mm` : ""}
                </Text>
              </View>
            </View>

            {/* Best-time suggestion */}
            {best && (
              <View style={styles.best}>
                <Ionicons name="sparkles-outline" size={16} color="#15803d" />
                <Text style={styles.bestText}>
                  <Text style={styles.bestBold}>
                    {tx("Best start", "Mejor hora de salida")}: {best.time}
                  </Text>
                  {tx(
                    ` — feels like ${Math.round(best.summary.apparentAvg)}°C, ${best.summary.precipProbMax}% rain over the trip.`,
                    `: sensación de ${Math.round(best.summary.apparentAvg)} °C, ${best.summary.precipProbMax} % de lluvia durante la ruta.`,
                  )}
                </Text>
              </View>
            )}

            {/* Recommendations */}
            {recommendations.length > 0 && (
              <View style={styles.recs}>
                {recommendations.map((rec, i) => (
                  <View key={i} style={styles.recRow}>
                    <View
                      style={[styles.recDot, { backgroundColor: LEVEL_COLORS[rec.level] }]}
                    />
                    <Text style={styles.recText}>{rec.text}</Text>
                  </View>
                ))}
              </View>
            )}

            {forecast && dogs.length > 0 && !multiDay ? (
              <DogDayCard
                dogs={dogs}
                forecast={forecast}
                date={date}
                window={window}
                durationMin={durationMin}
                shade={shade}
                hotSurfaces={hotSurfaces}
                waterOnRoute={!!trail && (trail.pois.some((x) => x.kind === "water" && x.offM <= 120) || trail.stretches.some((x) => x.kind === "river"))}
              />
            ) : null}

            {/* Multi-day trips: a compact day-by-day breakdown of the window. */}
            {multiDay && (
              <View style={styles.stripWrap}>
                <Text style={styles.stripLabel}>{tx("Day by day across the trip:", "Día a día:")}</Text>
                <ScrollView horizontal showsHorizontalScrollIndicator={false}>
                  <View style={styles.strip}>
                    {windowDays.map((wd) => (
                      <View key={wd.date} style={styles.dayCell}>
                        <Text style={styles.cellTime}>{dayLabel(wd.date)}</Text>
                        <Text style={styles.cellEmoji}>
                          {weatherEmoji(wd.summary.dominantCode)}
                        </Text>
                        <Text style={styles.cellTemp}>
                          {Math.round(wd.summary.tempMin)}–{Math.round(wd.summary.tempMax)}°
                        </Text>
                        <Text style={styles.cellRain}>{wd.summary.precipProbMax}% {tx("rain", "lluvia")}</Text>
                      </View>
                    ))}
                  </View>
                </ScrollView>
              </View>
            )}

            {/* Single-day trips: hour-by-hour, surfaced automatically when
                conditions vary a lot. */}
            {!multiDay && window.length > 1 && (
              <View style={styles.stripWrap}>
                {summary.highVariation ? (
                  <Text style={[styles.stripLabel, styles.stripLabelWarn]}>
                    {tx(
                      "Conditions change through the trip — here's the hour-by-hour:",
                      "El tiempo cambia durante la ruta. Hora a hora:",
                    )}
                  </Text>
                ) : (
                  <Pressable accessibilityRole="button" onPress={() => setShowHourly((v) => !v)}>
                    <Text style={styles.toggle}>
                      {showHourly ? tx("Hide hour-by-hour", "Ocultar hora a hora") : tx("Show hour-by-hour", "Ver hora a hora")}
                    </Text>
                  </Pressable>
                )}
                {(summary.highVariation || showHourly) && (
                  <ScrollView horizontal showsHorizontalScrollIndicator={false}>
                    <View style={styles.strip}>
                      {window.map((h) => (
                        <View key={h.time} style={styles.hourCell}>
                          <Text style={styles.cellTime}>{localTimeLabel(h.time)}</Text>
                          <Text style={styles.cellEmoji}>{weatherEmoji(h.weathercode)}</Text>
                          <Text style={styles.cellTemp}>{Math.round(h.temperature)}°</Text>
                          <Text style={styles.cellRain}>
                            {Math.round(h.precipitationProbability)}%
                          </Text>
                        </View>
                      ))}
                    </View>
                  </ScrollView>
                )}
              </View>
            )}
          </>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    marginTop: 18,
    borderWidth: 1,
    borderColor: "#e5e7eb",
    borderRadius: 12,
    overflow: "hidden",
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: "#f0fdf4",
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  headerText: {
    color: "#15803d",
    fontSize: 11,
    fontWeight: "800",
    letterSpacing: 0.5,
    textTransform: "uppercase",
  },
  body: { padding: 14, gap: 10 },
  intro: { color: "#6b7280", fontSize: 13, lineHeight: 18 },
  inputRow: { flexDirection: "row", gap: 10 },
  field: {
    flex: 1,
    borderWidth: 1,
    borderColor: "#e5e7eb",
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  fieldLabel: { fontSize: 11, color: "#6b7280", fontWeight: "600" },
  fieldValue: { fontSize: 16, fontWeight: "700", color: "#111827", marginTop: 2 },
  pickerDone: { alignSelf: "flex-end", paddingVertical: 6, paddingHorizontal: 4 },
  pickerDoneText: { color: "#15803d", fontWeight: "700" },
  finish: { color: "#6b7280", fontSize: 13 },
  finishBold: { fontWeight: "700", color: "#111827" },
  offline: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: "#f3f4f6",
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  offlineText: { color: "#6b7280", fontSize: 12 },
  errorText: { color: "#6b7280", fontSize: 13, paddingVertical: 4 },
  summary: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    backgroundColor: "#f9fafb",
    borderRadius: 10,
    padding: 12,
  },
  summaryEmoji: { fontSize: 34 },
  summaryBody: { flex: 1 },
  summaryTemp: { fontSize: 22, fontWeight: "800", color: "#111827" },
  summaryTempSub: { fontSize: 13, fontWeight: "400", color: "#6b7280" },
  summaryDesc: { fontSize: 13, color: "#6b7280", marginTop: 2 },
  summaryMeta: { fontSize: 12, color: "#6b7280", marginTop: 2 },
  best: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 8,
    borderWidth: 1,
    borderColor: "#bbf7d0",
    backgroundColor: "#f0fdf4",
    borderRadius: 10,
    padding: 10,
  },
  bestText: { flex: 1, fontSize: 13, color: "#374151", lineHeight: 18 },
  bestBold: { fontWeight: "700", color: "#111827" },
  recs: { gap: 8 },
  recRow: { flexDirection: "row", alignItems: "flex-start", gap: 8 },
  recDot: { width: 8, height: 8, borderRadius: 4, marginTop: 6 },
  recText: { flex: 1, fontSize: 13, color: "#374151", lineHeight: 18 },
  stripWrap: { gap: 6 },
  stripLabel: { fontSize: 12, fontWeight: "600", color: "#6b7280" },
  stripLabelWarn: { color: "#d97706" },
  toggle: { fontSize: 12, fontWeight: "600", color: "#15803d" },
  strip: { flexDirection: "row", gap: 8, paddingVertical: 2 },
  dayCell: {
    minWidth: 80,
    alignItems: "center",
    borderWidth: 1,
    borderColor: "#e5e7eb",
    borderRadius: 10,
    paddingHorizontal: 8,
    paddingVertical: 6,
  },
  hourCell: {
    minWidth: 56,
    alignItems: "center",
    borderWidth: 1,
    borderColor: "#e5e7eb",
    borderRadius: 10,
    paddingHorizontal: 8,
    paddingVertical: 6,
  },
  cellTime: { fontSize: 11, color: "#6b7280" },
  cellEmoji: { fontSize: 18, lineHeight: 22 },
  cellTemp: { fontSize: 14, fontWeight: "700", color: "#111827" },
  cellRain: { fontSize: 10, color: "#0284c7" },
});
