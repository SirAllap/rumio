import { Ionicons } from "@expo/vector-icons";
import { useState } from "react";
import { ActivityIndicator, Alert, Modal, Pressable, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { reportContent } from "@/lib/api";
import { colors, radius, spacing, typography } from "@/lib/theme";
import type { ReportReason, ReportTargetType } from "@/lib/types";
import { tx } from "@/lib/i18n";

// Built on render so the labels follow the current app language.
const reasons = (): { reason: ReportReason; label: string }[] => [
  { reason: "spam", label: tx("Spam or misleading", "Spam o engañoso") },
  { reason: "inappropriate", label: tx("Inappropriate or offensive", "Inapropiado u ofensivo") },
  { reason: "harassment", label: tx("Harassment or abuse", "Acoso o abuso") },
  { reason: "dangerous", label: tx("Dangerous or unsafe", "Peligroso") },
  { reason: "other", label: tx("Other", "Otro motivo") },
];

const TITLES: Record<string, () => string> = {
  route: () => tx("Report route", "Denunciar ruta"),
  user: () => tx("Report user", "Denunciar usuario"),
  comment: () => tx("Report comment", "Denunciar comentario"),
};

/** Bottom-sheet reason picker for reporting a route, comment, or user. */
export function ReportModal({
  visible,
  onClose,
  targetType,
  targetId,
  label = "content",
}: {
  visible: boolean;
  onClose: () => void;
  targetType: ReportTargetType;
  targetId: number;
  label?: string;
}) {
  const insets = useSafeAreaInsets();
  const [busy, setBusy] = useState<ReportReason | null>(null);

  async function submit(reason: ReportReason) {
    if (busy) return;
    setBusy(reason);
    try {
      await reportContent(targetType, targetId, reason);
      onClose();
      Alert.alert(tx("Thanks", "Gracias"), tx("Report submitted — our team will review it.", "Denuncia enviada: la revisaremos."));
    } catch {
      Alert.alert(tx("Couldn't submit", "No se pudo enviar"), tx("Please try again in a moment.", "Inténtalo de nuevo en un momento."));
    } finally {
      setBusy(null);
    }
  }

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable accessible={false} style={styles.backdrop} onPress={onClose}>
        <Pressable accessible={false} style={[styles.sheet, { paddingBottom: Math.max(insets.bottom, 16) + 16 }]} onPress={(e) => e.stopPropagation()}>
          <View style={styles.header}>
            <Text style={styles.title}>{(TITLES[label] ?? (() => tx("Report", "Denunciar")))()}</Text>
            <Pressable accessibilityRole="button" onPress={onClose} accessibilityLabel={tx("Close", "Cerrar")}>
              <Ionicons name="close" size={22} color={colors.textFaint} />
            </Pressable>
          </View>
          <Text style={styles.subtitle}>{tx("Why are you reporting this?", "¿Por qué lo denuncias?")}</Text>
          {reasons().map((r) => (
            <Pressable
              key={r.reason}
              style={styles.row}
              disabled={busy !== null}
              onPress={() => submit(r.reason)}
              accessibilityRole="button"
            >
              <Text style={[styles.rowText, busy && busy !== r.reason && { opacity: 0.4 }]}>{r.label}</Text>
              {busy === r.reason ? (
                <ActivityIndicator size="small" color={colors.primary} />
              ) : (
                <Ionicons name="chevron-forward" size={16} color={colors.icon} />
              )}
            </Pressable>
          ))}
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: "rgba(0,0,0,0.4)", justifyContent: "flex-end" },
  sheet: {
    backgroundColor: colors.surface,
    borderTopLeftRadius: radius.xl,
    borderTopRightRadius: radius.xl,
    padding: spacing.xl,
    paddingBottom: spacing.xxl,
  },
  header: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  title: { ...typography.title },
  subtitle: { ...typography.caption, marginTop: spacing.xs, marginBottom: spacing.md },
  row: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingVertical: spacing.lg,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  rowText: { ...typography.body },
});
