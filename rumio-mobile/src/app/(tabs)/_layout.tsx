import { Ionicons } from "@expo/vector-icons";
import { Tabs } from "expo-router";
import { Pressable, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { t, useLang } from "@/lib/i18n";
import { useDark } from "@/lib/darkFlag";
import { colors, getBrandText } from "@/lib/theme";

/** Record: a raised almagra button in the middle of the bar, the one big action. */
function RecordButton({ onPress, accessibilityState }: { onPress?: (e: never) => void; accessibilityState?: { selected?: boolean } }) {
  const on = accessibilityState?.selected;
  return (
    <View style={styles.recordWrap} pointerEvents="box-none">
      <Pressable
        onPress={(e) => onPress?.(e as never)}
        accessibilityRole="button"
        accessibilityLabel={t("tab.record")}
        accessibilityState={{ selected: on }}
        style={({ pressed }) => [styles.record, pressed && { transform: [{ scale: 0.95 }] }]}
      >
        <Ionicons name={on ? "radio-button-on" : "radio-button-on-outline"} size={30} color="#ffffff" />
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  recordWrap: { flex: 1, alignItems: "center" },
  record: {
    marginTop: -18,
    width: 58,
    height: 58,
    borderRadius: 29,
    backgroundColor: colors.primary,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 4,
    borderColor: colors.surface,
    shadowColor: "#3b2a1a",
    shadowOpacity: 0.25,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 3 },
    elevation: 6,
  },
});

export default function TabsLayout() {
  // A fixed height leaves no room for the phone's own bar: add it.
  const insets = useSafeAreaInsets();
  useLang();
  const dark = useDark();
  return (
    <Tabs
      screenOptions={{
        tabBarActiveTintColor: getBrandText(),
        tabBarInactiveTintColor: dark ? "#a79c8e" : "#746a5e",
        tabBarLabelStyle: { fontSize: 12, fontWeight: "700" },
        tabBarStyle: { height: 68 + insets.bottom, paddingTop: 6, paddingBottom: 8 + insets.bottom, borderTopColor: dark ? "#34302b" : "#e8dfd2" },
        headerTitleStyle: { color: dark ? "#f3ece2" : "#22201d", fontWeight: "800", fontSize: 19 },
        headerShadowVisible: false,
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: t("tab.home"),
          headerShown: false,
          tabBarIcon: ({ color, size, focused }) => (
            <Ionicons name={focused ? "home" : "home-outline"} color={color} size={size} />
          ),
        }}
      />
      <Tabs.Screen
        name="explore"
        options={{
          title: t("tab.explore"),
          headerShown: false,
          tabBarIcon: ({ color, size, focused }) => (
            <Ionicons name={focused ? "compass" : "compass-outline"} color={color} size={size} />
          ),
        }}
      />
      <Tabs.Screen
        name="record"
        options={{
          title: t("tab.record"),
          tabBarButton: (props) => <RecordButton onPress={props.onPress as never} accessibilityState={props.accessibilityState} />,
          tabBarIcon: ({ color, size }) => (
            <Ionicons name="radio-button-on-outline" color={color} size={size} />
          ),
        }}
      />
      <Tabs.Screen
        name="mine"
        options={{
          title: t("tab.mine"),
          headerShown: false,
          tabBarIcon: ({ color, size, focused }) => (
            <Ionicons name={focused ? "bookmark" : "bookmark-outline"} color={color} size={size} />
          ),
        }}
      />
      <Tabs.Screen
        name="profile"
        options={{
          title: t("tab.profile"),
          // The profile renders its own green header band, so hide the native one.
          headerShown: false,
          tabBarIcon: ({ color, size, focused }) => (
            <Ionicons name={focused ? "person" : "person-outline"} color={color} size={size} />
          ),
        }}
      />
      <Tabs.Screen
        name="premium"
        options={{
          // Not a tab: Premium is reached from a card in Profile, and is hidden
          // for admins and while everything is free.
          href: null,
          title: "Premium",
          // The screen renders its own "Get Rumio Premium" hero.
          headerShown: false,
          tabBarIcon: ({ color, size }) => (
            <Ionicons name="sparkles-outline" color={color} size={size} />
          ),
        }}
      />
    </Tabs>
  );
}
