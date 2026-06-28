import { Stack } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { GestureHandlerRootView } from "react-native-gesture-handler";

import { AuthProvider } from "@/lib/auth";

export default function RootLayout() {
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <AuthProvider>
        <StatusBar style="dark" />
        <Stack screenOptions={{ headerTintColor: "#15803d" }}>
          <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
          <Stack.Screen name="route/[id]" options={{ title: "Route" }} />
          <Stack.Screen name="route/[id]/edit" options={{ title: "Edit route" }} />
          <Stack.Screen name="collection/[id]" options={{ title: "List" }} />
          <Stack.Screen name="settings" options={{ title: "Settings" }} />
          <Stack.Screen name="saved" options={{ title: "Saved routes" }} />
          <Stack.Screen name="heatmap" options={{ title: "Heatmap" }} />
          <Stack.Screen
            name="notifications"
            options={{ title: "Notifications" }}
          />
          <Stack.Screen name="planner" options={{ title: "Plan a route" }} />
          <Stack.Screen name="user/[username]" options={{ title: "Profile" }} />
          <Stack.Screen name="followers/[username]" options={{ title: "Followers" }} />
          <Stack.Screen name="following/[username]" options={{ title: "Following" }} />
          <Stack.Screen name="login" options={{ title: "Log in" }} />
          <Stack.Screen name="register" options={{ title: "Sign up" }} />
        </Stack>
      </AuthProvider>
    </GestureHandlerRootView>
  );
}
