import { Ionicons } from "@expo/vector-icons";
import { File, Paths } from "expo-file-system";
import { Image } from "expo-image";
import {
  activateKeepAwakeAsync,
  deactivateKeepAwake,
} from "expo-keep-awake";
import * as Location from "expo-location";
import { useRouter } from "expo-router";
import { useEffect, useRef, useState } from "react";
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
import MapView, { Marker, Polyline } from "react-native-maps";

import {
  ApiError,
  createRoute,
  createWaypoint,
  errorMessage,
  NetworkError,
} from "@/lib/api";
import { API_URL } from "@/lib/config";
import { useAuth } from "@/lib/auth";
import {
  clearDraft,
  loadDraft,
  saveDraft,
  type RecordingDraft,
} from "@/lib/drafts";
import { formatClock, formatDistance, formatPace } from "@/lib/format";
import { tapMedium } from "@/lib/haptics";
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
    if (batch.length === 0) return;
    let addedDistance = 0;
    let addedElevation = 0;
    const newCoords: Coord[] = [];
    for (const p of batch) {
      const c = { latitude: p.latitude, longitude: p.longitude };
      if (lastCoord.current) addedDistance += haversine(lastCoord.current, c);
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
    if (addedDistance > 0) setDistanceM((d) => d + addedDistance);
    if (addedElevation > 0) setElevationM((e) => e + addedElevation);
    setCoords((prev) => [...prev, ...newCoords]);
    setPoints((prev) => [...prev, ...batch]);
    // Forward fixes to the live-share session (no-op when not sharing).
    liveTracker.current?.push(batch);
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
        Alert.alert(
          "Permission needed",
          "Location access is required to record a route."
        );
      } else {
        // Permanently denied: the OS won't show the prompt again, so send the
        // user to the app settings to enable it manually.
        Alert.alert(
          "Location is off",
          "Enable location access for Rumio in Settings to record a route.",
          [
            { text: "Not now", style: "cancel" },
            { text: "Open settings", onPress: () => Linking.openSettings() },
          ]
        );
      }
      return;
    }

    // Ask for background ("Always") access so tracking continues while the app
    // is backgrounded or the screen is locked — the normal state during a hike.
    // If only foreground access is granted we still record (degraded), so this
    // is best-effort rather than blocking.
    const background = await requestBackgroundPermission();
    if (!background) {
      Alert.alert(
        "Background location off",
        "For accurate tracking with your phone locked or in your pocket, allow location access “All the time” in Settings. Recording will continue while the app is open.",
        [
          { text: "Continue", style: "cancel" },
          { text: "Open settings", onPress: () => Linking.openSettings() },
        ]
      );
    }

    setPoints([]);
    setCoords([]);
    setDistanceM(0);
    setElevationM(0);
    setElapsed(0);
    setWaypoints([]);
    setRestored(false);
    clearDraft();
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
      Alert.alert(
        "Couldn't start GPS",
        "Location tracking is unavailable right now. Please try again.",
      );
      return;
    }

    // Premium "share live location": open a tracking session others can watch.
    if (shareLive && premium) {
      try {
        const tracker = new LiveTracker();
        const session = await tracker.start(title.trim() || "Live activity");
        liveTracker.current = tracker;
        setLiveUrl(session.share_url);
      } catch {
        Alert.alert(
          "Live sharing unavailable",
          "Couldn't start live sharing, but your recording is running normally.",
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
      Alert.alert("No fix yet", "Wait for a GPS fix before dropping a waypoint.");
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
      Alert.alert("Not enough data", "Record at least a few seconds of movement.");
      return;
    }
    if (distanceM < MIN_ROUTE_DISTANCE_M) {
      // Keep the draft — the user can resume and keep recording.
      Alert.alert(
        "Route too short",
        `Keep recording — a route needs at least ${MIN_ROUTE_DISTANCE_M} m before you can save it.`,
      );
      return;
    }
    if (!title.trim()) {
      Alert.alert("Title required", "Give your route a title.");
      return;
    }
    setUploading(true);
    const gpx = buildGpx(points, title.trim());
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
            "Session expired",
            "Please log out and back in (Profile → Log out), then tap Upload again — your recording is saved.",
          );
        } else if (err.status >= 500 || err.status === 502 || err.status === 503) {
          Alert.alert(
            "Server is waking up",
            "The Rumio server didn't respond (it may be starting up). Your recording is saved — tap Upload again in a moment.",
          );
        } else {
          Alert.alert(
            "Upload failed",
            errorMessage(err, "The server rejected the upload."),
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

  if (!user) {
    return (
      <View style={styles.center}>
        <Ionicons name="lock-closed-outline" size={40} color="#9ca3af" />
        <Text style={styles.gateText}>Log in to record and upload routes.</Text>
        <Pressable style={styles.primaryBtn} onPress={() => router.push("/login")}>
          <Text style={styles.primaryBtnText}>Log in</Text>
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
            ref={mapRef}
            style={styles.map}
            showsUserLocation
            // Camera-follow is driven manually by the effect above (works on
            // both platforms); the iOS-only `followsUserLocation` is omitted so
            // the two don't fight over the camera.
            // Hide the native re-centre button while recording — the follow
            // toggle below replaces it.
            showsMyLocationButton={!recording}
            // Any manual pan means the user wants to look around: stop following.
            onPanDrag={() => setFollow(false)}
            initialRegion={{
              latitude: coords[0]?.latitude ?? 40.4168,
              longitude: coords[0]?.longitude ?? -3.7038,
              latitudeDelta: 0.02,
              longitudeDelta: 0.02,
            }}
          >
            <Polyline coordinates={coords} strokeColor="#15803d" strokeWidth={4} />
            {coords.length > 0 && <Marker coordinate={coords[coords.length - 1]} />}
            {waypointCoords.map((w, i) => (
              <Marker
                key={`${w.latitude},${w.longitude},${i}`}
                coordinate={{ latitude: w.latitude, longitude: w.longitude }}
                title={w.name}
                pinColor="#f59e0b"
              />
            ))}
          </MapView>
          {recording && (
            <Pressable
              style={styles.followBtn}
              onPress={() => setFollow((f) => !f)}
              accessibilityRole="button"
              accessibilityLabel={
                follow ? "Stop following my location" : "Follow my location"
              }
            >
              <Ionicons
                name={follow ? "navigate" : "navigate-outline"}
                size={22}
                color={follow ? "#15803d" : "#6b7280"}
              />
            </Pressable>
          )}
        </>
      ) : (
        <MapUnavailable
          style={styles.map}
          message="Map preview unavailable — recording still works."
        />
      )}

      <ScrollView
        style={styles.panel}
        contentContainerStyle={styles.panelContent}
        keyboardShouldPersistTaps="handled"
      >
        {restored && stopped && (
          <View style={styles.restoredBanner}>
            <Ionicons name="save-outline" size={16} color="#15803d" />
            <Text style={styles.restoredText}>
              Restored your last recording — finish and upload it below.
            </Text>
          </View>
        )}
        <View style={styles.metrics}>
          <Metric label="Distance" value={formatDistance(distanceM / 1000)} />
          <Metric label="Time" value={formatClock(elapsed)} />
          <Metric label="Pace" value={formatPace(distanceM, elapsed)} />
          <Metric label="Elev. gain" value={`${Math.round(elevationM)} m`} />
        </View>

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
                  Share live location{premium ? "" : " (Premium)"}
                </Text>
                <Text style={styles.liveHint}>
                  Friends can follow your activity on a live map.
                </Text>
              </View>
              {premium ? (
                <Switch
                  value={shareLive}
                  onValueChange={setShareLive}
                  trackColor={{ true: "#15803d" }}
                />
              ) : (
                <Ionicons name="lock-closed" size={18} color="#6b7280" />
              )}
            </Pressable>
            <Pressable style={styles.primaryBtn} onPress={start}>
              <Ionicons name="play" size={18} color="#fff" />
              <Text style={styles.primaryBtnText}>Start recording</Text>
            </Pressable>
            <Pressable onPress={() => router.push("/planner")}>
              <Text style={styles.planLink}>Or plan a route on the map</Text>
            </Pressable>
            <Pressable onPress={() => router.push("/import-gpx")}>
              <Text style={styles.planLink}>Or import a GPX file</Text>
            </Pressable>
          </>
        )}

        {recording && liveUrl && (
          <Pressable
            style={[styles.primaryBtn, styles.waypointBtn]}
            onPress={shareLiveLink}
          >
            <Ionicons name="share-social-outline" size={18} color="#15803d" />
            <Text style={styles.waypointBtnText}>Share live link</Text>
          </Pressable>
        )}

        {recording && (
          <View style={styles.recordRow}>
            <Pressable
              style={[styles.primaryBtn, styles.waypointBtn]}
              onPress={openWaypoint}
            >
              <Ionicons name="flag" size={18} color="#15803d" />
              <Text style={styles.waypointBtnText}>
                Waypoint{waypoints.length > 0 ? ` (${waypoints.length})` : ""}
              </Text>
            </Pressable>
            <Pressable style={[styles.primaryBtn, styles.stopBtn]} onPress={stop}>
              <Ionicons name="stop" size={18} color="#fff" />
              <Text style={styles.primaryBtnText}>Stop</Text>
            </Pressable>
          </View>
        )}

        {stopped && (
          <View style={styles.form}>
            {waypoints.length > 0 && (
              <Text style={styles.waypointNote}>
                {waypoints.length} waypoint{waypoints.length > 1 ? "s" : ""} will be
                saved with this route.
              </Text>
            )}
            <TextInput
              style={styles.input}
              placeholder="Route title"
              value={title}
              onChangeText={setTitle}
            />
            <Pressable
              style={styles.activitySelect}
              onPress={() => setActPicker(true)}
              accessibilityRole="button"
              accessibilityLabel={`Activity: ${ACTIVITY_LABELS[activity]}. Tap to change.`}
            >
              <View style={styles.activitySelectLeft}>
                <Ionicons name={ACTIVITY_ICONS[activity]} size={20} color="#15803d" />
                <Text style={styles.activitySelectText}>{ACTIVITY_LABELS[activity]}</Text>
              </View>
              <Ionicons name="chevron-down" size={18} color="#6b7280" />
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
            <Pressable style={styles.primaryBtn} onPress={upload} disabled={uploading}>
              {uploading ? (
                <ActivityIndicator color="#fff" />
              ) : (
                <>
                  <Ionicons name="cloud-upload-outline" size={18} color="#fff" />
                  <Text style={styles.primaryBtnText}>Upload route</Text>
                </>
              )}
            </Pressable>
            <Pressable onPress={discard}>
              <Text style={styles.discard}>Discard</Text>
            </Pressable>
          </View>
        )}
      </ScrollView>

      <Modal visible={wpModal} transparent animationType="fade" onRequestClose={() => setWpModal(false)}>
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>Name this waypoint</Text>
            <TextInput
              style={styles.input}
              placeholder="e.g. Summit, Water source, Junction"
              value={wpName}
              onChangeText={setWpName}
              autoFocus
              onSubmitEditing={saveWaypoint}
              returnKeyType="done"
            />
            <TextInput
              style={[styles.input, styles.wpDescInput]}
              placeholder="Description (optional)"
              value={wpDesc}
              onChangeText={setWpDesc}
              multiline
            />
            {wpPhoto ? (
              <Image source={{ uri: wpPhoto.uri }} style={styles.wpPhotoPreview} contentFit="cover" />
            ) : null}
            <Pressable style={styles.wpPhotoBtn} onPress={pickWaypointPhoto}>
              <Ionicons name="camera-outline" size={16} color="#15803d" />
              <Text style={styles.wpPhotoBtnText}>
                {wpPhoto ? "Change photo" : "Add photo"}
              </Text>
            </Pressable>
            <View style={styles.modalActions}>
              <Pressable onPress={() => setWpModal(false)}>
                <Text style={styles.modalCancel}>Cancel</Text>
              </Pressable>
              <Pressable style={styles.modalSave} onPress={saveWaypoint}>
                <Text style={styles.primaryBtnText}>Save</Text>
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
        <Pressable style={styles.actBackdrop} onPress={() => setActPicker(false)}>
          <Pressable style={styles.actSheet} onPress={(e) => e.stopPropagation()}>
            <View style={styles.actHeader}>
              <Text style={styles.modalTitle}>Select an activity</Text>
              <Pressable onPress={() => setActPicker(false)} accessibilityLabel="Close">
                <Ionicons name="close" size={22} color="#6b7280" />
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
  gateText: { color: "#4b5563", fontSize: 16, textAlign: "center" },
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
  panel: { maxHeight: "60%", borderTopWidth: 1, borderTopColor: "#e5e7eb" },
  panelContent: { padding: 16, gap: 12 },
  restoredBanner: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    backgroundColor: "#f0fdf4",
    borderWidth: 1,
    borderColor: "#bbf7d0",
    borderRadius: 10,
    padding: 10,
  },
  restoredText: { flex: 1, color: "#15803d", fontSize: 13, fontWeight: "600" },
  metrics: { flexDirection: "row", justifyContent: "space-between" },
  metric: { alignItems: "center", flex: 1 },
  metricLabel: { fontSize: 12, color: "#6b7280", textAlign: "center" },
  metricValue: { fontSize: 19, fontWeight: "800", color: "#111827", textAlign: "center" },
  primaryBtn: {
    flexDirection: "row",
    gap: 8,
    backgroundColor: "#15803d",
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
    borderColor: "#15803d",
  },
  waypointBtnText: { color: "#15803d", fontWeight: "700", fontSize: 16 },
  stopBtn: { flex: 1, backgroundColor: "#dc2626" },
  primaryBtnText: { color: "#fff", fontWeight: "700", fontSize: 16 },
  planLink: { color: "#15803d", fontWeight: "600", textAlign: "center", paddingVertical: 8 },
  liveRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    borderWidth: 1,
    borderColor: "#e5e7eb",
    borderRadius: 10,
    padding: 12,
  },
  liveRowText: { flex: 1 },
  liveLabel: { fontSize: 15, fontWeight: "700", color: "#111827" },
  liveHint: { fontSize: 12, color: "#6b7280", marginTop: 2 },
  form: { gap: 10 },
  waypointNote: { color: "#15803d", fontSize: 13, fontWeight: "600" },
  input: {
    height: 44,
    borderWidth: 1,
    borderColor: "#e5e7eb",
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
    borderColor: "#e5e7eb",
    borderRadius: 10,
    paddingHorizontal: 14,
  },
  activitySelectLeft: { flexDirection: "row", alignItems: "center", gap: 8 },
  activitySelectText: { fontSize: 15, color: "#111827", fontWeight: "600" },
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
  modalTitle: { fontSize: 17, fontWeight: "800", color: "#111827" },
  wpDescInput: { minHeight: 64, textAlignVertical: "top", paddingTop: 10 },
  wpPhotoPreview: { width: "100%", height: 140, borderRadius: 10, backgroundColor: "#f1f5f0" },
  wpPhotoBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    alignSelf: "flex-start",
    borderWidth: 1,
    borderColor: "#15803d",
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  wpPhotoBtnText: { color: "#15803d", fontWeight: "600" },
  modalActions: { flexDirection: "row", alignItems: "center", justifyContent: "flex-end", gap: 18 },
  modalCancel: { color: "#6b7280", fontWeight: "600" },
  modalSave: {
    backgroundColor: "#15803d",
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
