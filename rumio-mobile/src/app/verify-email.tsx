import { Link, useLocalSearchParams } from "expo-router";
import { useEffect, useState } from "react";
import { ActivityIndicator, StyleSheet, Text, View } from "react-native";

import { verifyEmail } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { colors, spacing } from "@/lib/theme";
import { tx } from "@/lib/i18n";

type State = "pending" | "ok" | "error";

/**
 * Confirm an email address from the verification link. Opened via the deep link
 * `rumiomobile://verify-email?uid=…&token=…` that the verification email points to.
 */
export default function VerifyEmailScreen() {
  const { uid, token } = useLocalSearchParams<{ uid?: string; token?: string }>();
  const { refreshUser } = useAuth();
  const [state, setState] = useState<State>("pending");

  useEffect(() => {
    if (!uid || !token) {
      setState("error");
      return;
    }
    let active = true;
    verifyEmail(uid, token)
      .then(() => {
        if (!active) return;
        setState("ok");
        // Refresh the cached profile so any "verify your email" banner clears.
        void refreshUser();
      })
      .catch(() => active && setState("error"));
    return () => {
      active = false;
    };
  }, [uid, token, refreshUser]);

  return (
    <View style={styles.container}>
      {state === "pending" && (
        <>
          <ActivityIndicator color={colors.primary} />
          <Text style={styles.body}>{tx("Verifying your email…", "Verificando tu correo…")}</Text>
        </>
      )}
      {state === "ok" && (
        <>
          <Text style={styles.body}>{tx("Your email address is verified. Thanks!", "Tu correo está verificado. ¡Gracias!")}</Text>
          <Link href="/(tabs)" style={styles.link}>
            {tx("Go to Rumio", "Ir a Rumio")}
          </Link>
        </>
      )}
      {state === "error" && (
        <>
          <Text style={styles.body}>
            This verification link is invalid or has expired. Log in and request a
            new verification email from your settings.
          </Text>
          <Link href="/login" style={styles.link}>
            {tx("Log in", "Entrar")}
          </Link>
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    padding: 20,
    gap: spacing.lg,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.surface,
  },
  body: { color: colors.textMuted, textAlign: "center" },
  link: { color: colors.primary, fontWeight: "600" },
});
