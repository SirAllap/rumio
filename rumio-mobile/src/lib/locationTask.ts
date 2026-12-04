import * as Location from "expo-location";
import * as TaskManager from "expo-task-manager";

import { appendBgPoints, hasActiveNavSync } from "./activeNav";
import type { TrackPoint } from "./gpx";
import { tx } from "./i18n";

// Background location task name. Registered with TaskManager at module load so
// the OS can resume delivery into our JS even after the app is backgrounded.
export const RECORDING_TASK = "rumio-background-location";

// GPS fixes worse than this accuracy radius (m) are dropped as unreliable.
const GPS_ACCURACY_LIMIT_M = 50;

type LocationListener = (points: TrackPoint[]) => void;

// A single active listener (the recording screen). Locations delivered while no
// listener is attached (e.g. screen unmounted but task still running) are
// buffered so they aren't lost.
let listener: LocationListener | null = null;
let buffer: TrackPoint[] = [];

/** Convert an Expo location object into our TrackPoint, or null if too noisy. */
function toTrackPoint(loc: Location.LocationObject): TrackPoint | null {
  if (
    loc.coords.accuracy != null &&
    loc.coords.accuracy > GPS_ACCURACY_LIMIT_M
  ) {
    return null;
  }
  return {
    latitude: loc.coords.latitude,
    longitude: loc.coords.longitude,
    altitude: loc.coords.altitude,
    timestamp: loc.timestamp,
  };
}

function emit(points: TrackPoint[]) {
  if (points.length === 0) return;
  if (listener) {
    listener(points);
  } else {
    // No subscriber right now — hold the points until one attaches.
    buffer.push(...points);
    // While a route is being followed, also write them to disk: if the app was
    // closed, the in-memory buffer dies with it but the walk must not.
    if (hasActiveNavSync()) appendBgPoints(points);
  }
}

// Define the task once. Runs in the foreground AND while backgrounded/locked
// (via the foreground service on Android / background location mode on iOS).
if (!TaskManager.isTaskDefined(RECORDING_TASK)) {
  TaskManager.defineTask<{ locations: Location.LocationObject[] }>(
    RECORDING_TASK,
    async ({ data, error }) => {
      if (error || !data?.locations) return;
      const points = data.locations
        .map(toTrackPoint)
        .filter((p): p is TrackPoint => p !== null);
      emit(points);
    },
  );
}

/**
 * Subscribe to background location updates. Immediately flushes any points
 * buffered while no listener was attached. Returns an unsubscribe function.
 */
export function subscribeToLocations(fn: LocationListener): () => void {
  listener = fn;
  if (buffer.length > 0) {
    const pending = buffer;
    buffer = [];
    fn(pending);
  }
  return () => {
    if (listener === fn) listener = null;
  };
}

/**
 * Request background ("Always") location permission. Falls back gracefully:
 * returns false if the user only granted foreground access, so the caller can
 * still record in the foreground.
 */
export async function requestBackgroundPermission(): Promise<boolean> {
  try {
    const { status } = await Location.requestBackgroundPermissionsAsync();
    return status === "granted";
  } catch {
    return false;
  }
}

/**
 * Start background location updates. Safe to call when already started.
 * Returns true if updates are running after the call.
 */
export async function startBackgroundUpdates(
  notification: { title: string; body: string } = {
    title: tx("Rumio is recording your route", "Rumio está grabando tu ruta"),
    body: tx(
      "Tracking continues while your phone is locked.",
      "Sigue grabando aunque bloquees el móvil.",
    ),
  },
): Promise<boolean> {
  try {
    const already =
      await Location.hasStartedLocationUpdatesAsync(RECORDING_TASK).catch(
        () => false,
      );
    if (already) return true;
    await Location.startLocationUpdatesAsync(RECORDING_TASK, {
      accuracy: Location.Accuracy.BestForNavigation,
      distanceInterval: 5,
      timeInterval: 2000,
      // Keep tracking continuous; don't let the OS pause it when stationary.
      pausesUpdatesAutomatically: false,
      activityType: Location.LocationActivityType.Fitness,
      // Android: a foreground service is required to keep delivering location
      // while the app is backgrounded or the screen is locked.
      foregroundService: {
        notificationTitle: notification.title,
        notificationBody: notification.body,
        notificationColor: "#bf4e2a",
      },
    });
    return true;
  } catch {
    return false;
  }
}

/** Stop background location updates. Best-effort; never throws. */
export async function stopBackgroundUpdates(): Promise<void> {
  try {
    const started =
      await Location.hasStartedLocationUpdatesAsync(RECORDING_TASK).catch(
        () => false,
      );
    if (started) await Location.stopLocationUpdatesAsync(RECORDING_TASK);
  } catch {
    /* ignore */
  } finally {
    buffer = [];
  }
}

/** True while background location updates are running (e.g. a recording). */
export async function backgroundUpdatesRunning(): Promise<boolean> {
  return Location.hasStartedLocationUpdatesAsync(RECORDING_TASK).catch(() => false);
}
