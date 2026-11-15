import { Ionicons } from "@expo/vector-icons";
import { activateKeepAwakeAsync, deactivateKeepAwake } from "expo-keep-awake";
import * as Location from "expo-location";
import * as Notifications from "expo-notifications";
import { Redirect, Stack, useLocalSearchParams, useRouter } from "expo-router";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Alert,
  AppState,
  Linking,
  Platform,
  Pressable,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import MapView, { Marker, Polyline, type Region } from "react-native-maps";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Button, LoadingState } from "@/components/ui";
import { MapUnavailable } from "@/components/MapUnavailable";
import {
  completeRoute,
  getRoute,
  getRoutePhotos,
  getWaypoints,
} from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { formatClock, formatDistance, formatSpeed } from "@/lib/format";
import {
  cumulativeDistances,
  distanceAlong,
  haversine,
  type LatLng,
  nearestOnPath,
  nextAhead,
} from "@/lib/gpx";
import {
  bearingToTarget,
  crossedRemainingKm,
  guidanceTarget,
  hintFor,
  relativeBearing,
} from "@/lib/guidance";
import { notifySuccess, tapLight, warn } from "@/lib/haptics";
import { t, tx, useLang } from "@/lib/i18n";
import { MAPS_ENABLED } from "@/lib/maps";
import { mapThemeProps } from "@/lib/mapStyle";
import {
  blendedSpeed,
  type Dir,
  directionFromMotion,
  directionFromPosition,
  END_SNAP_M,
  climbTotals,
  estimateMinutes,
  movingMinutes,
  type Pace,
  remainingMinutes,
  splitPlan,
  etaSeconds,
  isRoundTrip,
  nearestInWindow,
  nextClimb,
  orient,
  reverseProfile,
  sunsetUtc,
  turnaround,
  usableHeading,
} from "@/lib/navigation";
import { LiveTracker } from "@/lib/liveTracking";
import {
  backgroundUpdatesRunning,
  startBackgroundUpdates,
  stopBackgroundUpdates,
  subscribeToLocations,
} from "@/lib/locationTask";
import { getOfflineRoute } from "@/lib/offline";
import {
  addPending,
  flushPending,
  listPending,
} from "@/lib/pendingPhotos";
import { explainPermission, PhotoPermissionError, takePhoto } from "@/lib/photos";
import { getPrefs } from "@/lib/prefs";
import { usePremium } from "@/lib/premium";
import { colors, radius, shadows, spacing } from "@/lib/theme";
import { speak, stopSpeaking } from "@/lib/voice";

// GPS fixes worse than this accuracy (m) are ignored, as in the recorder.
const GPS_ACCURACY_LIMIT_M = 50;
// Distance to the end (m) that counts as "arrived".
const ARRIVAL_M = 25;
// Seconds without moving before asking "is everything OK?".
const STATIONARY_S = 10 * 60;
// How far ahead (m) a photo/turnaround is announced.
const PHOTO_HINT_M = 300;
const TURN_HINT_M = 500;

type WaypointAlong = { name: string; alongM: number };
type PhotoAlong = { id: number; user: string; alongM: number };

