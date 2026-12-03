import { Ionicons } from "@expo/vector-icons";
import { Stack, useLocalSearchParams, useRouter } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Pressable,
  Share,
  StyleSheet,
  Text,
  View,
} from "react-native";

import { BadgeShelf } from "@/components/BadgeShelf";
import { ProfileHeader } from "@/components/ProfileHeader";
import { ProfileLists } from "@/components/ProfileLists";
import { ProfileStats } from "@/components/ProfileStats";
import { ProfileTabs, type ProfileTabItem } from "@/components/ProfileTabs";
import { ReportModal } from "@/components/ReportModal";
import { RouteCard } from "@/components/RouteCard";
import {
  blockUser,
  followUser,
  getUser,
  getUserCompleted,
  getUserRoutes,
  peek,
  unblockUser,
  unfollowUser,
} from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { tapLight } from "@/lib/haptics";
import { colors, radius, spacing } from "@/lib/theme";
import type { RouteListItem, User } from "@/lib/types";
import { useInFlight } from "@/lib/useInFlight";
import { tx } from "@/lib/i18n";

type Tab = "routes" | "completed" | "lists";

export default function UserProfileScreen() {
  const { username } = useLocalSearchParams<{ username: string }>();
  const { user: me } = useAuth();
  const router = useRouter();
  const seen = peek(() => getUser(username));
  const [profile, setProfile] = useState<User | null>(seen ?? null);
  const [tab, setTab] = useState<Tab>("routes");
  const [routes, setRoutes] = useState<RouteListItem[]>(
    () => peek(() => getUserRoutes(username, 1))?.results ?? [],
  );
  const [following, setFollowing] = useState(seen?.is_following ?? false);
  const [blocked, setBlocked] = useState(!!seen?.is_blocked);
  const followGuard = useInFlight();
  const blockGuard = useInFlight();
  const [reportVisible, setReportVisible] = useState(false);
  const [loading, setLoading] = useState(!seen);
  const [page, setPage] = useState(1);
  const [hasNext, setHasNext] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const reqId = useRef(0);

  const loadList = useCallback(
    async (nextPage: number, which: "routes" | "completed") => {
      const id = ++reqId.current;
      if (nextPage > 1) setLoadingMore(true);
      try {
        const fetcher = which === "completed" ? getUserCompleted : getUserRoutes;
        const r = await fetcher(username, nextPage);
        if (id !== reqId.current) return;
        setRoutes((prev) => (nextPage === 1 ? r.results : [...prev, ...r.results]));
        setHasNext(Boolean(r.next));
        setPage(nextPage);
      } catch {
        /* keep what's on screen */
      } finally {
        if (id === reqId.current) setLoadingMore(false);
      }
    },
    [username],
  );

  useEffect(() => {
    getUser(username)
      .then((u) => {
        setProfile(u);
        setFollowing(u.is_following);
        setBlocked(!!u.is_blocked);
      })
      .catch(() => undefined) // keep the last-seen profile, if any
      .finally(() => setLoading(false));
  }, [username]);

  // Load the active tab's list (also re-runs when the tab changes). The Lists
  // tab renders collections (not paginated routes), so skip the fetch.
  useEffect(() => {
    if (tab !== "lists") loadList(1, tab);
  }, [loadList, tab]);

  function changeTab(next: Tab) {
    if (next === tab) return;
    const fetcher = next === "completed" ? getUserCompleted : getUserRoutes;
    setRoutes(next === "lists" ? [] : peek(() => fetcher(username, 1))?.results ?? []);
    setTab(next);
  }

  function loadMore() {
    if (tab !== "lists" && hasNext && !loadingMore) loadList(page + 1, tab);
  }

  async function toggleFollow() {
    if (!me) {
      router.push("/login");
      return;
    }
    const next = !following;
    await followGuard.run("follow", async () => {
      if (next) tapLight();
      setFollowing(next);
      try {
        await (next ? followUser(username) : unfollowUser(username));
      } catch {
        setFollowing(!next);
      }
    });
  }

  async function shareProfile() {
    try {
      await Share.share({ message: tx(`Check out @${username} on Rumio`, `Mira el perfil de @${username} en Rumio`) });
    } catch {
      /* user dismissed the share sheet */
    }
  }

  async function toggleBlock() {
    if (!me) {
      router.push("/login");
      return;
    }
    const next = !blocked;
    await blockGuard.run("block", async () => {
      setBlocked(next);
      try {
        await (next ? blockUser(username) : unblockUser(username));
      } catch {
        setBlocked(!next);
        Alert.alert(tx("Something went wrong", "Algo salió mal"), tx("Please try again in a moment.", "Inténtalo de nuevo en un momento."));
      }
    });
  }

  function openActions() {
    if (!me) {
      router.push("/login");
      return;
    }
    Alert.alert(username, undefined, [
      { text: tx("Report user", "Denunciar usuario"), onPress: () => setReportVisible(true) },
      {
        text: blocked ? tx("Unblock user", "Desbloquear") : tx("Block user", "Bloquear"),
        style: blocked ? "default" : "destructive",
        onPress: toggleBlock,
      },
      { text: tx("Cancel", "Cancelar"), style: "cancel" },
    ]);
  }

  if (loading) return <ActivityIndicator style={{ flex: 1 }} color={colors.primary} />;
  if (!profile) {
    return (
      <View style={styles.center}>
        <Text>{tx("User not found.", "Usuario no encontrado.")}</Text>
      </View>
    );
  }

  const isSelf = me?.username === profile.username;
  const tabs: ProfileTabItem<Tab>[] = [
    { key: "routes", label: tx("Routes", "Rutas"), count: profile.routes_count },
    { key: "completed", label: tx("Completed", "Hechas") },
    { key: "lists", label: tx("Lists", "Listas") },
  ];

  return (
    <>
    <FlatList
      style={styles.container}
      data={tab === "lists" ? [] : routes}
      keyExtractor={(r) => String(r.id)}
      renderItem={({ item }) => (
        <View style={styles.routeItem}>
          <RouteCard route={item} />
        </View>
      )}
      contentContainerStyle={{ paddingBottom: spacing.xxl }}
      onEndReachedThreshold={0.5}
      onEndReached={loadMore}
      ListFooterComponent={
        loadingMore ? (
          <ActivityIndicator style={{ marginVertical: 16 }} color={colors.primary} />
        ) : null
      }
      ListHeaderComponent={
        <>
          <Stack.Screen
            options={{
              title: profile.username,
              headerRight: () => (
                <View style={styles.headerActions}>
                  <Pressable accessibilityRole="button"
                    onPress={shareProfile}
                    hitSlop={8}
                    accessibilityLabel={tx("Share profile", "Compartir perfil")}
                  >
                    <Ionicons name="share-social-outline" size={22} color={colors.primary} />
                  </Pressable>
                  {!isSelf && (
                    <Pressable accessibilityRole="button"
                      onPress={openActions}
                      hitSlop={8}
                      accessibilityLabel={tx("More actions", "Más acciones")}
                    >
                      <Ionicons name="ellipsis-horizontal" size={22} color={colors.primary} />
                    </Pressable>
                  )}
                </View>
              ),
            }}
          />
          <ProfileHeader
            user={profile}
            onPressFollowers={() =>
              router.push(`/connections?username=${profile.username}&mode=followers`)
            }
            onPressFollowing={() =>
              router.push(`/connections?username=${profile.username}&mode=following`)
            }
            rightSlot={
              !isSelf ? (
                <Pressable
                  style={[styles.followBtn, following && styles.followingBtn]}
                  onPress={toggleFollow}
                  accessibilityRole="button"
                  accessibilityState={{ selected: following }}
                  accessibilityLabel={
                    following ? `Unfollow ${profile.username}` : `Follow ${profile.username}`
                  }
                >
                  <Text style={[styles.followText, following && styles.followingText]}>
                    {following ? tx("Following", "Siguiendo") : tx("Follow", "Seguir")}
                  </Text>
                </Pressable>
              ) : undefined
            }
          />
          <View style={styles.section}>
            <ProfileStats username={profile.username} />
            <BadgeShelf username={profile.username} />
            <ProfileTabs tabs={tabs} active={tab} onChange={changeTab} />
            {tab === "lists" && <ProfileLists username={profile.username} />}
          </View>
        </>
      }
      ListEmptyComponent={
        tab === "lists" ? null : (
          <Text style={styles.empty}>
            {tab === "completed" ? tx("No completed routes yet.", "Aún no hay rutas hechas.") : tx("No public routes yet.", "Aún no hay rutas públicas.")}
          </Text>
        )
      }
    />
    <ReportModal
      visible={reportVisible}
      onClose={() => setReportVisible(false)}
      targetType="user"
      targetId={profile.id}
      label="user"
    />
    </>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bg },
  center: { flex: 1, alignItems: "center", justifyContent: "center" },
  headerActions: { flexDirection: "row", alignItems: "center", gap: spacing.xl },
  section: { paddingHorizontal: spacing.xl },
  routeItem: { paddingHorizontal: spacing.xl },
  followBtn: {
    backgroundColor: colors.primary,
    paddingHorizontal: 20,
    paddingVertical: 8,
    borderRadius: radius.sm,
  },
  followingBtn: { backgroundColor: colors.primarySurface },
  followText: { color: colors.white, fontWeight: "700" },
  followingText: { color: colors.primary },
  empty: { textAlign: "center", color: colors.textFaint, marginTop: 20 },
});
