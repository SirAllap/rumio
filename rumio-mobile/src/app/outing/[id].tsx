import { displayTitle } from "@/lib/routeText";
import { Ionicons } from "@expo/vector-icons";
import { Image } from "expo-image";
import { Stack, useLocalSearchParams, useRouter } from "expo-router";
import { useEffect, useMemo, useState } from "react";
import { Alert, Pressable, ScrollView, Share, StyleSheet, Switch, Text, TextInput, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { DayPlanSection, useTrailInfo } from "@/components/DayPlanCard";
import { PlanSheet } from "@/components/outing/PlanSheet";
import { whenText } from "@/components/outing/NextOuting";
import { DogDayCard } from "@/components/DogDayCard";
import { GetThere } from "@/components/GetThere";
import { HourStrip } from "@/components/HourStrip";
import { InfoRow } from "@/components/InfoRow";
import { Button, EmptyState } from "@/components/ui";
import { getRoute, peek } from "@/lib/api";
import { WEB_URL } from "@/lib/config";
import { buildDayPlan, clock } from "@/lib/dayPlan";
import { openDirections } from "@/lib/directions";
import { readForecast, writeForecast } from "@/lib/forecastCache";
import { formatDistance, formatDuration, formatElevation, routeMinutes } from "@/lib/format";
import { tx, useLang } from "@/lib/i18n";
import { sunsetUtc } from "@/lib/navigation";
import { getOfflineRoute } from "@/lib/offline";
import { betterDay } from "@/lib/outingWatch";
import { daysUntil, type Outing, removeOuting, startOf, updateOuting, useOutings } from "@/lib/outings";
import { PACK_GROUPS, packingList } from "@/lib/packing";
import { dayPhrase, hasWater, weatherLine } from "@/lib/pickForDay";
import { haversineM } from "@/lib/afterRoute";
import { remindAtOnce } from "@/lib/outingAlerts";
import { useNow } from "@/lib/useNow";
import { downloadRoute, useDownload } from "@/lib/routeDownload";
import { leaveAt, leaveRough, PLACES_ENABLED } from "@/lib/places";
import { alertTimes, cancelPlanAlerts, schedulePlanAlerts } from "@/lib/planAlerts";
import { toPlanRoute, trackOf } from "@/lib/planRoute";
import { getPrefs } from "@/lib/prefs";
import { bestDogStart, hourlyDogHeat, worstLevel } from "@/lib/petCare";
import { colors, getBrandText, radius, spacing } from "@/lib/theme";
import type { RouteDetail } from "@/lib/types";
import { driveFor } from "@/lib/useDriveTimes";
import { useDays, usePos } from "@/lib/useRoutePool";
import { betterStart, buildRecommendations, getTripForecast, sliceWindow, summarizeWindow, type TripForecast, weatherDescription, weatherIcon } from "@/lib/weather";

/** A planned day out: when to leave, the weather, the day step by step and the backpack. */
export default function OutingScreen() {
  useLang();
  const { id } = useLocalSearchParams<{ id: string }>();
  const outing = useOutings().find((o) => o.id === id);
  if (!outing) {
    return (
      <View style={{ flex: 1, backgroundColor: colors.bg }}>
        <EmptyState icon="calendar-outline" title={tx("This outing is no longer planned.", "Esta salida ya no está planeada.")} />
      </View>
    );
  }
  return <OutingView outing={outing} />;
}

function OutingView({ outing }: { outing: Outing }) {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const now = useNow();
  const [editing, setEditing] = useState(false);
  const r = outing.route;
  const rid = r.id;
  const [detail, setDetail] = useState<RouteDetail | null>(() => peek(() => getRoute(rid)) ?? null);
  const onPhone = useDownload(rid);
  const prefs = getPrefs();
  const { pos } = usePos();

  useEffect(() => {
    let alive = true;
    getRoute(rid)
      .then((d) => alive && setDetail(d))
      .catch(async () => {
        const off = await getOfflineRoute(rid);
        if (alive && off) setDetail((cur) => cur ?? off.route);
      });
    return () => {
      alive = false;
    };
  }, [rid]);

  const c = r.start_point?.coordinates;
  const startPt = useMemo(() => (c ? { lat: c[1], lng: c[0] } : null), [c]);
  const coords = useMemo(() => trackOf(detail), [detail]);
  const planRoute = useMemo(() => toPlanRoute(detail, coords), [detail, coords]);
  const trail = useTrailInfo(planRoute);
  const startAt = useMemo(() => startOf(outing), [outing]);

  const plan = useMemo(
    () =>
      planRoute && startPt && planRoute.profile.length > 1
        ? buildDayPlan({
            start: startAt,
            profile: planRoute.profile,
            oneWayMin: planRoute.oneWayMin,
            outAndBack: planRoute.linear && outing.outAndBack,
            pois: trail?.pois ?? [],
            lat: startPt.lat,
            lng: startPt.lng,
            pace: prefs.pace,
          })
        : null,
    [planRoute, startPt, startAt, outing.outAndBack, trail, prefs.pace],
  );
  const totalMin = plan ? plan.walkMin + plan.stopMin : routeMinutes(r) * (outing.outAndBack ? 2 : 1);
  const end = plan?.end ?? new Date(startAt.getTime() + totalMin * 60_000);

  // When to leave: a rough one at once, Google's for that hour when it answers.
  const rough = pos ? driveFor(pos, r)?.min : undefined;
  const [exact, setExact] = useState<{ key: string; leave: Date; min: number } | null>(null);
  const leaveKey = pos && startPt ? `${startAt.getTime()}|${pos.latitude.toFixed(2)},${pos.longitude.toFixed(2)}` : null;
  useEffect(() => {
    if (!PLACES_ENABLED || !pos || !startPt || !leaveKey) return;
    let alive = true;
    leaveAt({ lat: pos.latitude, lng: pos.longitude }, startPt, startAt)
      .then((x) => alive && setExact({ key: leaveKey, leave: x.leave, min: x.drive.min }))
      .catch(() => undefined);
    return () => {
      alive = false;
    };
    // leaveKey covers pos and the start.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [leaveKey]);
  const drive = exact && exact.key === leaveKey ? exact : rough != null ? { leave: leaveRough(startAt, rough), min: rough } : null;

  // Weather, hour by hour over the walk; the day's as a fallback.
  const [fc, setFc] = useState<{ date: string; f: TripForecast } | null>(null);
  useEffect(() => {
    if (!startPt) return;
    let alive = true;
    void (async () => {
      const saved = await readForecast(startPt.lat, startPt.lng, outing.date);
      if (alive && saved) setFc({ date: outing.date, f: saved });
      const fresh = await getTripForecast(startPt.lat, startPt.lng, outing.date, 12 * 60);
      if (fresh) {
        writeForecast(startPt.lat, startPt.lng, outing.date, fresh);
        if (alive) setFc({ date: outing.date, f: fresh });
      }
    })();
    return () => {
      alive = false;
    };
  }, [startPt, outing.date]);
  const forecast = fc?.date === outing.date ? fc.f : null;
  const startIso = `${outing.date}T${outing.time}`;
  const hours = forecast ? sliceWindow(forecast, startIso, totalMin) : [];
  const summary = summarizeWindow(hours);
  // The dogs: shade from woods on the way, and where the ground gets hot.
  const shade = trail?.terrain?.wood ? 0.5 : 0;
  const dogHeat = prefs.dogsInfo.length ? hourlyDogHeat(hours, prefs.dogsInfo, shade) : undefined;
  const km = (m: number) => (m / 1000).toFixed(1).replace(".", tx(".", ","));
  const hotSurfaces = (trail?.stretches ?? [])
    .filter((x) => x.kind === "paved" || x.kind === "metal")
    .slice(0, 4)
    .map((x) => `${x.kind === "paved" ? tx("tarmac", "asfalto") : tx("metal", "metal")} km ${km(x.fromM)}–${km(x.toM)}`)
    .join(", ");
  const days = useDays(c ? { latitude: c[1], longitude: c[0] } : null);
  const day = days?.find((d) => d.date === outing.date);
  // Bad day ahead and a clearly better one this week: offer it.
  const top = day ? betterDay(days, day, now) : null;
  const better = top ? { date: top.date, w: weatherLine(top), name: dayPhrase(top.date, now) } : null;
  const advice = summary
    ? buildRecommendations({
        summary,
        day: forecast?.days.find((d) => d.date === outing.date),
        date: outing.date,
        lat: startPt?.lat ?? 37,
        startIso,
        durationMin: totalMin,
        best: null,
        // Their heat has its own lines below.
        dogs: 0,
      }).filter((x) => x.level === "warn" || x.level === "danger")
    : [];

  // A gentler hour that same day, unless the dogs' advice already gives one.
  const dogsSayWhen = !!dogHeat && !!forecast && worstLevel(dogHeat) !== "ok" && !!bestDogStart(forecast.hours, prefs.dogsInfo, outing.date, totalMin, shade);
  const earliest = new Date(now.getTime() + ((drive?.min ?? 0) + 20) * 60_000);
  const hour = forecast && !dogsSayWhen ? betterStart(forecast, outing.date, outing.time, totalMin) : null;
  const betterHour = hour && startOf({ date: outing.date, time: hour }) > earliest ? hour : null;
  const alerts = plan ? alertTimes(plan, now) : {};
  const alertsText = alerts.eve
    ? tx("The evening before at 20:00, and when you finish", "La víspera a las 20:00 y al terminar")
    : alerts.end
      ? tx(`When you finish, around ${clock(alerts.end)}`, `Al terminar, hacia las ${clock(alerts.end)}`)
      : undefined;
  const lastPt = coords[coords.length - 1];
  const endPt = outing.outAndBack || !lastPt ? startPt : { lat: lastPt.latitude, lng: lastPt.longitude };

  // The reminders follow the plan: changing the day or the time sets them again.
  const [alertsOff, setAlertsOff] = useState(false);
  const weather = day ? weatherLine(day).text : undefined;
  const remindKey = plan ? `${plan.start.getTime()}|${plan.end.getTime()}|${drive?.leave.getTime() ?? 0}|${weather ?? ""}` : null;
  useEffect(() => {
    if (!outing.remind || !plan || !endPt || !remindKey || outing.remindedFor === remindKey) return;
    if (plan.end.getTime() < Date.now()) return;
    // Wait a little: the drive time and the stops arrive one after the other.
    const t = setTimeout(() => {
      schedulePlanAlerts({ routeId: rid, routeName: r.title, plan, end: endPt, leave: drive?.leave, outingId: outing.id, weather })
        .then((ok) => {
          setAlertsOff(ok === null);
          if (ok) updateOuting(outing.id, { remindedFor: remindKey });
        })
        .catch(() => undefined);
    }, 2500);
    return () => clearTimeout(t);
    // remindKey covers the plan and the time to leave.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [outing.remind, outing.remindedFor, remindKey]);

  const sunset = startPt ? sunsetUtc(startPt.lat, startPt.lng, startAt) : null;
  const items = packingList({
    walkMin: totalMin,
    people: prefs.people,
    dogs: prefs.dogsInfo,
    tMax: summary?.tempMax ?? day?.tMax,
    tMin: summary?.tempMin ?? day?.tMin,
    rainProb: summary?.precipProbMax ?? day?.rainProb,
    lateLight: !!sunset && sunset.getTime() - end.getTime() < 60 * 60_000,
    lunchOnTrail: plan?.stops.some((s) => s.kind === "lunch"),
    wet: hasWater(r),
    month: startAt.getMonth() + 1,
  });
  const total = items.length + outing.extra.length;
  const packed = items.filter((i) => outing.packed.includes(i.key)).length + outing.extra.filter((x) => outing.packed.includes(`x:${x}`)).length;
  const tick = (key: string) =>
    updateOuting(outing.id, { packed: outing.packed.includes(key) ? outing.packed.filter((k) => k !== key) : [...outing.packed, key] });
  const [showPacked, setShowPacked] = useState(false);
  const [showBase, setShowBase] = useState(false);
  const extras = outing.extra.filter((x) => showPacked || !outing.packed.includes(`x:${x}`));
  const [extra, setExtra] = useState("");
  const addExtra = () => {
    const v = extra.trim();
    if (v && !outing.extra.includes(v)) updateOuting(outing.id, { extra: [...outing.extra, v] });
    setExtra("");
  };

  const until = daysUntil(outing.date, now);
  // Still at home that morning: what you need first is the way there.
  const far = !!pos && !!startPt && haversineM({ lat: pos.latitude, lng: pos.longitude }, startPt) > 1500;

  function share() {
    const lines = [
      `${r.title}`,
      whenText(outing, now),
      drive ? tx(`Leave at ${clock(drive.leave)}, back at the car around ${clock(end)}`, `Salimos a las ${clock(drive.leave)} y terminamos hacia las ${clock(end)}`) : tx(`Finish around ${clock(end)}`, `Terminamos hacia las ${clock(end)}`),
      `${formatDistance(r.distance_km * (outing.outAndBack ? 2 : 1))} · +${formatElevation(r.elevation_gain_m)}`,
      summary ? `${weatherDescription(summary.dominantCode)}, ${Math.round(summary.tempMin)}–${Math.round(summary.tempMax)}°` : null,
      startPt ? `${tx("Start", "Inicio")}: https://maps.google.com/?q=${startPt.lat.toFixed(5)},${startPt.lng.toFixed(5)}` : null,
      `${WEB_URL}/routes/${rid}`,
    ].filter(Boolean);
    void Share.share({ message: lines.join("\n") }).catch(() => undefined);
  }

  /** Another day or time: the reminders move with it straight away. */
  function change(ch: Partial<Pick<Outing, "date" | "time" | "outAndBack" | "remind">>) {
    updateOuting(outing.id, { ...ch, remindedFor: undefined });
    void remindAtOnce({ ...outing, ...ch });
  }

  function cancel() {
    Alert.alert(tx("Cancel this outing?", "¿Cancelar la salida?"), r.title, [
      { text: tx("Keep it", "Dejarla"), style: "cancel" },
      {
        text: tx("Cancel outing", "Cancelar salida"),
        style: "destructive",
        onPress: () => {
          void cancelPlanAlerts(rid);
          router.back();
          removeOuting(outing.id);
        },
      },
    ]);
  }

  return (
    <View style={styles.screen}>
      <Stack.Screen
        options={{
          title: until === 0 ? tx("Today's outing", "La salida de hoy") : tx("Your outing", "Vuestra salida"),
          // On the day the big button starts the route, so sharing moves up here.
          headerRight: until > 0 ? undefined : () => (
            <Pressable onPress={share} hitSlop={10} style={{ marginRight: 12 }} accessibilityRole="button" accessibilityLabel={tx("Share the plan", "Compartir el plan")}>
              <Ionicons name="share-social-outline" size={23} color={getBrandText()} />
            </Pressable>
          ),
        }}
      />
      <ScrollView contentContainerStyle={{ paddingBottom: 110 + insets.bottom }} keyboardShouldPersistTaps="handled">
        <Pressable style={styles.hero} onPress={() => router.push(`/route/${rid}`)} accessibilityRole="button" accessibilityLabel={tx(`Open ${r.title}`, `Abrir ${r.title}`)}>
          {r.thumbnail ? <Image source={{ uri: r.thumbnail }} style={styles.img} contentFit="cover" /> : null}
          <View style={{ flex: 1, gap: 4 }}>
            <Text style={styles.title} numberOfLines={3}>
              {displayTitle(r.title)}
            </Text>
            <Text style={styles.sub}>
              {formatDistance(r.distance_km * (outing.outAndBack ? 2 : 1))} · +{formatElevation(r.elevation_gain_m)}
            </Text>
          </View>
          <Ionicons name="chevron-forward" size={20} color={colors.textMuted} />
        </Pressable>

        <View style={styles.when}>
          <View style={styles.whenHead}>
            <View style={{ flex: 1 }}>
              <Text style={styles.whenText}>{whenText(outing, now)}</Text>
              {until > 1 ? <Text style={styles.whenSub}>{tx(`${until} days to go`, `Faltan ${until} días`)}</Text> : null}
            </View>
            <Pressable onPress={() => setEditing(true)} style={({ pressed }) => [styles.change, pressed && { opacity: 0.7 }]} accessibilityRole="button">
              <Text style={styles.changeText}>{tx("Change", "Cambiar")}</Text>
            </Pressable>
          </View>
          <View style={styles.times}>
            {drive ? <Time label={tx("Drive off", "Salir en coche")} value={clock(drive.leave)} sub={formatDuration(drive.min)} /> : null}
            <Time label={tx("Walk", "Andar")} value={clock(startAt)} sub={tx(`${formatDuration(totalMin)} in all`, `${formatDuration(totalMin)} en total`)} />
            <Time label={tx("Finish", "Terminar")} value={clock(end)} sub={sunset ? tx(`sunset ${clock(sunset)}`, `anochece ${clock(sunset)}`) : ""} />
          </View>
        </View>

        <View style={styles.section}>
          <Text style={styles.h2}>{tx("Weather on the way", "El tiempo en la ruta")}</Text>
          {summary ? (
            <View style={styles.weather}>
              <Ionicons name={weatherIcon(summary.dominantCode) as keyof typeof Ionicons.glyphMap} size={36} color={getBrandText()} />
              <View style={{ flex: 1 }}>
                <Text style={styles.wMain}>
                  {Math.round(summary.tempMin)}–{Math.round(summary.tempMax)}° · {weatherDescription(summary.dominantCode)}
                </Text>
                <Text style={styles.sub}>
                  {tx(`Rain ${summary.precipProbMax}% · wind to ${summary.windMax} km/h`, `Lluvia ${summary.precipProbMax} % · viento hasta ${summary.windMax} km/h`)}
                </Text>
              </View>
            </View>
          ) : (
            <Text style={styles.sub}>{tx("The forecast isn't available right now. We'll try again when you open this.", "Ahora no hay previsión. Se volverá a mirar cuando abras esta pantalla.")}</Text>
          )}
          <HourStrip hours={hours} heat={dogHeat} />
          {betterHour && !better ? (
            <Pressable onPress={() => change({ time: betterHour })} style={({ pressed }) => [styles.better, pressed && { opacity: 0.7 }]} accessibilityRole="button">
              <Ionicons name="time-outline" size={22} color={getBrandText()} />
              <Text style={styles.betterText}>{tx(`Nicer weather starting at ${betterHour.replace(/^0/, "")}`, `Mejor tiempo saliendo a andar a las ${betterHour.replace(/^0/, "")}`)}</Text>
              <Text style={styles.foldText}>{tx("Change", "Cambiar")}</Text>
            </Pressable>
          ) : null}
          {better ? (
            <Pressable onPress={() => change({ date: better.date })} style={({ pressed }) => [styles.better, pressed && { opacity: 0.7 }]} accessibilityRole="button">
              <Ionicons name={better.w.icon as keyof typeof Ionicons.glyphMap} size={22} color={getBrandText()} />
              <Text style={styles.betterText}>{tx(`Better ${better.name}: ${better.w.text.toLowerCase()}`, `Mejor ${better.name}: ${better.w.text.toLowerCase()}`)}</Text>
              <Text style={styles.foldText}>{tx("Move it", "Pasarla")}</Text>
            </Pressable>
          ) : null}
          {advice.map((a) => (
            <View key={a.text} style={styles.advice}>
              <Ionicons name="alert-circle-outline" size={19} color={colors.diffHard} />
              <Text style={styles.adviceText}>{a.text}</Text>
            </View>
          ))}
          {forecast && summary ? (
            <DogDayCard
              dogs={prefs.dogsInfo}
              forecast={forecast}
              date={outing.date}
              window={hours}
              durationMin={totalMin}
              shade={shade}
              hotSurfaces={hotSurfaces || undefined}
              onStart={(time) => change({ time })}
            />
          ) : null}
        </View>

        {plan && (plan.stops.length || plan.notes.length || PLACES_ENABLED) ? (
          <View style={styles.section}>
            <Text style={styles.h2}>{tx("Stops and food", "Paradas y comida")}</Text>
            <DayPlanSection plan={plan} />
            {PLACES_ENABLED && endPt ? (
              <InfoRow
                icon="restaurant-outline"
                title={tx("Where to eat afterwards", "Dónde comer al terminar")}
                sub={tx(`What's open at ${clock(end)}`, `Qué hay abierto a las ${clock(end)}`)}
                go="chevron-forward"
                onPress={() => router.push({ pathname: "/after-route", params: { lat: String(endPt.lat), lng: String(endPt.lng), at: String(end.getTime()), name: r.title } })}
              />
            ) : null}
          </View>
        ) : null}

        <View style={styles.section}>
          {startPt ? <GetThere route={detail} start={startPt} driveMin={drive?.min} /> : null}
        </View>

        <View style={styles.section}>
          <View>
            <Text style={[styles.h2, { marginBottom: 4 }]}>{tx("On your phone", "En el móvil")}</Text>
            <InfoRow
              icon={onPhone === "yes" ? "cloud-done-outline" : "cloud-download-outline"}
              title={onPhone === "yes" ? tx("Ready without signal", "Lista para ir sin cobertura") : onPhone !== "no" ? tx(`Downloading the map, ${onPhone}%`, `Descargando el mapa, ${onPhone} %`) : tx("Download for no signal", "Descargar para ir sin cobertura")}
              onPress={onPhone === "no" ? () => void downloadRoute(rid) : undefined}
            />
            <Pressable style={styles.switchRow} onPress={() => change({ remind: !outing.remind })} accessibilityRole="switch" accessibilityState={{ checked: outing.remind }}>
              <Ionicons name={outing.remind ? "notifications-outline" : "notifications-off-outline"} size={22} color={getBrandText()} />
              <View style={{ flex: 1 }}>
                <Text style={styles.rowTitle}>{tx("Reminders", "Avisos")}</Text>
                {outing.remind && alertsOff ? (
                  <Text style={[styles.why, { color: colors.diffHard }]}>{tx("Notifications are off for Rumio in Android settings.", "Rumio no tiene permiso de notificaciones en los ajustes de Android.")}</Text>
                ) : outing.remind && alertsText ? (
                  <Text style={styles.why}>{alertsText}</Text>
                ) : null}
              </View>
              <View pointerEvents="none">
                <Switch value={outing.remind} trackColor={{ true: "#bf4e2a", false: "#d9cfc2" }} thumbColor="#ffffff" />
              </View>
            </Pressable>
          </View>
        </View>

        <View style={styles.section}>
          <View style={styles.packHead}>
            <Text style={styles.h2}>{tx("Backpack", "Mochila")}</Text>
            <Text style={styles.count}>
              {packed === total ? tx("All packed", "Todo listo") : tx(`${packed} of ${total}`, `${packed} de ${total}`)}
            </Text>
          </View>
          <View style={styles.track}>
            <View style={[styles.fill, { width: `${total ? Math.round((packed / total) * 100) : 0}%` }]} />
          </View>
          {PACK_GROUPS.map((g) => {
            const list = items.filter((i) => i.group === g.key && (showPacked || !outing.packed.includes(i.key)));
            if (!list.length) return null;
            if (g.key === "base" && !showBase)
              return (
                <Pressable key={g.key} onPress={() => setShowBase(true)} style={[styles.fold, styles.baseFold]} accessibilityRole="button" accessibilityState={{ expanded: false }}>
                  <Text style={styles.foldText}>{tx(`The usual (${list.length})`, `Lo de siempre (${list.length})`)}</Text>
                  <Ionicons name="chevron-down" size={18} color={getBrandText()} />
                </Pressable>
              );
            return (
              <View key={g.key}>
                <Text style={styles.group}>{g.label()}</Text>
                {list.map((i) => (
                  <Check key={i.key} on={outing.packed.includes(i.key)} label={i.label} why={i.why} onPress={() => tick(i.key)} />
                ))}
              </View>
            );
          })}
          {extras.length ? <Text style={styles.group}>{tx("Yours", "Lo vuestro")}</Text> : null}
          {extras.map((x) => (
            <Check
              key={x}
              on={outing.packed.includes(`x:${x}`)}
              label={x}
              onPress={() => tick(`x:${x}`)}
              onRemove={() => updateOuting(outing.id, { extra: outing.extra.filter((e) => e !== x), packed: outing.packed.filter((k) => k !== `x:${x}`) })}
            />
          ))}
          {packed > 0 ? (
            <Pressable onPress={() => setShowPacked((v) => !v)} style={styles.fold} accessibilityRole="button" accessibilityState={{ expanded: showPacked }}>
              <Text style={styles.foldText}>
                {showPacked ? tx("Hide what's packed", "Ocultar lo guardado") : tx(`Show ${packed} packed`, `Ver lo guardado (${packed})`)}
              </Text>
            </Pressable>
          ) : null}
          <View style={styles.addRow}>
            <TextInput
              style={styles.input}
              value={extra}
              onChangeText={setExtra}
              onSubmitEditing={addExtra}
              placeholder={tx("Add something", "Añadir algo más")}
              placeholderTextColor={colors.textFaint}
              returnKeyType="done"
              maxLength={60}
              accessibilityLabel={tx("Add something to the backpack", "Añadir algo a la mochila")}
            />
            {extra.trim() ? <Button title={tx("Add", "Añadir")} variant="secondary" onPress={addExtra} /> : null}
          </View>
        </View>

        <View style={styles.section}>
          <InfoRow icon="trash-outline" title={tx("Cancel outing", "Cancelar salida")} tone="warn" onPress={cancel} />
        </View>
      </ScrollView>

      <View style={[styles.bar, { paddingBottom: Math.max(insets.bottom, 12) }]}>
        {until <= 0 ? (
          far && startPt ? (
            <View style={{ flexDirection: "row", gap: spacing.md }}>
              <Button title={tx("Start", "Empezar")} variant="secondary" size="lg" onPress={() => router.push(`/route/${rid}/start`)} />
              <Button title={tx("Directions", "Cómo llegar")} icon="navigate" size="lg" style={{ flex: 1 }} onPress={() => void openDirections(startPt.lat, startPt.lng)} />
            </View>
          ) : (
            <Button title={tx("Start route", "Empezar ruta")} icon="navigate" size="lg" fullWidth onPress={() => router.push(`/route/${rid}/start`)} />
          )
        ) : (
          <Button title={tx("Share the plan", "Compartir el plan")} icon="share-social-outline" size="lg" fullWidth onPress={share} />
        )}
      </View>

      {editing ? (
        <PlanSheet
          route={r}
          initial={outing}
          onClose={() => setEditing(false)}
          onSave={(ch) => {
            change(ch);
            setEditing(false);
          }}
        />
      ) : null}
    </View>
  );
}

function Time({ label, value, sub }: { label: string; value: string; sub: string }) {
  return (
    <View style={styles.time}>
      <Text style={styles.timeLabel}>{label}</Text>
      <Text style={styles.timeValue}>{value}</Text>
      <Text style={styles.timeSub}>{sub}</Text>
    </View>
  );
}

function Check({ on, label, why, onPress, onRemove }: { on: boolean; label: string; why?: string; onPress: () => void; onRemove?: () => void }) {
  return (
    <View style={styles.checkRow}>
      <Pressable style={styles.check} onPress={onPress} accessibilityRole="checkbox" accessibilityState={{ checked: on }} accessibilityLabel={why ? `${label}. ${why}` : label}>
        <Ionicons name={on ? "checkmark-circle" : "ellipse-outline"} size={26} color={on ? getBrandText() : colors.textFaint} />
        <View style={{ flex: 1 }}>
          <Text style={[styles.checkText, on && styles.checked]}>{label}</Text>
          {why && !on ? <Text style={styles.why}>{why}</Text> : null}
        </View>
      </Pressable>
      {onRemove ? (
        <Pressable onPress={onRemove} hitSlop={10} style={{ padding: 8 }} accessibilityRole="button" accessibilityLabel={tx(`Remove ${label}`, `Quitar ${label}`)}>
          <Ionicons name="close" size={20} color={colors.textMuted} />
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  hero: { flexDirection: "row", alignItems: "center", gap: spacing.lg, padding: spacing.xl },
  img: { width: 84, height: 84, borderWidth: 1, borderColor: colors.borderStrong, borderRadius: radius.lg, backgroundColor: colors.thumb },
  title: { fontSize: 20, fontWeight: "800", color: colors.text, lineHeight: 26 },
  sub: { fontSize: 15, color: colors.textMuted },
  when: { marginHorizontal: spacing.xl, padding: spacing.xl, borderRadius: radius.xl, backgroundColor: colors.ink, gap: spacing.xl },
  whenHead: { flexDirection: "row", alignItems: "center", gap: spacing.lg },
  whenText: { fontSize: 20, fontWeight: "800", color: colors.onInk },
  whenSub: { fontSize: 14, color: colors.onInk, marginTop: 2 },
  change: { minHeight: 48, paddingHorizontal: 16, borderRadius: radius.pill, borderWidth: 1, borderColor: colors.icon, alignItems: "center", justifyContent: "center" },
  changeText: { fontSize: 14, fontWeight: "700", color: colors.onInk },
  times: { flexDirection: "row" },
  time: { flex: 1, gap: 1 },
  timeLabel: { fontSize: 13, color: colors.onInk },
  timeValue: { fontSize: 25, fontWeight: "800", color: colors.onInk, fontVariant: ["tabular-nums"] },
  timeSub: { fontSize: 13, color: colors.onInk },
  section: { paddingHorizontal: spacing.xl, paddingTop: 28, gap: spacing.md },
  h2: { fontSize: 20, fontWeight: "800", color: colors.text },
  weather: { flexDirection: "row", alignItems: "center", gap: spacing.lg },
  wMain: { fontSize: 17, fontWeight: "700", color: colors.text },
  better: { flexDirection: "row", alignItems: "center", gap: 10, minHeight: 52, paddingHorizontal: spacing.lg, paddingVertical: 8, borderRadius: radius.lg, backgroundColor: colors.primarySurface },
  betterText: { flex: 1, fontSize: 15, lineHeight: 20, fontWeight: "600", color: colors.text },
  advice: { flexDirection: "row", gap: 8 },
  adviceText: { flex: 1, fontSize: 15, lineHeight: 21, color: colors.text },
  packHead: { flexDirection: "row", alignItems: "baseline", justifyContent: "space-between" },
  count: { fontSize: 15, fontWeight: "700", color: colors.textMuted },
  track: { height: 6, borderRadius: 3, backgroundColor: colors.borderStrong, overflow: "hidden" },
  fill: { height: 6, borderRadius: 3, backgroundColor: colors.primary },
  group: { fontSize: 14, fontWeight: "700", color: colors.textMuted, marginTop: spacing.lg },
  checkRow: { flexDirection: "row", alignItems: "center" },
  check: { flex: 1, flexDirection: "row", alignItems: "center", gap: spacing.lg, minHeight: 50, paddingVertical: 4 },
  checkText: { fontSize: 16, color: colors.text },
  checked: { color: colors.textMuted, textDecorationLine: "line-through" },
  why: { fontSize: 14, color: colors.textMuted, marginTop: 1 },
  fold: { minHeight: 48, justifyContent: "center" },
  baseFold: { flexDirection: "row", alignItems: "center", justifyContent: "flex-start", gap: 6, marginTop: spacing.md },
  foldText: { fontSize: 15, fontWeight: "700", color: "#8e3a1f" },
  addRow: { flexDirection: "row", alignItems: "center", gap: spacing.md, marginTop: spacing.md },
  input: { flex: 1, minHeight: 48, paddingHorizontal: 14, borderRadius: radius.md, borderWidth: 1, borderColor: colors.borderStrong, backgroundColor: colors.surface, color: colors.text, fontSize: 16 },
  switchRow: { flexDirection: "row", alignItems: "center", gap: spacing.lg, minHeight: 56 },
  rowTitle: { fontSize: 16, fontWeight: "600", color: colors.text },
  bar: { position: "absolute", left: 0, right: 0, bottom: 0, paddingHorizontal: spacing.xl, paddingTop: 12, backgroundColor: colors.surface, borderTopWidth: 1, borderTopColor: colors.border },
});