function clockTime(d: Date): string {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${p(d.getHours())}:${p(d.getMinutes())}`;
}

export default function NavigateScreen() {
  const { id, dir: dirParam, rt } = useLocalSearchParams<{ id: string; dir?: string; rt?: string }>();
  const routeId = Number(id);
  const router = useRouter();
  // Keep the screen on while following a trail; the foreground location watcher
  // (and HUD) stop updating once the device locks. Auto-deactivates on unmount.
  // (Screen kept on only when guidance can't run in the background; see bgMode.)
  const insets = useSafeAreaInsets();
  const premium = usePremium();
  const { user } = useAuth();
  useLang();

  const [routeName, setRouteName] = useState("");
  const [coords, setCoords] = useState<LatLng[]>([]);
  const [loading, setLoading] = useState(true);
  const [denied, setDenied] = useState(false);
  const [waypointPins, setWaypointPins] = useState<
    { name: string; latitude: number; longitude: number }[]
  >([]);

  const [here, setHere] = useState<LatLng | null>(null);
  const [started, setStarted] = useState(false);
  const [dir, setDir] = useState<Dir>("fwd");
  const [distToRouteM, setDistToRouteM] = useState<number | null>(null);
  const [offRouteM, setOffRouteM] = useState<number | null>(null);
  const [alongM, setAlongM] = useState(0);
  const [nextWp, setNextWp] = useState<WaypointAlong | null>(null);
  const [nextPhoto, setNextPhoto] = useState<{ user: string; distM: number } | null>(null);
  const [arrived, setArrived] = useState(false);
  const [relBearing, setRelBearing] = useState<number | null>(null);
  const [speedMs, setSpeedMs] = useState<number | null>(null);
  const [etaS, setEtaS] = useState<number | null>(null);
  const [follow, setFollow] = useState(true);
  const [stationary, setStationary] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [pendingCount, setPendingCount] = useState(0);
  const [busy, setBusy] = useState(false);
  const [doneMsg, setDoneMsg] = useState<string | null>(null);
  const [elapsedS, setElapsedS] = useState(0);
  const [paused, setPaused] = useState(false);
  const [gpsWeakM, setGpsWeakM] = useState<number | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [finished, setFinished] = useState(false);
  const [profile, setProfile] = useState<[number, number][]>([]);
  const [plannedMin, setPlannedMin] = useState(0);
  const [track, setTrack] = useState<LatLng[]>([]);
  const [condition, setCondition] = useState<"bad" | "ok" | "great" | null>(null);
  const [note, setNote] = useState("");
  const [deviations, setDeviations] = useState(0);
  const [walkedM, setWalkedM] = useState(0);
  const [movingSecs, setMovingSecs] = useState(0);
  // Navigation preferences (thresholds, alerts) read once per session.
  const prefs = useRef(getPrefs()).current;
  const OFF_ROUTE_M = prefs.offRouteM;
  const START_RADIUS_M = prefs.startRadiusM;
  const pausedRef = useRef(false);
  pausedRef.current = paused;
  const pausedMs = useRef(0);
  const pausedSince = useRef<number | null>(null);
  const trackRef = useRef<LatLng[]>([]);
  const deviationsRef = useRef(0);
  // Out and back on a one-way route: leg 1 = outbound, leg 2 = return.
  const roundTrip = rt === "1";
  const legRef = useRef<1 | 2>(1);
  const [leg, setLeg] = useState<1 | 2>(1);
  const [upLeftM, setUpLeftM] = useState<number | null>(null);
  const profileRef = useRef<[number, number][]>([]);
  const poiAnnounced = useRef(new Set<string>());
  const [bgMode, setBgMode] = useState(false);
  const tracker = useRef<LiveTracker | null>(null);
  const [liveUrl, setLiveUrl] = useState<string | null>(null);
  const pace = prefs.pace as Pace;
  // Keep the screen on only without background mode; with it, the screen can
  // turn off and alerts still arrive (saves a lot of battery).
  useEffect(() => {
    if (bgMode) {
      void deactivateKeepAwake("rumio-nav");
      return;
    }
    void activateKeepAwakeAsync("rumio-nav").catch(() => undefined);
    return () => {
      void deactivateKeepAwake("rumio-nav");
    };
  }, [bgMode]);

  // Spoken alerts are opt-in (off by default; vibration is always on).
  const [voice, setVoice] = useState(() => getPrefs().voice);
  const voiceRef = useRef(getPrefs().voice);
  voiceRef.current = voice;
  const say = useCallback((msg: string) => {
    if (voiceRef.current) speak(msg);
  }, []);
  // With the screen off / app in the background, important alerts also go out
  // as a local notification so they reach a phone in a pocket.
  const notifyAway = useCallback((title: string, body = "") => {
    if (AppState.currentState === "active") return;
    void Notifications.scheduleNotificationAsync({
      content: { title, body, sound: true },
      trigger: null,
    }).catch(() => undefined);
  }, []);

  const mapRef = useRef<MapView | null>(null);
  const sub = useRef<Location.LocationSubscription | null>(null);
  const followRef = useRef(true);
  followRef.current = follow;

  // Both orientations of the track, so "reverse" is a cheap swap.
  const fwdRef = useRef<{ path: LatLng[]; cum: number[] }>({ path: [], cum: [] });
  const revRef = useRef<{ path: LatLng[]; cum: number[] }>({ path: [], cum: [] });
  const wpFwdRef = useRef<WaypointAlong[]>([]);
  const photosFwdRef = useRef<PhotoAlong[]>([]);
  const dirRef = useRef<Dir>("fwd");
  const manualDir = useRef(false);
  const startedRef = useRef(false);
  const alongRef = useRef(0);
  const anchorRef = useRef(0);
  const turnRef = useRef<{ alongM: number; point: LatLng } | null>(null);
  const turnAnnounced = useRef(false);
  const sunsetAnnounced = useRef(false);
  const wasOff = useRef(false);
  const hasArrived = useRef(false);
  const prevRemaining = useRef<number | null>(null);
  const lastFix = useRef<{ p: LatLng; t: number } | null>(null);
  const movedM = useRef(0);
  const movingS = useRef(0);
  const lastMoveAt = useRef(Date.now());
  const startedAt = useRef<number | null>(null);
  const photoAnnounced = useRef(new Set<number>());
  const fittedOnce = useRef(false);

  const active = () => (dirRef.current === "rev" ? revRef.current : fwdRef.current);
  const total = () => {
    const c = fwdRef.current.cum;
    return c[c.length - 1] ?? 0;
  };

  const flash = useCallback((msg: string, ms = 4000) => {
    setNotice(msg);
    setTimeout(() => setNotice((n) => (n === msg ? null : n)), ms);
  }, []);

  // Orientation-dependent data: turnaround and waypoint/photo positions.
  const applyDirection = useCallback((d: Dir) => {
    dirRef.current = d;
    setDir(d);
    const a = d === "rev" ? revRef.current : fwdRef.current;
    turnRef.current = isRoundTrip(a.path, total()) ? turnaround(a.path, a.cum) : null;
    turnAnnounced.current = false;
  }, []);

  // Load the route geometry, waypoints and community photos.
  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        // Network first, then the offline download so a route can be FOLLOWED
        // with no signal — the whole point of offline maps.
        let route;
        let wps;
        try {
          route = await getRoute(id);
          wps = await getWaypoints(id).catch(() => []);
        } catch {
          const cached = await getOfflineRoute(id);
          if (!cached) {
            if (alive) setCoords([]);
            return;
          }
          route = cached.route;
          wps = cached.waypoints;
        }
        if (!alive) return;
        setRouteName(route.title ?? "");
        const path: LatLng[] = route.path.coordinates.map(([lng, lat]) => ({
          latitude: lat,
          longitude: lng,
        }));
        const cum = cumulativeDistances(path);
        fwdRef.current = { path, cum };
        const rp = orient(path, "rev");
        revRef.current = { path: rp, cum: cumulativeDistances(rp) };
        if (dirParam === "rev" || dirParam === "fwd") {
          manualDir.current = true;
          applyDirection(dirParam);
        } else {
          applyDirection("fwd");
        }
        setCoords(path);
        setProfile(route.elevation_profile ?? []);
        profileRef.current = route.elevation_profile ?? [];
        {
          // Planned total (breaks included) with your pace; both legs when
          // going out and back on a one-way route.
          const prof = route.elevation_profile ?? [];
          const c = prof.length > 1 ? climbTotals(prof) : null;
          const oneLeg = c
            ? movingMinutes(route.distance_km, c.upM, c.downM, getPrefs().pace as Pace)
            : estimateMinutes(route.distance_km, route.elevation_gain_m) / 1.2;
          const back =
            rt === "1" && c ? movingMinutes(route.distance_km, c.downM, c.upM, getPrefs().pace as Pace) : 0;
          setPlannedMin(Math.round((oneLeg + back) * 1.2));
        }

        const alongOf = (p: LatLng) =>
          distanceAlong(path, nearestOnPath(p, path), cum);
        const pins = wps
          .filter((w) => w.point?.coordinates?.length === 2)
          .map((w) => ({
            name: w.name,
            latitude: w.point.coordinates[1],
            longitude: w.point.coordinates[0],
          }));
        wpFwdRef.current = pins
          .map((p) => ({ name: p.name, alongM: alongOf(p) }))
          .sort((a, b) => a.alongM - b.alongM);
        setWaypointPins(pins);

        // Photos other hikers pinned on the route (best effort, may be offline).
        getRoutePhotos(id)
          .then((ph) => {
            photosFwdRef.current = ph
              .filter((p) => p.point?.coordinates?.length === 2)
              .map((p) => ({
                id: p.id,
                user: p.user,
                alongM: alongOf({
                  latitude: p.point!.coordinates[1],
                  longitude: p.point!.coordinates[0],
                }),
              }));
          })
          .catch(() => undefined);
        listPending(routeId).then((l) => alive && setPendingCount(l.length));
      } catch {
        if (alive) setCoords([]);
      } finally {
        if (alive) setLoading(false);
      }
    })();
    return () => {
      alive = false;
    };
  }, [id, routeId, applyDirection, dirParam, rt]);

  const startTracking = useCallback(
    (here: LatLng, absAlong: number, nearestDist: number) => {
      startedRef.current = true;
      startedAt.current = Date.now();
      movedM.current = 0;
      movingS.current = 0;
      lastMoveAt.current = Date.now();
      const d = directionFromPosition(absAlong, total());
      if (d && !manualDir.current) applyDirection(d);
      let a = dirRef.current === "rev" ? total() - absAlong : absAlong;
      // On a loop the start and the end are the same place: always begin at 0.
      const cur = dirRef.current === "rev" ? revRef.current : fwdRef.current;
      if (isRoundTrip(cur.path, total()) && a > total() - END_SNAP_M) a = 0;
      alongRef.current = a;
      anchorRef.current = a;
      prevRemaining.current = null;
      setStarted(true);
      setOffRouteM(nearestDist);
      notifySuccess();
      say(t("nav.say.start"));
      flash(t("nav.started"));
      void here;
    },
    [applyDirection, flash, say],
  );

  const onFix = useCallback(
    (loc: Location.LocationObject) => {
      if (loc.coords.accuracy != null && loc.coords.accuracy > GPS_ACCURACY_LIMIT_M) {
        // Tell the user instead of silently ignoring the fix.
        setGpsWeakM(Math.round(loc.coords.accuracy));
        return;
      }
      setGpsWeakM(null);
      const p: LatLng = { latitude: loc.coords.latitude, longitude: loc.coords.longitude };
      setHere(p);
      // Paused or finished: show the position, nothing else.
      // Background batches carry their own timestamps.
      const now = loc.timestamp && loc.timestamp > 1e12 ? loc.timestamp : Date.now();
      // Live sharing gets every fix (best effort).
      tracker.current?.push([
        { latitude: p.latitude, longitude: p.longitude, altitude: loc.coords.altitude ?? null, timestamp: now },
      ]);
      if (pausedRef.current || hasArrived.current) {
        lastFix.current = { p, t: now };
        return;
      }
      // Some phones report no speed/heading: derive them from the last fix.
      const prev = lastFix.current;
      const stepM = prev ? haversine(prev.p, p) : 0;
      const stepS = prev ? (now - prev.t) / 1000 : 0;
      const derivedSpd = prev && stepS > 0 && stepS < 30 ? stepM / stepS : null;
      const spd =
        loc.coords.speed != null && loc.coords.speed >= 0 ? loc.coords.speed : derivedSpd;
      const h =
        usableHeading(loc.coords.heading) ??
        (prev && stepM >= 5 ? bearingToTarget(prev.p, p) : null);
      const moving = (spd ?? 0) > 0.5;

      // Movement bookkeeping for ETA and stillness detection.
      // Only walking after the start counts, and GPS jumps (>500 m or faster
      // than any walker) are ignored.
      const plausible = stepM < 500 && (derivedSpd ?? 0) < 60;
      if (startedRef.current && prev && moving && plausible && stepM > 1 && stepS > 0 && stepS < 30) {
        movedM.current += stepM;
        movingS.current += stepS;
        if (startedRef.current) {
          setWalkedM(movedM.current);
          setMovingSecs(movingS.current);
        }
      }
      lastFix.current = { p, t: now };
      if (moving) {
        lastMoveAt.current = now;
        setStationary(false);
      }
      // Your own track, for the end-of-route comparison.
      if (startedRef.current && prefs.recordWhileFollowing) {
        const last = trackRef.current[trackRef.current.length - 1];
        if (!last || haversine(last, p) >= 8) {
          trackRef.current.push(p);
          if (trackRef.current.length % 5 === 0) setTrack(trackRef.current.slice());
        }
      }
      setSpeedMs(spd);

      const fwd = fwdRef.current;
      if (fwd.path.length < 2) return;

      // ---- Before starting: how far is the route? ----
      if (!startedRef.current) {
        const g = nearestOnPath(p, fwd.path);
        setDistToRouteM(g.distanceM);
        if (g.distanceM <= START_RADIUS_M) {
          startTracking(p, distanceAlong(fwd.path, g, fwd.cum), g.distanceM);
        } else {
          if (!fittedOnce.current) {
            fittedOnce.current = true;
            mapRef.current?.fitToCoordinates([p, active().path[0]], {
              edgePadding: { top: 140, bottom: 340, left: 60, right: 60 },
              animated: true,
            });
          }
          return;
        }
      }

      // ---- Following the route ----
      const a = active();
      const near = nearestInWindow(p, a.path, a.cum, alongRef.current);
      let along = distanceAlong(a.path, near, a.cum);

      // The way the user actually walks decides the direction (unless they
      // reversed it by hand): walking "backwards" flips A→B into B→A.
      if (!manualDir.current) {
        const moved = directionFromMotion(anchorRef.current, along);
        if (moved === "rev") {
          const next: Dir = dirRef.current === "fwd" ? "rev" : "fwd";
          applyDirection(next);
          along = total() - along;
          anchorRef.current = along;
          alongRef.current = along;
          flash(t("nav.dir.auto") + " · " + t(next === "rev" ? "nav.dir.rev" : "nav.dir.fwd"));
          return;
        }
        if (moved === "fwd") anchorRef.current = along;
      }
      alongRef.current = along;
      const cur = active();
      const remaining = Math.max(0, total() - along);
      setAlongM(along);
      setOffRouteM(near.distanceM);

      const wps =
        dirRef.current === "rev"
          ? wpFwdRef.current.map((w) => ({ ...w, alongM: total() - w.alongM }))
          : wpFwdRef.current;
      setNextWp(nextAhead(wps, along));
      // Points of interest coming up (once each, per leg).
      if (prefs.poiAlerts) {
        for (const w of wps) {
          const ahead = w.alongM - along;
          const key = `${legRef.current}:${w.name}:${Math.round(w.alongM)}`;
          if (ahead > 0 && ahead <= 150 && !poiAnnounced.current.has(key)) {
            poiAnnounced.current.add(key);
            tapLight();
            const msg = tx(`In ${Math.round(ahead)} m: ${w.name}`, `En ${Math.round(ahead)} m: ${w.name}`);
            flash(msg);
            say(msg);
            notifyAway(msg);
          }
        }
      }

      // Edge-triggered off-route alert, only once the route has been joined.
      const off = near.distanceM > OFF_ROUTE_M;
      if (off && !wasOff.current) {
        warn();
        say(t("nav.say.off"));
        notifyAway(t("nav.say.off"), t("nav.hint.off"));
        deviationsRef.current += 1;
        setDeviations(deviationsRef.current);
      }
      if (!off && wasOff.current) {
        notifySuccess();
        say(t("nav.say.back"));
      }
      wasOff.current = off;

      // Direction hint: where to go relative to where the phone is facing.
      const toTarget = bearingToTarget(p, guidanceTarget(cur.path, near, off));
      setRelBearing(relativeBearing(toTarget, moving && h != null ? h : 0));

      // ETA: plan for what's left (distance, climbs, descents, your pace),
      // adjusted to how the walk is really going (stops included).
      const prof0 = profileRef.current;
      const prof = dirRef.current === "rev" && prof0.length > 1 ? reverseProfile(prof0) : prof0;
      const totKm = total() / 1000;
      let eta: number | null = null;
      if (prof.length > 1) {
        const plan = splitPlan(prof, along / 1000, totKm, pace);
        let remMov = plan.remainingMovingMin;
        let upLeft = plan.upLeftM;
        if (roundTrip && legRef.current === 1) {
          // The way back: same distance, climbs and descents swapped.
          const all = climbTotals(prof);
          remMov += movingMinutes(totKm, all.downM, all.upM, pace);
          upLeft += all.downM;
        }
        const elapsedMin =
          startedAt.current != null
            ? (now - startedAt.current - pausedMs.current) / 60000
            : 0;
        const doneKm = movedM.current / 1000;
        const doneMov = roundTrip && legRef.current === 2
          ? movingMinutes(totKm, climbTotals(prof).downM, climbTotals(prof).upM, pace) + plan.doneMovingMin
          : plan.doneMovingMin;
        eta = remainingMinutes(remMov, doneMov, elapsedMin, doneKm) * 60;
        setUpLeftM(upLeft);
      } else {
        const legLeft = remaining + (roundTrip && legRef.current === 1 ? total() : 0);
        eta = etaSeconds(legLeft, blendedSpeed(movedM.current, movingS.current));
      }
      setEtaS(eta);
      if (eta != null && prefs.sunsetAlert && !sunsetAnnounced.current) {
        const sunset = sunsetUtc(p.latitude, p.longitude, new Date());
        const arrival = new Date(now + eta * 1000);
        if (sunset && arrival.getTime() > sunset.getTime() - 10 * 60000 && now < sunset.getTime()) {
          sunsetAnnounced.current = true;
          warn();
          say(t("nav.say.sunset"));
          notifyAway(t("nav.say.sunset"));
          flash(t("nav.sunset", { h: clockTime(sunset), eta: clockTime(arrival) }), 9000);
        }
      }

      // Turnaround of an out-and-back / loop.
      const turn = turnRef.current;
      if (turn && !turnAnnounced.current && along >= turn.alongM - 20) {
        turnAnnounced.current = true;
        warn();
        say(t("nav.say.turn"));
        notifyAway(t("nav.say.turn"));
      }

      // Photos pinned ahead on the route.
      const photos =
        dirRef.current === "rev"
          ? photosFwdRef.current.map((ph) => ({ ...ph, alongM: total() - ph.alongM }))
          : photosFwdRef.current;
      const ahead = photos
        .filter((ph) => ph.alongM >= along && ph.alongM - along <= PHOTO_HINT_M)
        .sort((x, y) => x.alongM - y.alongM)[0];
      if (ahead) {
        setNextPhoto({ user: ahead.user, distM: ahead.alongM - along });
        if (!photoAnnounced.current.has(ahead.id)) {
          photoAnnounced.current.add(ahead.id);
          tapLight();
        }
      } else {
        setNextPhoto(null);
      }

      // "N km left" once per whole kilometre.
      const crossed = crossedRemainingKm(prevRemaining.current, remaining);
      prevRemaining.current = remaining;
      if (crossed != null && !hasArrived.current) {
        tapLight();
        say(crossed === 1 ? t("nav.say.km1") : t("nav.say.kmN", { km: crossed }));
      }

      // Edge-triggered arrival.
      // Arrival needs real progress, so joining near the end never "finishes" at once.
      if (
        remaining <= ARRIVAL_M &&
        !hasArrived.current &&
        movedM.current >= Math.min(300, total() * 0.3)
      ) {
        if (roundTrip && legRef.current === 1) {
          // Halfway: turn around and follow the same route back.
          legRef.current = 2;
          setLeg(2);
          manualDir.current = true;
          const next: Dir = dirRef.current === "fwd" ? "rev" : "fwd";
          applyDirection(next);
          alongRef.current = 0;
          anchorRef.current = 0;
          prevRemaining.current = null;
          setAlongM(0);
          notifySuccess();
          const msg = tx("Halfway! Now the way back.", "¡Mitad de la ruta! Empieza la vuelta.");
          say(msg);
          flash(msg, 8000);
          notifyAway(msg);
        } else {
          hasArrived.current = true;
          setArrived(true);
          setFinished(true);
          setTrack(trackRef.current.slice());
          notifySuccess();
          say(t("nav.say.arrived"));
          notifyAway(t("nav.say.arrived"));
        }
      }

      // Keep the map on the user (north-up when standing, heading-up when moving).
      if (followRef.current) {
        mapRef.current?.animateCamera(
          {
            center: p,
            zoom: 17,
            heading: prefs.rotateMap && moving && h != null ? h : 0,
          },
          { duration: 600 },
        );
      }
    },
    [applyDirection, flash, say, notifyAway, startTracking, OFF_ROUTE_M, START_RADIUS_M, prefs, pace, roundTrip],
  );

  const onFixRef = useRef(onFix);
  onFixRef.current = onFix;
  const unsubBg = useRef<(() => void) | null>(null);
  const bgStarted = useRef(false);

  // Live sharing ends with the screen.
  useEffect(
    () => () => {
      void tracker.current?.stop();
      tracker.current = null;
    },
    [],
  );

  // Start the GPS subscription once the path is known.
  useEffect(() => {
    if (coords.length === 0) return;
    let cancelled = false;
    (async () => {
      const { status, canAskAgain } = await Location.requestForegroundPermissionsAsync();
      if (status !== "granted") {
        if (!canAskAgain) {
          Alert.alert(t("nav.locationOff"), undefined, [
            { text: t("nav.done.skip"), style: "cancel" },
            { text: "Ajustes", onPress: () => Linking.openSettings() },
          ]);
        }
        if (!cancelled) setDenied(true);
        return;
      }
      // Background mode (screen off, phone in a pocket): needs "allow all the
      // time" location. Skipped while a recording already uses the service.
      let bg = false;
      if (Platform.OS !== "web" && !(await backgroundUpdatesRunning())) {
        const perm = await Location.getBackgroundPermissionsAsync().catch(() => null);
        let granted = perm?.status === "granted";
        if (!granted && perm?.canAskAgain !== false) {
          const want = await new Promise<boolean>((resolve) =>
            Alert.alert(
              tx("Alerts with the screen off", "Avisos con la pantalla apagada"),
              tx(
                "To keep guiding you with the phone in your pocket, allow location “All the time”. Otherwise guidance works only with the screen on.",
                "Para seguir guiándote con el móvil en el bolsillo, permite la ubicación «Todo el tiempo». Si no, el guiado solo funciona con la pantalla encendida.",
              ),
              [
                { text: tx("Not now", "Ahora no"), style: "cancel", onPress: () => resolve(false) },
                { text: tx("Allow", "Permitir"), onPress: () => resolve(true) },
              ],
            ),
          );
          if (want) {
            granted =
              (await Location.requestBackgroundPermissionsAsync().catch(() => null))?.status ===
              "granted";
          }
        }
        if (granted && !cancelled) {
          await Notifications.requestPermissionsAsync().catch(() => undefined);
          bg = await startBackgroundUpdates({
            title: tx("Rumio is guiding you", "Rumio te está guiando"),
            body: tx(
              "Alerts keep working with the screen off.",
              "Los avisos siguen funcionando con la pantalla apagada.",
            ),
          });
        }
      }
      if (cancelled) {
        if (bg) await stopBackgroundUpdates();
        return;
      }
      if (bg) {
        bgStarted.current = true;
        setBgMode(true);
        unsubBg.current = subscribeToLocations((pts) => {
          for (const pt of pts) {
            onFixRef.current({
              coords: {
                latitude: pt.latitude,
                longitude: pt.longitude,
                altitude: pt.altitude ?? null,
                accuracy: null,
                altitudeAccuracy: null,
                heading: null,
                speed: null,
              },
              timestamp: pt.timestamp ?? Date.now(),
            });
          }
        });
        return;
      }
      try {
        const s = await Location.watchPositionAsync(
          {
            accuracy: Location.Accuracy.BestForNavigation,
            distanceInterval: 5,
            timeInterval: 2000,
          },
          (l) => onFixRef.current(l),
        );
        if (cancelled) s.remove();
        else sub.current = s;
      } catch {
        if (!cancelled) setDenied(true);
      }
    })();
    return () => {
      cancelled = true;
      sub.current?.remove();
      sub.current = null;
      unsubBg.current?.();
      unsubBg.current = null;
      if (bgStarted.current) {
        bgStarted.current = false;
        void stopBackgroundUpdates();
      }
    };
  }, [coords.length]);

  // 1 Hz clock (elapsed time) + stillness check.
  useEffect(() => {
    const i = setInterval(() => {
      if (startedRef.current && startedAt.current && !hasArrived.current) {
        const pausedNow = pausedSince.current ? Date.now() - pausedSince.current : 0;
        setElapsedS(
          Math.floor((Date.now() - startedAt.current - pausedMs.current - pausedNow) / 1000),
        );
        if (
          prefs.stillAlert &&
          !pausedRef.current &&
          (Date.now() - lastMoveAt.current) / 1000 > STATIONARY_S
        ) {
          setStationary((was) => {
            if (!was) warn();
            return true;
          });
        }
      }
    }, 1000);
    return () => clearInterval(i);
  }, [prefs]);

  useEffect(() => () => stopSpeaking(), []);

  const region = useMemo<Region | undefined>(() => {
    if (coords.length === 0) return undefined;
    // Single-pass min/max — spreading a long track into Math.min/max(...arr)
    // overflows the JS argument/stack limit on long routes.
    let minLat = Infinity;
    let maxLat = -Infinity;
    let minLng = Infinity;
    let maxLng = -Infinity;
    for (const c of coords) {
      if (c.latitude < minLat) minLat = c.latitude;
      if (c.latitude > maxLat) maxLat = c.latitude;
      if (c.longitude < minLng) minLng = c.longitude;
      if (c.longitude > maxLng) maxLng = c.longitude;
    }
    return {
      latitude: (minLat + maxLat) / 2,
      longitude: (minLng + maxLng) / 2,
      latitudeDelta: Math.max((maxLat - minLat) * 1.4, 0.01),
      longitudeDelta: Math.max((maxLng - minLng) * 1.4, 0.01),
    };
  }, [coords]);

  const reverse = () => {
    manualDir.current = true;
    const next: Dir = dirRef.current === "fwd" ? "rev" : "fwd";
    const along = total() - alongRef.current;
    applyDirection(next);
    alongRef.current = along;
    anchorRef.current = along;
    setAlongM(along);
    prevRemaining.current = null;
    tapLight();
  };

  const recenter = () => {
    setFollow(true);
    if (here) {
      mapRef.current?.animateCamera({ center: here, zoom: 17, heading: 0 }, { duration: 500 });
    }
  };

  const showRoute = () => {
    setFollow(false);
    const pts = here ? [...coords, here] : coords;
    mapRef.current?.fitToCoordinates(pts, {
      edgePadding: { top: 120, bottom: 340, left: 50, right: 50 },
      animated: true,
    });
  };

  const howToGetThere = () => {
    const s = active().path[0];
    if (!s) return;
    void Linking.openURL(
      `https://www.google.com/maps/dir/?api=1&destination=${s.latitude},${s.longitude}&travelmode=driving`,
    ).catch(() => undefined);
  };

  const sharePosition = () => {
    if (!here) return;
    const url = `https://maps.google.com/?q=${here.latitude.toFixed(5)},${here.longitude.toFixed(5)}`;
    void Share.share({ message: t("nav.share.text", { name: routeName || "Rumio", url }) });
  };

  const onPhoto = async () => {
    if (!here || busy) return;
    setBusy(true);
    try {
      const shot = await takePhoto();
      if (!shot) return;
      // Stored by distance along the route as drawn, whichever way it is followed.
      const absAlong = dirRef.current === "rev" ? total() - alongRef.current : alongRef.current;
      await addPending(routeId, shot, {
        lat: here.latitude,
        lng: here.longitude,
        alongM: absAlong,
      });
      const n = (await listPending(routeId)).length;
      setPendingCount(n);
      tapLight();
      flash(t("nav.photo.saved", { km: (alongRef.current / 1000).toFixed(1) }));
    } catch (e) {
      if (e instanceof PhotoPermissionError) explainPermission(e);
      else flash(t("nav.photo.fail"));
    } finally {
      setBusy(false);
    }
  };

  const shareLive = async () => {
    setMenuOpen(false);
    try {
      if (!tracker.current) {
        const tr = new LiveTracker();
        const session = await tr.start(routeName || "Rumio");
        tracker.current = tr;
        setLiveUrl(session.share_url);
      }
      const url = tracker.current.session?.share_url ?? liveUrl;
      if (url) {
        await Share.share({
          message: tx(
            `Follow me live on ${routeName || "Rumio"}: ${url}`,
            `Sígueme en directo en ${routeName || "Rumio"}: ${url}`,
          ),
        });
      }
    } catch {
      flash(
        user
          ? tx("Couldn't start live sharing (no signal?)", "No se pudo compartir en directo (¿sin cobertura?)")
          : tx("Log in to share live", "Inicia sesión para compartir en directo"),
      );
    }
  };

  const togglePause = () => {
    setMenuOpen(false);
    if (pausedRef.current) {
      if (pausedSince.current) pausedMs.current += Date.now() - pausedSince.current;
      pausedSince.current = null;
      lastMoveAt.current = Date.now();
      setPaused(false);
      flash(t("nav.resumed"));
    } else {
      pausedSince.current = Date.now();
      setPaused(true);
    }
    tapLight();
  };

  const emergency = () => {
    setMenuOpen(false);
    const where = here
      ? `${here.latitude.toFixed(5)}, ${here.longitude.toFixed(5)}`
      : t("nav.pre.noGps");
    Alert.alert(t("nav.sos.title"), t("nav.sos.body", { where }), [
      { text: t("nav.done.skip"), style: "cancel" },
      { text: t("nav.sos.share"), onPress: sharePosition },
      { text: t("nav.sos.call"), style: "destructive", onPress: () => void Linking.openURL("tel:112") },
    ]);
  };

  // Leaving mid-route offers the summary instead of throwing the walk away.
  const exit = () => {
    if (!startedRef.current || finished || movedM.current < 200) {
      router.back();
      return;
    }
    Alert.alert(t("nav.end.title"), t("nav.end.body"), [
      { text: t("nav.end.keep"), style: "cancel" },
      { text: t("nav.end.discard"), style: "destructive", onPress: () => router.back() },
      {
        text: t("nav.end.finish"),
        onPress: () => {
          hasArrived.current = true;
          setTrack(trackRef.current.slice());
          setFinished(true);
        },
      },
    ]);
  };

  const conditionNote = () => {
    const c =
      condition === "bad"
        ? t("nav.cond.bad")
        : condition === "ok"
          ? t("nav.cond.ok")
          : condition === "great"
            ? t("nav.cond.great")
            : "";
    return [c ? `${t("nav.cond.label")}: ${c}.` : "", note.trim()].filter(Boolean).join(" ");
  };

  const markDone = async () => {
    if (!user) {
      setDoneMsg(t("nav.done.login"));
      return;
    }
    setBusy(true);
    try {
      await completeRoute(routeId, conditionNote()).catch(() => undefined); // already done is fine
      const sent = await flushPending(routeId);
      setPendingCount((await listPending(routeId)).length);
      notifySuccess();
      setDoneMsg(
        sent > 0
          ? `${t("nav.done.marked")} · ${t("nav.photo.uploaded", { n: sent })}`
          : t("nav.done.marked"),
      );
    } finally {
      setBusy(false);
    }
  };

  const shareSummary = () => {
    const avg = movingSecs > 0 ? formatSpeed((walkedM / movingSecs) * 3.6) : "—";
    void Share.share({
      message: t("nav.sum.share", {
        name: routeName || "Rumio",
        d: formatDistance((walkedM || alongM) / 1000),
        time: formatClock(elapsedS),
        avg,
      }),
    });
  };

  // Navigation is free for everyone while all features are free; the guard stays
  // so a future paywall also covers deep links (server remains the backstop).
  if (!premium) return <Redirect href="/premium" />;
  if (loading) return <LoadingState />;
  if (coords.length === 0) {
    return (
      <View style={styles.center}>
        <Text style={styles.muted}>{t("nav.noTrack")}</Text>
        <Button title={t("nav.exit.short")} variant="secondary" onPress={() => router.back()} />
      </View>
    );
  }
  if (!MAPS_ENABLED) {
    return (
      <View style={styles.center}>
        <Stack.Screen options={{ title: "Navigate" }} />
        <MapUnavailable message={t("nav.noMaps")} />
        <Button title={t("nav.exit.short")} variant="secondary" onPress={() => router.back()} />
      </View>
    );
  }

  const totalM = total();
  const remainingM = Math.max(0, totalM - alongM);
  const progress = totalM > 0 ? Math.min(1, alongM / totalM) : 0;
  const isOff = started && !finished && offRouteM != null && offRouteM > OFF_ROUTE_M;
  const turn = turnRef.current;
  const phase: "out" | "back" | null = roundTrip
    ? leg === 1
      ? "out"
      : "back"
    : turn
      ? alongM < turn.alongM - 5
        ? "out"
        : "back"
      : null;
  // Out and back on a one-way route: the return leg is still to come.
  const remainingAllM = remainingM + (roundTrip && leg === 1 ? totalM : 0);
  const turnDistM = turn && phase === "out" ? turn.alongM - alongM : null;
  const distToNextM = nextWp ? Math.max(0, nextWp.alongM - alongM) : 0;
  const arrival = etaS != null ? new Date(Date.now() + etaS * 1000) : null;
  const dirLabel = t(dir === "rev" ? "nav.dir.rev" : "nav.dir.fwd");
  const startPt = dir === "rev" ? coords[coords.length - 1] : coords[0];
  const startDist = here ? haversine(here, startPt) : null;
  // Elevation profile in the direction being followed, with your position.
  const prof = dir === "rev" && profile.length > 1 ? reverseProfile(profile) : profile;
  const climb = prof.length > 1 ? nextClimb(prof, alongM / 1000) : null;

  let bannerText: string | null = null;
  let bannerKind: "danger" | "info" | "warn" | "neutral" = "info";
  if (denied) {
    bannerText = t("nav.locationOff");
    bannerKind = "neutral";
  } else if (isOff) {
    bannerText = t("nav.offRoute.d", { d: formatDistance((offRouteM ?? 0) / 1000) });
    bannerKind = "danger";
  } else if (paused) {
    bannerText = t("nav.paused");
    bannerKind = "neutral";
  } else if (gpsWeakM != null) {
    bannerText = t("nav.gpsWeak", { m: gpsWeakM });
    bannerKind = "warn";
  } else if (stationary && started && !finished) {
    bannerText = t("nav.stationary");
    bannerKind = "warn";
  } else if (notice) {
    bannerText = notice;
    bannerKind = "info";
  }

  const stoppedS = Math.max(0, elapsedS - Math.round(movingSecs));
  const avgKmh = movingSecs > 0 ? (walkedM / movingSecs) * 3.6 : null;
  const vsPlan = plannedMin > 0 && elapsedS > 0 ? Math.round(elapsedS / 60 - plannedMin) : null;

  return (
    <View style={styles.container}>
      <Stack.Screen options={{ headerShown: false }} />
      <MapView
        ref={mapRef}
        {...mapThemeProps()}
        style={StyleSheet.absoluteFill}
        initialRegion={region}
        showsUserLocation
        showsMyLocationButton={false}
        showsCompass={false}
        toolbarEnabled={false}
        onPanDrag={() => setFollow(false)}
      >
        <Polyline coordinates={coords} strokeColor={colors.mapTrack} strokeWidth={5} />
        {track.length > 1 && (
          <Polyline coordinates={track} strokeColor="#f59e0b" strokeWidth={3} />
        )}
        <Marker
          coordinate={coords[0]}
          title={dir === "rev" ? t("map.finish") : t("map.start")}
          pinColor={dir === "rev" ? undefined : colors.primary}
        />
        <Marker
          coordinate={coords[coords.length - 1]}
          title={dir === "rev" ? t("map.start") : t("map.finish")}
          pinColor={dir === "rev" ? colors.primary : undefined}
        />
        {waypointPins.map((w, i) => (
          <Marker
            key={`${w.latitude},${w.longitude},${i}`}
            coordinate={{ latitude: w.latitude, longitude: w.longitude }}
            title={w.name}
            pinColor={colors.waypoint}
          />
        ))}
      </MapView>

      {bannerText && (
        <View
          style={[
            styles.banner,
            { top: insets.top + 8 },
            bannerKind === "danger" && { backgroundColor: colors.danger },
            bannerKind === "warn" && { backgroundColor: "#b45309" },
            bannerKind === "neutral" && { backgroundColor: "#374151" },
            bannerKind === "info" && { backgroundColor: colors.primary },
          ]}
          accessibilityLiveRegion="polite"
        >
          <Ionicons
            name={
              bannerKind === "danger" || bannerKind === "warn"
                ? "warning"
                : paused
                  ? "pause"
                  : bannerKind === "neutral"
                    ? "location-outline"
                    : "information-circle"
            }
            size={16}
            color={colors.white}
          />
          <Text style={styles.bannerText}>{bannerText}</Text>
          {paused && (
            <Pressable onPress={togglePause} style={styles.bannerAction} accessibilityRole="button">
              <Text style={styles.bannerActionText}>{t("nav.resume")}</Text>
            </Pressable>
          )}
        </View>
      )}

      {/* Side buttons, below the banner so they never overlap it. */}
      <View style={[styles.side, { top: insets.top + 64 }]}>
        <RoundBtn
          icon={follow ? "navigate" : "navigate-outline"}
          label={t("nav.recenter")}
          onPress={recenter}
        />
        {started && !finished && (
          <RoundBtn
            icon="ellipsis-horizontal"
            label={t("nav.menu")}
            onPress={() => setMenuOpen((o) => !o)}
          />
        )}
      </View>

      {menuOpen && (
        <>
          <Pressable style={StyleSheet.absoluteFill} onPress={() => setMenuOpen(false)} />
          <View style={[styles.menu, { top: insets.top + 64 }]}>
            <MenuItem icon={paused ? "play" : "pause"} label={paused ? t("nav.resume") : t("nav.pause")} onPress={togglePause} />
            <MenuItem
              icon="share-social-outline"
              label={t("nav.share")}
              onPress={() => {
                setMenuOpen(false);
                sharePosition();
              }}
            />
            <MenuItem
              icon="options-outline"
              label={t("nav.menu.settings")}
              onPress={() => {
                setMenuOpen(false);
                router.push("/settings");
              }}
            />
            <MenuItem
              icon="radio-outline"
              label={
                liveUrl
                  ? tx("Live sharing on · share again", "En directo activado · volver a compartir")
                  : tx("Share live location", "Compartir en directo")
              }
              onPress={() => void shareLive()}
            />
            <MenuItem icon="call" label={t("nav.sos.menu")} onPress={emergency} danger />
          </View>
        </>
      )}

      <View style={[styles.hud, { bottom: insets.bottom + 8 }, finished && styles.hudTall]}>
        {!started ? (
          <>
            <Text style={styles.preTitle}>{t("nav.pre.title")}</Text>
            <Text style={styles.preSub}>
              {here == null
                ? t("nav.pre.noGps")
                : t("nav.pre.dist", { d: formatDistance((startDist ?? 0) / 1000) })}
            </Text>
            {distToRouteM != null && startDist != null && distToRouteM + 200 < startDist && (
              <Text style={styles.muted}>
                {t("nav.pre.near", { d: formatDistance(distToRouteM / 1000) })}
              </Text>
            )}
            <Text style={styles.muted}>{t("nav.pre.auto", { m: `${START_RADIUS_M} m` })}</Text>
            <Button title={t("nav.pre.howTo")} icon="car-outline" onPress={howToGetThere} />
            <View style={styles.row}>
              <Button
                title={t("nav.pre.preview")}
                variant="secondary"
                icon="map-outline"
                onPress={showRoute}
                style={{ flex: 1 }}
              />
              <Button
                title={t("nav.exit.short")}
                variant="secondary"
                icon="close"
                onPress={() => router.back()}
                style={{ flex: 1 }}
              />
            </View>
          </>
        ) : finished ? (
          <ScrollView contentContainerStyle={{ gap: spacing.md }} keyboardShouldPersistTaps="handled">
            <Text style={styles.arrived}>
              {arrived ? `${t("nav.arrived")} 🎉` : t("nav.sum.title")}
            </Text>
            <View style={styles.grid}>
              <Metric label={t("rec.time")} value={formatClock(elapsedS)} />
              <Metric label={t("rec.moving")} value={formatClock(movingSecs)} />
              <Metric label={t("nav.sum.stopped")} value={formatClock(stoppedS)} />
              <Metric label={t("rec.distance")} value={formatDistance((walkedM || alongM) / 1000)} />
              <Metric label={t("nav.sum.avg")} value={avgKmh != null ? formatSpeed(avgKmh) : "—"} />
              <Metric label={t("nav.sum.devs")} value={String(deviations)} />
            </View>
            {vsPlan != null && (
              <Text style={[styles.preSub, { color: vsPlan <= 0 ? colors.primary : "#b45309" }]}>
                {vsPlan <= 0
                  ? t("nav.sum.faster", { m: Math.abs(vsPlan) })
                  : t("nav.sum.slower", { m: vsPlan })}
              </Text>
            )}
            {track.length > 1 && (
              <View style={styles.legend}>
                <View style={[styles.legendLine, { backgroundColor: colors.mapTrack }]} />
                <Text style={styles.muted}>{t("nav.sum.route")}</Text>
                <View style={[styles.legendLine, { backgroundColor: "#f59e0b" }]} />
                <Text style={styles.muted}>{t("nav.sum.yours")}</Text>
              </View>
            )}

            {doneMsg ? (
              <Text style={[styles.preSub, { fontWeight: "700" }]}>✓ {doneMsg}</Text>
            ) : (
              <>
                <Text style={styles.label}>{t("nav.cond.question")}</Text>
                <View style={styles.row}>
                  {(["bad", "ok", "great"] as const).map((c) => (
                    <Pressable
                      key={c}
                      onPress={() => setCondition(c)}
                      style={[styles.condChip, condition === c && styles.condOn]}
                      accessibilityRole="button"
                      accessibilityState={{ selected: condition === c }}
                    >
                      <Text style={[styles.condText, condition === c && styles.condTextOn]}>
                        {t(`nav.cond.${c}`)}
                      </Text>
                    </Pressable>
                  ))}
                </View>
                <TextInput
                  value={note}
                  onChangeText={setNote}
                  placeholder={t("nav.sum.notePh")}
                  placeholderTextColor={colors.textFaint}
                  style={styles.input}
                  multiline
                />
                {pendingCount > 0 && (
                  <Text style={styles.muted}>{t("nav.photo.pending", { n: pendingCount })}</Text>
                )}
                <Button
                  title={pendingCount > 0 ? t("nav.done.mark") : t("nav.done.markOnly")}
                  icon="checkmark-circle"
                  loading={busy}
                  onPress={markDone}
                />
              </>
            )}
            <View style={styles.row}>
              <Button
                title={t("nav.sum.shareBtn")}
                variant="secondary"
                icon="share-social-outline"
                onPress={shareSummary}
                style={{ flex: 1 }}
              />
              <Button
                title={t("nav.exit.short")}
                variant="secondary"
                icon="close"
                onPress={() => router.back()}
                style={{ flex: 1 }}
              />
            </View>
          </ScrollView>
        ) : (
          <>
            <View style={styles.headRow}>
              <Pressable style={styles.dirChip} onPress={reverse} accessibilityRole="button">
                <Ionicons name="swap-horizontal" size={14} color={colors.primary} />
                <Text style={styles.dirText}>
                  {dirLabel} · {t("nav.dir.reverse")}
                </Text>
              </Pressable>
              <Text style={styles.phase}>
                {phase ? (phase === "out" ? t("nav.phase.out") : t("nav.phase.back")) + " · " : ""}
                {formatClock(elapsedS)}
                {upLeftM != null && speedMs != null ? ` · ${formatSpeed(speedMs * 3.6)}` : ""}
                {bgMode ? " · 🔒" : ""}
              </Text>
            </View>

            {relBearing != null && (
              <View style={styles.hintRow}>
                <View style={[styles.hintArrow, isOff && { backgroundColor: colors.danger }]}>
                  <Ionicons
                    name="arrow-up"
                    size={26}
                    color={colors.white}
                    style={{ transform: [{ rotate: `${relBearing}deg` }] }}
                  />
                </View>
                <Text style={styles.hintText}>
                  {isOff ? t("nav.hint.off") : t(`nav.hint.${hintFor(relBearing)}`)}
                </Text>
              </View>
            )}

            <View style={styles.metrics}>
              <Metric label={t("nav.left")} value={formatDistance(remainingAllM / 1000)} />
              <Metric label={t("nav.eta")} value={arrival ? clockTime(arrival) : "—"} />
              {upLeftM != null ? (
                <Metric label={tx("Climb left", "Subida restante")} value={`+${Math.round(upLeftM)} m`} />
              ) : (
                <Metric
                  label={t("nav.speed")}
                  value={speedMs != null ? formatSpeed(speedMs * 3.6) : "—"}
                />
              )}
            </View>

            {prof.length > 1 ? (
              <LiveProfile profile={prof} atKm={alongM / 1000} />
            ) : (
              <View style={styles.bar} accessibilityRole="progressbar">
                <View style={[styles.barFill, { width: `${Math.round(progress * 100)}%` }]} />
                {turn && totalM > 0 && (
                  <View style={[styles.barTick, { left: `${(turn.alongM / totalM) * 100}%` }]} />
                )}
              </View>
            )}
            {climb && climb.inKm < 3 && (
              <Text style={styles.next}>
                <Ionicons name="trending-up" size={13} color={colors.primary} />{" "}
                {climb.inKm < 0.05
                  ? t("nav.climb.now", {
                      m: Math.round(climb.gainM),
                      d: formatDistance(climb.lengthKm),
                      g: Math.round(climb.gradePct),
                    })
                  : t("nav.climb.in", {
                      in: formatDistance(climb.inKm),
                      m: Math.round(climb.gainM),
                      d: formatDistance(climb.lengthKm),
                      g: Math.round(climb.gradePct),
                    })}
              </Text>
            )}

            {turnDistM != null && turnDistM <= TURN_HINT_M && (
              <Text style={styles.next}>
                <Ionicons name="return-down-back" size={13} color={colors.primary} />{" "}
                {t("nav.turn.in", { d: formatDistance(turnDistM / 1000) })}
              </Text>
            )}
            {nextPhoto && (
              <Text style={styles.next}>
                <Ionicons name="camera" size={13} color={colors.primary} />{" "}
                {t("nav.photo.near", {
                  d: formatDistance(nextPhoto.distM / 1000),
                  user: nextPhoto.user,
                })}
              </Text>
            )}
            {nextWp && (
              <Text style={styles.next}>
                <Ionicons name="flag" size={13} color={colors.waypoint} />{" "}
                {distToNextM < 25
                  ? `${tx("You're at", "Estás en")}: ${nextWp.name}`
                  : `${t("nav.next")}: ${nextWp.name} · ${formatDistance(distToNextM / 1000)}`}
              </Text>
            )}
            {pendingCount > 0 && (
              <Text style={styles.muted}>{t("nav.photo.pending", { n: pendingCount })}</Text>
            )}

            <View style={styles.row}>
              <Button
                title={pendingCount > 0 ? `${t("nav.photo")} (${pendingCount})` : t("nav.photo")}
                icon="camera"
                onPress={onPhoto}
                loading={busy}
                style={{ flex: 1 }}
              />
              <Button
                title={t("nav.voice")}
                variant="secondary"
                icon={voice ? "volume-high" : "volume-mute"}
                onPress={() => {
                  setVoice((v) => {
                    if (v) stopSpeaking();
                    return !v;
                  });
                }}
                accessibilityLabel={voice ? t("nav.voiceOn") : t("nav.voiceOff")}
                style={{ flex: 1 }}
              />
              <Button
                title={t("nav.exit.short")}
                variant="secondary"
                icon="stop"
                onPress={exit}
                style={{ flex: 1 }}
              />
            </View>
          </>
        )}
      </View>
    </View>
  );
}

