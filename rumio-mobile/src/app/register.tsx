import { useRouter } from "expo-router";
import { useState } from "react";
import { StyleSheet, Text, View } from "react-native";

import { Button, Input } from "@/components/ui";
import { GoogleSignInButton } from "@/components/GoogleSignInButton";
import { errorMessage } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { colors, spacing } from "@/lib/theme";

export default function RegisterScreen() {
  const { register } = useAuth();
  const router = useRouter();
  const [form, setForm] = useState({ username: "", name: "", email: "", password: "" });
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  const set = (k: keyof typeof form) => (v: string) => setForm((f) => ({ ...f, [k]: v }));

  async function submit() {
    setError(null);
    setPending(true);
    try {
      await register({
        username: form.username.trim(),
        email: form.email.trim(),
        password: form.password,
        name: form.name.trim() || undefined,
      });
      router.replace("/(tabs)/profile");
    } catch (e) {
      setError(errorMessage(e, "Registration failed."));
    } finally {
      setPending(false);
    }
  }

  return (
    <View style={styles.container}>
      <Input placeholder="Username" autoCapitalize="none" value={form.username} onChangeText={set("username")} />
      <Input placeholder="Name (optional)" value={form.name} onChangeText={set("name")} />
      <Input placeholder="Email" autoCapitalize="none" keyboardType="email-address" value={form.email} onChangeText={set("email")} />
      <Input placeholder="Password (min 8 chars)" secureTextEntry value={form.password} onChangeText={set("password")} />
      {error && <Text style={styles.error}>{error}</Text>}
      <Button title="Sign up" onPress={submit} loading={pending} size="lg" fullWidth />
      <GoogleSignInButton
        onError={setError}
        onSuccess={() => router.replace("/(tabs)/profile")}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, padding: 20, gap: spacing.lg, backgroundColor: colors.surface },
  error: { color: colors.danger },
});
