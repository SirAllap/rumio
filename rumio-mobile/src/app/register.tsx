import { useRouter } from "expo-router";
import { useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";

import { ApiError } from "@/lib/api";
import { useAuth } from "@/lib/auth";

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
      if (e instanceof ApiError && e.data && typeof e.data === "object") {
        setError(Object.values(e.data as Record<string, unknown>).flat().join(" "));
      } else {
        setError("Registration failed.");
      }
    } finally {
      setPending(false);
    }
  }

  return (
    <View style={styles.container}>
      <TextInput style={styles.input} placeholder="Username" autoCapitalize="none" value={form.username} onChangeText={set("username")} />
      <TextInput style={styles.input} placeholder="Name (optional)" value={form.name} onChangeText={set("name")} />
      <TextInput style={styles.input} placeholder="Email" autoCapitalize="none" keyboardType="email-address" value={form.email} onChangeText={set("email")} />
      <TextInput style={styles.input} placeholder="Password (min 8 chars)" secureTextEntry value={form.password} onChangeText={set("password")} />
      {error && <Text style={styles.error}>{error}</Text>}
      <Pressable style={styles.btn} onPress={submit} disabled={pending}>
        {pending ? <ActivityIndicator color="#fff" /> : <Text style={styles.btnText}>Sign up</Text>}
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, padding: 20, gap: 12, backgroundColor: "#fff" },
  input: {
    height: 48,
    borderWidth: 1,
    borderColor: "#e5e7eb",
    borderRadius: 10,
    paddingHorizontal: 14,
    fontSize: 15,
  },
  btn: {
    backgroundColor: "#15803d",
    height: 48,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
  },
  btnText: { color: "#fff", fontWeight: "700", fontSize: 16 },
  error: { color: "#dc2626" },
});
