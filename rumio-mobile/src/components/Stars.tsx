import { Ionicons } from "@expo/vector-icons";

import { Pressable, Text, View } from "react-native";
import { tx } from "@/lib/i18n";

const AMBER = "#f59e0b";
const GREY = "#d6caba";

/** Read-only star row with the numeric average and optional count. */
export function StarsDisplay({
  value,
  count,
  size = 14,
}: {
  value: number | null;
  count?: number;
  size?: number;
}) {
  // No rating yet (or an average with zero ratings behind it): say so instead
  // of showing stars like "4.5 (0)".
  if (value == null || count === 0) {
    return <Text style={{ fontSize: 12, color: "#a39787" }}>{tx("No ratings yet", "Sin valoraciones")}</Text>;
  }
  const rounded = Math.round(value);
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
      {[1, 2, 3, 4, 5].map((n) => (
        <Ionicons
          key={n}
          name={n <= rounded ? "star" : "star-outline"}
          size={size}
          color={n <= rounded ? AMBER : GREY}
        />
      ))}
      <Text style={{ fontSize: 12, color: "#5f574d", fontWeight: "600" }}>
        {value.toFixed(1)}
        {count != null ? ` (${count})` : ""}
      </Text>
    </View>
  );
}

/** Tappable 1–5 star input. */
export function StarsInput({
  value,
  onChange,
  size = 32,
  disabled,
}: {
  value: number;
  onChange: (v: number) => void;
  size?: number;
  disabled?: boolean;
}) {
  return (
    <View style={{ flexDirection: "row", gap: 6 }}>
      {[1, 2, 3, 4, 5].map((n) => (
        <Pressable
          key={n}
          disabled={disabled}
          onPress={() => onChange(n)}
          accessibilityRole="button"
          accessibilityLabel={tx(`${n} star${n > 1 ? "s" : ""}`, `${n} estrella${n > 1 ? "s" : ""}`)}
          accessibilityState={{ selected: value === n }}
        >
          <Ionicons
            name={n <= value ? "star" : "star-outline"}
            size={size}
            color={n <= value ? AMBER : GREY}
          />
        </Pressable>
      ))}
    </View>
  );
}
