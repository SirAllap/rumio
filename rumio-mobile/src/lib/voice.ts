import * as Speech from "expo-speech";

import { getLanguage } from "./i18n";

/** Speak a short phrase in the app language. Never throws; no-op if unsupported. */
export function speak(text: string): void {
  try {
    Speech.stop();
    Speech.speak(text, {
      language: getLanguage() === "en" ? "en-US" : "es-ES",
      rate: 1.0,
    });
  } catch {
    // Voice is a nicety; a TTS failure must never affect navigation.
  }
}

export function stopSpeaking(): void {
  try {
    Speech.stop();
  } catch {
    // ignore
  }
}
