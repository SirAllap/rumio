import { Stack } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { useEffect } from "react";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { SafeAreaProvider } from "react-native-safe-area-context";

import { ErrorBoundary } from "@/components/ErrorBoundary";
import { initAds } from "@/lib/ads";
import { AuthProvider } from "@/lib/auth";
import { loadPrefs } from "@/lib/prefs";
import { usePushNavigation } from "@/lib/push";

export default function RootLayout() {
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
        <StatusBar style="dark" />
        <Stack screenOptions={{ headerTintColor: "#15803d" }}>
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
      </AuthProvider>
      </ErrorBoundary>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}
