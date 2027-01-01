import { Ionicons } from "@expo/vector-icons";
import { File, Paths } from "expo-file-system";
import { Image } from "expo-image";
import {
  activateKeepAwakeAsync,
  deactivateKeepAwake,
} from "expo-keep-awake";
import * as Location from "expo-location";
import { useRouter } from "expo-router";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  AppState,
  Linking,
  Modal,
  Pressable,
  ScrollView,
  Share,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { MapLayerButton } from "@/components/MapLayerButton";
import { EndMarker, NumMarker } from "@/components/RouteMarkers";
import { LocateButton } from "@/components/LocateButton";
import { googleMapType, useMapLayer } from "@/lib/mapLayer";
import MapView, { Polyline } from "react-native-maps";

import {
  ApiError,
  createRoute,
  completeRoute,
  createWaypoint,
  errorMessage,
  NetworkError,
} from "@/lib/api";
import { mapThemeProps } from "@/lib/mapStyle";
import { API_URL } from "@/lib/config";
import { useAuth } from "@/lib/auth";
import {
  clearDraft,
  loadDraft,
  saveDraft,
  type RecordingDraft,
} from "@/lib/drafts";
import { formatClock, formatDistance, formatElevation, formatPace, formatSpeed } from "@/lib/format";
import { tapMedium } from "@/lib/haptics";
import { RecordingSummary } from "@/components/RecordingSummary";
import { computeActivityStats, trimPoints } from "@/lib/activityStats";
import { RangeSlider } from "@/components/RangeSlider";
import { t, useLang, tx } from "@/lib/i18n";
import { buildGpx, haversine, type TrackPoint } from "@/lib/gpx";
import {
  choosePhoto,
  explainPermission,
  type PickedPhoto,
  PhotoPermissionError,
} from "@/lib/photos";
import {
  requestBackgroundPermission,
  startBackgroundUpdates,
  stopBackgroundUpdates,
  subscribeToLocations,
} from "@/lib/locationTask";
import { MAPS_ENABLED } from "@/lib/maps";
import { LiveTracker } from "@/lib/liveTracking";
import { usePremium } from "@/lib/premium";
import { ACTIVITY_ICONS, ACTIVITY_LABELS } from "@/lib/types";
import { ActivityPicker } from "@/components/ActivityPicker";
import { MapUnavailable } from "@/components/MapUnavailable";
import { TagPrivacyFields } from "@/components/TagPrivacyFields";

type Coord = { latitude: number; longitude: number };

// A point of interest dropped while recording. `point` is [lng, lat] to match
// the API's GeoJSON ordering. Posted to the route after it's uploaded.
type PendingWaypoint = {
  name: string;
  point: [number, number];
  description?: string;
  photo?: PickedPhoto;
};

// Ignore tiny altitude jitter when summing elevation gain. (Accuracy filtering
// happens in the background location task; see lib/locationTask.ts.)
const ELEVATION_NOISE_M = 1;

// Minimum length (metres) before a recording can be uploaded — keeps accidental
// near-zero "blips" out of the feed. Mirrors the backend's MIN_ROUTE_DISTANCE_M
// (the server is the source of truth; this is just a friendlier pre-check).
const MIN_ROUTE_DISTANCE_M = 100;

