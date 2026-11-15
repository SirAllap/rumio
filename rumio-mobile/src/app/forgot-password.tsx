import { useState } from "react";
import { StyleSheet, Text, View } from "react-native";

import { Button, Input } from "@/components/ui";
import { requestPasswordReset } from "@/lib/api";
import { colors, spacing } from "@/lib/theme";
import { tx } from "@/lib/i18n";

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
          {tx("If an account exists for that address, we've emailed a link to reset your password. Open it on this device to finish.", "Si existe una cuenta con ese correo, te hemos enviado un enlace para cambiar la contraseña. Ábrelo en este móvil.")}
        </Text>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <Text style={styles.body}>
        {tx("Enter your email and we'll send you a link to choose a new password.", "Escribe tu correo y te enviaremos un enlace para elegir una contraseña nueva.")}
      </Text>
      <Input
        placeholder={tx("Email", "Correo")}
        autoCapitalize="none"
        keyboardType="email-address"
        value={email}
        onChangeText={setEmail}
      />
      <Button
        title={tx("Send reset link", "Enviar enlace")}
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
