import type { ReactNode } from "react";
import {
  ScrollView,
  StyleSheet,
  View,
  type StyleProp,
  type ViewStyle,
} from "react-native";

import { colors } from "@/lib/theme";

export interface ScreenProps {
  children: ReactNode;
  scroll?: boolean;
  surface?: boolean;
  contentStyle?: StyleProp<ViewStyle>;
  keyboardShouldPersistTaps?: "always" | "never" | "handled";
}

/** Root screen wrapper applying the standard background. */
export function Screen({
  children,
  scroll = false,
  surface = false,
  contentStyle,
  keyboardShouldPersistTaps,
}: ScreenProps) {
  const bg = { backgroundColor: surface ? colors.surface : colors.bg };
  if (scroll) {
    return (
      <ScrollView
        style={[styles.fill, bg]}
        contentContainerStyle={contentStyle}
        keyboardShouldPersistTaps={keyboardShouldPersistTaps}
      >
        {children}
      </ScrollView>
    );
  }
  return <View style={[styles.fill, bg, contentStyle]}>{children}</View>;
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
});
