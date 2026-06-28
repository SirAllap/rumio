import type { ReactNode } from "react";
import { StyleSheet, Text, View, type StyleProp, type ViewStyle } from "react-native";

import { colors, spacing } from "@/lib/theme";

export interface SectionTitleProps {
  children: ReactNode;
  right?: ReactNode;
  style?: StyleProp<ViewStyle>;
}

/** Bold section heading with an optional right-aligned slot (count, stars, etc.). */
export function SectionTitle({ children, right, style }: SectionTitleProps) {
  return (
    <View style={[styles.row, style]}>
      <Text style={styles.title}>{children}</Text>
      {right}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginTop: 18,
  },
  title: { fontSize: 16, fontWeight: "700", color: colors.text },
});
