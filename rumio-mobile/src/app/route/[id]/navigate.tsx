import { openDirections } from "@/lib/directions";
import { Ionicons } from "@expo/vector-icons";
import { activateKeepAwakeAsync, deactivateKeepAwake } from "expo-keep-awake";
import * as Location from "expo-location";
import * as Notifications from "expo-notifications";
import { Redirect, Stack, useLocalSearchParams, useNavigation, useRouter } from "expo-router";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Alert,
  AppState,
  Image,
  Keyboard,
  Modal,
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
import { MapLayerButton } from "@/components/MapLayerButton";
import { googleMapType, useMapLayer } from "@/lib/mapLayer";
import MapView, { LocalTile, Polyline, type Region } from "react-native-maps";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Button, LoadingState } from "@/components/ui";
import { MapUnavailable } from "@/components/MapUnavailable";
import {
  completeRoute,
  createRoute,
  createWaypoint,
  getRoute,
  getRoutePhotos,
  getWaypoints,
} from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { formatClock, formatDistance, formatDuration, formatElevation, formatPace, formatSpeed, routeMinutes, STOPS } from "@/lib/format";
import { startStepCounter } from "@/lib/stepCounter";
import { bestSteps, eleAt, formatSteps, stepMilestone, walkClimb } from "@/lib/walkStats";
import { useHideServerWakeBar } from "@/components/ServerWakeBar";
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
import { getLanguage, t, tx, useLang } from "@/lib/i18n";
import { MAPS_ENABLED } from "@/lib/maps";
import { mapThemeProps } from "@/lib/mapStyle";
import {
  blendedSpeed,
  type Dir,
  directionFromMotion,
  directionFromPosition,
  END_SNAP_M,
  climbTotals,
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
import * as Battery from "expo-battery";
import * as Sharing from "expo-sharing";
import { captureRef } from "react-native-view-shot";
import { File as FsFile, Paths } from "expo-file-system";
import { buildRichGpx, POI_KINDS, safeFileName } from "@/lib/gpxExport";
import { endpointName } from "@/lib/endpoints";
import { sendReport } from "@/lib/pendingReports";
import { hasOfflineTiles, localTileTemplate, OFFLINE_MAPS_ENABLED } from "@/lib/offlineTiles";
import { CONDITION_LABELS } from "@/lib/types";
import {
  type ActiveNav,
  clearActiveNav,
  type MyPoi,
  drainBgPoints,
  loadActiveNav,
  saveActiveNav,
} from "@/lib/activeNav";
import { getOfflineRoute, saveRouteOffline } from "@/lib/offline";
import {
  addPending,
  flushPending,
  listPending,
  markRouteReady,
  type PendingPhoto,
  removePending,
} from "@/lib/pendingPhotos";
import { explainPermission, PhotoPermissionError, takePhoto } from "@/lib/photos";
import { getPrefs } from "@/lib/prefs";
import { dogNames } from "@/lib/dogs";
import { dogSpots, nextDogAlert, spotAdvice, type DogSpot } from "@/lib/dogsOnRoute";
import { EndMarker, MyPoiMarker, NumMarker } from "@/components/RouteMarkers";
import { TrailDogLayer } from "@/components/TrailDogLayer";
import { trailMapLayer, type TrailMapLayer } from "@/lib/trailMap";
import { readForecast } from "@/lib/forecastCache";
import { groundTemps, heatLevel, dogFeels, groupSensitivity, heatRank } from "@/lib/petCare";
import { trailInfo } from "@/lib/trailPois";
import { PLACES_ENABLED, searchAround, vetsNear } from "@/lib/places";
import { DogDiaryAfter } from "@/components/DogDiaryAfter";
import { notifyArrival, notifyDogCheck } from "@/lib/planAlerts";
import { usePremium } from "@/lib/premium";
import { colors, radius, shadows, spacing } from "@/lib/theme";
import { speak, stopSpeaking } from "@/lib/voice";
import { useMapOnline, useOffline } from "@/lib/connectivity";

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
  const mapLayer = useMapLayer();
  const mapOnline = useMapOnline();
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
  // Time left to the end of the current leg only (etaS includes the way back).
  const [legEtaS, setLegEtaS] = useState<number | null>(null);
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
  // When this walk started (for the dogs' diary entry).
  const [startMs, setStartMs] = useState<number | null>(null);
  const [profile, setProfile] = useState<[number, number][]>([]);
  const [plannedMin, setPlannedMin] = useState(0);
  const planScale = useRef(1);
  const [track, setTrack] = useState<(LatLng & { ele?: number | null })[]>([]);
  // With dogs: water, cattle grids, cliffs… from OpenStreetMap on the map.
  const [dogLayer, setDogLayer] = useState<TrailMapLayer | null>(null);
  const [condition, setCondition] = useState<"bad" | "ok" | "great" | null>(null);
  const [note, setNote] = useState("");
  const [deviations, setDeviations] = useState(0);
  const [walkedM, setWalkedM] = useState(0);
  const [movingSecs, setMovingSecs] = useState(0);
  // Step sensor: steps saved before an app restart + steps since this subscription.
  const stepBase = useRef(0);
  const stepLive = useRef(0);
  const [steps, setSteps] = useState<number | null>(null);
  // GPS height, for "Altitud" when you're off the route's profile.
  const [gpsAlt, setGpsAlt] = useState<number | null>(null);
  // Folded panel: just the next instruction and what's left, more map.
  const [compact, setCompact] = useState(false);
  const offline = useOffline();
  // The app-wide "no connection" bar would sit on top of this panel; the
  // panel shows its own small "no signal" pill instead.
  useHideServerWakeBar(true);
  // Navigation preferences (thresholds, alerts) read once per session.
  const prefs = useRef(getPrefs()).current;
  const OFF_ROUTE_M = prefs.offRouteM;
  const START_RADIUS_M = prefs.startRadiusM;
  const pausedRef = useRef(false);
  pausedRef.current = paused;
  const pausedMs = useRef(0);
  const pausedSince = useRef<number | null>(null);
  const trackRef = useRef<(LatLng & { ele?: number | null; t?: number | null })[]>([]);
  // Points of interest you add on the way, and where you took photos.
  const myPoisRef = useRef<MyPoi[]>([]);
  const [myPois, setMyPois] = useState<MyPoi[]>([]);
  const photoSpotsRef = useRef<{ latitude: number; longitude: number; t: number; km: number }[]>([]);
  const [poiOpen, setPoiOpen] = useState(false);
  const [reportOpen, setReportOpen] = useState(false);
  const [reportStatus, setReportStatus] = useState("muddy");
  const [reportNote, setReportNote] = useState("");
  const [poiKind, setPoiKind] = useState<string>("water");
  const [poiName, setPoiName] = useState("");
  const [poiNote, setPoiNote] = useState("");
  const [exporting, setExporting] = useState(false);
  const cardRef = useRef<View | null>(null);
  const [uploadProgress, setUploadProgress] = useState<{ d: number; tot: number } | null>(null);
  // Pending photos of this route, for the review in the summary.
  const [reviewPhotos, setReviewPhotos] = useState<PendingPhoto[]>([]);
  // Keyboard height: the summary panel moves up so you see what you type.
  const [kbH, setKbH] = useState(0);
  useEffect(() => {
    const show = Keyboard.addListener("keyboardDidShow", (e) => setKbH(e.endCoordinates.height));
    const hide = Keyboard.addListener("keyboardDidHide", () => setKbH(0));
    return () => {
      show.remove();
      hide.remove();
    };
  }, []);
  const deviationsRef = useRef(0);
  // Out and back on a one-way route: leg 1 = outbound, leg 2 = return.
  // Out and back: set from "Before you go", by "turn around here", or restored.
  const [roundTrip, setRoundTrip] = useState(rt === "1");
  const roundTripRef = useRef(rt === "1");
  roundTripRef.current = roundTrip;

  // Where "¿Y ahora qué?" looks: back at the start for loops and there-and-back
  // walks (the car is there), at the far end for one-way routes.
  const afterSpot = (): { lat?: number; lng?: number } => {
    const n = coords.length;
    if (!n) return {};
    const a = coords[0];
    const b = coords[n - 1];
    const p = roundTrip || haversine(a, b) < 1000 ? a : b;
    return { lat: p.latitude, lng: p.longitude };
  };
  const afterSpotRef = useRef(afterSpot);
  afterSpotRef.current = afterSpot;
  const routeNameRef = useRef(routeName);
  routeNameRef.current = routeName;
  // Planned moving minutes of the first leg (for the arrival estimate on the way back).
  const leg1DoneMin = useRef(0);
  const allowLeave = useRef(false);
  const compassRef = useRef<number | null>(null);
  const targetBearingRef = useRef<number | null>(null);
  const lastCamRef = useRef<{ t: number; h: number }>({ t: 0, h: 0 });
  const restoredRef = useRef(false);
  const legRef = useRef<1 | 2>(1);
  const [leg, setLeg] = useState<1 | 2>(1);
  const [upLeftM, setUpLeftM] = useState<number | null>(null);
  const profileRef = useRef<[number, number][]>([]);
  const poiAnnounced = useRef(new Set<string>());
  const [bgMode, setBgMode] = useState(false);
  const tracker = useRef<LiveTracker | null>(null);
  const [liveUrl, setLiveUrl] = useState<string | null>(null);
  const pace = prefs.pace as Pace;
  // Battery watch: warn once at 20 % and once at 10 % (GPS keeps working).
  const batteryWarned = useRef(100);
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
  // Dogs: spots to warn about 200 m ahead (cattle grids, cliffs, roads…),
  // announced once per leg; and water reminders when it's hot.
  const dogSpotsFwdRef = useRef<DogSpot[]>([]);
  const dogSaid = useRef<Record<number, Set<string>>>({});
  const dogHeat = useRef<{ water: boolean; hotGround: boolean }>({ water: false, hotGround: false });
  const lastDogWater = useRef<number | null>(null);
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
        // Offline first: a downloaded route opens instantly (only GPS is
        // needed to follow it); the network is used only when there's no copy.
        let route;
        let wps;
        const cached = await getOfflineRoute(id);
        if (cached) {
          route = cached.route;
          wps = cached.waypoints;
        } else {
          try {
            route = await getRoute(id, 10000);
            wps = await getWaypoints(id, 8000).catch(() => []);
            // Keep a copy so next time (or without signal) it opens at once.
            void saveRouteOffline(route, wps);
          } catch {
            if (alive) setCoords([]);
            return;
          }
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
          const oneLeg = routeMinutes(route);
          setPlannedMin(oneLeg * (rt === "1" ? 2 : 1));
          // The time left starts from that same figure, not from a second estimate.
          const model = movingMinutes(route.distance_km, prof.length > 1 ? climbTotals(prof).upM : route.elevation_gain_m, getPrefs().pace) * STOPS;
          planScale.current = model > 0 ? oneLeg / model : 1;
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

        // With dogs: what's on the path for them (cached from the route page)
        // and how hot it is today (the planner's saved forecast, if any).
        if (getPrefs().dogs > 0) {
          if (PLACES_ENABLED) void vetsNear(path[0].latitude, path[0].longitude).catch(() => undefined);
          trailInfo(id, path)
            .then((info) => {
              if (!alive) return;
              dogSpotsFwdRef.current = dogSpots(info);
              const pr = getPrefs();
              setDogLayer(trailMapLayer(info, path, pr.dogsInfo, pr.dogs));
            })
            .catch(() => undefined);
          const now = new Date();
          const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
          const fallback = () => {
            const m = now.getMonth() + 1;
            const hot = m >= 6 && m <= 9 && now.getHours() >= 11 && now.getHours() < 20;
            dogHeat.current = { water: hot || (m >= 5 && m <= 9), hotGround: hot };
          };
          readForecast(path[0].latitude, path[0].longitude, today)
            .then((f) => {
              const hrs = (f?.hours ?? []).filter((h) => {
                const t = Date.parse(h.time);
                return t >= now.getTime() - 3600_000 && t <= now.getTime() + 5 * 3600_000;
              });
              if (!hrs.length) return fallback();
              const dogs = getPrefs().dogsInfo;
              const sens = groupSensitivity(dogs);
              const worst = Math.max(...hrs.map((h) => heatRank(heatLevel(dogFeels(h, sens.deg), sens.deg > 0))));
              dogHeat.current = {
                water: worst >= heatRank("caution"),
                hotGround: hrs.some((h) => groundTemps(h).tarmac >= 45),
              };
            })
            .catch(fallback);
        }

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
      setStartMs(startedAt.current);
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
          trackRef.current.push({ ...p, ele: loc.coords.altitude ?? null, t: now });
          if (trackRef.current.length % 5 === 0) setTrack(trackRef.current.slice());
        }
      }
      setSpeedMs(spd);
      const alt = loc.coords.altitude;
      if (alt != null) setGpsAlt((was) => (was != null && Math.abs(was - alt) < 2 ? was : Math.round(alt)));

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

      // Dogs: spots coming up (200 m), and water every 20 min when it's hot.
      if (prefs.dogs > 0) {
        const T = total();
        const spots =
          dirRef.current === "rev"
            ? dogSpotsFwdRef.current.map((d) => ({ ...d, fromM: T - d.toM, toM: T - d.fromM })).sort((a, b) => a.fromM - b.fromM)
            : dogSpotsFwdRef.current;
        const said = (dogSaid.current[legRef.current] ??= new Set());
        const next = nextDogAlert(spots, along, said, { hot: dogHeat.current.hotGround });
        if (next) {
          said.add(next.id);
          const a = spotAdvice(next.spot, getPrefs().dogsInfo, prefs.dogs);
          const dist = Math.max(0, Math.round((next.spot.fromM - along) / 10) * 10);
          const msg =
            dist <= 30
              ? tx(`${a.title}: ${a.voice}`, `${a.title}: ${a.voice}`)
              : tx(`${a.title} in ${dist} m: ${a.voice}`, `${a.title} en ${dist} m: ${a.voice}`);
          warn();
          flash(`${a.icon} ${msg}`);
          say(msg);
          notifyAway(`${a.icon} ${a.title}`, a.todo);
        }
        if (dogHeat.current.water && startedAt.current != null) {
          const nowMs = Date.now();
          const last = lastDogWater.current ?? startedAt.current;
          if (nowMs - last >= 20 * 60_000) {
            lastDogWater.current = nowMs;
            const who = dogNames(getPrefs().dogsInfo, prefs.dogs);
            const msg = tx(
              `Water for ${who}, and a minute in the shade. If they pant hard or lag, shorten the route.`,
              `Agua para ${who} y un minuto a la sombra. Si jadean mucho o se quedan atrás, acortad.`,
            );
            tapLight();
            flash(`💧 ${msg}`);
            say(msg);
            notifyAway(tx("💧 Water for the dogs", "💧 Agua para los perros"), msg);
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
      targetBearingRef.current = toTarget;
      // Prefer the phone's compass (works standing still); else the direction of travel.
      const facing = compassRef.current ?? (moving && h != null ? h : 0);
      setRelBearing(relativeBearing(toTarget, facing));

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
        if (roundTripRef.current && legRef.current === 1) {
          // The way back: same distance, climbs and descents swapped.
          const all = climbTotals(prof);
          remMov += movingMinutes(totKm, all.downM, pace);
          upLeft += all.downM;
        }
        const elapsedMin =
          startedAt.current != null
            ? (now - startedAt.current - pausedMs.current) / 60000
            : 0;
        const doneKm = movedM.current / 1000;
        const k = planScale.current;
        const doneMov =
          k * (legRef.current === 2 ? leg1DoneMin.current + plan.doneMovingMin : plan.doneMovingMin);
        eta = remainingMinutes(remMov * k, doneMov, elapsedMin, doneKm) * 60;
        setLegEtaS(remainingMinutes(plan.remainingMovingMin * k, doneMov, elapsedMin, doneKm) * 60);
        setUpLeftM(upLeft);
      } else {
        const sp = blendedSpeed(movedM.current, movingS.current);
        const legLeft = remaining + (roundTripRef.current && legRef.current === 1 ? total() : 0);
        eta = etaSeconds(legLeft, sp);
        setLegEtaS(etaSeconds(remaining, sp));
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
        if (roundTripRef.current && legRef.current === 1) {
          // Halfway: turn around and follow the same route back.
          {
            const pf = profileRef.current;
            const pr = dirRef.current === "rev" && pf.length > 1 ? reverseProfile(pf) : pf;
            leg1DoneMin.current =
              pr.length > 1 ? splitPlan(pr, total() / 1000, total() / 1000, pace).doneMovingMin : 0;
          }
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
          // Phone in the pocket: tell them where to go now.
          const spot = afterSpotRef.current();
          if (AppState.currentState !== "active" && spot.lat != null && spot.lng != null) {
            void notifyArrival({ lat: spot.lat, lng: spot.lng }, routeNameRef.current).catch(() => undefined);
          }
          // With dogs: remind to check them over (awns, ticks, pads) in a while.
          void notifyDogCheck();
        }
      }

      // Keep the map on the user (north-up when standing, heading-up when moving).
      if (followRef.current) {
        mapRef.current?.animateCamera(
          {
            center: p,
            zoom: 17,
            heading: prefs.rotateMap ? (compassRef.current ?? (moving && h != null ? h : 0)) : 0,
          },
          { duration: 600 },
        );
      }
    },
    [applyDirection, flash, say, notifyAway, startTracking, OFF_ROUTE_M, START_RADIUS_M, prefs, pace],
  );

  // ---- Keep the walk across app restarts -------------------------------------
  const snapshot = (): ActiveNav => ({
    routeId,
    title: routeName,
    savedAt: Date.now(),
    startedAt: startedAt.current ?? Date.now(),
    pausedMs: pausedMs.current + (pausedSince.current ? Date.now() - pausedSince.current : 0),
    movedM: movedM.current,
    movingS: movingS.current,
    deviations: deviationsRef.current,
    dir: dirRef.current,
    manualDir: manualDir.current,
    leg: legRef.current,
    roundTrip: roundTripRef.current,
    alongM: alongRef.current,
    leg1DoneMin: leg1DoneMin.current,
    track: trackRef.current.map((p) => [p.latitude, p.longitude, p.ele ?? null, p.t ?? null]),
    myPois: myPoisRef.current,
    photoSpots: photoSpotsRef.current,
    steps: stepBase.current + stepLive.current,
  });
  const snapshotRef = useRef(snapshot);
  snapshotRef.current = snapshot;
  const saveNow = useCallback(() => {
    if (startedRef.current && !hasArrived.current) saveActiveNav(snapshotRef.current());
  }, []);
  useEffect(() => {
    const i = setInterval(saveNow, 10000);
    const appSub = AppState.addEventListener("change", (st) => {
      if (st !== "active") saveNow();
    });
    return () => {
      clearInterval(i);
      appSub.remove();
    };
  }, [saveNow]);

  const restoreSession = async () => {
    if (restoredRef.current) return;
    const ses = await loadActiveNav();
    if (!ses || ses.routeId !== routeId) return;
    restoredRef.current = true;
    startedRef.current = true;
    startedAt.current = ses.startedAt;
    setStartMs(ses.startedAt);
    pausedMs.current = ses.pausedMs;
    movedM.current = ses.movedM;
    movingS.current = ses.movingS;
    deviationsRef.current = ses.deviations;
    setDeviations(ses.deviations);
    manualDir.current = ses.manualDir;
    applyDirection(ses.dir);
    legRef.current = ses.leg;
    setLeg(ses.leg);
    roundTripRef.current = ses.roundTrip;
    setRoundTrip(ses.roundTrip);
    leg1DoneMin.current = ses.leg1DoneMin;
    alongRef.current = ses.alongM;
    anchorRef.current = ses.alongM;
    setAlongM(ses.alongM);
    trackRef.current = ses.track.map(([la, lo, el, tt]) => ({
      latitude: la as number,
      longitude: lo as number,
      ele: el ?? null,
      t: tt ?? null,
    }));
    myPoisRef.current = ses.myPois ?? [];
    setMyPois(myPoisRef.current);
    photoSpotsRef.current = ses.photoSpots ?? [];
    stepBase.current = ses.steps ?? 0;
    stepLive.current = 0;
    if (ses.steps) setSteps(ses.steps);
    // Fixes the background service saved while the app was closed.
    let last = trackRef.current[trackRef.current.length - 1];
    let lastT: number | null = null;
    for (const pt of drainBgPoints()) {
      const p = { latitude: pt.latitude, longitude: pt.longitude };
      if (last) {
        const d = haversine(last, p);
        if (d < 500) {
          movedM.current += d;
          if (pt.timestamp && lastT && pt.timestamp > lastT && pt.timestamp - lastT < 30000 && d > 1) {
            movingS.current += (pt.timestamp - lastT) / 1000;
          }
        }
      }
      if (!last || haversine(last, p) >= 8)
        trackRef.current.push({ ...p, ele: pt.altitude ?? null, t: pt.timestamp ?? null });
      last = p;
      lastT = pt.timestamp ?? null;
    }
    setTrack(trackRef.current.slice());
    setWalkedM(movedM.current);
    setMovingSecs(movingS.current);
    lastMoveAt.current = Date.now();
    setStarted(true);
    flash(tx("Route recovered — carrying on where you left off", "Ruta recuperada: seguimos donde lo dejaste"), 6000);
  };

  // While there's still signal at the start, prepare "¿Y ahora qué?" so it's
  // ready at the end even if the trailhead has no coverage.
  const after = afterSpot();
  useEffect(() => {
    if (!started || !PLACES_ENABLED || after.lat == null || after.lng == null) return;
    void searchAround(after.lat, after.lng, 30).catch(() => undefined);
  }, [started, after.lat, after.lng]);

  // Turn around right here: follow the same way back to where you started.
  const turnHere = () => {
    Alert.alert(
      tx("Turn around here?", "¿Dar la vuelta aquí?"),
      tx(
        "I'll guide you back the same way to where you started. Distance, time and climb are recalculated.",
        "Te guío de vuelta por el mismo camino hasta donde empezaste. Se recalculan distancia, tiempo y desnivel.",
      ),
      [
        { text: tx("Cancel", "Cancelar"), style: "cancel" },
        {
          text: tx("Turn around", "Dar la vuelta"),
          onPress: () => {
            const pf = profileRef.current;
            const pr = dirRef.current === "rev" && pf.length > 1 ? reverseProfile(pf) : pf;
            leg1DoneMin.current =
              pr.length > 1 ? splitPlan(pr, alongRef.current / 1000, total() / 1000, pace).doneMovingMin : 0;
            legRef.current = 2;
            setLeg(2);
            roundTripRef.current = true;
            setRoundTrip(true);
            manualDir.current = true;
            const next: Dir = dirRef.current === "fwd" ? "rev" : "fwd";
            const along = total() - alongRef.current;
            applyDirection(next);
            alongRef.current = along;
            anchorRef.current = along;
            setAlongM(along);
            prevRemaining.current = null;
            notifySuccess();
            const msg = tx("Way back: guiding you to the start", "Vuelta: te guío hasta el inicio");
            flash(msg, 6000);
            say(msg);
            saveNow();
          },
        },
      ],
    );
  };

  const finishNowConfirmed = () => {
    hasArrived.current = true;
    setTrack(trackRef.current.slice());
    setFinished(true);
  };
  // When the summary shows: list this walk's photos for review, and mark them
  // ready so they upload on their own later even if you leave without tapping.
  useEffect(() => {
    if (!finished) return;
    void markRouteReady(routeId);
    void listPending(routeId).then(setReviewPhotos);
  }, [finished, routeId]);
  const dropPhoto = (ph: PendingPhoto) => {
    Alert.alert(tx("Remove this photo?", "¿Quitar esta foto?"), tx("It won't be uploaded.", "No se subirá."), [
      { text: tx("Cancel", "Cancelar"), style: "cancel" },
      {
        text: tx("Remove", "Quitar"),
        style: "destructive",
        onPress: async () => {
          await removePending(ph);
          const l = await listPending(routeId);
          setReviewPhotos(l);
          setPendingCount(l.length);
        },
      },
    ]);
  };
  const finishNow = () => {
    Alert.alert(
      tx("Finish the route?", "¿Terminar la ruta?"),
      tx(
        "You'll see the summary, can mark it as done and your photos will be uploaded.",
        "Verás el resumen, podrás marcarla como hecha y se subirán tus fotos.",
      ),
      [
        { text: tx("Keep going", "Seguir"), style: "cancel" },
        { text: tx("Finish", "Terminar"), onPress: finishNowConfirmed },
      ],
    );
  };

  // Leaving the screen (back button / gesture) mid-route never loses the walk.
  const navigation = useNavigation();
  useEffect(
    () =>
      navigation.addListener("beforeRemove", (e) => {
        if (allowLeave.current || !startedRef.current) return;
        if (hasArrived.current) {
          clearActiveNav();
          return;
        }
        e.preventDefault();
        Alert.alert(
          tx("The route is still running", "La ruta sigue en marcha"),
          tx(
            "If you leave, it stays saved and you can continue it later from the app.",
            "Si sales, se queda guardada y podrás continuarla luego desde la app.",
          ),
          [
            { text: tx("Keep going", "Seguir con la ruta"), style: "cancel" },
            { text: tx("Finish now", "Terminar ahora"), onPress: finishNowConfirmed },
            {
              text: tx("Leave (saved)", "Salir (se guarda)"),
              onPress: () => {
                saveNow();
                allowLeave.current = true;
                navigation.dispatch(e.data.action);
              },
            },
          ],
        );
      }),
    [navigation, saveNow],
  );

  // Phone compass: the map turns and the arrow points the way you face, even
  // standing still.
  useEffect(() => {
    let sub: Location.LocationSubscription | null = null;
    let alive = true;
    // No compass on web; and a failed compass must never disturb GPS updates.
    if (Platform.OS === "web") return;
    Location.watchHeadingAsync((hd) => {
      const v = hd.trueHeading != null && hd.trueHeading >= 0 ? hd.trueHeading : hd.magHeading;
      if (v == null || v < 0) return;
      compassRef.current = v;
      const tb = targetBearingRef.current;
      if (tb != null) {
        const nb = relativeBearing(tb, v);
        setRelBearing((prev) => (prev == null || Math.abs(nb - prev) >= 4 ? nb : prev));
      }
      const now = Date.now();
      const dh = Math.abs(((v - lastCamRef.current.h + 540) % 360) - 180);
      if (followRef.current && prefs.rotateMap && now - lastCamRef.current.t > 700 && dh >= 8) {
        lastCamRef.current = { t: now, h: v };
        mapRef.current?.animateCamera({ heading: v }, { duration: 300 });
      }
    })
      .then((s) => {
        if (!alive) s.remove();
        else sub = s;
      })
      .catch(() => undefined);
    return () => {
      alive = false;
      sub?.remove();
    };
  }, [prefs.rotateMap]);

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
      await restoreSession();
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

  // Pedometer while walking. Stops at the summary; the count survives restarts.
  useEffect(() => {
    if (!started || finished) return;
    let stop: (() => void) | null = null;
    let alive = true;
    void startStepCounter((n) => {
      stepLive.current = n;
      setSteps(stepBase.current + n);
    }).then((fn) => {
      if (alive) stop = fn;
      else fn?.();
    });
    return () => {
      alive = false;
      stop?.();
      // A new subscription counts from zero again: keep what we have.
      stepBase.current += stepLive.current;
      stepLive.current = 0;
    };
  }, [started, finished]);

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
      mapRef.current?.animateCamera(
        { center: here, zoom: 17, heading: prefs.rotateMap ? (compassRef.current ?? 0) : 0 },
        { duration: 500 },
      );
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
    void openDirections(s.latitude, s.longitude);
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
      photoSpotsRef.current.push({
        latitude: here.latitude,
        longitude: here.longitude,
        t: Date.now(),
        km: Math.round(alongRef.current / 100) / 10,
      });
      await addPending(routeId, shot, {
        lat: here.latitude,
        lng: here.longitude,
        alongM: absAlong,
      }, routeName);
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

  // ---- Your own points of interest -----------------------------------------
  const openPoi = () => {
    setMenuOpen(false);
    setPoiKind("water");
    setPoiName("");
    setPoiNote("");
    setPoiOpen(true);
  };
  const savePoi = () => {
    if (!here) {
      flash(t("nav.pre.noGps"));
      return;
    }
    const kind = POI_KINDS.find((k) => k.key === poiKind) ?? POI_KINDS[0];
    const poi: MyPoi = {
      latitude: here.latitude,
      longitude: here.longitude,
      kind: kind.key,
      name: poiName.trim() || tx(kind.en, kind.es),
      note: poiNote.trim(),
      t: Date.now(),
    };
    myPoisRef.current = [...myPoisRef.current, poi];
    setMyPois(myPoisRef.current);
    setPoiOpen(false);
    tapLight();
    flash(tx(`Point saved: ${poi.name}`, `Punto guardado: ${poi.name}`));
    saveNow();
  };

  useEffect(() => {
    if (Platform.OS === "web") return;
    const check = async () => {
      if (!startedRef.current || hasArrived.current) return;
      const lvl = await Battery.getBatteryLevelAsync().catch(() => -1);
      if (lvl < 0) return;
      const pct = Math.round(lvl * 100);
      for (const th of [20, 10]) {
        if (pct <= th && batteryWarned.current > th) {
          batteryWarned.current = th;
          warn();
          const msg = tx(
            `Battery at ${pct}% — lower the screen brightness; guidance keeps working with the screen off.`,
            `Batería al ${pct} %: baja el brillo. El guiado sigue funcionando con la pantalla apagada.`,
          );
          flash(msg, 9000);
          say(tx(`Battery at ${pct} percent`, `Batería al ${pct} por ciento`));
          notifyAway(msg);
        }
      }
    };
    void check();
    const i = setInterval(() => void check(), 120000);
    return () => clearInterval(i);
  }, [flash, say, notifyAway]);

  // A picture of the walk to share (WhatsApp, Instagram…).
  const shareCard = async () => {
    try {
      const uri = await captureRef(cardRef, { format: "png", quality: 0.95, result: "tmpfile" });
      if (await Sharing.isAvailableAsync()) {
        await Sharing.shareAsync(uri, { mimeType: "image/png", dialogTitle: tx("Share your walk", "Comparte tu ruta") });
      }
    } catch {
      shareSummary(); // fall back to text
    }
  };

  // ---- Trail condition report (mud, closed, flooded…) -------------------------
  const sendCondition = async () => {
    const where = here
      ? tx(
          `at km ${(alongRef.current / 1000).toFixed(1)} (${here.latitude.toFixed(5)}, ${here.longitude.toFixed(5)})`,
          `en el km ${(alongRef.current / 1000).toFixed(1)} (${here.latitude.toFixed(5)}, ${here.longitude.toFixed(5)})`,
        )
      : "";
    const note = [reportNote.trim(), where].filter(Boolean).join(" — ");
    setReportOpen(false);
    const ok = await sendReport(routeId, reportStatus, note);
    tapLight();
    flash(
      ok
        ? tx("Thanks! Report sent.", "¡Gracias! Aviso enviado.")
        : tx("No signal: the report will be sent later.", "Sin cobertura: el aviso se enviará más tarde."),
    );
    // Keep it in your GPX too.
    if (here) {
      myPoisRef.current = [
        ...myPoisRef.current,
        {
          latitude: here.latitude,
          longitude: here.longitude,
          kind: "danger",
          name: CONDITION_LABELS[reportStatus] ?? reportStatus,
          note: reportNote.trim(),
          t: Date.now(),
        },
      ];
      setMyPois(myPoisRef.current);
    }
  };

  // ---- Your walk as a rich GPX ------------------------------------------------
  const buildMyGpx = () => {
    const sym = (k: string) => POI_KINDS.find((x) => x.key === k)?.sym ?? "Waypoint";
    const name = tx(`My walk · ${routeName || "Rumio"}`, `Mi ruta · ${routeName || "Rumio"}`);
    const km = (walkedM || alongM) / 1000;
    const desc = tx(
      `Recorded with Rumio: ${km.toFixed(1)} km in ${formatClock(elapsedS)}, ${deviations} detour(s).`,
      `Grabada con Rumio: ${km.toFixed(1)} km en ${formatClock(elapsedS)}, ${deviations} desvío(s).`,
    );
    return buildRichGpx({
      name,
      desc,
      track: trackRef.current,
      waypoints: [
        ...waypointPins.map((w) => ({ latitude: w.latitude, longitude: w.longitude, name: w.name })),
        ...myPoisRef.current.map((p) => ({
          latitude: p.latitude,
          longitude: p.longitude,
          name: p.name,
          desc: p.note,
          sym: sym(p.kind),
          t: p.t,
        })),
        ...photoSpotsRef.current.map((ph, i) => ({
          latitude: ph.latitude,
          longitude: ph.longitude,
          name: tx(`Photo ${i + 1} · km ${ph.km}`, `Foto ${i + 1} · km ${ph.km}`),
          sym: "Photo",
          t: ph.t,
        })),
      ],
    });
  };

  const exportGpx = async () => {
    if (trackRef.current.length < 2) {
      flash(tx("Nothing recorded yet", "Aún no hay recorrido grabado"));
      return;
    }
    setExporting(true);
    try {
      const f = new FsFile(Paths.cache, `${safeFileName(routeName || "rumio")}-${Date.now()}.gpx`);
      f.create({ overwrite: true });
      f.write(buildMyGpx());
      if (await Sharing.isAvailableAsync()) {
        await Sharing.shareAsync(f.uri, {
          mimeType: "application/gpx+xml",
          dialogTitle: tx("Share your GPX", "Compartir tu GPX"),
          UTI: "com.topografix.gpx",
        });
      } else {
        flash(tx("Sharing isn't available on this device", "Compartir no está disponible en este dispositivo"));
      }
    } catch {
      flash(tx("Couldn't create the GPX", "No se pudo crear el GPX"));
    } finally {
      setExporting(false);
    }
  };

  // Save your real walk as a (private) route of your own, with its points.
  const saveMyTrack = async () => {
    if (!user) {
      setDoneMsg(t("nav.done.login"));
      return;
    }
    if (trackRef.current.length < 2) return;
    setExporting(true);
    try {
      const f = new FsFile(Paths.cache, `mi-ruta-${Date.now()}.gpx`);
      f.create({ overwrite: true });
      f.write(buildMyGpx());
      const title = tx(`My walk · ${routeName || "Rumio"}`, `Mi ruta · ${routeName || "Rumio"}`).slice(0, 200);
      const created = await createRoute(() => {
        const form = new FormData();
        form.append("gpx_file", f as unknown as Blob, "mi-ruta.gpx");
        form.append("title", title);
        form.append("activity_type", "hiking");
        form.append("is_public", "false");
        return form;
      });
      notifySuccess();
      Alert.alert(
        tx("Saved", "Guardada"),
        tx(
          "Your walk is now in your routes (private), with your points and photo spots.",
          "Tu recorrido ya está en tus rutas (privado), con tus puntos y los sitios de tus fotos.",
        ),
        [
          { text: "OK", style: "cancel" },
          {
            text: tx("Open it", "Abrirla"),
            onPress: () => {
              allowLeave.current = true;
              clearActiveNav();
              router.replace(`/route/${created.id}`);
            },
          },
        ],
      );
    } catch {
      flash(tx("Couldn't save it (no signal?). Try again later.", "No se pudo guardar (¿sin cobertura?). Inténtalo más tarde."));
    } finally {
      setExporting(false);
    }
  };

  // Leave from the summary: the walk is over, nothing left to resume.
  const leaveDone = () => {
    clearActiveNav();
    allowLeave.current = true;
    router.back();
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
    // From now on the photos may also go up on their own when there's signal,
    // even if the app is closed before this finishes.
    await markRouteReady(routeId);
    try {
      await completeRoute(routeId, conditionNote(), elapsedS / 60).catch(() => undefined); // already done is fine
      const sent = await flushPending(routeId, (d, tot) => setUploadProgress(tot ? { d, tot } : null));
      setUploadProgress(null);
      for (const p of myPoisRef.current) {
        await createWaypoint(routeId, {
          name: p.name.slice(0, 200),
          description: p.note,
          point: [p.longitude, p.latitude],
        }).catch(() => undefined); // only the route's owner can add them
      }
      const left = (await listPending(routeId)).length;
      setPendingCount(left);
      notifySuccess();
      clearActiveNav();
      setDoneMsg(
        [
          t("nav.done.marked"),
          sent > 0 ? t("nav.photo.uploaded", { n: sent }) : "",
          left > 0
            ? tx(
                `${left} photo(s) will upload on their own when there's signal — they stay safe on your phone (Profile → Pending photos).`,
                `${left} foto(s) se subirán solas cuando haya conexión; quedan a salvo en el móvil (Perfil → Fotos pendientes).`,
              )
            : "",
        ]
          .filter(Boolean)
          .join(" · "),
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
        steps: formatSteps(bestSteps(steps, walkedM || alongM).steps, getLanguage() === "es" ? "." : ","),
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
        <Stack.Screen options={{ title: tx("Navigate", "Navegar") }} />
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
  // Where the current leg ends, by name when the route has a point there.
  const wpForNames = waypointPins.map((w) => ({
    name: w.name,
    point: { coordinates: [w.longitude, w.latitude] as [number, number] },
  }));
  const endA = endpointName(wpForNames, coords[0]);
  const endB = endpointName(wpForNames, coords[coords.length - 1]);
  const legDest = (dir === "rev" ? endA : endB) ?? (leg === 2 ? tx("the start", "el inicio") : tx("the end", "el final"));
  const fmtMin = (sec: number | null) => (sec == null ? "—" : `≈ ${formatDuration(Math.max(1, Math.round(sec / 60)))}`);
  // Elevation profile in the direction being followed, with your position.
  const prof = dir === "rev" && profile.length > 1 ? reverseProfile(profile) : profile;
  const climb = prof.length > 1 ? nextClimb(prof, alongM / 1000) : null;
  // Height now: the route's terrain profile while on it (steadier than GPS), else GPS.
  const profAlt = prof.length > 1 && offRouteM != null && offRouteM < 60 ? eleAt(prof, alongM / 1000) : null;
  const altNow = profAlt ?? gpsAlt;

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
  const avgSum = movingSecs > 0 ? (walkedM / movingSecs) * 3.6 : null;
  const vsPlan = plannedMin > 0 && elapsedS > 0 ? Math.round(elapsedS / 60 - plannedMin) : null;
  // End-of-walk "hito": steps, pace, climb and altitude of what you actually walked.
  const sumM = walkedM || alongM;
  const stepInfo = bestSteps(steps, sumM);
  const thousands = getLanguage() === "es" ? "." : ",";
  const milestone = stepMilestone(stepInfo.steps);
  const paceSum = sumM >= 100 && movingSecs >= 60 ? formatPace(sumM, movingSecs) : null;
  const avgTotal = elapsedS > 60 && sumM > 0 ? (sumM / elapsedS) * 3.6 : null;
  const myClimb = finished ? walkClimb(track, prof, sumM / 1000) : null;

  return (
    <View style={styles.container}>
      <Stack.Screen options={{ headerShown: false }} />
      <MapView
        ref={mapRef}
        {...mapThemeProps()}
        mapType={googleMapType(mapLayer)}
        style={StyleSheet.absoluteFill}
        initialRegion={region}
        showsUserLocation
        showsMyLocationButton={false}
        showsCompass={false}
        toolbarEnabled={false}
        onPanDrag={() => setFollow(false)}
      >
        {/* Downloaded topographic map: works with no signal at all. */}
        {mapLayer === "standard" && !mapOnline && OFFLINE_MAPS_ENABLED && hasOfflineTiles(id) ? (
          <LocalTile pathTemplate={localTileTemplate()} tileSize={256} zIndex={-1} />
        ) : null}
        <Polyline coordinates={coords} strokeColor={colors.mapTrack} strokeWidth={5} />
        {dogLayer && <TrailDogLayer layer={dogLayer} />}
        {track.length > 1 && (
          <Polyline coordinates={track} strokeColor="#f59e0b" strokeWidth={3} />
        )}
        <EndMarker
          kind={dir === "rev" ? "finish" : "start"}
          {...coords[0]}
          title={dir === "rev" ? t("map.finish") : t("map.start")}
        />
        <EndMarker
          kind={dir === "rev" ? "start" : "finish"}
          {...coords[coords.length - 1]}
          title={dir === "rev" ? t("map.start") : t("map.finish")}
        />
        {myPois.map((pp, i) => (
          <MyPoiMarker
            key={`my-${pp.t}-${i}`}
            latitude={pp.latitude}
            longitude={pp.longitude}
            title={pp.name}
            description={pp.note}
          />
        ))}
        {waypointPins.map((w, i) => (
          <NumMarker
            key={`${w.latitude},${w.longitude},${i}`}
            latitude={w.latitude}
            longitude={w.longitude}
            num={i + 1}
            title={w.name}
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
            bannerKind === "neutral" && { backgroundColor: "#423c35" },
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

      {/* Map / terrain / satellite. Downloaded (no-signal) maps show on "Map". */}
      <MapLayerButton style={{ top: insets.top + 64, left: 12, alignItems: "flex-start" }} />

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
          <Pressable accessibilityRole="button" style={StyleSheet.absoluteFill} onPress={() => setMenuOpen(false)} />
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
            <MenuItem icon="add-circle-outline" label={tx("Add a point here", "Añadir un punto aquí")} onPress={openPoi} />
            <MenuItem
              icon="alert-circle-outline"
              label={tx("Report trail condition", "Avisar del estado del camino")}
              onPress={() => {
                setMenuOpen(false);
                setReportNote("");
                setReportOpen(true);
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
            <MenuItem
              icon={voice ? "volume-high" : "volume-mute"}
              label={voice ? tx("Voice alerts: on", "Avisos por voz: activados") : tx("Voice alerts: off", "Avisos por voz: desactivados")}
              onPress={() => {
                setMenuOpen(false);
                setVoice((v) => {
                  if (v) stopSpeaking();
                  return !v;
                });
              }}
            />
            <MenuItem icon="call" label={t("nav.sos.menu")} onPress={emergency} danger />
          </View>
        </>
      )}

      <Modal visible={reportOpen} transparent animationType="slide" onRequestClose={() => setReportOpen(false)}>
        <Pressable accessibilityRole="button" style={styles.modalBack} onPress={() => setReportOpen(false)} />
        <View style={[styles.sheet, { paddingBottom: insets.bottom + 16, marginBottom: kbH }]}>
          <Text style={styles.preTitle}>{tx("How is the trail here?", "¿Cómo está el camino aquí?")}</Text>
          <View style={styles.kindWrap}>
            {Object.entries(CONDITION_LABELS).map(([k, label]) => (
              <Pressable
                key={k}
                onPress={() => setReportStatus(k)}
                style={[styles.kindChip, reportStatus === k && styles.condOn]}
                accessibilityRole="button"
                accessibilityState={{ selected: reportStatus === k }}
              >
                <Text style={[styles.condText, reportStatus === k && styles.condTextOn]}>{label}</Text>
              </Pressable>
            ))}
          </View>
          <TextInput
            value={reportNote}
            onChangeText={setReportNote}
            placeholder={tx("Details: fallen tree, river crossing, fence…", "Detalles: árbol caído, vado, valla…")}
            placeholderTextColor={colors.textFaint}
            style={styles.input}
            multiline
          />
          <Text style={styles.muted}>
            {tx(
              "Other hikers see it on the route page, with where you are now.",
              "Lo verán otros senderistas en la ficha de la ruta, con el punto donde estás.",
            )}
          </Text>
          <View style={styles.row}>
            <Button title={tx("Cancel", "Cancelar")} variant="secondary" onPress={() => setReportOpen(false)} style={{ flex: 1 }} />
            <Button title={tx("Send", "Enviar")} icon="send" onPress={() => void sendCondition()} style={{ flex: 1 }} />
          </View>
        </View>
      </Modal>

      <Modal visible={poiOpen} transparent animationType="slide" onRequestClose={() => setPoiOpen(false)}>
        <Pressable accessibilityRole="button" style={styles.modalBack} onPress={() => setPoiOpen(false)} />
        <View style={[styles.sheet, { paddingBottom: insets.bottom + 16, marginBottom: kbH }]}>
          <Text style={styles.preTitle}>{tx("Add a point here", "Añadir un punto aquí")}</Text>
          <View style={styles.kindWrap}>
            {POI_KINDS.map((k) => (
              <Pressable
                key={k.key}
                onPress={() => setPoiKind(k.key)}
                style={[styles.kindChip, poiKind === k.key && styles.condOn]}
                accessibilityRole="button"
                accessibilityState={{ selected: poiKind === k.key }}
              >
                <Ionicons
                  name={k.icon as keyof typeof Ionicons.glyphMap}
                  size={16}
                  color={poiKind === k.key ? colors.white : colors.text}
                />
                <Text style={[styles.condText, poiKind === k.key && styles.condTextOn]}>{tx(k.en, k.es)}</Text>
              </Pressable>
            ))}
          </View>
          <TextInput
            value={poiName}
            onChangeText={setPoiName}
            placeholder={tx("Name (optional)", "Nombre (opcional)")}
            placeholderTextColor={colors.textFaint}
            style={styles.input}
          />
          <TextInput
            value={poiNote}
            onChangeText={setPoiNote}
            placeholder={tx("Note: e.g. drinkable water, slippery stones…", "Nota: p. ej. agua potable, piedras resbaladizas…")}
            placeholderTextColor={colors.textFaint}
            style={styles.input}
            multiline
          />
          <Text style={styles.muted}>
            {tx(
              "Saved at your current position. It goes into your GPX and, if the route is yours, onto the route.",
              "Se guarda en tu posición actual. Irá en tu GPX y, si la ruta es tuya, en la propia ruta.",
            )}
          </Text>
          <View style={styles.row}>
            <Button title={tx("Cancel", "Cancelar")} variant="secondary" onPress={() => setPoiOpen(false)} style={{ flex: 1 }} />
            <Button title={tx("Save point", "Guardar punto")} icon="checkmark" onPress={savePoi} style={{ flex: 1 }} />
          </View>
        </View>
      </Modal>

      <View
        style={[
          styles.hud,
          { bottom: (kbH > 0 ? kbH : insets.bottom) + 8 },
          finished && styles.hudTall,
          kbH > 0 && { maxHeight: "55%" },
        ]}
      >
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
            <View style={styles.hito}>
              <View style={styles.hitoIcon}>
                <Ionicons name="footsteps" size={24} color={colors.primary} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.hitoSteps} numberOfLines={1} adjustsFontSizeToFit>
                  {stepInfo.approx ? "≈ " : ""}
                  {formatSteps(stepInfo.steps, thousands)}
                </Text>
                <Text style={styles.hitoUnit} numberOfLines={1}>
                  {tx("steps", "pasos")}
                  {stepInfo.approx ? tx(" (approx.)", " (aprox.)") : ""}
                </Text>
              </View>
              <View style={styles.hitoSep} />
              <View style={{ flex: 1 }}>
                <Text style={styles.hitoSteps} numberOfLines={1} adjustsFontSizeToFit>
                  {formatDistance(sumM / 1000)}
                </Text>
                <Text style={styles.hitoUnit} numberOfLines={1}>
                  {tx("walked", "recorridos")}
                </Text>
              </View>
            </View>
            {milestone && (
              <Text style={styles.hitoBadge}>
                🏅{" "}
                {tx(
                  `Over ${formatSteps(Number(milestone), ",")} steps today!`,
                  `¡Más de ${formatSteps(Number(milestone), ".")} pasos hoy!`,
                )}
              </Text>
            )}
            <View style={styles.sumCard}>
              <SumRow
                items={[
                  { label: tx("Total time", "Tiempo total"), value: formatClock(elapsedS) },
                  { label: tx("Moving", "En marcha"), value: formatClock(movingSecs) },
                  { label: tx("Stopped", "Parado"), value: formatClock(stoppedS) },
                ]}
              />
              <View style={styles.sumDivider} />
              <SumRow
                items={[
                  { label: tx("Avg moving", "Media en marcha"), value: avgSum != null ? formatSpeed(avgSum) : "—" },
                  { label: tx("Avg overall", "Media total"), value: avgTotal != null ? formatSpeed(avgTotal) : "—" },
                  { label: tx("Pace", "Ritmo"), value: paceSum ?? "—" },
                ]}
              />
              <View style={styles.sumDivider} />
              <SumRow
                items={[
                  { label: tx("Climb", "Subida"), value: myClimb ? `+${formatElevation(myClimb.upM)}` : "—" },
                  { label: tx("Descent", "Bajada"), value: myClimb ? `−${formatElevation(myClimb.downM)}` : "—" },
                  {
                    label: tx("Lowest–highest", "Alt. mín–máx"),
                    value: myClimb
                      ? `${formatElevation(myClimb.minM).split(" ")[0]}–${formatElevation(myClimb.maxM).split(" ")[0]}`
                      : "—",
                  },
                ]}
              />
            </View>
            <Text style={styles.sumNote}>
              {[
                deviations === 0
                  ? tx("No detours", "Sin desvíos")
                  : tx(`${deviations} detour(s)`, `${deviations} ${deviations === 1 ? "desvío" : "desvíos"}`),
                vsPlan == null
                  ? null
                  : vsPlan <= 0
                    ? t("nav.sum.faster", { m: Math.abs(vsPlan) })
                    : t("nav.sum.slower", { m: vsPlan }),
              ]
                .filter(Boolean)
                .join(" · ")}
            </Text>
            {track.length > 1 && (
              <View style={styles.legend}>
                <View style={[styles.legendLine, { backgroundColor: colors.mapTrack }]} />
                <Text style={styles.muted}>{t("nav.sum.route")}</Text>
                <View style={[styles.legendLine, { backgroundColor: "#f59e0b" }]} />
                <Text style={styles.muted}>{t("nav.sum.yours")}</Text>
              </View>
            )}

            {PLACES_ENABLED && coords.length > 0 && (
              <Button
                title={tx("What now? Eat or have a drink nearby", "¿Y ahora qué? Comer o tomar algo cerca")}
                icon="restaurant-outline"
                fullWidth
                onPress={() =>
                  router.push({
                    pathname: "/after-route",
                    params: {
                      lat: String(after.lat),
                      lng: String(after.lng),
                      at: String(Date.now()),
                      name: routeName,
                    },
                  })
                }
              />
            )}
            {startMs != null ? (
              <DogDiaryAfter
                entryId={`${id}-${startMs}`}
                startMs={startMs}
                routeId={Number.isFinite(Number(id)) ? Number(id) : id}
                routeName={routeName}
                km={(walkedM || alongM) / 1000}
                climbM={prof.length > 1 ? climbTotals(prof).upM * Math.min(2, (walkedM || alongM) / 1000 / Math.max(0.1, prof[prof.length - 1][0])) : 0}
                durationMin={elapsedS / 60}
                lat={after.lat}
                lng={after.lng}
              />
            ) : null}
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
                {reviewPhotos.length > 0 && (
                  <>
                    <Text style={styles.label}>
                      {tx(
                        `Your photos (${reviewPhotos.length}) — tap ✕ to leave one out`,
                        `Tus fotos (${reviewPhotos.length}): toca ✕ para no subir alguna`,
                      )}
                    </Text>
                    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
                      {reviewPhotos.map((ph) => (
                        <View key={ph.takenAt} style={styles.thumbWrap}>
                          <Image source={{ uri: ph.uri }} style={styles.thumb} />
                          <Text style={styles.thumbKm}>km {(ph.alongM / 1000).toFixed(1)}</Text>
                          <Pressable
                            style={styles.thumbX}
                            onPress={() => dropPhoto(ph)}
                            accessibilityRole="button"
                            accessibilityLabel={tx("Remove photo", "Quitar foto")}
                          >
                            <Ionicons name="close" size={14} color={colors.white} />
                          </Pressable>
                        </View>
                      ))}
                    </ScrollView>
                  </>
                )}
                {uploadProgress && (
                  <View style={{ gap: 4 }}>
                    <Text style={styles.label}>
                      {tx(
                        `Uploading photo ${Math.min(uploadProgress.d + 1, uploadProgress.tot)} of ${uploadProgress.tot}…`,
                        `Subiendo foto ${Math.min(uploadProgress.d + 1, uploadProgress.tot)} de ${uploadProgress.tot}…`,
                      )}
                    </Text>
                    <View style={styles.bar}>
                      <View
                        style={[styles.barFill, { width: `${Math.round((uploadProgress.d / uploadProgress.tot) * 100)}%` }]}
                      />
                    </View>
                    <Text style={styles.muted}>
                      {tx(
                        "You can leave: the rest upload on their own.",
                        "Puedes salir: las que falten se suben solas.",
                      )}
                    </Text>
                  </View>
                )}
                <Button
                  title={pendingCount > 0 ? t("nav.done.mark") : t("nav.done.markOnly")}
                  icon="checkmark-circle"
                  loading={busy && !uploadProgress}
                  disabled={busy}
                  onPress={markDone}
                />
              </>
            )}
            {/* Shareable card */}
            <View ref={cardRef} collapsable={false} style={styles.shareCard}>
              <Text style={styles.shareBrand}>RUMIO · {new Date().toLocaleDateString()}</Text>
              <Text style={styles.shareTitle} numberOfLines={2}>
                {routeName || "Rumio"}
              </Text>
              <Text style={styles.shareBig}>{formatDistance((walkedM || alongM) / 1000)}</Text>
              <View style={styles.shareRow}>
                <Text style={styles.shareStat}>⏱ {formatClock(elapsedS)}</Text>
                {avgSum != null && <Text style={styles.shareStat}>⚡ {formatSpeed(avgSum)}</Text>}
                {myClimb ? (
                  <Text style={styles.shareStat}>⛰ +{formatElevation(myClimb.upM)}</Text>
                ) : (
                  prof.length > 1 && <Text style={styles.shareStat}>⛰ +{climbTotals(prof).upM} m</Text>
                )}
                <Text style={styles.shareStat}>
                  👣 {stepInfo.approx ? "≈" : ""}
                  {formatSteps(stepInfo.steps, thousands)}
                </Text>
                {photoSpotsRef.current.length > 0 && (
                  <Text style={styles.shareStat}>📷 {photoSpotsRef.current.length}</Text>
                )}
              </View>
              {prof.length > 1 && (
                <View style={styles.shareProfile}>
                  {prof
                    .filter((_, i) => i % Math.max(1, Math.floor(prof.length / 40)) === 0)
                    .map(([, e], i, arr) => {
                      const lo = Math.min(...arr.map((x) => x[1]));
                      const hi = Math.max(...arr.map((x) => x[1]));
                      return (
                        <View
                          key={i}
                          style={[styles.shareBar, { height: `${Math.round(15 + ((e - lo) / (hi - lo || 1)) * 85)}%` }]}
                        />
                      );
                    })}
                </View>
              )}
            </View>
            <Button
              title={tx("Share as image", "Compartir como imagen")}
              icon="image-outline"
              onPress={() => void shareCard()}
            />
            <View style={styles.row}>
              <Button
                title={tx("Export GPX", "Exportar GPX")}
                variant="secondary"
                icon="download-outline"
                loading={exporting}
                onPress={() => void exportGpx()}
                style={{ flex: 1 }}
              />
              <Button
                title={tx("Save to my routes", "Guardar en mis rutas")}
                variant="secondary"
                icon="bookmark-outline"
                loading={exporting}
                onPress={() => void saveMyTrack()}
                style={{ flex: 1 }}
              />
            </View>
            <Text style={styles.muted}>
              {tx(
                `GPX with your track, ${waypointPins.length + myPois.length} point(s) of interest and ${photoSpotsRef.current.length} photo spot(s) — ready to share.`,
                `GPX con tu recorrido, ${waypointPins.length + myPois.length} punto(s) de interés y ${photoSpotsRef.current.length} sitio(s) de fotos, listo para compartir.`,
              )}
            </Text>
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
                onPress={leaveDone}
                style={{ flex: 1 }}
              />
            </View>
          </ScrollView>
        ) : (
          <>
            <Pressable
              onPress={() => setCompact((c) => !c)}
              style={styles.grabber}
              hitSlop={10}
              accessibilityRole="button"
              accessibilityLabel={compact ? tx("Show more", "Mostrar más") : tx("Fold the panel", "Plegar el panel")}
            >
              <View style={styles.grabBar} />
            </Pressable>
            {!compact && (
              <View style={styles.headRow}>
                {leg === 1 && walkedM < 300 ? (
                  // Early on only: "I started from the other end". Later, use "Turn back".
                  <Pressable style={styles.dirChip} onPress={reverse} accessibilityRole="button">
                    <Ionicons name="swap-horizontal" size={14} color={colors.primary} />
                    <Text style={styles.dirText}>
                      {dirLabel} · {t("nav.dir.reverse")}
                    </Text>
                  </Pressable>
                ) : (
                  <View style={styles.dirChip}>
                    <Ionicons
                      name={leg === 2 ? "return-down-back" : "arrow-forward"}
                      size={14}
                      color={colors.primary}
                    />
                    <Text style={styles.dirText}>
                      {leg === 2 ? tx("Way back", "De vuelta") : dirLabel}
                      {phase ? ` · ${phase === "out" ? t("nav.phase.out") : t("nav.phase.back")}` : ""}
                    </Text>
                  </View>
                )}
                <View style={styles.headPills}>
                  {offline && (
                    <View style={styles.pill}>
                      <Ionicons name="cloud-offline-outline" size={12} color={colors.textMuted} />
                      <Text style={styles.pillText}>{tx("No signal", "Sin cobertura")}</Text>
                    </View>
                  )}
                  {bgMode && (
                    <View style={styles.pill}>
                      <Ionicons name="lock-closed" size={11} color={colors.textMuted} />
                    </View>
                  )}
                </View>
              </View>
            )}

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
                <Text style={styles.hintText} numberOfLines={2}>
                  {isOff ? t("nav.hint.off") : t(`nav.hint.${hintFor(relBearing)}`)}
                </Text>
              </View>
            )}

            {/* What's left, always saying "to where" — no surprise jumps. */}
            <View style={styles.leftBox}>
              <Text style={styles.leftLabel} numberOfLines={1}>
                {tx(`To ${legDest}`, `Hasta ${legDest}`)}
              </Text>
              <Text style={[styles.leftValue, compact && { fontSize: 24 }]} numberOfLines={1} adjustsFontSizeToFit>
                {formatDistance(remainingM / 1000)} · {fmtMin(legEtaS)}
              </Text>
              {roundTrip && leg === 1 && !compact && (
                <Text style={styles.leftSub}>
                  {tx(
                    `With the way back: ${formatDistance(remainingAllM / 1000)} · ${fmtMin(etaS)}`,
                    `Con la vuelta: ${formatDistance(remainingAllM / 1000)} · ${fmtMin(etaS)}`,
                  )}
                </Text>
              )}
            </View>

            {!compact && (
              <>
                {/* Live numbers, big enough to read while walking. */}
                <View style={styles.strip}>
                  <LiveStat label={tx("Time", "Tiempo")} value={formatClock(elapsedS)} />
                  <LiveStat label={tx("Done", "Hecho")} value={formatDistance(walkedM / 1000)} />
                  <LiveStat
                    label={tx("Steps", "Pasos")}
                    value={steps != null && steps > 0 ? formatSteps(steps, getLanguage() === "es" ? "." : ",") : "—"}
                  />
                  <LiveStat
                    label={roundTrip && leg === 1 ? tx("Back at", "Vuelta") : tx("Arrival", "Llegada")}
                    value={arrival ? clockTime(arrival) : "—"}
                  />
                </View>

                {prof.length > 1 ? (
                  <LiveProfile
                    profile={prof}
                    atKm={alongM / 1000}
                    info={[
                      altNow != null ? formatElevation(altNow) : null,
                      upLeftM != null && upLeftM >= 5
                        ? tx(`+${formatElevation(upLeftM)} to climb`, `+${formatElevation(upLeftM)} por subir`)
                        : null,
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  />
                ) : (
                  <View style={styles.bar} accessibilityRole="progressbar">
                    <View style={[styles.barFill, { width: `${Math.round(progress * 100)}%` }]} />
                    {turn && totalM > 0 && (
                      <View style={[styles.barTick, { left: `${(turn.alongM / totalM) * 100}%` }]} />
                    )}
                  </View>
                )}

                {/* What's coming, most important first, two at most. */}
                {(() => {
                  const ahead: {
                    key: string;
                    icon: keyof typeof Ionicons.glyphMap;
                    color: string;
                    text: string;
                  }[] = [];
                  if (turnDistM != null && turnDistM <= TURN_HINT_M)
                    ahead.push({
                      key: "turn",
                      icon: "return-down-back",
                      color: colors.primary,
                      text: t("nav.turn.in", {
                        d: formatDistance(turnDistM / 1000),
                      }),
                    });
                  if (nextWp)
                    ahead.push({
                      key: "wp",
                      icon: "flag",
                      color: colors.waypoint,
                      text:
                        distToNextM < 25
                          ? `${tx("You're at", "Estás en")}: ${nextWp.name}`
                          : `${nextWp.name} · ${formatDistance(distToNextM / 1000)}`,
                    });
                  if (climb && climb.inKm < 3)
                    ahead.push({
                      key: "climb",
                      icon: "trending-up",
                      color: colors.primary,
                      text:
                        climb.inKm < 0.05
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
                            }),
                    });
                  if (nextPhoto)
                    ahead.push({
                      key: "photo",
                      icon: "camera",
                      color: colors.primary,
                      text:
                        nextPhoto.distM < 25
                          ? tx(`Here: photo by @${nextPhoto.user}`, `Aquí: foto de @${nextPhoto.user}`)
                          : t("nav.photo.near", {
                              d: formatDistance(nextPhoto.distM / 1000),
                              user: nextPhoto.user,
                            }),
                    });
                  return ahead.length > 0 ? (
                    <View style={styles.ahead}>
                      {ahead.slice(0, 2).map((x) => (
                        <View key={x.key} style={styles.aheadRow}>
                          <View style={styles.aheadIcon}>
                            <Ionicons name={x.icon} size={14} color={x.color} />
                          </View>
                          <Text style={styles.aheadText} numberOfLines={1}>
                            {x.text}
                          </Text>
                        </View>
                      ))}
                    </View>
                  ) : null;
                })()}
                {pendingCount > 0 && <Text style={styles.muted}>{t("nav.photo.pending", { n: pendingCount })}</Text>}

                <View style={styles.row}>
                  <Button
                    title={pendingCount > 0 ? `${t("nav.photo")} (${pendingCount})` : t("nav.photo")}
                    icon="camera"
                    onPress={onPhoto}
                    loading={busy}
                    style={{ flex: 1 }}
                  />
                  <Button
                    title={leg === 2 ? tx("Returning", "Volviendo") : tx("Go back", "Volver")}
                    variant="secondary"
                    icon="return-down-back"
                    onPress={turnHere}
                    disabled={leg === 2}
                    style={{ flex: 1 }}
                  />
                  <Button
                    title={tx("Finish", "Terminar")}
                    variant="ink"
                    icon="flag"
                    onPress={finishNow}
                    style={{ flex: 1 }}
                  />
                </View>
              </>
            )}
          </>
        )}
      </View>
    </View>
  );
}

