import { Image } from "expo-image";
import { useRouter } from "expo-router";
import { useCallback, useRef, useState } from "react";
import { useFocusEffect } from "expo-router";
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";

import { BadgeShelf } from "@/components/BadgeShelf";
import { CollectionsRow } from "@/components/CollectionsRow";
import { ProfileStats } from "@/components/ProfileStats";
import { ProfileTabs, type ProfileTab } from "@/components/ProfileTabs";
import { RouteCard } from "@/components/RouteCard";
import { getUserCompleted, getUserRoutes } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import type { RouteListItem } from "@/lib/types";

export default function ProfileScreen() {
  const { user, loading, logout } = useAuth();
  const router = useRouter();
  const [tab, setTab] = useState<ProfileTab>("routes");
  const [routes, setRoutes] = useState<RouteListItem[]>([]);
  const [page, setPage] = useState(1);
  const [hasNext, setHasNext] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const reqId = useRef(0);

  const load = useCallback(
    async (nextPage: number, username: string, which: ProfileTab) => {
      const id = ++reqId.current;
      if (nextPage > 1) setLoadingMore(true);
      try {
        const fetcher = which === "completed" ? getUserCompleted : getUserRoutes;
        const d = await fetcher(username, nextPage);
        if (id !== reqId.current) return;
        setRoutes((prev) => (nextPage === 1 ? d.results : [...prev, ...d.results]));
        setHasNext(Boolean(d.next));
        setPage(nextPage);
      } catch {
        if (id === reqId.current && nextPage === 1) setRoutes([]);
      } finally {
        if (id === reqId.current) setLoadingMore(false);
      }
    },
    []
  );

  // Re-runs on focus and whenever the active tab changes while focused.
  useFocusEffect(
    useCallback(() => {
      if (user) load(1, user.username, tab);
    }, [user, load, tab])
  );

  function changeTab(next: ProfileTab) {
    if (next === tab) return;
    setRoutes([]);
    setTab(next);
  }

  if (loading) return null;

  if (!user) {
    return (
      <View style={styles.center}>
        <Text style={styles.gateText}>Log in to see your profile and routes.</Text>
        <Pressable style={styles.primaryBtn} onPress={() => router.push("/login")}>
          <Text style={styles.primaryBtnText}>Log in</Text>
        </Pressable>
        <Pressable onPress={() => router.push("/register")}>
          <Text style={styles.link}>Create an account</Text>
        </Pressable>
      </View>
    );
  }

  return (
    <FlatList
      style={styles.container}
      data={routes}
      keyExtractor={(r) => String(r.id)}
      renderItem={({ item }) => <RouteCard route={item} />}
      contentContainerStyle={{ padding: 12 }}
      onEndReachedThreshold={0.5}
      onEndReached={() => {
        if (user && hasNext && !loadingMore) load(page + 1, user.username, tab);
      }}
      ListFooterComponent={
        loadingMore ? (
          <ActivityIndicator style={{ marginVertical: 16 }} color="#15803d" />
        ) : null
      }
      ListHeaderComponent={
        <View style={styles.header}>
          <View style={styles.avatar}>
            {user.avatar ? (
              <Image source={{ uri: user.avatar }} style={styles.avatarImg} contentFit="cover" />
            ) : (
              <Text style={styles.avatarText}>{user.username.charAt(0).toUpperCase()}</Text>
            )}
          </View>
          <Text style={styles.name}>{user.name || user.username}</Text>
          <Text style={styles.handle}>@{user.username}</Text>
          <View style={styles.counts}>
            <Text style={styles.count}>{user.routes_count} routes</Text>
            <Pressable
              onPress={() =>
                router.push(`/connections?username=${user.username}&mode=followers`)
              }
              accessibilityRole="link"
              accessibilityLabel="View followers"
            >
              <Text style={[styles.count, styles.countLink]}>
                {user.followers_count} followers
              </Text>
            </Pressable>
            <Pressable
              onPress={() =>
                router.push(`/connections?username=${user.username}&mode=following`)
              }
              accessibilityRole="link"
              accessibilityLabel="View following"
            >
              <Text style={[styles.count, styles.countLink]}>
                {user.following_count} following
              </Text>
            </Pressable>
          </View>
          <View style={styles.headerActions}>
            <Pressable style={styles.editBtn} onPress={() => router.push("/settings")}>
              <Text style={styles.editText}>Edit profile</Text>
            </Pressable>
            <Pressable style={styles.editBtn} onPress={() => router.push("/saved")}>
              <Text style={styles.editText}>Saved</Text>
            </Pressable>
            <Pressable style={styles.logout} onPress={logout}>
              <Text style={styles.logoutText}>Log out</Text>
            </Pressable>
          </View>
          <ProfileStats username={user.username} />
          <BadgeShelf username={user.username} />
          <CollectionsRow username={user.username} />
          <ProfileTabs tab={tab} onChange={changeTab} />
        </View>
      }
      ListEmptyComponent={
        <Text style={styles.empty}>
          {tab === "completed" ? "No completed routes yet." : "No routes yet."}
        </Text>
      }
    />
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#f9fafb" },
  center: { flex: 1, alignItems: "center", justifyContent: "center", gap: 12, padding: 24 },
  gateText: { color: "#4b5563", fontSize: 16, textAlign: "center" },
  header: { alignItems: "center", gap: 4, paddingVertical: 16 },
  avatar: {
    width: 72,
    height: 72,
    borderRadius: 36,
    backgroundColor: "#dcfce7",
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
  },
  avatarImg: { width: "100%", height: "100%" },
  avatarText: { fontSize: 28, fontWeight: "800", color: "#15803d" },
  name: { fontSize: 20, fontWeight: "800", color: "#111827", marginTop: 6 },
  handle: { color: "#6b7280" },
  counts: { flexDirection: "row", gap: 16, marginTop: 6 },
  count: { color: "#4b5563", fontSize: 13 },
  countLink: { color: "#15803d", fontWeight: "600" },
  headerActions: { flexDirection: "row", gap: 16, marginTop: 12, alignItems: "center" },
  editBtn: {
    borderWidth: 1,
    borderColor: "#15803d",
    borderRadius: 8,
    paddingHorizontal: 14,
    paddingVertical: 6,
  },
  editText: { color: "#15803d", fontWeight: "600" },
  logout: {},
  logoutText: { color: "#dc2626", fontWeight: "600" },
  primaryBtn: {
    backgroundColor: "#15803d",
    paddingVertical: 12,
    paddingHorizontal: 24,
    borderRadius: 10,
  },
  primaryBtnText: { color: "#fff", fontWeight: "700", fontSize: 16 },
  link: { color: "#15803d", fontWeight: "600" },
  empty: { textAlign: "center", color: "#6b7280", marginTop: 20 },
});
