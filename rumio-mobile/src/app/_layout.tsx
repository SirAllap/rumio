import { DarkTheme, DefaultTheme, Stack, ThemeProvider, useRouter } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { Fragment, useEffect } from "react";
import { Alert, AppState } from "react-native";
import { useColorScheme } from "react-native";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { SafeAreaProvider } from "react-native-safe-area-context";

import { ErrorBoundary } from "@/components/ErrorBoundary";
import { ServerWakeBar } from "@/components/ServerWakeBar";
import { initAds } from "@/lib/ads";
import { AuthProvider } from "@/lib/auth";
import { flushApiCache } from "@/lib/apiCache";
import { startConnectivityWatch } from "@/lib/connectivity";
import { getThemePref } from "@/lib/darkMode";
import { darkFlag, setDark, useDark } from "@/lib/darkFlag";
import { loadPrefs } from "@/lib/prefs";
import { clearActiveNav, loadActiveNav } from "@/lib/activeNav";
import { checkOutings } from "@/lib/outingWatch";
import { syncReadyPhotos } from "@/lib/pendingPhotos";
import { flushReports } from "@/lib/pendingReports";
import { t, tx, useLang } from "@/lib/i18n";
import { getBrandText } from "@/lib/theme";
import { startOutingWatch } from "@/lib/watchTask";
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
          background: "#171513",
          card: "#211e1b",
          text: "#f3ece2",
          border: "#34302b",
        },
      }
    : {
        ...DefaultTheme,
        colors: {
          ...DefaultTheme.colors,
          primary: getBrandText(),
          background: "#f6f1e9",
          card: "#ffffff",
          text: "#22201d",
          border: "#e8dfd2",
        },
      };
}

export default function RootLayout() {
  // All modules are loaded by now: from here on the semantic colours can follow
  // the live theme (see lib/theme.ts).
  darkFlag.ready = true;
  const lang = useLang();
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
    // Know early whether there's signal, so offline screens answer from the
    // phone at once instead of waiting for a request to time out.
    startConnectivityWatch();
    void startOutingWatch();
  }, []);

  // A route was being followed when the app closed: offer to carry on.
  const router = useRouter();
  useEffect(() => {
    const timer = setTimeout(() => {
      void loadActiveNav().then((ses) => {
        if (!ses) return;
        Alert.alert(
          tx("Route in progress", "Tienes una ruta en curso"),
          tx(
            `“${ses.title || "Route"}” — continue where you left off? Time and distance are kept.`,
            `«${ses.title || "Ruta"}»: ¿continuar donde lo dejaste? Se conservan el tiempo y la distancia.`,
          ),
          [
            { text: tx("Discard", "Descartar"), style: "destructive", onPress: () => clearActiveNav() },
            { text: tx("Later", "Más tarde"), style: "cancel" },
            {
              text: tx("Continue", "Continuar"),
              onPress: () => router.push(`/route/${ses.routeId}/navigate`),
            },
          ],
        );
      });
    }, 1200);
    return () => clearTimeout(timer);
  }, [router]);

  // Photos of finished walks go up on their own whenever the app opens or comes
  // back to the foreground with signal (failures just stay queued).
  useEffect(() => {
    const sync = () => {
      void syncReadyPhotos().catch(() => undefined);
      void flushReports().catch(() => undefined);
      void checkOutings();
    };
    const t0 = setTimeout(sync, 3000);
    const sub = AppState.addEventListener("change", (st) => {
      if (st === "active") sync();
      // Leaving the app: save the phone's copy now, it may be closed for good.
      else flushApiCache();
    });
    return () => {
      clearTimeout(t0);
      sub.remove();
    };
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
        {/* Re-created when the theme or the language changes, so every screen
            (including memoised parts) re-renders in the new look/language. The
            navigation state is kept by the container, so you stay where you were. */}
        <Fragment key={`${dark ? "dark" : "light"}-${lang}`}>
        <ThemeProvider value={buildNavTheme()}>
        <Stack
          screenOptions={{
            headerTintColor: darkFlag.dark ? "#f3ece2" : "#22201d",
            headerTitleStyle: { fontWeight: "800" },
            headerShadowVisible: false,
          }}
        >
          <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
          <Stack.Screen name="route/[id]" options={{ title: t("hdr.route") }} />
          <Stack.Screen name="route/[id]/edit" options={{ title: t("hdr.edit") }} />
          <Stack.Screen name="route/[id]/start" options={{ title: t("hdr.prepare") }} />
          <Stack.Screen name="route/[id]/navigate" options={{ headerShown: false }} />
          <Stack.Screen name="collection/[id]" options={{ title: t("hdr.list") }} />
          <Stack.Screen name="settings" options={{ title: t("hdr.settings") }} />
          <Stack.Screen name="offline" options={{ title: t("hdr.offline") }} />
          <Stack.Screen name="heatmap" options={{ title: t("hdr.heatmap") }} />
          <Stack.Screen
            name="notifications"
            options={{ title: t("hdr.notifications") }}
          />
          <Stack.Screen name="planner" options={{ title: t("hdr.planner") }} />
          <Stack.Screen name="import-gpx" options={{ title: t("hdr.import") }} />
          <Stack.Screen name="history" options={{ title: t("hdr.history") }} />
          <Stack.Screen name="after-route" options={{ title: tx("What now?", "¿Y ahora qué?") }} />
          <Stack.Screen name="dogs" options={{ title: tx("Your dogs", "Tus perros") }} />
          <Stack.Screen name="pet-first-aid" options={{ title: tx("First aid for dogs", "Primeros auxilios perros") }} />
          <Stack.Screen name="lost-dog" options={{ title: tx("Lost dog", "Perro perdido") }} />
          <Stack.Screen name="dog-diary" options={{ title: tx("Dog diary", "Diario de tus perros") }} />
          <Stack.Screen name="outing/[id]" options={{ title: tx("Your outing", "Vuestra salida") }} />
          <Stack.Screen name="feed" options={{ title: t("tab.feed") }} />
          <Stack.Screen name="challenges" options={{ title: t("tab.challenges") }} />
          <Stack.Screen name="pending-photos" options={{ title: tx("Pending photos", "Fotos pendientes") }} />
          <Stack.Screen name="user/[username]" options={{ title: t("hdr.profile") }} />
          <Stack.Screen name="connections" options={{ title: t("hdr.people") }} />
          <Stack.Screen name="login" options={{ headerShown: false }} />
          <Stack.Screen name="register" options={{ headerShown: false }} />
          <Stack.Screen
            name="forgot-password"
            options={{ title: t("hdr.forgot") }}
          />
          <Stack.Screen
            name="reset-password"
            options={{ title: t("hdr.reset") }}
          />
          <Stack.Screen
            name="verify-email"
            options={{ title: t("hdr.verify") }}
          />
        </Stack>
        <ServerWakeBar />
        </ThemeProvider>
        </Fragment>
      </AuthProvider>
      </ErrorBoundary>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}
