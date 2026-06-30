import { Ionicons } from "@expo/vector-icons";
import { useState } from "react";
import { Alert, Modal, Pressable, StyleSheet, Text, View } from "react-native";

import { reportContent } from "@/lib/api";
import { colors, radius, spacing, typography } from "@/lib/theme";
import type { ReportReason, ReportTargetType } from "@/lib/types";

const REASONS: { reason: ReportReason; label: string }[] = [
  { reason: "spam", label: "Spam or misleading" },
  { reason: "inappropriate", label: "Inappropriate or offensive" },
  { reason: "harassment", label: "Harassment or abuse" },
  { reason: "dangerous", label: "Dangerous or unsafe" },
  { reason: "other", label: "Other" },
];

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
  const [busy, setBusy] = useState(false);

  async function submit(reason: ReportReason) {
    setBusy(true);
    try {
      await reportContent(targetType, targetId, reason);
      onClose();
      Alert.alert("Thanks", "Report submitted — our team will review it.");
    } catch {
      Alert.alert("Couldn't submit", "Please try again in a moment.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose}>
        <Pressable style={styles.sheet} onPress={(e) => e.stopPropagation()}>
          <View style={styles.header}>
            <Text style={styles.title}>Report {label}</Text>
            <Pressable onPress={onClose} accessibilityLabel="Close">
              <Ionicons name="close" size={22} color={colors.textFaint} />
            </Pressable>
          </View>
          <Text style={styles.subtitle}>Why are you reporting this?</Text>
          {REASONS.map((r) => (
            <Pressable
              key={r.reason}
              style={styles.row}
              disabled={busy}
              onPress={() => submit(r.reason)}
              accessibilityRole="button"
            >
              <Text style={styles.rowText}>{r.label}</Text>
              <Ionicons name="chevron-forward" size={16} color={colors.icon} />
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
