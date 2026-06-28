import { ActivityIndicator, type ActivityIndicatorProps } from "react-native";

import { colors } from "@/lib/theme";

export interface LoadingStateProps {
  fill?: boolean;
  size?: ActivityIndicatorProps["size"];
}

/** Centered spinner in the brand color. Replaces the many hardcoded ActivityIndicators. */
export function LoadingState({ fill = true, size }: LoadingStateProps) {
  return (
    <ActivityIndicator
      color={colors.primary}
      size={size}
      style={fill ? { flex: 1 } : { marginVertical: 16 }}
    />
  );
}
