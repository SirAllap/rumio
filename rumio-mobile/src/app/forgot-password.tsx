import { useState } from "react";
import { StyleSheet, Text, View } from "react-native";

import { Button, Input } from "@/components/ui";
import { requestPasswordReset } from "@/lib/api";
import { colors, spacing } from "@/lib/theme";

export default function ForgotPasswordScreen() {
  const [email, setEmail] = useState("");
  const [pending, setPending] = useState(false);
  const [sent, setSent] = useState(false);

  async function submit() {
    setPending(true);
    try {
      await requestPasswordReset(email.trim());
    } catch {
      /* Never reveal whether the address exists — show the same confirmation. */
    }
    setSent(true);
    setPending(false);
  }

  if (sent) {
    return (
      <View style={styles.container}>
        <Text style={styles.body}>
          If an account exists for that address, we&apos;ve emailed a link to
          reset your password. Open it on this device to finish.
        </Text>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <Text style={styles.body}>
        Enter your email and we&apos;ll send you a link to choose a new password.
      </Text>
      <Input
        placeholder="Email"
        autoCapitalize="none"
        keyboardType="email-address"
        value={email}
        onChangeText={setEmail}
      />
      <Button
        title="Send reset link"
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
});