const PROFILE_BARS = 48;

/** Elevation profile drawn with Views: walked part in green, your position marked. */
function LiveProfile({ profile, atKm, info }: { profile: [number, number][]; atKm: number; info: string }) {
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
    return { out, lo, hi, totalKm };
  }, [profile]);
  const kmDone = Math.max(0, Math.min(atKm, bars.totalKm)).toFixed(1);
  return (
    <View>
      <View style={styles.profile} accessibilityLabel="Perfil de altura">
        {bars.out.map((b, i) => (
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
      <View style={styles.profileLabels}>
        <Text style={styles.profileLabel}>{info}</Text>
        <Text style={styles.profileLabel}>
          {tx(
            `${kmDone} of ${formatDistance(bars.totalKm)}`,
            `${kmDone.replace(".", ",")} de ${formatDistance(bars.totalKm)}`,
          )}
        </Text>
      </View>
    </View>
  );
}

function LiveStat({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.liveStat}>
      <Text style={styles.liveStatValue} numberOfLines={1} adjustsFontSizeToFit>
        {value}
      </Text>
      <Text style={styles.liveStatLabel} numberOfLines={1}>
        {label}
      </Text>
    </View>
  );
}

/** One row of the summary card: three numbers in equal columns. */
function SumRow({ items }: { items: { label: string; value: string }[] }) {
  return (
    <View style={styles.sumRow}>
      {items.map((it) => (
        <View key={it.label} style={styles.sumCell}>
          <Text style={styles.sumValue} numberOfLines={1} adjustsFontSizeToFit>
            {it.value}
          </Text>
          <Text style={styles.sumLabel} numberOfLines={1}>
            {it.label}
          </Text>
        </View>
      ))}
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
    paddingVertical: spacing.md + 2,
    borderRadius: radius.lg,
    ...shadows.card,
  },
  bannerText: { color: colors.white, fontWeight: "700", flex: 1 },
  side: { position: "absolute", right: 12, gap: 10 },
  roundBtn: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: "rgba(34,32,29,0.88)",
    alignItems: "center",
    justifyContent: "center",
  },
  hud: {
    position: "absolute",
    left: spacing.lg,
    right: spacing.lg,
    backgroundColor: colors.surface,
    borderRadius: radius.xl,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.lg,
    gap: spacing.md,
    shadowColor: "#3b2a1a",
    shadowOpacity: 0.16,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: -2 },
    elevation: 8,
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
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: colors.ink,
    alignItems: "center",
    justifyContent: "center",
  },
  hintText: { fontSize: 18, fontWeight: "700", color: colors.text, flex: 1, letterSpacing: -0.2 },
  metrics: { flexDirection: "row", justifyContent: "space-around" },
  metric: { alignItems: "center" },
  metricLabel: { fontSize: 12, color: colors.textMuted },
  metricValue: { fontSize: 23, fontWeight: "900", color: colors.text, letterSpacing: -0.3 },
  bar: { height: 8, borderRadius: 4, backgroundColor: colors.border, overflow: "hidden" },
  barFill: { height: 8, backgroundColor: colors.primary },
  barTick: { position: "absolute", top: 0, width: 2, height: 8, backgroundColor: colors.text },
  next: { color: colors.text, fontWeight: "600" },
  arrived: { fontSize: 18, fontWeight: "800", color: colors.primary, textAlign: "center" },
  hudTall: { maxHeight: "70%" },
  shareCard: { backgroundColor: "#bf4e2a", borderRadius: radius.lg, padding: spacing.lg, gap: 6 },
  shareBrand: { color: "rgba(255,255,255,0.8)", fontSize: 11, fontWeight: "800", letterSpacing: 1 },
  shareTitle: { color: "#fff", fontSize: 17, fontWeight: "800" },
  shareBig: { color: "#fff", fontSize: 34, fontWeight: "900" },
  shareRow: { flexDirection: "row", flexWrap: "wrap", gap: 12 },
  shareStat: { color: "#fff", fontSize: 13, fontWeight: "700" },
  shareProfile: { height: 40, flexDirection: "row", alignItems: "flex-end", gap: 1, marginTop: 4 },
  shareBar: { flex: 1, backgroundColor: "rgba(255,255,255,0.75)", borderTopLeftRadius: 2, borderTopRightRadius: 2 },
  thumbWrap: { width: 72, height: 72, borderRadius: 8, overflow: "hidden" },
  thumb: { width: 72, height: 72 },
  thumbKm: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    fontSize: 10,
    color: "#fff",
    backgroundColor: "rgba(0,0,0,0.45)",
    textAlign: "center",
  },
  thumbX: {
    position: "absolute",
    top: 3,
    right: 3,
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: "rgba(0,0,0,0.6)",
    alignItems: "center",
    justifyContent: "center",
  },
  leftBox: { gap: 2 },
  leftLabel: { fontSize: 12, color: colors.textMuted, fontWeight: "600" },
  leftValue: { fontSize: 26, fontWeight: "800", color: colors.text, letterSpacing: -0.5 },
  leftSub: { fontSize: 13, color: colors.textMuted, fontWeight: "600" },
  doneLine: { fontSize: 12, color: colors.textMuted },
  modalBack: { flex: 1, backgroundColor: "rgba(0,0,0,0.35)" },
  sheet: {
    backgroundColor: colors.surface,
    borderTopLeftRadius: radius.lg,
    borderTopRightRadius: radius.lg,
    padding: spacing.lg,
    gap: spacing.md,
  },
  kindWrap: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  kindChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: colors.border,
  },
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
  hito: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    padding: spacing.md,
    borderRadius: radius.lg,
    backgroundColor: colors.primarySurfaceFaint,
    borderWidth: 1,
    borderColor: colors.primaryBorder,
  },
  hitoIcon: {
    width: 48,
    height: 48,
    borderRadius: 24,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.primarySurface,
  },
  hitoSteps: { fontSize: 22, fontWeight: "800", color: colors.text, letterSpacing: -0.4 },
  hitoUnit: { fontSize: 12, color: colors.textMuted },
  hitoSep: {
    width: 1,
    alignSelf: "stretch",
    backgroundColor: colors.primaryBorder,
  },
  hitoBadge: {
    fontSize: 14,
    fontWeight: "800",
    color: colors.primary,
    textAlign: "center",
  },
  sumCard: { borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, paddingHorizontal: 4 },
  sumDivider: { height: 1, backgroundColor: colors.border, marginHorizontal: 12 },
  sumRow: { flexDirection: "row", paddingVertical: 10 },
  sumCell: { flex: 1, alignItems: "center", paddingHorizontal: 4 },
  sumValue: { fontSize: 16, fontWeight: "700", color: colors.text },
  sumLabel: { fontSize: 11, color: colors.textMuted, marginTop: 1 },
  sumNote: { fontSize: 13, color: colors.textMuted, textAlign: "center" },
  grabber: {
    alignSelf: "center",
    paddingHorizontal: 24,
    paddingVertical: 2,
    marginTop: -8,
    marginBottom: -6,
  },
  grabBar: {
    width: 40,
    height: 5,
    borderRadius: 3,
    backgroundColor: colors.borderStrong,
  },
  headPills: { flexDirection: "row", gap: 6, alignItems: "center" },
  pill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 999,
    backgroundColor: colors.chipBg,
  },
  pillText: { fontSize: 11, fontWeight: "700", color: colors.textMuted },
  strip: {
    flexDirection: "row",
    backgroundColor: colors.chipBg,
    borderRadius: radius.md,
    paddingVertical: 8,
  },
  liveStat: { flex: 1, alignItems: "center", paddingHorizontal: 2 },
  liveStatLabel: { fontSize: 11, color: colors.textMuted, marginTop: 1 },
  liveStatValue: { fontSize: 16, fontWeight: "700", color: colors.text },
  ahead: { gap: 6 },
  aheadRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  aheadIcon: {
    width: 24,
    height: 24,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.primarySurfaceFaint,
  },
  aheadText: { flex: 1, fontSize: 13.5, color: colors.text },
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
  profileLabels: {
    flexDirection: "row",
    justifyContent: "space-between",
    marginTop: 3,
  },
  profileLabel: { fontSize: 11, color: colors.textMuted, fontWeight: "600" },
});