const PROFILE_BARS = 48;

/** Elevation profile drawn with Views: walked part in green, your position marked. */
function LiveProfile({ profile, atKm }: { profile: [number, number][]; atKm: number }) {
  const bars = useMemo(() => {
    const els = profile.map((p) => p[1]);
    let lo = Infinity;
    let hi = -Infinity;
    for (const e of els) {
      if (e < lo) lo = e;
      if (e > hi) hi = e;
    }
    const span = hi - lo || 1;
    const totalKm = profile[profile.length - 1][0] || 1;
    const out: { h: number; km: number }[] = [];
    let j = 0;
    for (let i = 0; i < PROFILE_BARS; i++) {
      const km = (i / (PROFILE_BARS - 1)) * totalKm;
      while (j < profile.length - 1 && profile[j + 1][0] < km) j++;
      out.push({ h: 0.12 + 0.88 * ((profile[j][1] - lo) / span), km });
    }
    return out;
  }, [profile]);
  return (
    <View style={styles.profile} accessibilityLabel="Perfil de altura">
      {bars.map((b, i) => (
        <View
          key={i}
          style={[
            styles.profileBar,
            { height: `${Math.round(b.h * 100)}%` },
            b.km <= atKm ? styles.profileDone : null,
          ]}
        />
      ))}
      <View
        style={[
          styles.profileMe,
          {
            left: `${Math.min(100, (atKm / (profile[profile.length - 1][0] || 1)) * 100)}%`,
          },
        ]}
      />
    </View>
  );
}

