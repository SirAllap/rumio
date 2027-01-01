import { Ionicons } from "@expo/vector-icons";
import * as Google from "expo-auth-session/providers/google";
import * as WebBrowser from "expo-web-browser";
import { useEffect, useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text } from "react-native";

import { useAuth } from "@/lib/auth";
import { colors, radius, spacing } from "@/lib/theme";
import { tx } from "@/lib/i18n";

// Required for the auth-session redirect to dismiss the in-app browser and
// deliver the result back to the app.
WebBrowser.maybeCompleteAuthSession();

// Per-platform OAuth client IDs. Mirrors the web app's off-by-default pattern
// (NEXT_PUBLIC_GOOGLE_CLIENT_ID): with none configured the button renders
// nothing, so a build without Google credentials behaves exactly as before.
const IOS_CLIENT_ID = process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID;
const ANDROID_CLIENT_ID = process.env.EXPO_PUBLIC_GOOGLE_ANDROID_CLIENT_ID;
const WEB_CLIENT_ID = process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID;

export const GOOGLE_ENABLED = Boolean(IOS_CLIENT_ID || ANDROID_CLIENT_ID || WEB_CLIENT_ID);

interface Props {
  onError?: (msg: string) => void;
  onSuccess?: () => void;
}

/**
 * "Continue with Google". Opens the Google sign-in flow, then exchanges the
 * returned ID token for a Rumio session via the auth context's `socialLogin`
 * (the same backend `/api/auth/social/` endpoint the web app uses). Renders
 * nothing unless at least one EXPO_PUBLIC_GOOGLE_*_CLIENT_ID is set — gating the
 * inner component (not a hook) so the auth request only loads when configured.
 */
export function GoogleSignInButton(props: Props) {
  if (!GOOGLE_ENABLED) return null;
  return <GoogleButton {...props} />;
}

function GoogleButton({ onError, onSuccess }: Props) {
  const { socialLogin } = useAuth();
  const [pending, setPending] = useState(false);
  const [request, response, promptAsync] = Google.useIdTokenAuthRequest({
    iosClientId: IOS_CLIENT_ID,
    androidClientId: ANDROID_CLIENT_ID,
    webClientId: WEB_CLIENT_ID,
  });

  useEffect(() => {
    if (!response) return;
    if (response.type === "success") {
      const idToken = response.params?.id_token;
      if (!idToken) {
        setPending(false);
        onError?.(tx("Google sign-in failed. Please try again.", "No se pudo entrar con Google. Prueba otra vez."));
        return;
      }
      socialLogin("google", idToken)
        .then(() => onSuccess?.())
        .catch(() => onError?.(tx("Google sign-in failed. Please try again.", "No se pudo entrar con Google. Prueba otra vez.")))
        .finally(() => setPending(false));
    } else if (response.type === "error") {
      setPending(false);
      onError?.(tx("Google sign-in failed. Please try again.", "No se pudo entrar con Google. Prueba otra vez."));
    } else {
      // dismissed / cancelled
      setPending(false);
    }
  }, [response, socialLogin, onError, onSuccess]);

  return (
    <Pressable
      style={[styles.button, !request && styles.disabled]}
      disabled={!request || pending}
      onPress={() => {
        setPending(true);
        void promptAsync();
      }}
      accessibilityRole="button"
      accessibilityLabel={tx("Continue with Google", "Continuar con Google")}
    >
      {pending ? (
        <ActivityIndicator color={colors.text} />
      ) : (
        <>
          <Ionicons name="logo-google" size={18} color={colors.text} />
          <Text style={styles.label}>{tx("Continue with Google", "Continuar con Google")}</Text>
        </>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: spacing.md,
    height: 48,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    backgroundColor: colors.surface,
  },
  disabled: { opacity: 0.5 },
  label: { fontSize: 15, fontWeight: "700", color: colors.text },
});
