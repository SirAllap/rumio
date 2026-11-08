import { DarkTheme, DefaultTheme, Stack, ThemeProvider } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { Fragment, useEffect } from "react";
import { useColorScheme } from "react-native";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { SafeAreaProvider } from "react-native-safe-area-context";

import { ErrorBoundary } from "@/components/ErrorBoundary";
import { initAds } from "@/lib/ads";
import { AuthProvider } from "@/lib/auth";
import { getThemePref } from "@/lib/darkMode";
import { darkFlag, setDark, useDark } from "@/lib/darkFlag";
import { loadPrefs } from "@/lib/prefs";
import { getBrandText } from "@/lib/theme";
import { usePushNavigation } from "@/lib/push";

// Navigation chrome (headers, tab bar, screen background) follows the same
// dark palette as the stylesheets remapped in lib/darkMode.ts. Built per render
// so it tracks the live theme.
function buildNavTheme() {
  return darkFlag.dark
    ? {
        ...DarkTheme,
        colors: {
          ...DarkTheme.colors,
          primary: getBrandText(),
          background: "#121614",
          card: "#121614",
          text: "#ecf1ed",
          border: "#2a322d",
        },
      }
    : DefaultTheme;
}

export default function RootLayout() {
  // All modules are loaded by now: from here on the semantic colours can follow
  // the live theme (see lib/theme.ts).
  darkFlag.ready = true;
  const dark = useDark();
  // The hook value is reliable once mounted: use it to follow the phone's theme
  // when the preference is "automatic" (in addition to the startup reading).
  const system = useColorScheme();
  useEffect(() => {
    if (getThemePref() === "auto" && system) setDark(system === "dark");
  }, [system]);

  // Open the route carried by a tapped push (both warm and cold start).
  usePushNavigation();

  // Initialise the ad SDK once at startup (no-op when unavailable / Premium).
  useEffect(() => {
    initAds();
  }, []);

  // Apply the saved language/units as soon as the app starts.
  useEffect(() => {
    void loadPrefs();
  }, []);

  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider>
      <ErrorBoundary>
      <AuthProvider>
        <StatusBar style={dark ? "light" : "dark"} />
        <Fragment key={dark ? "dark" : "light"}>
        <ThemeProvider value={buildNavTheme()}>
        <Stack screenOptions={{ headerTintColor: getBrandText() }}>
          <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
          <Stack.Screen name="route/[id]" options={{ title: "Route" }} />
          <Stack.Screen name="route/[id]/edit" options={{ title: "Edit route" }} />
          <Stack.Screen name="route/[id]/navigate" options={{ headerShown: false }} />
          <Stack.Screen name="collection/[id]" options={{ title: "List" }} />
          <Stack.Screen name="settings" options={{ title: "Settings" }} />
          <Stack.Screen name="saved" options={{ title: "Saved routes" }} />
          <Stack.Screen name="offline" options={{ title: "Downloaded" }} />
          <Stack.Screen name="heatmap" options={{ title: "Heatmap" }} />
          <Stack.Screen
            name="notifications"
            options={{ title: "Notifications" }}
          />
          <Stack.Screen name="planner" options={{ title: "Plan a route" }} />
          <Stack.Screen name="import-gpx" options={{ title: "Import GPX" }} />
          <Stack.Screen name="history" options={{ title: "Historial" }} />
          <Stack.Screen name="user/[username]" options={{ title: "Profile" }} />
          <Stack.Screen name="connections" options={{ title: "People" }} />
          <Stack.Screen name="login" options={{ headerShown: false }} />
          <Stack.Screen name="register" options={{ headerShown: false }} />
          <Stack.Screen
            name="forgot-password"
            options={{ title: "Reset password" }}
          />
          <Stack.Screen
            name="reset-password"
            options={{ title: "New password" }}
          />
          <Stack.Screen
            name="verify-email"
            options={{ title: "Verify email" }}
          />
        </Stack>
        </ThemeProvider>
        </Fragment>
      </AuthProvider>
      </ErrorBoundary>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}
