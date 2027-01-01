import { useRouter } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { FlatList, RefreshControl, StyleSheet } from "react-native";

import { RouteCard } from "@/components/RouteCard";
import { EmptyState, LoadingState } from "@/components/ui";
import { getFeed } from "@/lib/api";
import { peek } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { colors, spacing } from "@/lib/theme";
import type { RouteListItem } from "@/lib/types";
import { tx } from "@/lib/i18n";

export default function FeedScreen() {
  const { user } = useAuth();
  const router = useRouter();
  const cached = user ? peek(() => getFeed(1)) : undefined;
  const [routes, setRoutes] = useState<RouteListItem[]>(cached?.results ?? []);
  const [loading, setLoading] = useState(!cached);
  const [refreshing, setRefreshing] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [page, setPage] = useState(1);
  const [hasNext, setHasNext] = useState(false);
  const [error, setError] = useState(false);

  // Ignore responses from superseded queries (see Explore screen).
  const reqId = useRef(0);

  const run = useCallback(
    async (nextPage: number) => {
      const reset = nextPage === 1;
      const id = ++reqId.current;
      if (reset) setError(false);
      else setLoadingMore(true);
      try {
        const data = await getFeed(nextPage);
        if (id !== reqId.current) return;
        setRoutes((prev) => (reset ? data.results : [...prev, ...data.results]));
        setHasNext(Boolean(data.next));
        setPage(nextPage);
      } catch {
        if (id !== reqId.current) return;
        // Keep what's on screen; the error only shows on an empty screen.
        if (reset) setError(true);
      } finally {
        if (id === reqId.current) {
          setLoading(false);
          setLoadingMore(false);
          setRefreshing(false);
        }
      }
    },
    [],
  );

  useEffect(() => {
    if (user) run(1);
    else setLoading(false);
  }, [run, user]);

  function loadMore() {
    if (hasNext && !loadingMore && !loading) run(page + 1);
  }

  if (!user) {
    return (
      <EmptyState
        icon="people-outline"
        title={tx("Log in to see routes from people you follow.", "Inicia sesión para ver las rutas de la gente que sigues.")}
        action={{ label: tx("Log in", "Entrar"), onPress: () => router.push("/login") }}
      />
    );
  }

  if (loading) return <LoadingState />;

  return (
    <FlatList
      style={styles.container}
      data={routes}
      keyExtractor={(r) => String(r.id)}
      renderItem={({ item }) => <RouteCard route={item} />}
      contentContainerStyle={styles.list}
      onEndReached={loadMore}
      onEndReachedThreshold={0.5}
      ListFooterComponent={loadingMore ? <LoadingState fill={false} /> : null}
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={() => {
            setRefreshing(true);
            run(1);
          }}
        />
      }
      ListEmptyComponent={
        error ? (
          <EmptyState
            icon="cloud-offline-outline"
            title={tx("Couldn't load your feed.", "No se pudo cargar tu actividad.")}
            action={{ label: tx("Retry", "Reintentar"), onPress: () => run(1) }}
          />
        ) : (
          <EmptyState
            icon="compass-outline"
            title={tx("Your feed is empty.", "Tu comunidad está vacía.")}
            subtitle={tx("Follow other explorers to see their latest routes here.", "Sigue a otras personas para ver aquí sus últimas rutas.")}
            action={{ label: tx("Explore routes", "Explorar rutas"), onPress: () => router.push("/explore") }}
          />
        )
      }
    />
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bg },
  list: { padding: spacing.lg, flexGrow: 1 },
});
