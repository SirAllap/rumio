import { StyleSheet, View } from "react-native";
import Svg, { Defs, LinearGradient, Rect, Stop } from "react-native-svg";

import { colors } from "@/lib/theme";

/**
 * Soft fade at the right edge of a horizontal chip row: the row clearly
 * continues (swipe), instead of a chip looking chopped off by the screen.
 */
export function EdgeFade({ width = 32, color = colors.bg }: { width?: number; color?: string }) {
  return (
    <View pointerEvents="none" style={[styles.fade, { width }]}>
      <Svg width="100%" height="100%">
        <Defs>
          <LinearGradient id="edgefade" x1="0" y1="0" x2="1" y2="0">
            <Stop offset="0" stopColor={color} stopOpacity={0} />
            <Stop offset="1" stopColor={color} stopOpacity={1} />
          </LinearGradient>
        </Defs>
        <Rect x="0" y="0" width="100%" height="100%" fill="url(#edgefade)" />
      </Svg>
    </View>
  );
}

const styles = StyleSheet.create({
  fade: { position: "absolute", top: 0, bottom: 0, right: 0 },
});
