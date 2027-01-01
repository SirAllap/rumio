import { useState } from "react";
import { Pressable, StyleSheet, Text, type StyleProp, type TextStyle } from "react-native";

import { tx } from "@/lib/i18n";
import { colors } from "@/lib/theme";

/** A long text, folded to a few lines until you ask for the rest. */
export function MoreText({ text, lines = 5, style }: { text: string; lines?: number; style?: StyleProp<TextStyle> }) {
  const [open, setOpen] = useState(false);
  // About 45 characters to a line at this size; paragraphs count as lines too.
  const long = text.split("\n").reduce((n, p) => n + Math.max(1, Math.ceil(p.length / 45)), 0) > lines + 1;
  return (
    <Pressable onPress={() => setOpen((v) => !v)} disabled={!long} accessibilityRole={long ? "button" : undefined} accessibilityState={long ? { expanded: open } : undefined}>
      <Text style={style} numberOfLines={long && !open ? lines : undefined}>
        {text}
      </Text>
      {long ? <Text style={styles.more}>{open ? tx("Show less", "Ver menos") : tx("Read more", "Leer más")}</Text> : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  more: { fontSize: 15, fontWeight: "700", color: colors.primary, paddingVertical: 8 },
});