export default function RecordScreen() {
  const insets = useSafeAreaInsets();
  const mapLayer = useMapLayer();
  const { user } = useAuth();
  const premium = usePremium();
  const router = useRouter();

  // Live tracking (premium): share a live map link while recording.
  const [shareLive, setShareLive] = useState(false);
  const [liveUrl, setLiveUrl] = useState<string | null>(null);
  const liveTracker = useRef<LiveTracker | null>(null);

  const [recording, setRecording] = useState(false);
  const [points, setPoints] = useState<TrackPoint[]>([]);
  const [distanceM, setDistanceM] = useState(0);
  const [elevationM, setElevationM] = useState(0);
  const [elapsed, setElapsed] = useState(0); // seconds
  useLang(); // re-render when the language changes
  // Pause: while paused, fixes are dropped and the clock is frozen.
  const [paused, setPaused] = useState(false);
  const pausedRef = useRef(false);
  // Moving time (stops excluded), a running km counter and the km toast.
  const [movingS, setMovingS] = useState(0);
  const movingRef = useRef(0);
  const lastFixAt = useRef<number | null>(null);
  const distRef = useRef(0);
  const nextKm = useRef(1);
  const lastKmElapsed = useRef(0);
  // Optional crop of the finished track, in metres along it: [start, end].
  const [trim, setTrim] = useState<[number, number] | null>(null);
  const [kmAlert, setKmAlert] = useState<string | null>(null);
  const kmAlertTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [coords, setCoords] = useState<Coord[]>([]);
  // When true, the map camera tracks the latest fix live. Turned off when the
  // user pans the map away, and back on via the follow toggle.
  const [follow, setFollow] = useState(true);
  const [title, setTitle] = useState("");
  const [activity, setActivity] = useState("hiking");
  const [tags, setTags] = useState<string[]>([]);
  const [isPublic, setIsPublic] = useState(true);
  const [uploading, setUploading] = useState(false);
  // True after we rehydrate a recording that was saved on a previous run.
  const [restored, setRestored] = useState(false);

  const [actPicker, setActPicker] = useState(false);
  const [waypoints, setWaypoints] = useState<PendingWaypoint[]>([]);
  const [wpModal, setWpModal] = useState(false);
  const [wpName, setWpName] = useState("");
  const [wpDesc, setWpDesc] = useState("");
  const [wpPhoto, setWpPhoto] = useState<PickedPhoto | null>(null);

  const mapRef = useRef<MapView>(null);
  const lastCoord = useRef<Coord | null>(null);
  const lastAltitude = useRef<number | null>(null);
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);
  const unsubscribe = useRef<(() => void) | null>(null);
  // Wall-clock anchor for elapsed time. Driven by Date.now() rather than a
  // setInterval tick count so it stays correct across OS suspends (background /
  // locked screen). `baseElapsed` carries forward time from a restored draft.
  const startedAt = useRef<number | null>(null);
  const baseElapsed = useRef(0);

  useEffect(
    () => () => {
      // On unmount, detach the listener but leave the background task running
      // if a recording is in progress (the tab can unmount while tracking).
      unsubscribe.current?.();
      if (timer.current) clearInterval(timer.current);
    },
    [],
  );

  // Keep the screen awake while recording so the map and foreground updates
  // aren't suspended by the device idle lock. Background tracking continues
  // regardless; this just keeps the live UI responsive while in hand.
  const KEEP_AWAKE_TAG = "rumio-record";
  useEffect(() => {
    if (!recording) return;
    activateKeepAwakeAsync(KEEP_AWAKE_TAG);
    return () => {
      deactivateKeepAwake(KEEP_AWAKE_TAG);
    };
  }, [recording]);

  // Drive elapsed from wall-clock time so it stays accurate across suspends.
  useEffect(() => {
    if (!recording) return;
    const tick = () => {
      if (startedAt.current == null) return;
      setElapsed(
        baseElapsed.current +
          Math.floor((Date.now() - startedAt.current) / 1000),
      );
    };
    tick();
    timer.current = setInterval(tick, 1000);
    return () => {
      if (timer.current) {
        clearInterval(timer.current);
        timer.current = null;
      }
    };
  }, [recording]);

  // Keep the map camera on the user as new fixes arrive. `followsUserLocation`
  // is iOS-only, so Android needs this manual camera drive. Re-centres only the
  // centre (keeps the user's current zoom) and only while `follow` is on.
  const lastLat = coords[coords.length - 1]?.latitude;
  const lastLng = coords[coords.length - 1]?.longitude;
  useEffect(() => {
    if (!follow || lastLat == null || lastLng == null) return;
    mapRef.current?.animateCamera(
      { center: { latitude: lastLat, longitude: lastLng } },
      { duration: 500 },
    );
  }, [follow, lastLat, lastLng]);

  // Ingest a batch of fixes (from foreground or background delivery) into the
  // live distance/elevation/track state.
  function ingestPoints(batch: TrackPoint[]) {
    if (batch.length === 0 || pausedRef.current) return;
    let addedDistance = 0;
    let addedElevation = 0;
    let addedMoving = 0;
    const newCoords: Coord[] = [];
    for (const p of batch) {
      const c = { latitude: p.latitude, longitude: p.longitude };
      const segD = lastCoord.current ? haversine(lastCoord.current, c) : 0;
      addedDistance += segD;
      if (p.timestamp != null) {
        if (lastFixAt.current != null && lastCoord.current) {
          const dt = (p.timestamp - lastFixAt.current) / 1000;
          if (dt > 0 && dt <= 60 && segD / dt >= 0.3) addedMoving += dt;
        }
        lastFixAt.current = p.timestamp;
      }
      lastCoord.current = c;
      if (p.altitude != null) {
        if (lastAltitude.current != null) {
          const gain = p.altitude - lastAltitude.current;
          if (gain > ELEVATION_NOISE_M) addedElevation += gain;
        }
        lastAltitude.current = p.altitude;
      }
      newCoords.push(c);
    }
    if (addedMoving > 0) {
      movingRef.current += addedMoving;
      setMovingS(movingRef.current);
    }
    if (addedDistance > 0) {
      distRef.current += addedDistance;
      setDistanceM((d) => d + addedDistance);
      checkKm();
    }
    if (addedElevation > 0) setElevationM((e) => e + addedElevation);
    setCoords((prev) => [...prev, ...newCoords]);
    setPoints((prev) => [...prev, ...batch]);
    // Forward fixes to the live-share session (no-op when not sharing).
    liveTracker.current?.push(batch);
  }

  // Announce each completed kilometre with a short toast and a vibration.
  function checkKm() {
    while (distRef.current >= nextKm.current * 1000) {
      const now =
        baseElapsed.current +
        (startedAt.current ? Math.floor((Date.now() - startedAt.current) / 1000) : 0);
      const split = now - lastKmElapsed.current;
      lastKmElapsed.current = now;
      const km = nextKm.current;
      nextKm.current += 1;
      setKmAlert(`${t("rec.kmAlert", { km })} · ${formatClock(split)}`);
      tapMedium();
      if (kmAlertTimer.current) clearTimeout(kmAlertTimer.current);
      kmAlertTimer.current = setTimeout(() => setKmAlert(null), 6000);
    }
  }

  function resetLiveCounters() {
    setTrim(null);
    pausedRef.current = false;
    setPaused(false);
    movingRef.current = 0;
    setMovingS(0);
    lastFixAt.current = null;
    distRef.current = 0;
    nextKm.current = 1;
    lastKmElapsed.current = 0;
    setKmAlert(null);
  }

  function pause() {
    if (!recording || pausedRef.current) return;
    if (startedAt.current != null) {
      baseElapsed.current += Math.floor((Date.now() - startedAt.current) / 1000);
    }
    startedAt.current = null;
    pausedRef.current = true;
    setPaused(true);
    setElapsed(baseElapsed.current);
    tapMedium();
  }

  function resume() {
    if (!pausedRef.current) return;
    pausedRef.current = false;
    // Don't count the distance walked while paused: restart from the next fix.
    lastCoord.current = null;
    lastFixAt.current = null;
    startedAt.current = Date.now();
    setPaused(false);
    tapMedium();
  }

  // Mirror live state into a ref so the mount-time AppState handler can read the
  // latest values without being re-registered on every render.
  const liveRef = useRef({
    recording,
    points,
    waypoints,
    title,
    activity,
    tags,
    isPublic,
    distanceM,
    elevationM,
    elapsed,
  });
  liveRef.current = {
    recording,
    points,
    waypoints,
    title,
    activity,
    tags,
    isPublic,
    distanceM,
    elevationM,
    elapsed,
  };

  function currentDraft(): RecordingDraft {
    return {
      points,
      waypoints,
      title,
      activity,
      tags,
      isPublic,
      distanceM,
      elevationM,
      elapsed,
      savedAt: Date.now(),
    };
  }

  // Restore an unfinished recording saved on a previous run (crash, app kill, or
  // an offline upload that never went through), so a hike is never lost.
  useEffect(() => {
    let active = true;
    loadDraft().then((d) => {
      if (!active || !d || d.points.length < 2) return;
      setPoints(d.points);
      setCoords(
        d.points.map((p) => ({ latitude: p.latitude, longitude: p.longitude })),
      );
      setDistanceM(d.distanceM);
      setElevationM(d.elevationM);
      setElapsed(d.elapsed);
      baseElapsed.current = d.elapsed;
      setWaypoints(d.waypoints);
      setTitle(d.title);
      setActivity(d.activity);
      setTags(d.tags ?? []);
      setIsPublic(d.isPublic ?? true);
      const last = d.points[d.points.length - 1];
      lastCoord.current = { latitude: last.latitude, longitude: last.longitude };
      lastAltitude.current = last.altitude ?? null;
      setRestored(true);
    });
    return () => {
      active = false;
    };
  }, []);

  // Persist the track if the app is backgrounded mid-recording, so an OS suspend
  // or kill can't lose it.
  useEffect(() => {
    const onChange = (next: string) => {
      if (next === "active") return;
      const L = liveRef.current;
      if (!L.recording || L.points.length === 0) return;
      saveDraft({
        points: L.points,
        waypoints: L.waypoints,
        title: L.title,
        activity: L.activity,
        tags: L.tags,
        isPublic: L.isPublic,
        distanceM: L.distanceM,
        elevationM: L.elevationM,
        elapsed: L.elapsed,
        savedAt: Date.now(),
      });
    };
    const subscription = AppState.addEventListener("change", onChange);
    return () => subscription.remove();
  }, []);

  async function start() {
    const { status, canAskAgain } =
      await Location.requestForegroundPermissionsAsync();
    if (status !== "granted") {
      if (canAskAgain) {
        Alert.alert(t("r.permission"), t("r.permissionBody"));
      } else {
        // Permanently denied: the OS won't show the prompt again, so send the
        // user to the app settings to enable it manually.
        Alert.alert(t("r.locOff"), t("r.locOffBody"), [
          { text: t("r.notNow"), style: "cancel" },
          { text: t("r.openSettings"), onPress: () => Linking.openSettings() },
        ]);
      }
      return;
    }

    // Ask for background ("Always") access so tracking continues while the app
    // is backgrounded or the screen is locked — the normal state during a hike.
    // If only foreground access is granted we still record (degraded), so this
    // is best-effort rather than blocking.
    const background = await requestBackgroundPermission();
    if (!background) {
      Alert.alert(t("r.bgOff"), t("r.bgOffBody"), [
        { text: t("r.continue"), style: "cancel" },
        { text: t("r.openSettings"), onPress: () => Linking.openSettings() },
      ]);
    }

    setPoints([]);
    setCoords([]);
    setDistanceM(0);
    setElevationM(0);
    setElapsed(0);
    setWaypoints([]);
    setRestored(false);
    clearDraft();
    resetLiveCounters();
    lastCoord.current = null;
    lastAltitude.current = null;
    startedAt.current = Date.now();
    baseElapsed.current = 0;
    setFollow(true); // a fresh recording should track the user from the start
    setRecording(true);

    // Subscribe to fixes (foreground + background delivery) before starting.
    unsubscribe.current?.();
    unsubscribe.current = subscribeToLocations(ingestPoints);

    const ok = await startBackgroundUpdates();
    if (!ok) {
      await stop();
      Alert.alert(t("r.gpsFail"), t("r.gpsFailBody"));
      return;
    }

    // Premium "share live location": open a tracking session others can watch.
    if (shareLive && premium) {
      try {
        const tracker = new LiveTracker();
        const session = await tracker.start(title.trim() || tx("Live activity", "Actividad en directo"));
        liveTracker.current = tracker;
        setLiveUrl(session.share_url);
      } catch {
        Alert.alert(
          tx("Live sharing unavailable", "Compartir en directo no disponible"),
          tx("Couldn't start live sharing, but your recording is running normally.", "No se pudo empezar a compartir en directo, pero tu grabación sigue normalmente."),
        );
      }
    }
  }

  async function stop() {
    unsubscribe.current?.();
    unsubscribe.current = null;
    await stopBackgroundUpdates();
    if (timer.current) {
      clearInterval(timer.current);
      timer.current = null;
    }
    startedAt.current = null;
    setRecording(false);
    // End the live-share session (flushes any buffered fixes).
    if (liveTracker.current) {
      void liveTracker.current.stop();
      liveTracker.current = null;
    }
    setLiveUrl(null);
    // Persist the finished track immediately so it survives until uploaded.
    if (points.length > 0) saveDraft(currentDraft());
  }

  function discard() {
    resetLiveCounters();
    setPoints([]);
    setCoords([]);
    setDistanceM(0);
    setElevationM(0);
    setElapsed(0);
    setWaypoints([]);
    setTags([]);
    setIsPublic(true);
    setRestored(false);
    clearDraft();
  }

  function shareLiveLink() {
    if (liveUrl) void Share.share({ message: `Follow me live on Rumio: ${liveUrl}` });
  }

  function openWaypoint() {
    if (!lastCoord.current) {
      Alert.alert(t("r.noFix"), t("r.noFixBody"));
      return;
    }
    setWpName("");
    setWpDesc("");
    setWpPhoto(null);
    setWpModal(true);
  }

  async function pickWaypointPhoto() {
    try {
      const picked = await choosePhoto();
      if (picked) setWpPhoto(picked);
    } catch (e) {
      if (e instanceof PhotoPermissionError) explainPermission(e);
    }
  }

  function saveWaypoint() {
    const here = lastCoord.current;
    if (!here) return;
    const name = wpName.trim() || `Waypoint ${waypoints.length + 1}`;
    tapMedium();
    setWaypoints((prev) => [
      ...prev,
      {
        name,
        point: [here.longitude, here.latitude],
        description: wpDesc.trim() || undefined,
        photo: wpPhoto ?? undefined,
      },
    ]);
    setWpModal(false);
  }

  async function upload() {
    if (points.length < 2) {
      Alert.alert(t("r.notEnough"), t("r.notEnoughBody"));
      return;
    }
    const uploadDistanceM = summary?.distanceM ?? distanceM;
    if (uploadDistanceM < MIN_ROUTE_DISTANCE_M) {
      // Keep the draft — the user can resume and keep recording.
      Alert.alert(t("r.tooShort"), t("r.tooShortBody", { m: MIN_ROUTE_DISTANCE_M }));
      return;
    }
    if (!title.trim()) {
      Alert.alert(t("r.titleRequired"), t("r.titleRequiredBody"));
      return;
    }
    setUploading(true);
    const gpx = buildGpx(effectivePoints, title.trim());
    const file = new File(Paths.cache, `rumio-${Date.now()}.gpx`);
    try {
      file.create();
      file.write(gpx);

      // Build a FRESH FormData per attempt so a token-refresh retry re-reads
      // the GPX file instead of re-sending an already-consumed stream.
      const makeForm = () => {
        const form = new FormData();
        // Append the File itself (it is a Blob) — Expo SDK 56 rejects the legacy
        // {uri,name,type} descriptor with "Unsupported FormDataPart implementation".
        form.append("gpx_file", file as unknown as Blob, "recording.gpx");
        form.append("title", title.trim());
        form.append("activity_type", activity);
        form.append("is_public", isPublic ? "true" : "false");
        // DRF reads repeated multipart keys as a list for the tags ArrayField.
        tags.forEach((t) => form.append("tags", t));
        return form;
      };

      const route = await createRoute(makeForm);
      // You just walked it: it goes under "Hechas", not "Por hacer".
      void completeRoute(route.id).catch(() => undefined);
      // Attach any waypoints dropped during the recording. Best-effort: a failed
      // waypoint shouldn't block opening the freshly created route.
      await Promise.allSettled(
        waypoints.map((w) =>
          createWaypoint(route.id, {
            name: w.name,
            point: w.point,
            description: w.description,
            photo: w.photo,
          }),
        ),
      );
      clearDraft();
      discard();
      setTitle("");
      router.push(`/route/${route.id}`);
    } catch (err) {
      // Keep the recording safe on disk so it's never lost, whatever went wrong.
      saveDraft(currentDraft());
      if (err instanceof ApiError) {
        // The server responded — surface the real reason instead of "offline".
        if (err.status === 401) {
          Alert.alert(
            tx("Session expired", "La sesión ha caducado"),
            tx("Please log out and back in (Profile → Log out), then tap Upload again — your recording is saved.", "Cierra sesión y vuelve a entrar (Perfil → Cerrar sesión) y pulsa Subir otra vez: tu grabación está guardada."),
          );
        } else if (err.status >= 500 || err.status === 502 || err.status === 503) {
          Alert.alert(
            tx("Server is waking up", "El servidor se está despertando"),
            tx("The Rumio server didn't respond (it may be starting up). Your recording is saved — tap Upload again in a moment.", "El servidor de Rumio no respondió (puede estar arrancando). Tu grabación está guardada: pulsa Subir otra vez en un momento."),
          );
        } else {
          Alert.alert(
            tx("Upload failed", "No se pudo subir"),
            errorMessage(err, tx("The server rejected the upload.", "El servidor rechazó la subida.")),
          );
        }
      } else {
        // No HTTP response at all (network/DNS/TLS, our timeout, or a local
        // failure before the request). Surface the *real* underlying reason and
        // the API being hit so a failing build is actually diagnosable instead
        // of always reading "offline".
        const detail =
          err instanceof NetworkError
            ? err.timeout
              ? "request timed out"
              : err.message
            : err instanceof Error
              ? `${err.name}: ${err.message}`
              : String(err);
        Alert.alert(
          "Couldn't reach the server",
          `Your recording is saved — tap Upload again to retry.\n\nReason: ${detail}\nAPI: ${API_URL}`,
        );
      }
    } finally {
      // Always remove the temporary GPX from the cache, success or not.
      try {
        file.delete();
      } catch {
        /* file may not exist if creation failed */
      }
      setUploading(false);
    }
  }

  // --- Derived live values ---
  const lastPt = points[points.length - 1];
  const liveAltitude =
    lastPt?.altitude != null ? formatElevation(lastPt.altitude) : "—";
  const liveSpeed = (() => {
    // Average over the last few fixes so a single noisy fix doesn't jump around.
    const win = points.slice(-5);
    if (win.length < 2) return "—";
    const t0 = win[0].timestamp;
    const t1 = win[win.length - 1].timestamp;
    if (t0 == null || t1 == null || t1 <= t0) return "—";
    let d = 0;
    for (let i = 1; i < win.length; i++) d += haversine(win[i - 1], win[i]);
    return formatSpeed((d / ((t1 - t0) / 1000)) * 3.6);
  })();
  const toStart =
    coords.length > 1
      ? formatDistance(haversine(coords[0], coords[coords.length - 1]) / 1000)
      : "—";

  // --- Summary values (hooks must stay above the login gate) ---
  const isStopped = !recording && points.length > 0;
  // The track as it will be saved: the recording with any crop applied.
  const effectivePoints = useMemo(
    () => (isStopped && trim ? trimPoints(points, trim[0], trim[1]) : points),
    [isStopped, trim, points],
  );
  const effectiveCoords = useMemo(
    () =>
      isStopped && trim
        ? effectivePoints.map((p) => ({ latitude: p.latitude, longitude: p.longitude }))
        : coords,
    [isStopped, trim, effectivePoints, coords],
  );
  const summary = useMemo(
    () => (isStopped ? computeActivityStats(effectivePoints) : null),
    [isStopped, effectivePoints],
  );
  // Length of the whole recording measured the same way trimPoints measures it
  // (fix to fix). The live counter skips distance covered while paused, so it
  // can be shorter and must not be used for the crop slider.
  const trackM = useMemo(
    () => (isStopped ? computeActivityStats(points).distanceM : 0),
    [isStopped, points],
  );
  // Frame the whole track on the map once the recording is stopped.
  useEffect(() => {
    if (!isStopped || coords.length < 2) return;
    mapRef.current?.fitToCoordinates(coords, {
      edgePadding: { top: 60, right: 40, bottom: 40, left: 40 },
      animated: true,
    });
  }, [isStopped, coords]);

  if (!user) {
    return (
      <View style={styles.center}>
        <Ionicons name="lock-closed-outline" size={40} color="#a39787" />
        <Text style={styles.gateText}>{tx("Log in to record and upload routes.", "Inicia sesión para grabar y subir rutas.")}</Text>
        <Pressable accessibilityRole="button" style={styles.primaryBtn} onPress={() => router.push("/login")}>
          <Text style={styles.primaryBtnText}>{tx("Log in", "Entrar")}</Text>
        </Pressable>
      </View>
    );
  }

  const stopped = !recording && points.length > 0;
  const waypointCoords = waypoints.map((w) => ({
    latitude: w.point[1],
    longitude: w.point[0],
    name: w.name,
  }));

  return (
    <View style={styles.container}>
      {MAPS_ENABLED ? (
        <>
          <MapView
            {...mapThemeProps()}
            mapType={googleMapType(mapLayer)}
            ref={mapRef}
            style={styles.map}
            showsUserLocation
            // Camera-follow is driven manually by the effect above (works on
            // both platforms); the iOS-only `followsUserLocation` is omitted so
            // the two don't fight over the camera.
            // Our own locate button (below) instead of Google's grey square;
            // while recording the follow toggle replaces it.
            showsMyLocationButton={false}
            toolbarEnabled={false}
            // Any manual pan means the user wants to look around: stop following.
            onPanDrag={() => setFollow(false)}
            initialRegion={{
              latitude: coords[0]?.latitude ?? 40.4168,
              longitude: coords[0]?.longitude ?? -3.7038,
              latitudeDelta: 0.02,
              longitudeDelta: 0.02,
            }}
          >
            <Polyline coordinates={effectiveCoords} strokeColor="#bf4e2a" strokeWidth={4} />
            {stopped && effectiveCoords.length > 1 && (
              <EndMarker kind="start" {...effectiveCoords[0]} title={t("map.start")} />
            )}
            {stopped && summary && effectiveCoords.length > 1 && summary.kind === "out_and_back" && effectiveCoords[summary.turnIndex] && (
              <EndMarker
                kind="turn"
                {...effectiveCoords[summary.turnIndex]}
                title={t("map.turnAt", { km: (summary.turnDistanceM / 1000).toFixed(1) })}
              />
            )}
            {stopped && effectiveCoords.length > 1 && (
              <EndMarker kind="finish" {...effectiveCoords[effectiveCoords.length - 1]} title={t("map.finish")} />
            )}
            {waypointCoords.map((w, i) => (
              <NumMarker
                key={`${w.latitude},${w.longitude},${i}`}
                latitude={w.latitude}
                longitude={w.longitude}
                num={i + 1}
                title={w.name}
              />
            ))}
          </MapView>
          <MapLayerButton style={{ top: recording ? 64 : 12, right: 12 }} />
          {!recording && <LocateButton mapRef={mapRef} style={{ top: 64, right: 12 }} />}
          {recording && kmAlert && (
            <View style={styles.kmToast} pointerEvents="none">
              <Ionicons name="flag" size={14} color="#fff" />
              <Text style={styles.kmToastText}>{kmAlert}</Text>
            </View>
          )}
          {recording && (
            <Pressable
              style={styles.followBtn}
              onPress={() => setFollow((f) => !f)}
              accessibilityRole="button"
              accessibilityLabel={
                follow ? tx("Stop following my location", "Dejar de seguirme") : tx("Follow my location", "Seguir mi posición")
              }
            >
              <Ionicons
                name={follow ? "navigate" : "navigate-outline"}
                size={22}
                color={follow ? "#bf4e2a" : "#746a5e"}
              />
            </Pressable>
          )}
        </>
      ) : (
        <MapUnavailable
          style={styles.map}
          message={t("r.mapUnavailable")}
        />
      )}

      <ScrollView
        style={styles.panel}
        contentContainerStyle={styles.panelContent}
        keyboardShouldPersistTaps="handled"
      >
        {restored && stopped && (
          <View style={styles.restoredBanner}>
            <Ionicons name="save-outline" size={16} color="#bf4e2a" />
            <Text style={styles.restoredText}>
              {t("r.restored")}
            </Text>
          </View>
        )}
        {recording && paused && (
          <View style={styles.pausedBanner}>
            <Ionicons name="pause-circle" size={16} color="#b45309" />
            <Text style={styles.pausedText}>{t("rec.paused")}</Text>
          </View>
        )}
        <View style={styles.metrics}>
          <Metric label={t("rec.distance")} value={formatDistance(distanceM / 1000)} />
          <Metric label={t("rec.time")} value={formatClock(elapsed)} />
          <Metric label={t("rec.moving")} value={formatClock(movingS)} />
        </View>
        <View style={styles.metrics}>
          <Metric label={t("rec.speed")} value={liveSpeed} />
          <Metric label={t("rec.altitude")} value={liveAltitude} />
          <Metric label={t("rec.gain")} value={formatElevation(elevationM)} />
        </View>
        {recording && (
          <View style={styles.metrics}>
            <Metric label={t("rec.toStart")} value={toStart} />
            <Metric label={t("rec.pace")} value={formatPace(distanceM, movingS || elapsed)} />
          </View>
        )}

        {!recording && points.length === 0 && (
          <>
            <Pressable
              style={styles.liveRow}
              onPress={premium ? undefined : () => router.push("/premium")}
              disabled={premium}
              accessibilityRole="button"
            >
              <View style={styles.liveRowText}>
                <Text style={styles.liveLabel}>
                  {t("r.shareLive")}{premium ? "" : " (Premium)"}
                </Text>
                <Text style={styles.liveHint}>
                  {t("r.shareLiveHint")}
                </Text>
              </View>
              {premium ? (
                <Switch
                  value={shareLive}
                  onValueChange={setShareLive}
                  accessibilityLabel={t("r.shareLive")}
                  trackColor={{ true: "#bf4e2a" }}
                />
              ) : (
                <Ionicons name="lock-closed" size={18} color="#746a5e" />
              )}
            </Pressable>
            <Pressable accessibilityRole="button" style={styles.primaryBtn} onPress={start}>
              <Ionicons name="play" size={18} color="#fff" />
              <Text style={styles.primaryBtnText}>{t("r.start")}</Text>
            </Pressable>
            <Pressable accessibilityRole="button" onPress={() => router.push("/planner")}>
              <Text style={styles.planLink}>{t("r.orPlan")}</Text>
            </Pressable>
            <Pressable accessibilityRole="button" onPress={() => router.push("/import-gpx")}>
              <Text style={styles.planLink}>{t("r.orImport")}</Text>
            </Pressable>
          </>
        )}

        {recording && liveUrl && (
          <Pressable accessibilityRole="button"
            style={[styles.primaryBtn, styles.waypointBtn]}
            onPress={shareLiveLink}
          >
            <Ionicons name="share-social-outline" size={18} color="#bf4e2a" />
            <Text style={styles.waypointBtnText}>{t("r.shareLink")}</Text>
          </Pressable>
        )}

        {recording && (
          <View style={styles.recordRow}>
            <Pressable accessibilityRole="button"
              style={[styles.primaryBtn, styles.waypointBtn]}
              onPress={openWaypoint}
            >
              <Ionicons name="flag" size={18} color="#bf4e2a" />
              <Text style={styles.waypointBtnText}>
                {t("rec.waypoint")}{waypoints.length > 0 ? ` (${waypoints.length})` : ""}
              </Text>
            </Pressable>
            <Pressable
              style={[styles.primaryBtn, styles.waypointBtn]}
              onPress={paused ? resume : pause}
              accessibilityRole="button"
              accessibilityLabel={paused ? t("rec.resume") : t("rec.pause")}
            >
              <Ionicons name={paused ? "play" : "pause"} size={18} color="#bf4e2a" />
              <Text style={styles.waypointBtnText}>
                {paused ? t("rec.resume") : t("rec.pause")}
              </Text>
            </Pressable>
            <Pressable accessibilityRole="button" style={[styles.primaryBtn, styles.stopBtn]} onPress={stop}>
              <Ionicons name="stop" size={18} color="#fff" />
              <Text style={styles.primaryBtnText}>{t("rec.stop")}</Text>
            </Pressable>
          </View>
        )}

        {stopped && <RecordingSummary points={effectivePoints} elapsedS={elapsed} />}

        {stopped && trackM > 2 * MIN_ROUTE_DISTANCE_M && (
          <View style={styles.trimCard}>
            <Text style={styles.trimTitle}>{t("trim.title")}</Text>
            <Text style={styles.trimHint}>{t("trim.hint")}</Text>
            <RangeSlider
              min={0}
              max={Math.round(trackM)}
              step={10}
              lower={trim ? trim[0] : 0}
              upper={trim ? trim[1] : Math.round(trackM)}
              formatValue={(v) => formatDistance(v / 1000)}
              onChange={(lo, up) => {
                // Always keep at least the minimum route length.
                if (up - lo < MIN_ROUTE_DISTANCE_M) return;
                setTrim(lo <= 0 && up >= Math.round(trackM) ? null : [lo, up]);
              }}
            />
            {trim && (
              <Pressable onPress={() => setTrim(null)} accessibilityRole="button">
                <Text style={styles.trimReset}>{t("trim.reset")}</Text>
              </Pressable>
            )}
          </View>
        )}

        {stopped && (
          <View style={styles.form}>
            {waypoints.length > 0 && (
              <Text style={styles.waypointNote}>
                {t("r.wpNote", { n: waypoints.length })}
              </Text>
            )}
            <TextInput
              style={styles.input}
              placeholder={t("r.routeTitle")}
              value={title}
              onChangeText={setTitle}
            />
            <Pressable
              style={styles.activitySelect}
              onPress={() => setActPicker(true)}
              accessibilityRole="button"
              accessibilityLabel={tx(`Activity: ${ACTIVITY_LABELS[activity]}. Tap to change.`, `Actividad: ${ACTIVITY_LABELS[activity]}. Pulsa para cambiarla.`)}
            >
              <View style={styles.activitySelectLeft}>
                <Ionicons name={ACTIVITY_ICONS[activity]} size={20} color="#bf4e2a" />
                <Text style={styles.activitySelectText}>{ACTIVITY_LABELS[activity]}</Text>
              </View>
              <Ionicons name="chevron-down" size={18} color="#746a5e" />
            </Pressable>
            <TagPrivacyFields
              tags={tags}
              onToggleTag={(slug) =>
                setTags((prev) =>
                  prev.includes(slug)
                    ? prev.filter((t) => t !== slug)
                    : [...prev, slug],
                )
              }
              isPublic={isPublic}
              onChangePublic={setIsPublic}
            />
            <Pressable accessibilityRole="button" style={styles.primaryBtn} onPress={upload} disabled={uploading}>
              {uploading ? (
                <ActivityIndicator color="#fff" />
              ) : (
                <>
                  <Ionicons name="cloud-upload-outline" size={18} color="#fff" />
                  <Text style={styles.primaryBtnText}>{t("r.upload")}</Text>
                </>
              )}
            </Pressable>
            <Pressable accessibilityRole="button" onPress={discard}>
              <Text style={styles.discard}>{t("r.discard")}</Text>
            </Pressable>
          </View>
        )}
      </ScrollView>

      <Modal visible={wpModal} transparent animationType="fade" onRequestClose={() => setWpModal(false)}>
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>{t("r.wpTitle")}</Text>
            <TextInput
              style={styles.input}
              placeholder={tx("e.g. Summit, Water source, Junction", "p. ej. Cima, Fuente, Cruce")}
              value={wpName}
              onChangeText={setWpName}
              autoFocus
              onSubmitEditing={saveWaypoint}
              returnKeyType="done"
            />
            <TextInput
              style={[styles.input, styles.wpDescInput]}
              placeholder={tx("Description (optional)", "Descripción (opcional)")}
              value={wpDesc}
              onChangeText={setWpDesc}
              multiline
            />
            {wpPhoto ? (
              <Image source={{ uri: wpPhoto.uri }} style={styles.wpPhotoPreview} contentFit="cover" />
            ) : null}
            <Pressable accessibilityRole="button" style={styles.wpPhotoBtn} onPress={pickWaypointPhoto}>
              <Ionicons name="camera-outline" size={16} color="#bf4e2a" />
              <Text style={styles.wpPhotoBtnText}>
                {wpPhoto ? tx("Change photo", "Cambiar foto") : tx("Add photo", "Añadir foto")}
              </Text>
            </Pressable>
            <View style={styles.modalActions}>
              <Pressable accessibilityRole="button" onPress={() => setWpModal(false)}>
                <Text style={styles.modalCancel}>{t("r.cancel")}</Text>
              </Pressable>
              <Pressable accessibilityRole="button" style={styles.modalSave} onPress={saveWaypoint}>
                <Text style={styles.primaryBtnText}>{t("r.save")}</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>

      <Modal
        visible={actPicker}
        transparent
        animationType="slide"
        onRequestClose={() => setActPicker(false)}
      >
        <Pressable accessibilityRole="button" style={styles.actBackdrop} onPress={() => setActPicker(false)}>
          <Pressable accessibilityRole="button" style={[styles.actSheet, { paddingBottom: Math.max(insets.bottom, 16) + 16 }]} onPress={(e) => e.stopPropagation()}>
            <View style={styles.actHeader}>
              <Text style={styles.modalTitle}>{t("r.selectActivity")}</Text>
              <Pressable accessibilityRole="button" onPress={() => setActPicker(false)} accessibilityLabel={tx("Close", "Cerrar")}>
                <Ionicons name="close" size={22} color="#746a5e" />
              </Pressable>
            </View>
            <ActivityPicker
              value={activity}
              onSelect={(key) => {
                setActivity(key);
                setActPicker(false);
              }}
            />
          </Pressable>
        </Pressable>
      </Modal>
    </View>
  );
}

