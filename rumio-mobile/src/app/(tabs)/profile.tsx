import { useRouter, useFocusEffect } from "expo-router";
import { useCallback, useRef, useState } from "react";
import { FlatList, Pressable, Share, StyleSheet, Text, View } from "react-native";

import { BadgeShelf } from "@/components/BadgeShelf";
import { CollectionRowList } from "@/components/CollectionRowList";
import { PremiumBanner } from "@/components/PremiumBanner";
import { ProfileHeader } from "@/components/ProfileHeader";
import { ProfileStats } from "@/components/ProfileStats";
import { ProfileTabs, type ProfileTabItem } from "@/components/ProfileTabs";
import { RouteCard } from "@/components/RouteCard";
import { Button, EmptyState, LoadingState } from "@/components/ui";
import { createCollection, getUserRoutes, listMyCollections } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { t, useLang } from "@/lib/i18n";
import { colors, radius, spacing } from "@/lib/theme";
import type { Collection, RouteListItem } from "@/lib/types";

type Tab = "routes" | "lists" | "planned";

export default function ProfileScreen() {
  const { user, loading, logout } = useAuth();
  useLang();
  const router = useRouter();
  const [tab, setTab] = useState<Tab>("routes");
  const [routes, setRoutes] = useState<RouteListItem[]>([]);
  const [collections, setCollections] = useState<Collection[]>([]);
  const [page, setPage] = useState(1);
  const [hasNext, setHasNext] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const reqId = useRef(0);

  const loadRoutes = useCallback(async (nextPage: number, username: string) => {
    const id = ++reqId.current;
    if (nextPage > 1) setLoadingMore(true);
    try {
      const d = await getUserRoutes(username, nextPage);
      if (id !== reqId.current) return;
      setRoutes((prev) => (nextPage === 1 ? d.results : [...prev, ...d.results]));
      setHasNext(Boolean(d.next));
      setPage(nextPage);
    } catch {
      if (id === reqId.current && nextPage === 1) setRoutes([]);
    } finally {
      if (id === reqId.current) setLoadingMore(false);
    }
  }, []);

  const loadCollections = useCallback(async () => {
    try {
      const d = await listMyCollections();
      setCollections(d.results);
    } catch {
      setCollections([]);
    }
  }, []);

  // Refresh both lists on focus so newly created routes/collections show up.
  useFocusEffect(
    useCallback(() => {
      if (!user) return;
      loadRoutes(1, user.username);
      loadCollections();
    }, [user, loadRoutes, loadCollections]),
  );

  async function createList(name: string) {
    try {
      const created = await createCollection({ name });
      setCollections((c) => [created, ...c]);
    } catch {
      /* ignore — a failed create just leaves the list unchanged */
    }
  }

  async function shareProfile() {
    if (!user) return;
    try {
      await Share.share({ message: `Check out @${user.username} on Rumio` });
    } catch {
      /* user dismissed the share sheet */
    }
  }

  if (loading) return null;

  if (!user) {
    return (
      <View style={styles.center}>
        <Text style={styles.gateText}>Log in to see your profile and routes.</Text>
        <Button title={t("p.login")} onPress={() => router.push("/login")} />
        <Pressable onPress={() => router.push("/register")}>
          <Text style={styles.link}>Create an account</Text>
        </Pressable>
      </View>
    );
  }

  const tabs: ProfileTabItem<Tab>[] = [
    { key: "routes", label: t("p.yourRoutes"), count: user.routes_count },
    { key: "lists", label: t("p.lists"), count: collections.length },
    { key: "planned", label: t("p.planned"), count: 0 },
  ];

  return (
    <FlatList
      style={styles.container}
      data={tab === "routes" ? routes : []}
      keyExtractor={(r) => String(r.id)}
      renderItem={({ item }) => (
        <View style={styles.routeItem}>
          <RouteCard route={item} />
        </View>
      )}
      contentContainerStyle={{ paddingBottom: spacing.xxl }}
      onEndReachedThreshold={0.5}
      onEndReached={() => {
        if (tab === "routes" && hasNext && !loadingMore) {
          loadRoutes(page + 1, user.username);
        }
      }}
      ListFooterComponent={loadingMore ? <LoadingState fill={false} /> : null}
      ListHeaderComponent={
        <>
          <ProfileHeader
            user={user}
            onSearch={() => router.push("/")}
            onSettings={() => router.push("/settings")}
            onShare={shareProfile}
            onPressFollowers={() =>
              router.push(`/connections?username=${user.username}&mode=followers`)
            }
            onPressFollowing={() =>
              router.push(`/connections?username=${user.username}&mode=following`)
            }
            rightSlot={
              <Pressable style={styles.editBtn} onPress={() => router.push("/settings")}>
                <Text style={styles.editText}>{t("p.edit")}</Text>
              </Pressable>
            }
          />
          <View style={styles.section}>
            <View style={styles.quickActions}>
              <Pressable style={styles.quickBtn} onPress={() => router.push("/saved")}>
                <Text style={styles.quickText}>{t("p.saved")}</Text>
              </Pressable>
              <Pressable style={styles.quickBtn} onPress={() => router.push("/history")}>
                <Text style={styles.quickText}>{t("hist.open")}</Text>
              </Pressable>
              <Pressable onPress={logout} accessibilityRole="button">
                <Text style={styles.logoutText}>{t("p.logout")}</Text>
              </Pressable>
            </View>
            <ProfileStats username={user.username} />
            <BadgeShelf username={user.username} />
            <View style={styles.bannerWrap}>
              <PremiumBanner />
            </View>
            <ProfileTabs tabs={tabs} active={tab} onChange={setTab} />
            {tab === "lists" && (
              <CollectionRowList collections={collections} onCreate={createList} />
            )}
            {tab === "planned" && (
              <EmptyState
                icon="map-outline"
                title={t("p.planFirst")}
                subtitle={t("p.planFirstSub")}
                action={{ label: t("p.planRoute"), onPress: () => router.push("/planner") }}
              />
            )}
          </View>
        </>
      }
      ListEmptyComponent={
        tab === "routes" ? <Text style={styles.empty}>{t("p.noRoutes")}</Text> : null
      }
    />
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bg },
  center: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: spacing.lg,
    padding: spacing.xxl,
  },
  gateText: { color: colors.textMuted, fontSize: 16, textAlign: "center" },
  link: { color: colors.primary, fontWeight: "600" },
  section: { paddingHorizontal: spacing.xl },
  routeItem: { paddingHorizontal: spacing.xl },
  quickActions: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginTop: spacing.lg,
  },
  quickBtn: {
    borderWidth: 1,
    borderColor: colors.primary,
    borderRadius: radius.sm,
    paddingHorizontal: 14,
    paddingVertical: 6,
  },
  quickText: { color: colors.primary, fontWeight: "600" },
  logoutText: { color: colors.danger, fontWeight: "600" },
  editBtn: {
    borderWidth: 1,
    borderColor: colors.primary,
    borderRadius: radius.sm,
    paddingHorizontal: 14,
    paddingVertical: 6,
  },
  editText: { color: colors.primary, fontWeight: "700" },
  bannerWrap: { marginTop: spacing.xl },
  empty: {
    textAlign: "center",
    color: colors.textFaint,
    marginTop: spacing.xl,
    paddingHorizontal: spacing.xl,
  },
});
