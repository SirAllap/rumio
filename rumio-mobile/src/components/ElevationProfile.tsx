import { useMemo, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import Svg, { Defs, Line, LinearGradient, Path, Stop, Text as SvgText } from "react-native-svg";

import { formatDistance, formatElevation } from "@/lib/format";
import { tx } from "@/lib/i18n";
import { climbTotals } from "@/lib/navigation";
import { colors } from "@/lib/theme";

const H = 150;
const PAD_L = 40;
const PAD_R = 8;
const PAD_T = 10;
const PAD_B = 22;

/**
 * Elevation profile as an area chart with axes (km along, metres up) — like
 * the web's chart. `profile` is the API's `elevation_profile`: [km, m] pairs.
 */
export function ElevationProfile({ profile, atKm, gain }: { profile: [number, number][]; atKm?: number; /** The climb, when it is already on screen: not said twice. */ gain?: number }) {
  const [w, setW] = useState(0);
  const data = useMemo(() => {
    const pts = profile.filter((p) => Number.isFinite(p[0]) && Number.isFinite(p[1]));
    if (pts.length < 2) return null;
    let lo = Infinity;
    let hi = -Infinity;
    for (const [, e] of pts) {
      lo = Math.min(lo, e);
      hi = Math.max(hi, e);
    }
    // Round the axis to tidy steps and keep flat routes from looking steep.
    const span = Math.max(hi - lo, 40);
    const step = span > 600 ? 200 : span > 250 ? 100 : span > 100 ? 50 : 20;
    const yMin = Math.floor(lo / step) * step;
    const yMax = Math.ceil((lo + span) / step) * step;
    const totalKm = pts[pts.length - 1][0] || 1;
    const climb = climbTotals(pts);
    return { pts, lo, hi, yMin, yMax, step, totalKm, climb };
  }, [profile]);

  if (!data) return null;
  const { pts, lo, hi, yMin, yMax, step, totalKm, climb } = data;
  const iw = Math.max(1, w - PAD_L - PAD_R);
  const ih = H - PAD_T - PAD_B;
  const x = (km: number) => PAD_L + (km / totalKm) * iw;
  const y = (m: number) => PAD_T + (1 - (m - yMin) / (yMax - yMin || 1)) * ih;
  // Downsample for drawing speed on long tracks.
  const every = Math.max(1, Math.floor(pts.length / 300));
  const drawn = pts.filter((_, i) => i % every === 0 || i === pts.length - 1);
  const line = drawn.map(([km, m], i) => `${i ? "L" : "M"}${x(km).toFixed(1)},${y(m).toFixed(1)}`).join(" ");
  const area = `${line} L${x(totalKm).toFixed(1)},${PAD_T + ih} L${PAD_L},${PAD_T + ih} Z`;
  const yTicks: number[] = [];
  for (let v = yMin; v <= yMax; v += step) yTicks.push(v);
  const xTicks = [0, totalKm / 2, totalKm];

  // Drawn downhill: the climb on screen is for the harder way, so say which is which.
  const downhill = gain != null && gain - climb.upM > 15 && climb.downM > climb.upM;

  return (
    <View>
      <View style={styles.legend}>
        {gain == null || downhill ? <Text style={styles.legendText}>↗ +{formatElevation(climb.upM)}</Text> : null}
        {/* Back where you started: what goes up comes down. */}
        <Text style={styles.legendText}>↘ −{formatElevation(gain != null && Math.abs(climb.upM - climb.downM) < 15 ? gain : climb.downM)}</Text>
        <Text style={styles.legendText}>
          {tx("max", "máx")} {formatElevation(hi)} · {tx("min", "mín")} {formatElevation(lo)}
        </Text>
      </View>
      {downhill ? (
        <Text style={[styles.legendText, { marginBottom: 6 }]}>
          {tx(`Drawn downhill. The other way round you climb ${formatElevation(gain)}.`, `Está trazada de bajada. En sentido contrario subes ${formatElevation(gain)}.`)}
        </Text>
      ) : null}
      <View onLayout={(e) => setW(e.nativeEvent.layout.width)} style={{ height: H }} accessibilityLabel={tx("Elevation profile", "Perfil de altura")}>
        {w > 0 && (
          <Svg width={w} height={H}>
            <Defs>
              <LinearGradient id="elev" x1="0" y1="0" x2="0" y2="1">
                <Stop offset="0" stopColor="#d0613a" stopOpacity={0.45} />
                <Stop offset="1" stopColor="#d0613a" stopOpacity={0.05} />
              </LinearGradient>
            </Defs>
            {yTicks.map((v) => (
              <Line key={`g${v}`} x1={PAD_L} x2={PAD_L + iw} y1={y(v)} y2={y(v)} stroke={colors.border} strokeWidth={1} />
            ))}
            <Path d={area} fill="url(#elev)" />
            <Path d={line} fill="none" stroke="#bf4e2a" strokeWidth={2.5} strokeLinejoin="round" />
            {atKm != null && atKm >= 0 && atKm <= totalKm && (
              <Line x1={x(atKm)} x2={x(atKm)} y1={PAD_T} y2={PAD_T + ih} stroke="#2563eb" strokeWidth={2} />
            )}
            {yTicks.map((v) => (
              <SvgText key={`y${v}`} x={PAD_L - 6} y={y(v) + 4} fontSize={10} fill={colors.textMuted} textAnchor="end">
                {formatElevation(v)}
              </SvgText>
            ))}
            {xTicks.map((km, i) => (
              <SvgText
                key={`x${i}`}
                x={x(km)}
                y={H - 6}
                fontSize={10}
                fill={colors.textMuted}
                textAnchor={i === 0 ? "start" : i === 2 ? "end" : "middle"}
              >
                {formatDistance(km)}
              </SvgText>
            ))}
          </Svg>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  legend: { flexDirection: "row", flexWrap: "wrap", gap: 12, marginBottom: 6 },
  legendText: { fontSize: 14, fontWeight: "600", color: colors.textMuted },
});