function MenuItem({
  icon,
  label,
  onPress,
  danger,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  onPress: () => void;
  danger?: boolean;
}) {
  return (
    <Pressable style={styles.menuItem} onPress={onPress} accessibilityRole="button">
      <Ionicons name={icon} size={18} color={danger ? colors.danger : colors.text} />
      <Text style={[styles.menuText, danger && { color: colors.danger }]}>{label}</Text>
    </Pressable>
  );
}

function RoundBtn({
  icon,
  label,
  onPress,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  onPress: () => void;
}) {
  return (
    <Pressable
      style={styles.roundBtn}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
    >
      <Ionicons name={icon} size={20} color={colors.white} />
    </Pressable>
  );
}

function Metric({ label, value }: { label: string; value: string }) {
  return (
    <View style={[styles.metric, { minWidth: "33%" }]}>
      <Text style={styles.metricLabel}>{label}</Text>
      <Text style={styles.metricValue}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.surface },
  center: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: spacing.lg,
    padding: spacing.xxl,
  },
  muted: { color: colors.textMuted, fontSize: 13 },
  banner: {
    position: "absolute",
    left: spacing.lg,
    right: spacing.lg,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    borderRadius: radius.md,
    ...shadows.card,
  },
  bannerText: { color: colors.white, fontWeight: "700", flex: 1 },
  side: { position: "absolute", right: 12, gap: 10 },
  roundBtn: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: "rgba(17,24,39,0.85)",
    alignItems: "center",
    justifyContent: "center",
  },
  hud: {
    position: "absolute",
    left: spacing.lg,
    right: spacing.lg,
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.lg,
    gap: spacing.md,
    ...shadows.card,
  },
  row: { flexDirection: "row", gap: spacing.sm },
  headRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  dirChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: colors.border,
  },
  dirText: { fontSize: 12, fontWeight: "700", color: colors.text },
  phase: { fontSize: 12, fontWeight: "800", color: colors.primary },
  preTitle: { fontSize: 18, fontWeight: "800", color: colors.text },
  preSub: { fontSize: 15, color: colors.text },
  hintRow: { flexDirection: "row", alignItems: "center", gap: spacing.md },
  hintArrow: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: colors.primary,
    alignItems: "center",
    justifyContent: "center",
  },
  hintText: { fontSize: 18, fontWeight: "800", color: colors.text, flex: 1 },
  metrics: { flexDirection: "row", justifyContent: "space-around" },
  metric: { alignItems: "center" },
  metricLabel: { fontSize: 12, color: colors.textMuted },
  metricValue: { fontSize: 22, fontWeight: "800", color: colors.text },
  bar: { height: 6, borderRadius: 3, backgroundColor: colors.border, overflow: "hidden" },
  barFill: { height: 6, backgroundColor: colors.primary },
  barTick: { position: "absolute", top: 0, width: 2, height: 6, backgroundColor: colors.text },
  next: { color: colors.text, fontWeight: "600" },
  arrived: { fontSize: 18, fontWeight: "800", color: colors.primary, textAlign: "center" },
  hudTall: { maxHeight: "70%" },
  bannerAction: { backgroundColor: "rgba(255,255,255,0.2)", borderRadius: 8, paddingHorizontal: 10, paddingVertical: 4 },
  bannerActionText: { color: colors.white, fontWeight: "800", fontSize: 12 },
  menu: {
    position: "absolute",
    right: 62,
    minWidth: 220,
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    overflow: "hidden",
    ...shadows.card,
  },
  menuItem: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    paddingHorizontal: spacing.lg,
    paddingVertical: 13,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
  },
  menuText: { fontSize: 15, fontWeight: "600", color: colors.text },
  grid: { flexDirection: "row", flexWrap: "wrap", rowGap: spacing.md },
  legend: { flexDirection: "row", alignItems: "center", gap: 6 },
  legendLine: { width: 16, height: 4, borderRadius: 2 },
  label: { fontSize: 13, fontWeight: "700", color: colors.text },
  condChip: {
    flex: 1,
    alignItems: "center",
    paddingVertical: 8,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
  },
  condOn: { backgroundColor: colors.primary, borderColor: colors.primary },
  condText: { fontWeight: "700", color: colors.text },
  condTextOn: { color: colors.white },
  input: {
    minHeight: 60,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    padding: spacing.md,
    color: colors.text,
    textAlignVertical: "top",
  },
  profile: {
    height: 44,
    flexDirection: "row",
    alignItems: "flex-end",
    gap: 1,
    position: "relative",
  },
  profileBar: { flex: 1, backgroundColor: colors.border, borderTopLeftRadius: 2, borderTopRightRadius: 2 },
  profileDone: { backgroundColor: colors.primary },
  profileMe: { position: "absolute", top: 0, bottom: 0, width: 2, marginLeft: -1, backgroundColor: "#2563eb" },
});
