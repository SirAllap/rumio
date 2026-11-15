import { Ionicons } from "@expo/vector-icons";
import { tx } from "@/lib/i18n";
import type { ReactNode } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Avatar } from "@/components/ui";
import { formatMonthYear } from "@/lib/format";
import { colors, radius, spacing, typography } from "@/lib/theme";
import type { User } from "@/lib/types";

interface ProfileHeaderProps {
  user: User;
  /** Action-bar handlers. The green bar renders only when at least one is set. */
  onSearch?: () => void;
  onSettings?: () => void;
  onShare?: () => void;
  onPressFollowers?: () => void;
  onPressFollowing?: () => void;
  /** Trailing slot beside the name — Edit on the self profile, Follow on others. */
  rightSlot?: ReactNode;
}

/**
 * Shared profile header used by both the self profile (tab) and a public profile
 * (pushed screen). Mirrors Wikiloc's layout: an optional green action bar, an
 * avatar with a route-count badge, name + "Member since …", and a
 * Following / Followers stat row. (rumio has no mutual-"buddies" concept, so the
 * third Wikiloc stat is intentionally dropped.)
 */
export function ProfileHeader({
  user,
  onSearch,
  onSettings,
  onShare,
  onPressFollowers,
  onPressFollowing,
  rightSlot,
}: ProfileHeaderProps) {
  const insets = useSafeAreaInsets();
  const memberSince = formatMonthYear(user.created_at);
  const showBar = !!(onSearch || onSettings || onShare);

  return (
    <View style={styles.wrap}>
      {showBar && (
        <View style={[styles.bar, { paddingTop: insets.top + spacing.md }]}>
          {onSearch && <IconBtn name="search" label={tx("Search", "Buscar")} onPress={onSearch} />}
          {onSettings && (
            <IconBtn name="settings-outline" label={tx("Settings", "Ajustes")} onPress={onSettings} />
          )}
          {onShare && (
            <IconBtn name="share-social-outline" label={tx("Share profile", "Compartir perfil")} onPress={onShare} />
          )}
        </View>
      )}

      <View style={styles.body}>
        <View style={styles.identityRow}>
          <View style={styles.avatarWrap}>
            <Avatar uri={user.avatar} name={user.username} size={72} />
            <View style={styles.countBadge}>
              <Text style={styles.countBadgeText}>{user.routes_count}</Text>
            </View>
          </View>
          <View style={styles.identityText}>
            <Text style={styles.name} numberOfLines={2}>
              {user.name || user.username}
            </Text>
            <Text style={styles.handle}>@{user.username}</Text>
            {!!memberSince && (
              <Text style={styles.since}>{tx("Member since", "Desde")} {memberSince}</Text>
            )}
            {user.is_premium && (
              <View style={styles.premiumBadge}>
                <Ionicons name="sparkles" size={11} color={colors.primary} />
                <Text style={styles.premiumBadgeText}>PREMIUM</Text>
              </View>
            )}
          </View>
          {rightSlot ? <View style={styles.rightSlot}>{rightSlot}</View> : null}
        </View>

        <View style={styles.stats}>
          <Stat
            value={user.following_count}
            label={tx("Following", "Siguiendo")}
            onPress={onPressFollowing}
          />
          <Stat
            value={user.followers_count}
            label={tx("Followers", "Seguidores")}
            onPress={onPressFollowers}
          />
        </View>

        {!!user.bio && <Text style={styles.bio}>{user.bio}</Text>}
      </View>
    </View>
  );
}

function IconBtn({
  name,
  label,
  onPress,
}: {
  name: keyof typeof Ionicons.glyphMap;
  label: string;
  onPress: () => void;
}) {
  return (
    <Pressable
      onPress={onPress}
      style={styles.iconBtn}
      accessibilityRole="button"
      accessibilityLabel={label}
      hitSlop={8}
    >
      <Ionicons name={name} size={22} color={colors.white} />
    </Pressable>
  );
}

function Stat({
  value,
  label,
  onPress,
}: {
  value: number;
  label: string;
  onPress?: () => void;
}) {
  return (
    <Pressable
      style={styles.stat}
      onPress={onPress}
      disabled={!onPress}
      accessibilityRole={onPress ? "link" : undefined}
      accessibilityLabel={`${value} ${label}`}
    >
      <Text style={styles.statValue}>{value}</Text>
      <Text style={styles.statLabel}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  wrap: { backgroundColor: colors.surface },
  bar: {
    backgroundColor: colors.primary,
    flexDirection: "row",
    justifyContent: "flex-end",
    alignItems: "center",
    gap: spacing.xl,
    paddingHorizontal: spacing.xl,
    paddingBottom: spacing.lg,
  },
  iconBtn: { padding: spacing.xs },
  body: { padding: spacing.xl, gap: spacing.lg },
  identityRow: { flexDirection: "row", alignItems: "center", gap: spacing.lg },
  avatarWrap: { position: "relative" },
  countBadge: {
    position: "absolute",
    bottom: -4,
    left: 8,
    minWidth: 22,
    paddingHorizontal: 5,
    paddingVertical: 1,
    borderRadius: radius.sm,
    backgroundColor: colors.text,
    alignItems: "center",
    borderWidth: 2,
    borderColor: colors.surface,
  },
  countBadgeText: { color: colors.white, fontSize: 11, fontWeight: "800" },
  identityText: { flex: 1 },
  name: { ...typography.h2 },
  handle: { ...typography.caption, color: colors.textFaint },
  since: { ...typography.caption, marginTop: spacing.xs },
  premiumBadge: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.xs,
    alignSelf: "flex-start",
    marginTop: spacing.sm,
    backgroundColor: colors.primarySurface,
    borderRadius: radius.pill,
    paddingHorizontal: spacing.md,
    paddingVertical: 2,
  },
  premiumBadgeText: {
    color: colors.primary,
    fontWeight: "800",
    fontSize: 10,
    letterSpacing: 0.5,
  },
  rightSlot: { marginLeft: spacing.sm },
  stats: { flexDirection: "row", gap: spacing.xxl },
  stat: { alignItems: "center" },
  statValue: { ...typography.title, fontSize: 20 },
  statLabel: { ...typography.caption },
  bio: { ...typography.bodySm, color: colors.textMuted },
});
