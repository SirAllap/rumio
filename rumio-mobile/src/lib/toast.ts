import { Alert, Platform, ToastAndroid } from "react-native";

/**
 * A short, non-blocking message ("No se pudo guardar…"). Optimistic buttons
 * (like, save, done…) flip at once; when the server then refuses, the button
 * flips back — without a word the user thinks the tap was lost. Android shows
 * a native toast; elsewhere a plain alert.
 */
export function toast(message: string): void {
  if (Platform.OS === "android") {
    ToastAndroid.show(message, ToastAndroid.SHORT);
  } else if (Platform.OS === "web") {
    console.warn(message);
  } else {
    Alert.alert(message);
  }
}
