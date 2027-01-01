import { useFocusEffect } from "expo-router";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { getSaved, getUserCompleted, getUserRoutes, listRoutes, peek } from "./api";
import { useAuth } from "./auth";
import { daysFor, savedDays } from "./dayForecasts";
import { baseScore, dedupe, eligible, type PickInput } from "./pickForDay";
import { getPrefs } from "./prefs";
import type { RouteListItem } from "./types";
import { driveFor, lastKnownPos, reachKm, useDriveTimes } from "./useDriveTimes";
import { useNow } from "./useNow";
import type { DayForecast } from "./weekend";

type Pos = { latitude: number; longitude: number };

export interface MyLists {
  mine: RouteListItem[];
  saved: RouteListItem[];
  done: RouteListItem[];
}

const EMPTY: RouteListItem[] = [];

/** Your own routes, the saved ones and the ones you've done. Draws from the phone first. */
export function useMyLists(): MyLists & { loading: boolean; failed: boolean; reload: () => Promise<void> } {
  const { user } = useAuth();
  const name = user?.username;
  const cached = useMemo<MyLists>(
    () =>
      name
        ? {
            mine: peek(() => getUserRoutes(name, 1))?.results ?? EMPTY,
            saved: peek(() => getSaved(1))?.results ?? EMPTY,
            done: peek(() => getUserCompleted(name, 1))?.results ?? EMPTY,
          }
        : { mine: EMPTY, saved: EMPTY, done: EMPTY },
    [name],
  );
  const [got, setGot] = useState<{ name: string; lists: MyLists } | null>(null);
  const [failed, setFailed] = useState(false);

  const reload = useCallback(async () => {
    if (!name) return;
    // A few pages are plenty for a phone; three lists at once.
    const all = async (page: (n: number) => ReturnType<typeof getSaved>) => {
      const out: RouteListItem[] = [];
      for (let n = 1; n <= 20; n++) {
        const d = await page(n);
        out.push(...d.results);
        if (!d.next) break;
      }
      return out;
    };
    const [mine, saved, done] = await Promise.allSettled([
      all((n) => getUserRoutes(name, n)),
      all((n) => getSaved(n)),
      all((n) => getUserCompleted(name, n)),
    ]);
    setFailed([mine, saved, done].every((r) => r.status === "rejected"));
    setGot((prev) => {
      const before = prev?.name === name ? prev.lists : cached;
      return {
        name,
        lists: {
          mine: mine.status === "fulfilled" ? mine.value : before.mine,
          saved: saved.status === "fulfilled" ? saved.value : before.saved,
          done: done.status === "fulfilled" ? done.value : before.done,
        },
      };
    });
  }, [name, cached]);

  useFocusEffect(
    useCallback(() => {
      void reload();
    }, [reload]),
  );

  const lists = got && got.name === name ? got.lists : cached;
  const loading = !!name && got?.name !== name && !lists.mine.length && !lists.saved.length && !lists.done.length;
  return { ...lists, loading, failed, reload };
}

/** Where you are, without asking for permission. ``undefined`` while finding out. */
export function usePos(): { pos: Pos | null | undefined; refresh: () => void } {
  const [pos, setPos] = useState<Pos | null | undefined>(undefined);
  const refresh = useCallback(() => {
    void lastKnownPos().then((p) =>
      setPos((cur) => (cur && p && Math.abs(cur.latitude - p.latitude) < 0.01 && Math.abs(cur.longitude - p.longitude) < 0.01 ? cur : p)),
    );
  }, []);
  useFocusEffect(refresh);
  return { pos, refresh };
}

const pointOf = (r: RouteListItem): Pos | null =>
  r.start_point?.coordinates ? { latitude: r.start_point.coordinates[1], longitude: r.start_point.coordinates[0] } : null;

/** How many trailheads to ask the forecast for. */
const FORECASTS = 24;

/**
 * Everything worth suggesting from here: what's within your usual drive, the
 * emblematic ones, and your own and saved routes you haven't done; with the
 * drive and the next days' forecast for the best of them.
 */
