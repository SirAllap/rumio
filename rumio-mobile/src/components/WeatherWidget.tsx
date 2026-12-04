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
        <Ionicons name="cloud-outline" size={15} color="#bf4e2a" />
        <Text style={styles.headerText}>{tx("Weather at the start", "Tiempo en el inicio")}</Text>
      </View>
      {loading ? (
        <ActivityIndicator style={styles.body} color="#bf4e2a" />
      ) : weather ? (
        <View style={styles.body}>
          <Ionicons
            name={weatherIcon(weather.weathercode) as keyof typeof Ionicons.glyphMap}
            size={40}
            color="#bf4e2a"
          />
          <Text style={styles.temp}>{Math.round(weather.temperature)}°C</Text>
          <View style={styles.detail}>
            <Text style={styles.desc}>
              {weatherDescription(weather.weathercode)}
            </Text>
            <View style={styles.windRow}>
              <Ionicons name="navigate-outline" size={13} color="#746a5e" />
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
    borderColor: "#e8dfd2",
    borderRadius: 12,
    overflow: "hidden",
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: "#fbf1ea",
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  headerText: {
    color: "#bf4e2a",
    fontSize: 11,
    fontWeight: "800",
    letterSpacing: 0.5,
    textTransform: "uppercase",
  },
  body: { flexDirection: "row", alignItems: "center", gap: 14, padding: 14 },
  temp: { fontSize: 34, fontWeight: "800", color: "#22201d" },
  detail: { flex: 1 },
  desc: { fontWeight: "600", color: "#22201d" },
  windRow: { flexDirection: "row", alignItems: "center", gap: 4, marginTop: 2 },
  wind: { color: "#746a5e", fontSize: 13 },
  unavailable: { color: "#746a5e", padding: 14 },
});
