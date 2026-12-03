import { Ionicons } from "@expo/vector-icons";
import { useEffect, useState } from "react";
import { ActivityIndicator, StyleSheet, Text, View } from "react-native";

import {
  type CurrentWeather,
  getWeather,
  weatherDescription,
  weatherIcon,
} from "@/lib/weather";
import { tx } from "@/lib/i18n";

/** Current conditions at a route's start point. Silent if there's no point. */
export function WeatherWidget({
  lat,
  lng,
}: {
  lat: number | null;
  lng: number | null;
}) {
  const [weather, setWeather] = useState<CurrentWeather | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (lat == null || lng == null) {
      setLoading(false);
      return;
    }
    let active = true;
    getWeather(lat, lng)
      .then((w) => active && setWeather(w))
      .finally(() => active && setLoading(false));
    return () => {
      active = false;
    };
  }, [lat, lng]);

  if (lat == null || lng == null) return null;

  return (
    <View style={styles.card}>
      <View style={styles.header}>
        <Ionicons name="cloud-outline" size={15} color="#15803d" />
        <Text style={styles.headerText}>{tx("Weather at the start", "Tiempo en el inicio")}</Text>
      </View>
      {loading ? (
        <ActivityIndicator style={styles.body} color="#15803d" />
      ) : weather ? (
        <View style={styles.body}>
          <Ionicons
            name={weatherIcon(weather.weathercode) as keyof typeof Ionicons.glyphMap}
            size={40}
            color="#15803d"
          />
          <Text style={styles.temp}>{Math.round(weather.temperature)}°C</Text>
          <View style={styles.detail}>
            <Text style={styles.desc}>
              {weatherDescription(weather.weathercode)}
            </Text>
            <View style={styles.windRow}>
              <Ionicons name="navigate-outline" size={13} color="#6b7280" />
              <Text style={styles.wind}>
                {tx(`${Math.round(weather.windspeed)} km/h wind`, `Viento ${Math.round(weather.windspeed)} km/h`)}
              </Text>
            </View>
          </View>
        </View>
      ) : (
        <Text style={styles.unavailable}>
          {tx("Weather unavailable for this location.", "No hay previsión del tiempo para este lugar.")}
        </Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    marginTop: 18,
    borderWidth: 1,
    borderColor: "#e5e7eb",
    borderRadius: 12,
    overflow: "hidden",
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: "#f0fdf4",
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  headerText: {
    color: "#15803d",
    fontSize: 11,
    fontWeight: "800",
    letterSpacing: 0.5,
    textTransform: "uppercase",
  },
  body: { flexDirection: "row", alignItems: "center", gap: 14, padding: 14 },
  temp: { fontSize: 34, fontWeight: "800", color: "#111827" },
  detail: { flex: 1 },
  desc: { fontWeight: "600", color: "#111827" },
  windRow: { flexDirection: "row", alignItems: "center", gap: 4, marginTop: 2 },
  wind: { color: "#6b7280", fontSize: 13 },
  unavailable: { color: "#6b7280", padding: 14 },
});
