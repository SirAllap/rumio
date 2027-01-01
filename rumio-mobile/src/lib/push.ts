import Constants from "expo-constants";
import * as Device from "expo-device";
import * as Notifications from "expo-notifications";
import { router } from "expo-router";
import { useEffect } from "react";
import { Platform } from "react-native";

import * as api from "./api";

// Show pushes that arrive while the app is in the foreground.
Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldPlaySound: true,
    shouldSetBadge: false,
    shouldShowBanner: true,
    shouldShowList: true,
  }),
});

/** "ios" | "android" — stored alongside the token so the backend knows the platform. */
export const PUSH_PLATFORM = Platform.OS;

/** The EAS project id, required by getExpoPushTokenAsync. Absent until `eas init`. */
function projectId(): string | undefined {
  return (
    Constants.expoConfig?.extra?.eas?.projectId ?? Constants.easConfig?.projectId
  );
}

/**
 * Ask for permission and return this device's Expo push token, or null if push
 * isn't available — a simulator, denied permission, or no EAS projectId yet.
 * Never throws.
 */
export async function getPushToken(): Promise<string | null> {
  if (!Device.isDevice) return null; // Simulators/emulators can't get push tokens.

  if (Platform.OS === "android") {
    // Android 13+ needs a channel before a token can be issued.
    await Notifications.setNotificationChannelAsync("default", {
      name: "Default",
      importance: Notifications.AndroidImportance.DEFAULT,
    });
  }

  const existing = await Notifications.getPermissionsAsync();
  let status = existing.status;
  if (status !== "granted") {
    status = (await Notifications.requestPermissionsAsync()).status;
  }
  if (status !== "granted") return null;

  const id = projectId();
  if (!id) {
    console.warn(
      "[rumio] No EAS projectId set; run `eas init` to enable push tokens.",
    );
    return null;
  }
  try {
    const { data } = await Notifications.getExpoPushTokenAsync({ projectId: id });
    return data;
  } catch (err) {
    console.warn("[rumio] getExpoPushTokenAsync failed", err);
    return null;
  }
}

// Remember what we registered so logout can unregister exactly that token.
let registeredToken: string | null = null;

/** Register this device for push with the backend. Best-effort, never throws. */
export async function registerDeviceForPush(): Promise<void> {
  try {
    const token = await getPushToken();
    if (!token || token === registeredToken) return;
    await api.registerPushToken(token, PUSH_PLATFORM);
    registeredToken = token;
  } catch (err) {
    console.warn("[rumio] push registration failed", err);
  }
}

/** Tell the backend to forget this device's token (on logout). */
export async function unregisterDeviceForPush(): Promise<void> {
  if (!registeredToken) return;
  try {
    await api.unregisterPushToken(registeredToken);
  } catch {
    /* best effort */
  }
  registeredToken = null;
}

function openFromResponse(
  response: Notifications.NotificationResponse | null | undefined,
): void {
  const data = response?.notification.request.content.data as
    | { type?: string; route_id?: number | string; outing_id?: string; lat?: number; lng?: number; at?: number; name?: string }
    | undefined;
  if (data?.type === "route" && data.route_id != null) {
    router.push({ pathname: "/route/[id]", params: { id: String(data.route_id) } });
  } else if (data?.type === "outing" && data.outing_id) {
    router.push({ pathname: "/outing/[id]", params: { id: data.outing_id } });
  } else if (data?.type === "after" && data.lat != null && data.lng != null) {
    // "¿Y ahora qué?" at the end of the walk (local notification from the day plan).
    router.push({
      pathname: "/after-route",
      params: { lat: String(data.lat), lng: String(data.lng), at: String(Date.now()), name: data.name ?? "" },
    });
  }
}

/**
 * Navigate to the route carried by a tapped push — both when the app was
 * already running and on a cold start (app launched by the tap).
 */
export function usePushNavigation(): void {
  const last = Notifications.useLastNotificationResponse();
  useEffect(() => {
    openFromResponse(last);
  }, [last]);
}