export function useRoutePool(pos: Pos | null | undefined, lists: MyLists) {
  const prefs = getPrefs();
  const maxDriveMin = prefs.maxDriveMin;
  const dogs = prefs.dogs;
  const near = pos ? `${pos.longitude.toFixed(2)},${pos.latitude.toFixed(2)}` : null;
  const [around, setAround] = useState<RouteListItem[]>(
    () => peek(() => listRoutes({ featured: "1" }))?.results ?? EMPTY,
  );
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [round, setRound] = useState(0);
  const slot = forecastSlot(useNow());

  useEffect(() => {
    if (pos === undefined) return;
    let alive = true;
    const onFoot = { activity_type: "hiking" };
    void Promise.allSettled([
      listRoutes({ featured: "1" }),
      listRoutes(near ? { ...onFoot, near, radius_km: reachKm(maxDriveMin), ordering: "near" } : { ...onFoot, ordering: "rating" }),
      listRoutes(near ? { ...onFoot, near, radius_km: reachKm(maxDriveMin), ordering: "rating" } : { ...onFoot, ordering: "rating", page: 2 }),
    ]).then((rs) => {
      if (!alive) return;
      const list = rs.flatMap((r) => (r.status === "fulfilled" ? r.value.results : []));
      setFailed(rs.every((r) => r.status === "rejected"));
      if (list.length) setAround(list);
      setLoading(false);
    });
    return () => {
      alive = false;
    };
    // ``near`` stands for pos.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [near, pos === undefined, maxDriveMin, round]);

  const { mine, saved, done } = lists;
  const routes = useMemo(() => dedupe([...mine, ...saved, ...around].map((route) => ({ route }))).map((x) => x.route), [mine, saved, around]);
  // New drive times arriving: work everything out again.
  const driveVersion = useDriveTimes(pos ?? null, routes);

  const base = useMemo<PickInput[]>(() => {
    const own = new Set([...mine, ...saved].map((r) => r.id));
    const finished = new Set(done.map((r) => r.id));
    return routes.map((route) => ({
      route,
      driveMin: pos ? (driveFor(pos, route)?.min ?? null) : null,
      yours: own.has(route.id),
      done: finished.has(route.id),
    }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [routes, pos, mine, saved, done, driveVersion]);

  // The forecast for the most promising ones, whatever the day.
  const wanted = useMemo(
    () =>
      base
        .filter((p) => eligible(p, { dogs, maxDriveMin }) && p.route.start_point)
        .sort((a, b) => baseScore(b, { dogs, maxDriveMin }) - baseScore(a, { dogs, maxDriveMin }))
        .slice(0, FORECASTS)
        .map((p) => p.route),
    [base, dogs, maxDriveMin],
  );
  const wantedKey = wanted.map((r) => r.id).sort().join(",");
  const [forecasts, setForecasts] = useState<Map<number, DayForecast[]>>(new Map());
  const asked = useRef("");
  useEffect(() => {
    if (!wanted.length || loading) return;
    const key = `${wantedKey}|${round}|${slot}`;
    if (asked.current === key) return;
    asked.current = key;
    void daysFor(wanted.map((r) => pointOf(r)!)).then((list) => {
      // No signal: ask again next time something changes.
      if (!list.some(Boolean)) asked.current = "";
      setForecasts((old) => {
        const next = new Map(old);
        wanted.forEach((r, i) => list[i] && next.set(r.id, list[i]!));
        return next;
      });
    });
  }, [wanted, wantedKey, loading, round, slot]);

  const poolFor = useCallback(
    (date: string): PickInput[] =>
      base.map((p) => {
        const at = pointOf(p.route);
        const days = (at ? savedDays(at) : undefined) ?? forecasts.get(p.route.id);
        return { ...p, day: days?.find((d) => d.date === date) ?? null };
      }),
    [base, forecasts],
  );

  return { poolFor, loading, failed, refresh: () => setRound((n) => n + 1), dogs, maxDriveMin };
}

/** Changes with the day and every two hours: time to look at the forecast again. */
const forecastSlot = (d: Date) => `${d.toDateString()}|${Math.floor(d.getTime() / 7_200_000)}`;

/** The next days' weather at one place. */
export function useDays(p: Pos | null | undefined): DayForecast[] | undefined {
  const now = useNow();
  const key = p ? `${p.latitude.toFixed(2)},${p.longitude.toFixed(2)}|${forecastSlot(now)}` : null;
  const [got, setGot] = useState<{ key: string; days?: DayForecast[] } | null>(null);
  useEffect(() => {
    if (!p || !key) return;
    let alive = true;
    void daysFor([p]).then(([days]) => alive && setGot({ key, days }));
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  if (!p) return undefined;
  return got?.key === key ? got.days : savedDays(p);
}
