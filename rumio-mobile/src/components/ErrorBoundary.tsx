import { Component, type ReactNode } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { colors, spacing } from "@/lib/theme";
import { tx } from "@/lib/i18n";

interface Props {
  children: ReactNode;
}
interface State {
  error: Error | null;
}

/**
 * Catches JavaScript render errors anywhere below it and shows a recoverable
 * screen instead of a blank/crashed app. (Native crashes can't be caught here.)
 */
export class ErrorBoundary extends Component<Props, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  reset = () => this.setState({ error: null });

  render() {
    if (this.state.error) {
      return (
        <View style={styles.wrap}>
          <Text style={styles.title}>{tx("Something went wrong", "Algo ha fallado")}</Text>
          <Text style={styles.body}>{this.state.error.message}</Text>
          <Pressable accessibilityRole="button" style={styles.btn} onPress={this.reset}>
            <Text style={styles.btnText}>{tx("Try again", "Reintentar")}</Text>
          </Pressable>
        </View>
      );
    }
    return this.props.children;
  }
}

const styles = StyleSheet.create({
  wrap: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: spacing.lg,
    padding: spacing.xxl,
    backgroundColor: colors.surface,
  },
  title: { fontSize: 18, fontWeight: "800", color: colors.text },
  body: { color: colors.textMuted, textAlign: "center" },
  btn: {
    backgroundColor: colors.primary,
    paddingHorizontal: 24,
    paddingVertical: 12,
    borderRadius: 10,
  },
  btnText: { color: colors.white, fontWeight: "700" },
});
