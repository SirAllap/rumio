import { useFocusEffect } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import { AppState } from "react-native";

/** The current time, refreshed when you come back to the screen or to the app. */
export function useNow(): Date {
  const [now, setNow] = useState(() => new Date());
  useFocusEffect(useCallback(() => setNow(new Date()), []));
  useEffect(() => {
    const sub = AppState.addEventListener("change", (s) => s === "active" && setNow(new Date()));
    return () => sub.remove();
  }, []);
  return now;
}
