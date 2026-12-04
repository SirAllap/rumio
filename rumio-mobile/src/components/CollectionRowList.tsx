import { Ionicons } from "@expo/vector-icons";
import { Image } from "expo-image";
import { useRouter } from "expo-router";
import { useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View } from "react-native";

import { colors, radius, spacing, typography } from "@/lib/theme";
import type { Collection } from "@/lib/types";
import { tx } from "@/lib/i18n";

/**
 * Vertical list of a user's collections rendered as full-width rows (cover, name,
 * count, chevron), mirroring Wikiloc's Lists tab. Pass `onCreate` to show the
 * "Create new list" affordance — omit it on a public profile (read-only).
 */
export function CollectionRowList({
  collections,
  onCreate,
}: {
  collections: Collection[];
  /** Create the list; resolve true on success (false keeps the form open). */
  onCreate?: (name: string) => Promise<boolean>;
}) {
  const router = useRouter();
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState("");
  const [creating, setCreating] = useState(false);
  const [failed, setFailed] = useState(false);

  async function submit() {
    const trimmed = name.trim();
    if (!trimmed || creating || !onCreate) return;
    setCreating(true);
    setFailed(false);
    const ok = await onCreate(trimmed);
    setCreating(false);
    if (ok) {
      setName("");
      setAdding(false);
    } else {
      setFailed(true);
    }
  }

  return (
    <View style={styles.wrap}>
      {collections.map((c) => (
        <Pressable
          key={c.id}
          style={styles.row}
          onPress={() => router.push(`/collection/${c.id}`)}
          accessibilityRole="button"
          accessibilityLabel={`${c.name}, ${c.route_count} ${c.route_count === 1 ? "route" : "routes"}`}
        >
          <View style={styles.cover}>
            {c.cover ? (
              <Image source={{ uri: c.cover }} style={styles.coverImg} contentFit="cover" />
            ) : (
              <Ionicons name="layers-outline" size={20} color={colors.icon} />
            )}
          </View>
          <Text style={styles.name} numberOfLines={1}>
            {c.name}
          </Text>
          <Text style={styles.count}>{c.route_count}</Text>
          <Ionicons name="chevron-forward" size={18} color={colors.icon} />
        </Pressable>
      ))}

      {collections.length === 0 && !adding && (
        <Text style={styles.empty}>{tx("No lists yet — create one to organise routes.", "Aún no hay listas: crea una para organizar tus rutas.")}</Text>
      )}

      {failed && (
        <Text style={styles.empty}>
          {tx("Couldn't create the list. Check your connection and try again.", "No se pudo crear la lista. Revisa la conexión y vuelve a intentarlo.")}
        </Text>
      )}
      {onCreate &&
        (adding ? (
          <View style={styles.createRow}>
            <TextInput
              style={styles.input}
              placeholder={tx("New list name", "Nombre de la lista")}
              value={name}
              onChangeText={setName}
              autoFocus
              editable={!creating}
              onSubmitEditing={() => void submit()}
              returnKeyType="done"
            />
            <Pressable accessibilityRole="button"
              style={[styles.addBtn, (!name.trim() || creating) && styles.addBtnOff]}
              disabled={!name.trim() || creating}
              onPress={() => void submit()}
              accessibilityState={{ busy: creating }}
            >
              {creating ? (
                <ActivityIndicator size="small" color={colors.white} />
              ) : (
                <Text style={styles.addBtnText}>{tx("Create", "Crear")}</Text>
              )}
            </Pressable>
          </View>
        ) : (
          <Pressable
            style={styles.createPill}
            onPress={() => setAdding(true)}
            accessibilityRole="button"
            accessibilityLabel={tx("Create new list", "Crear lista")}
          >
            <Ionicons name="add" size={18} color={colors.primary} />
            <Text style={styles.createPillText}>{tx("Create new list", "Crear lista")}</Text>
          </Pressable>
        ))}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { alignSelf: "stretch" },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.lg,
    paddingVertical: spacing.lg,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  cover: {
    width: 40,
    height: 40,
    borderRadius: radius.sm,
    backgroundColor: colors.chipBg,
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
  },
  coverImg: { width: "100%", height: "100%" },
  name: { ...typography.body, flex: 1, fontWeight: "600" },
  count: { ...typography.body, fontWeight: "700", color: colors.text },
  empty: {
    ...typography.caption,
    textAlign: "center",
    paddingVertical: spacing.xl,
  },
  createRow: { flexDirection: "row", gap: spacing.md, marginTop: spacing.lg },
  input: {
    color: "#22201d",
    flex: 1,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    borderRadius: radius.sm,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
  },
  addBtn: {
    backgroundColor: colors.primary,
    borderRadius: radius.sm,
    paddingHorizontal: spacing.xl,
    justifyContent: "center",
  },
  addBtnOff: { opacity: 0.5 },
  addBtnText: { color: colors.white, fontWeight: "700" },
  createPill: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: spacing.sm,
    alignSelf: "center",
    marginTop: spacing.xl,
    borderWidth: 1,
    borderColor: colors.primary,
    borderRadius: radius.pill,
    paddingHorizontal: spacing.xl,
    paddingVertical: spacing.md,
  },
  createPillText: { color: colors.primary, fontWeight: "700" },
});