function Metric({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.metric}>
      <Text style={styles.metricLabel}>{label}</Text>
      <Text style={styles.metricValue}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#fff" },
  center: { flex: 1, alignItems: "center", justifyContent: "center", gap: 12, padding: 24 },
  gateText: { color: "#5f574d", fontSize: 16, textAlign: "center" },
  map: { flex: 1 },
  followBtn: {
    position: "absolute",
    top: 12,
    right: 12,
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: "#fff",
    alignItems: "center",
    justifyContent: "center",
    shadowColor: "#000",
    shadowOpacity: 0.2,
    shadowRadius: 3,
    shadowOffset: { width: 0, height: 1 },
    elevation: 3,
  },
  panel: { maxHeight: "60%", borderTopWidth: 1, borderTopColor: "#e8dfd2" },
  panelContent: { padding: 16, gap: 12 },
  restoredBanner: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    backgroundColor: "#fbf1ea",
    borderWidth: 1,
    borderColor: "#efc9b5",
    borderRadius: 10,
    padding: 10,
  },
  restoredText: { flex: 1, color: "#bf4e2a", fontSize: 13, fontWeight: "600" },
  metrics: { flexDirection: "row", justifyContent: "space-between" },
  trimCard: {
    backgroundColor: "#fff",
    borderRadius: 14,
    borderWidth: 1,
    borderColor: "#e8dfd2",
    padding: 14,
    gap: 6,
  },
  trimTitle: { fontSize: 14, fontWeight: "700", color: "#22201d" },
  trimHint: { fontSize: 12, color: "#746a5e" },
  trimReset: { color: "#bf4e2a", fontWeight: "700", fontSize: 13 },
  pausedBanner: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    alignSelf: "center",
    backgroundColor: "#fef3c7",
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 4,
  },
  pausedText: { color: "#b45309", fontWeight: "700", fontSize: 12 },
  kmToast: {
    position: "absolute",
    top: 12,
    left: 12,
    right: 64,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    backgroundColor: "rgba(17,24,39,0.92)",
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  kmToastText: { color: "#fff", fontWeight: "700", fontSize: 13 },
  metric: { alignItems: "center", flex: 1 },
  metricLabel: { fontSize: 12, color: "#746a5e", textAlign: "center" },
  metricValue: { fontSize: 19, fontWeight: "800", color: "#22201d", textAlign: "center" },
  primaryBtn: {
    flexDirection: "row",
    gap: 8,
    backgroundColor: "#bf4e2a",
    paddingVertical: 14,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
  },
  recordRow: { flexDirection: "row", gap: 12 },
  waypointBtn: {
    flex: 1,
    backgroundColor: "#fff",
    borderWidth: 1,
    borderColor: "#bf4e2a",
  },
  waypointBtnText: { color: "#bf4e2a", fontWeight: "700", fontSize: 16 },
  stopBtn: { flex: 1, backgroundColor: "#dc2626" },
  primaryBtnText: { color: "#fff", fontWeight: "700", fontSize: 16 },
  planLink: { color: "#bf4e2a", fontWeight: "600", textAlign: "center", paddingVertical: 8 },
  liveRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    borderWidth: 1,
    borderColor: "#e8dfd2",
    borderRadius: 10,
    padding: 12,
  },
  liveRowText: { flex: 1 },
  liveLabel: { fontSize: 15, fontWeight: "700", color: "#22201d" },
  liveHint: { fontSize: 12, color: "#746a5e", marginTop: 2 },
  form: { gap: 10 },
  waypointNote: { color: "#bf4e2a", fontSize: 13, fontWeight: "600" },
  input: {
    color: "#22201d",
    height: 44,
    borderWidth: 1,
    borderColor: "#e8dfd2",
    borderRadius: 10,
    paddingHorizontal: 14,
    fontSize: 15,
  },
  activitySelect: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    height: 44,
    borderWidth: 1,
    borderColor: "#e8dfd2",
    borderRadius: 10,
    paddingHorizontal: 14,
  },
  activitySelectLeft: { flexDirection: "row", alignItems: "center", gap: 8 },
  activitySelectText: { fontSize: 15, color: "#22201d", fontWeight: "600" },
  discard: { textAlign: "center", color: "#dc2626", paddingVertical: 6 },
  modalBackdrop: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.4)",
    justifyContent: "center",
    padding: 24,
  },
  modalCard: {
    backgroundColor: "#fff",
    borderRadius: 14,
    padding: 18,
    gap: 12,
  },
  modalTitle: { fontSize: 17, fontWeight: "800", color: "#22201d" },
  wpDescInput: { minHeight: 64, textAlignVertical: "top", paddingTop: 10 },
  wpPhotoPreview: { width: "100%", height: 140, borderRadius: 10, backgroundColor: "#eae2d5" },
  wpPhotoBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    alignSelf: "flex-start",
    borderWidth: 1,
    borderColor: "#bf4e2a",
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  wpPhotoBtnText: { color: "#bf4e2a", fontWeight: "600" },
  modalActions: { flexDirection: "row", alignItems: "center", justifyContent: "flex-end", gap: 18 },
  modalCancel: { color: "#746a5e", fontWeight: "600" },
  modalSave: {
    backgroundColor: "#bf4e2a",
    paddingHorizontal: 22,
    paddingVertical: 10,
    borderRadius: 10,
  },
  actBackdrop: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.4)",
    justifyContent: "flex-end",
  },
  actSheet: {
    backgroundColor: "#fff",
    borderTopLeftRadius: 16,
    borderTopRightRadius: 16,
    padding: 16,
    paddingBottom: 32,
  },
  actHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 16,
  },
});
