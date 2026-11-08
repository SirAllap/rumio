import { Ionicons } from "@expo/vector-icons";
import { Tabs } from "expo-router";

import { HeaderBell } from "@/components/HeaderBell";
import { HeaderMapButton } from "@/components/HeaderMapButton";
import { t, useLang } from "@/lib/i18n";
import { getBrandText } from "@/lib/theme";

export default function TabsLayout() {
  useLang();
  return (
    <Tabs
      screenOptions={{
        tabBarActiveTintColor: getBrandText(),
        headerTitleStyle: { color: getBrandText() },
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: t("tab.explore"),
          tabBarIcon: ({ color, size }) => (
            <Ionicons name="compass-outline" color={color} size={size} />
          ),
          headerLeft: () => <HeaderMapButton />,
          headerRight: () => <HeaderBell />,
        }}
      />
      <Tabs.Screen
        name="feed"
        options={{
          title: t("tab.feed"),
          tabBarIcon: ({ color, size }) => (
            <Ionicons name="people-outline" color={color} size={size} />
          ),
        }}
      />
      <Tabs.Screen
        name="record"
        options={{
          title: t("tab.record"),
          tabBarIcon: ({ color, size }) => (
            <Ionicons name="radio-button-on-outline" color={color} size={size} />
          ),
        }}
      />
      <Tabs.Screen
        name="challenges"
        options={{
          title: t("tab.challenges"),
          tabBarIcon: ({ color, size }) => (
            <Ionicons name="trophy-outline" color={color} size={size} />
          ),
        }}
      />
      <Tabs.Screen
        name="profile"
        options={{
          title: t("tab.profile"),
          // The profile renders its own green header band, so hide the native one.
          headerShown: false,
          tabBarIcon: ({ color, size }) => (
            <Ionicons name="person-outline" color={color} size={size} />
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
