import { Link, useLocalSearchParams, useRouter } from "expo-router";
import { useState } from "react";
import { StyleSheet, Text, View } from "react-native";

import { Button, Input } from "@/components/ui";
import { ApiError, confirmPasswordReset } from "@/lib/api";
import { colors, spacing } from "@/lib/theme";
import { tx } from "@/lib/i18n";

/**
 * Choose a new password from a reset link. Opened via the deep link
 * `rumiomobile://reset-password?uid=…&token=…` that the reset email points to.
 */
export default function ResetPasswordScreen() {
  const { uid, token } = useLocalSearchParams<{ uid?: string; token?: string }>();
  const router = useRouter();
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [done, setDone] = useState(false);

  if (!uid || !token) {
    return (
      <View style={styles.container}>
        <Text style={styles.body}>
          This reset link is invalid or incomplete.{" "}
          <Link href="/forgot-password" style={styles.link}>
            {tx("Request a new one", "Pide uno nuevo")}
          </Link>
          .
        </Text>
      </View>
    );
  }

  async function submit() {
    setError(null);
    if (password.length < 8) {
      setError("Password must be at least 8 characters.");
      return;
    }
    if (password !== confirm) {
      setError("Passwords don't match.");
      return;
    }
    setPending(true);
    try {
      await confirmPasswordReset(uid!, token!, password);
      setDone(true);
      setTimeout(() => router.replace("/login"), 1500);
    } catch (err) {
      if (err instanceof ApiError && err.status === 400) {
        const data = err.data as { new_password?: string[]; detail?: string };
        setError(
          data.new_password?.[0] ??
            data.detail ??
            "This reset link is invalid or has expired.",
        );
      } else {
        setError("Something went wrong. Please try again.");
      }
      setPending(false);
    }
  }

  if (done) {
    return (
      <View style={styles.container}>
        <Text style={styles.body}>
          {tx("Your password has been reset. Taking you to log in…", "Contraseña cambiada. Te llevamos a entrar…")}
        </Text>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <Text style={styles.body}>{tx("Choose a new password for your account.", "Elige una contraseña nueva para tu cuenta.")}</Text>
      <Input
        placeholder={tx("New password (min 8 chars)", "Contraseña nueva (mín. 8 caracteres)")}
        secureTextEntry
        value={password}
        onChangeText={setPassword}
      />
      <Input
        placeholder={tx("Confirm new password", "Repite la contraseña nueva")}
        secureTextEntry
        value={confirm}
        onChangeText={setConfirm}
      />
      {error && <Text style={styles.error}>{error}</Text>}
      <Button
        title={tx("Reset password", "Cambiar contraseña")}
        onPress={submit}
        loading={pending}
        size="lg"
        fullWidth
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, padding: 20, gap: spacing.lg, backgroundColor: colors.surface },
  body: { color: colors.textMuted },
  error: { color: colors.danger },
  link: { color: colors.primary, fontWeight: "600" },
});
