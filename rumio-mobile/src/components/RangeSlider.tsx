/* eslint-disable react-hooks/refs --
 * This low-level gesture primitive keeps live slider state in a ref that is read
 * only inside PanResponder callbacks (which fire on user gestures, never during
 * render). The refs-in-render rule can't see that the access is deferred, so it
 * reports false positives on the responder factory below. */
import { useCallback, useMemo, useRef, useState } from "react";
import {
  LayoutChangeEvent,
  PanResponder,
  StyleSheet,
  Text,
  View,
} from "react-native";

import { colors, radius, spacing } from "@/lib/theme";

const THUMB = 26;

type Props = {
  min: number;
  max: number;
  step?: number;
  lower: number;
  upper: number;
  /** Called continuously while dragging with the snapped [lower, upper]. */
  onChange: (lower: number, upper: number) => void;
  /** Renders the value labels under the ends (e.g. "10 km", "+200 km"). */
  formatValue?: (v: number, isMax: boolean) => string;
};

/**
 * Dual-thumb range slider, Wikiloc-style (green filled track between two
 * handles). Built on the core PanResponder + onLayout measurement rather than
 * reanimated worklets so it behaves identically in a release APK with no
 * gesture-handler root wiring required.
 *
 * The thumbs can't cross: each is clamped to the other's current value.
 */
export function RangeSlider({
  min,
  max,
  step = 1,
  lower,
  upper,
  onChange,
  formatValue,
}: Props) {
  const [trackWidth, setTrackWidth] = useState(0);

  // Live values/config kept in a ref so the PanResponders — created once via
  // useMemo — read fresh state inside their (non-render) gesture callbacks.
  const ref = useRef({ lower, upper, width: 0, min, max, step, onChange });
  ref.current = { lower, upper, width: trackWidth, min, max, step, onChange };

  const onLayout = useCallback((e: LayoutChangeEvent) => {
    setTrackWidth(e.nativeEvent.layout.width);
  }, []);

  // Created once; gesture callbacks pull current values from `ref`.
  const [lowerPan, upperPan] = useMemo(() => {
    const make = (which: "lower" | "upper") => {
      let start = 0;
      const valueFromDx = (startValue: number, dx: number) => {
        const c = ref.current;
        const usable = Math.max(1, c.width - THUMB);
        const delta = (dx / usable) * (c.max - c.min);
        const v = startValue + delta;
        const clamped = Math.min(c.max, Math.max(c.min, v));
        const snapped = Math.round((clamped - c.min) / c.step) * c.step + c.min;
        return Math.min(c.max, Math.max(c.min, snapped));
      };
      return PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: () => true,
        onPanResponderGrant: () => {
          start = ref.current[which];
        },
        onPanResponderMove: (_e, g) => {
          const next = valueFromDx(start, g.dx);
          const { lower: lo, upper: hi, onChange: cb } = ref.current;
          if (which === "lower") cb(Math.min(next, hi), hi);
          else cb(lo, Math.max(next, lo));
        },
      });
    };
    return [make("lower"), make("upper")];
  }, []);

  const usable = Math.max(0, trackWidth - THUMB);
  const ratio = (v: number) => (max > min ? (v - min) / (max - min) : 0);
  const lowerX = ratio(lower) * usable;
  const upperX = ratio(upper) * usable;

  return (
    <View>
      <View style={styles.track} onLayout={onLayout}>
        <View style={styles.rail} />
        {trackWidth > 0 && (
          <>
            <View
              style={[
                styles.fill,
                { left: lowerX + THUMB / 2, width: Math.max(0, upperX - lowerX) },
              ]}
            />
            <View
              {...lowerPan.panHandlers}
              style={[styles.thumb, { left: lowerX }]}
              hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
            />
            <View
              {...upperPan.panHandlers}
              style={[styles.thumb, { left: upperX }]}
              hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
            />
          </>
        )}
      </View>
      {formatValue && (
        <View style={styles.labels}>
          <Text style={styles.label}>{formatValue(lower, false)}</Text>
          <Text style={styles.label}>{formatValue(upper, upper >= max)}</Text>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  track: {
    height: THUMB,
    justifyContent: "center",
  },
  rail: {
    height: 6,
    borderRadius: radius.pill,
    backgroundColor: colors.border,
  },
  fill: {
    position: "absolute",
    height: 6,
    borderRadius: radius.pill,
    backgroundColor: colors.primary,
  },
  thumb: {
    position: "absolute",
    width: THUMB,
    height: THUMB,
    borderRadius: THUMB / 2,
    backgroundColor: colors.white,
    borderWidth: 3,
    borderColor: colors.primary,
    shadowColor: "#000",
    shadowOpacity: 0.18,
    shadowRadius: 3,
    shadowOffset: { width: 0, height: 1 },
    elevation: 3,
  },
  labels: {
    flexDirection: "row",
    justifyContent: "space-between",
    marginTop: spacing.xs,
  },
  label: { fontSize: 13, fontWeight: "700", color: colors.textMuted },
});
