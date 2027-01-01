import { Ionicons } from "@expo/vector-icons";
import { Stack, useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Linking,
  Modal,
  Pressable,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { MapLayerButton } from "@/components/MapLayerButton";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { googleMapType, useMapLayer } from "@/lib/mapLayer";
import { toast } from "@/lib/toast";
import { useMapOnline } from "@/lib/connectivity";
import { useInFlight } from "@/lib/useInFlight";
import { authorLine, displayDescription, displayTitle } from "@/lib/routeText";
import { Image } from "expo-image";
import MapView, { LocalTile, Polyline, type Region } from "react-native-maps";

import {
  deleteComment,
  peek,
  errorMessage,
  getComments,
  completeRoute,
  getRoutePhotos,
  getConditions,
  getReviews,
  getRoute,
  getWaypoints,
  likeRoute,
  postComment,
  postCondition,
  deleteCondition,
  postReview,
  saveRoute,
  uncompleteRoute,
  unlikeRoute,
  unsaveRoute,
} from "@/lib/api";
import { mapThemeProps } from "@/lib/mapStyle";
import { useAuth } from "@/lib/auth";
import { listPending, markRouteReady, uploadRoutePhotos } from "@/lib/pendingPhotos";
import {
  downloadRouteTiles,
  hasOfflineTiles,
  localTileTemplate,
  OFFLINE_MAPS_ENABLED,
  removeRouteTilesMarker,
} from "@/lib/offlineTiles";
import { usePremium } from "@/lib/premium";
import {
  getOfflineRoute,
  isRouteOffline,
  removeRouteOffline,
  saveRouteOffline,
} from "@/lib/offline";
import { API_URL, WEB_URL } from "@/lib/config";
import { notifySuccess, tapLight } from "@/lib/haptics";
import { formatDistance, formatElevation, formatRouteTime, routeMinutes } from "@/lib/format";

import { Button } from "@/components/ui";
import { GoPanel } from "@/components/GoPanel";
import { MoreText } from "@/components/MoreText";
import { upcoming, useOutings } from "@/lib/outings";
import { usePlanner } from "@/components/outing/usePlanner";
import { DriveTime } from "@/components/DriveTime";
import { QuickActions } from "@/components/PlanSteps";
import { KeyStats, type RouteTab, RouteTabBar } from "@/components/RouteTabs";
import { PLACES_ENABLED } from "@/lib/places";
import { MapUnavailable } from "@/components/MapUnavailable";
import { MAPS_ENABLED } from "@/lib/maps";
import { AddToListModal } from "@/components/AddToListModal";
import { ReportModal } from "@/components/ReportModal";
import { ArrowMarker } from "@/components/ArrowMarker";
import { ElevationProfile } from "@/components/ElevationProfile";
import { climbTotals } from "@/lib/navigation";
import { toPlanRoute } from "@/lib/planRoute";
import { getPrefs } from "@/lib/prefs";
import type { PlanRoute } from "@/components/DayPlanCard";
import { DogBadge, DogsOnRoute } from "@/components/DogsOnRoute";
import { routeMarkers } from "@/lib/activityStats";
import { getLanguage, t as tr, useLang, tx } from "@/lib/i18n";
import { NearbyRoutes } from "@/components/NearbyRoutes";
import { RoutePhotos } from "@/components/RoutePhotos";
import { PhotoViewer, type ViewerPhoto } from "@/components/PhotoViewer";
import { EndMarker, PhotoPinMarker } from "@/components/RouteMarkers";
import { GooglePlaceInfo } from "@/components/GooglePlaceInfo";
import { ParkingRow } from "@/components/ParkingRow";
import { parkingOf } from "@/lib/parking";
import { carouselToViewer, CrowdStats, GetThereCard, hasGuide, HeroSwitch, PhotoCarousel, RouteGuideView, useGuidePhotos, VariantToggle } from "@/components/RouteGuide";
import { LocateButton } from "@/components/LocateButton";
import { interleavePhotos } from "@/lib/routeGuide";
import { PoiMarker, PoiPhotoStrip, PoiThumb, toViewer, usePoiPhotos } from "@/components/PoiPhotos";
import { photoCount } from "@/lib/poiPhotos";
import { DogLayerToggle, TrailDogLayer, useTrailInfo, type DogLayerPick } from "@/components/TrailDogLayer";
import { TONE_COLOR, trailMapLayer, type Tone } from "@/lib/trailMap";
import { StarsDisplay, StarsInput } from "@/components/Stars";
import { TripReports } from "@/components/TripReports";
import { colors, difficultyColor } from "@/lib/theme";
import { TripWeatherPlanner } from "@/components/TripWeatherPlanner";
import { WeatherWidget } from "@/components/WeatherWidget";
import {
  ACTIVITY_ICONS,
  ACTIVITY_LABELS,
  CONDITION_LABELS,
  DIFFICULTY_LABELS,
  ROUTE_TYPE_LABELS,
  ROUTE_TAGS,
  type Comment,
  type ConditionReport,
  type Review,
  type RouteDetail,
  type Waypoint,
} from "@/lib/types";

// Difficulty accent colours, matching RouteCard (easy→green ramping to red).

export default function RouteDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const mapLayer = useMapLayer();
  const mapOnline = useMapOnline();
  const { user } = useAuth();
  const premium = usePremium();
  const router = useRouter();
  // What this route looked like last time it was opened: drawn at once, then
  // refreshed from the server (which may take a minute to wake).
  const seen = peek(() => getRoute(id));
  const [route, setRoute] = useState<RouteDetail | null>(seen ?? null);
  const [loading, setLoading] = useState(!seen);
  const [liked, setLiked] = useState(seen?.is_liked ?? false);
  const [likes, setLikes] = useState(seen?.likes_count ?? 0);
  const [saved, setSaved] = useState(seen?.is_saved ?? false);
  const [completed, setCompleted] = useState(seen?.is_completed ?? false);
  const planner = usePlanner();
  const outings = useOutings();
  const planned = upcoming(outings, new Date()).find((o) => String(o.route.id) === String(id));
  const [allPoints, setAllPoints] = useState(false);
  const [listModal, setListModal] = useState(false);
  const [bigMap, setBigMap] = useState(false);
  // What the full-screen map card shows: a point of interest (with its number
  // and photos) or a photo pin.
  const [picked, setPicked] = useState<{
    title: string;
    description?: string;
    wpId?: number;
    num?: number;
    tone?: Tone;
    /** A photo pin: its key in photoPins. */
    photoKey?: string;
    /** One of Google Maps' own places (its labels on the map). */
    placeId?: string;
  } | null>(null);
  // OpenStreetMap's water, cattle grids, cliffs… drawn on the maps (on by
  // default for walkers with dogs; the paw button switches it).
  const [dogLayerOn, setDogLayerOn] = useState(() => getPrefs().dogs > 0);
  // Full-screen photos of a point of interest.
  const [viewer, setViewer] = useState<{ photos: ViewerPhoto[]; index: number } | null>(null);
  const smallMapRef = useRef<MapView>(null);
  const scrollRef = useRef<ScrollView>(null);
  // Where each part of the page starts (for the step-by-step plan to jump to).
  // Sections of the page (tabs under the cover). Switching tabs while scrolled
  // down brings the bar back to the top of the screen, not the cover.
  const [tab, setTab] = useState<RouteTab>("summary");
  const tabY = useRef(0);
  const scrollYRef = useRef(0);
  // Once the bar scrolls out of view, a copy is pinned over the list (a sticky
  // header doesn't get taps on Android once it has moved).
  const [pinned, setPinned] = useState(false);
  const pinnedRef = useRef(false);
  const pickTab = (t: RouteTab) => {
    setTab(t);
    if (scrollYRef.current > tabY.current) scrollRef.current?.scrollTo({ y: tabY.current, animated: false });
  };
  const bigMapRef = useRef<MapView>(null);
  const insets = useSafeAreaInsets();
  const [comments, setComments] = useState<Comment[]>(() => peek(() => getComments(id)) ?? []);
  const [body, setBody] = useState("");
  const [reviews, setReviews] = useState<Review[]>(() => peek(() => getReviews(id)) ?? []);
  const [myRating, setMyRating] = useState(seen?.my_rating ?? 0);
  const [conditions, setConditions] = useState<ConditionReport[]>(
    () => peek(() => getConditions(id)) ?? [],
  );
  // One server write at a time per kind of action (likes, rating, comment…):
  // a second tap while the first is still on its way does nothing.
  const likeGuard = useInFlight();
  const saveGuard = useInFlight();
  const doneGuard = useInFlight();
  const rateGuard = useInFlight();
  const commentGuard = useInFlight();
  // Status key being sent (spinner on that chip; all chips locked meanwhile).
  const [condBusy, setCondBusy] = useState<string | null>(null);
  const [waypoints, setWaypoints] = useState<Waypoint[]>(() => peek(() => getWaypoints(id)) ?? []);
  const wpPhotos = usePoiPhotos(waypoints);
  const openPoiPhotos = (w: Waypoint, index: number) =>
    setViewer({ photos: toViewer(w.name, wpPhotos[w.id] ?? []), index });
  const pickedWp = picked?.wpId != null ? waypoints.find((w) => w.id === picked.wpId) : undefined;
  const pickedPhotos = pickedWp ? (wpPhotos[pickedWp.id] ?? []) : [];
  const fromGuide = useGuidePhotos(route?.guide);
  // No guide: the photos of its points, one of each first.
  const guidePhotos = useMemo(
    () => (fromGuide === null || fromGuide.length ? fromGuide : interleavePhotos(waypoints.map((w) => ({ caption: w.name, photos: wpPhotos[w.id] ?? [] })))),
    [fromGuide, waypoints, wpPhotos],
  );
  // One header at the top: the guide's photos or the map (photos first when there are any).
  const [heroPick, setHeroPick] = useState<"photos" | "map" | null>(null);
  const hasPhotos = !!guidePhotos?.length;
  const hero = heroPick ?? (hasPhotos ? "photos" : "map");
  const [offlineSaved, setOfflineSaved] = useState(false);
  const [tilesProgress, setTilesProgress] = useState<{ d: number; tot: number } | null>(null);
  // Photos taken while following this route that aren't uploaded yet.
  const [pendingPhotos, setPendingPhotos] = useState(0);
  const [photoPins, setPhotoPins] = useState<
    { key: string; lat: number; lng: number; title: string; desc: string; pending: boolean; uri: string; author?: string }[]
  >([]);
  const pickedPin = picked?.photoKey ? photoPins.find((p) => p.key === picked.photoKey) : undefined;
  // The photo you tapped, big; swipe for the rest of the route's photos.
  const openPinPhoto = (key: string) =>
    setViewer({
      photos: photoPins.map((p) => ({
        key: p.key,
        uri: p.uri,
        author: p.author,
        date: p.pending ? undefined : p.desc,
        lat: p.lat,
        lng: p.lng,
        caption: p.pending ? p.title : undefined,
      })),
      index: Math.max(0, photoPins.findIndex((p) => p.key === key)),
    });
  const [photoProgress, setPhotoProgress] = useState<{ d: number; tot: number } | null>(null);
  useFocusEffect(
    useCallback(() => {
      let alive = true;
      void (async () => {
        const mine = await listPending(Number(id));
        const pins = mine.map((p) => ({
          key: `p-${p.takenAt}`,
          lat: p.lat,
          lng: p.lng,
          title: tx("Your photo (not uploaded yet)", "Tu foto (aún sin subir)"),
          desc: `km ${(p.alongM / 1000).toFixed(1)}`,
          pending: true,
          uri: p.uri,
          author: undefined as string | undefined,
        }));
        const remote = await getRoutePhotos(id).catch(() => []);
        for (const r of remote) {
          const c = r.point?.coordinates;
          if (!c) continue;
          pins.push({
            key: `r-${r.id}`,
            lat: c[1],
            lng: c[0],
            title: tx(`Photo by @${r.user}`, `Foto de @${r.user}`),
            desc: new Date(r.created_at).toLocaleDateString(),
            pending: false,
            uri: r.photo,
            author: r.user,
          });
        }
        if (alive) setPhotoPins(pins);
      })();
      return () => {
        alive = false;
      };
    }, [id]),
  );
  const [uploadingPhotos, setUploadingPhotos] = useState(false);
  useFocusEffect(
    useCallback(() => {
      void listPending(Number(id)).then((l) => setPendingPhotos(l.length));
    }, [id]),
  );
  const uploadPendingPhotos = async () => {
    if (!user) {
      router.push("/login");
      return;
    }
    setUploadingPhotos(true);
    try {
      // Photos can be added by people who did the route: mark it as done first.
      await markRouteReady(Number(id));
      const sent = await uploadRoutePhotos(Number(id), (d, tot) => setPhotoProgress({ d, tot }));
      setCompleted(true);
      const left = (await listPending(Number(id))).length;
      setPendingPhotos(left);
      Alert.alert(
        tx("Photos", "Fotos"),
        left === 0
          ? tx(`${sent} photo(s) uploaded.`, `${sent} foto(s) subidas.`)
          : tx(
              `${sent} uploaded, ${left} still waiting (no signal?). Try again later.`,
              `${sent} subidas y ${left} pendientes (¿sin cobertura?). Prueba más tarde.`,
            ),
      );
    } finally {
      setUploadingPhotos(false);
      setPhotoProgress(null);
    }
  };
  const [reportVisible, setReportVisible] = useState(false);

  useEffect(() => {
    setOfflineSaved(isRouteOffline(id));
    // Offline first: a downloaded route shows at once, then the network copy
    // (likes, reviews…) replaces it when it arrives.
    void getOfflineRoute(id).then((cached) => {
      if (!cached) return;
      setRoute((cur) => cur ?? cached.route);
      setWaypoints((cur) => (cur.length ? cur : cached.waypoints));
      // Downloaded: no need to wait for the server to show it.
      setLoading(false);
    });
    getRoute(id)
      .then((r) => {
        setRoute(r);
        setLiked(r.is_liked);
        setLikes(r.likes_count);
        setSaved(r.is_saved);
        setCompleted(r.is_completed);
        setMyRating(r.my_rating ?? 0);
      })
      .catch(async () => {
        // Offline fallback: render a downloaded copy if the network is down.
        const cached = await getOfflineRoute(id);
        if (cached) {
          setRoute(cached.route);
          setWaypoints(cached.waypoints);
          setLiked(cached.route.is_liked);
          setLikes(cached.route.likes_count);
          setSaved(cached.route.is_saved);
          setCompleted(cached.route.is_completed);
          setMyRating(cached.route.my_rating ?? 0);
        }
        // else keep whatever is on screen (last seen copy), or nothing
      })
      .finally(() => setLoading(false));
    // On failure keep what's on screen (cached) instead of emptying it.
    getComments(id).then(setComments).catch(() => undefined);
    getReviews(id).then(setReviews).catch(() => undefined);
    getConditions(id).then(setConditions).catch(() => undefined);
    // Don't clobber an offline-restored waypoint list if this request fails.
    getWaypoints(id).then(setWaypoints).catch(() => {});
  }, [id]);

  async function toggleOffline() {
    if (!premium) {
      router.push("/premium");
      return;
    }
    if (!route) return;
    if (offlineSaved) {
      await removeRouteOffline(id);
      removeRouteTilesMarker(id);
      setOfflineSaved(false);
    } else {
      await saveRouteOffline(route, waypoints);
      setOfflineSaved(true);
      // The topographic map around the route, so it shows without signal.
      if (OFFLINE_MAPS_ENABLED) {
        setTilesProgress({ d: 0, tot: 1 });
        const n = await downloadRouteTiles(id, coords, (d, tot) => setTilesProgress({ d, tot }));
        setTilesProgress(null);
        if (n === 0) Alert.alert(tx("Map", "Mapa"), tx("Couldn't download the map (no signal?).", "No se pudo descargar el mapa (¿sin cobertura?)."));
      }
    }
  }

  // Your live report (the server keeps one per person, updated on re-tap).
  const myCondition = user ? conditions.find((c) => c.user === user.username) : undefined;

  async function reportCondition(statusKey: string) {
    if (!user) {
      router.push("/login");
      return;
    }
    if (condBusy) return; // one request at a time — no double taps
    setCondBusy(statusKey);
    try {
      if (myCondition && myCondition.status === statusKey) {
        // Tapping your current status again removes it.
        await deleteCondition(Number(id), myCondition.id);
        setConditions((c) => c.filter((x) => x.id !== myCondition.id));
      } else {
        const saved = await postCondition(Number(id), statusKey);
        setConditions((c) => [saved, ...c.filter((x) => x.id !== saved.id)]);
      }
    } catch (e) {
      Alert.alert(
        tx("Error", "Error"),
        errorMessage(e, tx("Could not save the trail condition.", "No se pudo guardar el estado del camino."))
      );
    } finally {
      setCondBusy(null);
    }
  }

  async function removeCondition(c: ConditionReport) {
    if (condBusy) return;
    setCondBusy(`del-${c.id}`);
    try {
      await deleteCondition(Number(id), c.id);
      setConditions((list) => list.filter((x) => x.id !== c.id));
    } catch (e) {
      Alert.alert(tx("Error", "Error"), errorMessage(e, tx("Could not remove it.", "No se pudo quitar.")));
    } finally {
      setCondBusy(null);
    }
  }

  async function rate(n: number) {
    if (!user) {
      router.push("/login");
      return;
    }
    const prev = myRating;
    await rateGuard.run("rate", async () => {
      setMyRating(n);
      try {
        const saved = await postReview(Number(id), n);
        setReviews((rs) => [saved, ...rs.filter((r) => r.user !== saved.user)]);
        const fresh = await getRoute(id);
        setRoute(fresh);
      } catch (e) {
        setMyRating(prev);
        Alert.alert(tx("Error", "Error"), errorMessage(e, tx("Could not save your rating.", "No se pudo guardar tu valoración.")));
      }
    });
  }

  async function toggleLike() {
    if (!user) {
      router.push("/login");
      return;
    }
    const next = !liked;
    await likeGuard.run("like", async () => {
      if (next) tapLight();
      setLiked(next);
      setLikes((n) => n + (next ? 1 : -1));
      try {
        await (next ? likeRoute(Number(id)) : unlikeRoute(Number(id)));
      } catch {
        setLiked(!next);
        setLikes((n) => n + (next ? -1 : 1));
        toast(tx("Couldn't save it — check your connection and try again.", "No se pudo guardar; revisa la conexión y vuelve a intentarlo."));
      }
    });
  }

  async function toggleSave() {
    if (!user) {
      router.push("/login");
      return;
    }
    const next = !saved;
    await saveGuard.run("save", async () => {
      if (next) tapLight();
      setSaved(next);
      try {
        await (next ? saveRoute(Number(id)) : unsaveRoute(Number(id)));
      } catch {
        setSaved(!next);
        toast(tx("Couldn't save it — check your connection and try again.", "No se pudo guardar; revisa la conexión y vuelve a intentarlo."));
      }
    });
  }

  async function toggleCompleted() {
    if (!user) {
      router.push("/login");
      return;
    }
    const next = !completed;
    await doneGuard.run("done", async () => {
      if (next) notifySuccess();
      setCompleted(next);
      try {
        await (next ? completeRoute(Number(id)) : uncompleteRoute(Number(id)));
      } catch {
        setCompleted(!next);
        toast(tx("Couldn't save it — check your connection and try again.", "No se pudo guardar; revisa la conexión y vuelve a intentarlo."));
      }
    });
  }

  async function removeComment(commentId: number) {
    const prev = comments;
    setComments((cs) => cs.filter((c) => c.id !== commentId));
    try {
      await deleteComment(commentId);
    } catch {
      setComments(prev);
      toast(tx("Couldn't save it — check your connection and try again.", "No se pudo guardar; revisa la conexión y vuelve a intentarlo."));
    }
  }

  async function submitComment() {
    if (!user) {
      router.push("/login");
      return;
    }
    if (!body.trim()) return;
    await commentGuard.run("comment", async () => {
      try {
        const c = await postComment(Number(id), body.trim());
        setComments((prev) => [c, ...prev]);
        setBody(""); // keep the draft on failure so the user can retry
      } catch (e) {
        Alert.alert(tx("Error", "Error"), errorMessage(e, tx("Could not post your comment.", "No se pudo publicar tu comentario.")));
      }
    });
  }

  const coords = useMemo(
    () =>
      route?.path?.coordinates?.map(([lng, lat]) => ({
        latitude: lat,
        longitude: lng,
      })) ?? [],
    [route]
  );
  const trail = useTrailInfo(id, coords, true);
  const layerPrefs = getPrefs();
  // A handful of stretches over the track: cheap enough to work out each render.
  const dogLayer = trailMapLayer(trail, coords, layerPrefs.dogsInfo, layerPrefs.dogs);
  const pickDogLayer = (p: DogLayerPick) => setPicked({ title: p.title, description: p.description, tone: p.tone });

  const planRoute = useMemo<PlanRoute | undefined>(() => toPlanRoute(route, coords), [route, coords]);

  useLang();
  const markers = useMemo(
    () => routeMarkers(coords, route?.route_type || undefined),
    [coords, route?.route_type],
  );
  const facts = useMemo(() => {
    const prof = route?.elevation_profile ?? [];
    if (prof.length < 2) return { up: route?.elevation_gain_m ?? 0, down: 0, max: null as number | null, min: null as number | null };
    const c = climbTotals(prof);
    let max = -Infinity;
    let min = Infinity;
    for (const [, e] of prof) {
      max = Math.max(max, e);
      min = Math.min(min, e);
    }
    return { up: c.upM, down: c.downM, max, min };
  }, [route]);


  // Same pins and track for the small map and the full-screen one. In full
  // screen a tap opens a card with the whole text (the native callout is one
  // line and cut the waypoint descriptions off).
  const pin = (title: string, description: string | undefined, big: boolean) =>
    big
      ? { onPress: (e: { stopPropagation?: () => void }) => {
            e.stopPropagation?.();
            setPicked({ title, description });
          } }
      : { title, description };

  const fitRoute = (map: MapView | null, pad: number) => {
    if (!map || coords.length < 2) return;
    map.fitToCoordinates(coords, {
      edgePadding: { top: pad, right: pad, bottom: pad, left: pad },
      animated: false,
    });
  };

  const renderMapContent = (big: boolean) => (
    <>
{mapLayer === "standard" && !mapOnline && OFFLINE_MAPS_ENABLED && offlineSaved && hasOfflineTiles(id) ? (
            <LocalTile pathTemplate={localTileTemplate()} tileSize={256} zIndex={-1} />
          ) : null}
          <Polyline coordinates={coords} strokeColor="#bf4e2a" strokeWidth={4} />
          {dogLayerOn && <TrailDogLayer layer={dogLayer} onPick={big ? pickDogLayer : undefined} />}
          {coords.length > 0 && (
            <EndMarker
              kind={markers.separateFinish ? "start" : "startFinish"}
              {...coords[0]}
              {...pin(markers.separateFinish ? tr("map.start") : tr("map.startFinish"), undefined, big)}
            />
          )}
          {markers.separateFinish && coords.length > 1 && (
            <EndMarker kind="finish" {...coords[coords.length - 1]} {...pin(tr("map.finish"), undefined, big)} />
          )}
          {markers.kind === "out_and_back" && coords[markers.turnIndex] && (
            <EndMarker
              kind="turn"
              {...coords[markers.turnIndex]}
              {...pin(tr("map.turnAt", { km: markers.turnKm.toFixed(1).replace(".", tx(".", ",")) }), undefined, big)}
            />
          )}
          {markers.arrows.map((a, i) => (
            <ArrowMarker
              key={`arrow-${i}`}
              latitude={a.latitude}
              longitude={a.longitude}
              bearing={a.bearing}
            />
          ))}
          {waypoints.map((w, i) =>
            w.point?.coordinates?.length === 2 ? (
              <PoiMarker
                key={`${w.id}-${(wpPhotos[w.id]?.length ?? 0) > 0}`}
                waypoint={w}
                num={i + 1}
                hasPhotos={(wpPhotos[w.id]?.length ?? 0) > 0}
                callout={!big}
                onPress={
                  big ? () => setPicked({ title: w.name, description: w.description || undefined, wpId: w.id, num: i + 1 }) : undefined
                }
              />
            ) : null,
          )}
          {/* Where each photo was taken (community uploads + your pending ones). */}
          {photoPins.map((ph) => (
            <PhotoPinMarker
              key={ph.key}
              latitude={ph.lat}
              longitude={ph.lng}
              pending={ph.pending}
              {...(big
                ? {
                    onPress: (e: { stopPropagation?: () => void }) => {
                      e.stopPropagation?.();
                      setPicked({ title: ph.title, description: ph.desc, photoKey: ph.key });
                    },
                  }
                : { title: ph.title, description: ph.desc })}
            />
          ))}
    </>
  );

  const region = useMemo<Region | undefined>(() => {
    if (coords.length === 0) return undefined;
    // Single-pass min/max. Spreading a long track into Math.min/max(...arr)
    // overflows the JS argument/stack limit on multi-hour recordings.
    let minLat = Infinity;
    let maxLat = -Infinity;
    let minLng = Infinity;
    let maxLng = -Infinity;
    for (const c of coords) {
      if (c.latitude < minLat) minLat = c.latitude;
      if (c.latitude > maxLat) maxLat = c.latitude;
      if (c.longitude < minLng) minLng = c.longitude;
      if (c.longitude > maxLng) maxLng = c.longitude;
    }
    return {
      latitude: (minLat + maxLat) / 2,
      longitude: (minLng + maxLng) / 2,
      latitudeDelta: Math.max((maxLat - minLat) * 1.4, 0.01),
      longitudeDelta: Math.max((maxLng - minLng) * 1.4, 0.01),
    };
  }, [coords]);

  if (loading) {
    return <ActivityIndicator style={{ flex: 1 }} color="#bf4e2a" />;
  }
  if (!route) {
    return (
      <View style={styles.center}>
        <Text>{tr("d.notFound")}</Text>
      </View>
    );
  }

  // The link opens the public page: no app or account needed to see it.
  const shareRoute = () => {
    const what = `${route.title}: ${formatDistance(route.distance_km)}, ${formatRouteTime(route)}`;
    void Share.share({ message: `${what}\n${WEB_URL}/routes/${id}` }).catch(() => undefined);
  };

  const openMap = coords.length > 1 && MAPS_ENABLED ? () => setBigMap(true) : undefined;
  const goStart = () => router.push(premium ? `/route/${id}/start` : "/premium");

  return (
    <View style={styles.screen}>
    <ScrollView
      ref={scrollRef}
      style={styles.container}
      contentContainerStyle={{ paddingBottom: coords.length > 1 ? 120 : 24 }}
      onScroll={(e) => {
        const y = e.nativeEvent.contentOffset.y;
        scrollYRef.current = y;
        const pin = tabY.current > 0 && y >= tabY.current;
        if (pin !== pinnedRef.current) {
          pinnedRef.current = pin;
          setPinned(pin);
        }
      }}
      scrollEventThrottle={32}
    >
    <View onLayout={(e) => (tabY.current = e.nativeEvent.layout.height)}>
      <Stack.Screen
        options={{
          title: route.title,
          headerRight: () => (
            <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
              <Pressable
                onPress={shareRoute}
                hitSlop={6}
                style={{ padding: 2 }}
                accessibilityRole="button"
                accessibilityLabel={tx("Share this route", "Compartir ruta")}
              >
                <Ionicons name="share-social-outline" size={24} color="#bf4e2a" />
              </Pressable>
              {user?.username === route.user ? (
                  <Pressable
                    onPress={() => router.push(`/route/${id}/edit`)}
                    style={{ marginRight: 12, padding: 2 }}
                    accessibilityRole="button"
                    accessibilityLabel={tx("Edit route", "Editar ruta")}
                  >
                    <Ionicons name="create-outline" size={24} color="#bf4e2a" />
                  </Pressable>
                ) : (
                  <Pressable
                    onPress={() =>
                      user ? setReportVisible(true) : router.push("/login")
                    }
                    style={{ marginRight: 12, padding: 2 }}
                    accessibilityRole="button"
                    accessibilityLabel={tx("Report route", "Denunciar ruta")}
                  >
                    <Ionicons name="ellipsis-horizontal" size={24} color="#bf4e2a" />
                  </Pressable>
                )}
            </View>
          ),
        }}
      />
      {hasPhotos && hero === "photos" && guidePhotos ? (
        <View>
          <PhotoCarousel photos={guidePhotos} onOpen={(i) => setViewer({ photos: carouselToViewer(guidePhotos), index: i })} />
          <HeroSwitch value="photos" onChange={setHeroPick} />
        </View>
      ) : null}
      {hero === "map" && region && !MAPS_ENABLED && (
        <View>
          <MapUnavailable style={styles.map} />
          {hasPhotos ? <HeroSwitch value="map" onChange={setHeroPick} /> : null}
        </View>
      )}
      {hero === "map" && region && MAPS_ENABLED && (
        <View style={styles.map}>
        <MapView
          ref={smallMapRef}
          style={StyleSheet.absoluteFill}
          initialRegion={region}
          onMapReady={() => fitRoute(smallMapRef.current, 24)}
          {...mapThemeProps()}
          mapType={googleMapType(mapLayer)}
        >
          {renderMapContent(false)}
        </MapView>
        <MapLayerButton style={{ top: 10, right: 10 }} />
        <Pressable
          style={styles.expandBtn}
          onPress={() => setBigMap(true)}
          accessibilityRole="button"
          accessibilityLabel={tx("Full-screen map", "Mapa a pantalla completa")}
        >
          <Ionicons name="expand-outline" size={22} color="#bf4e2a" />
        </Pressable>
        {hasPhotos ? <HeroSwitch value="map" onChange={setHeroPick} /> : null}
        </View>
      )}
      <Modal visible={bigMap} animationType="slide" onRequestClose={() => setBigMap(false)}>
        <View style={{ flex: 1 }}>
          <MapView
            ref={bigMapRef}
            style={StyleSheet.absoluteFill}
            initialRegion={region}
            onMapReady={() => fitRoute(bigMapRef.current, 60)}
            onPress={(e) => {
              // Tapping a pin also reaches the map on some devices: keep its card.
              if ((e.nativeEvent as { action?: string }).action !== "marker-press") setPicked(null);
            }}
            showsUserLocation
            // Our own locate button (Google's grey one sat under the status bar).
            showsMyLocationButton={false}
            toolbarEnabled={false}
            // Google's own places (waterfalls, viewpoints, bars…): tap for details.
            onPoiClick={(e) => {
              const { placeId, name } = e.nativeEvent;
              setPicked({ title: name.replace(/\n/g, " "), placeId });
            }}
            {...mapThemeProps()}
            mapType={googleMapType(mapLayer)}
          >
            {renderMapContent(true)}
          </MapView>
          <Pressable
            style={[styles.bigClose, { top: insets.top + 10 }]}
            onPress={() => {
              setBigMap(false);
              setPicked(null);
            }}
            accessibilityRole="button"
            accessibilityLabel={tx("Close map", "Cerrar mapa")}
          >
            <Ionicons name="close" size={24} color={colors.text} />
          </Pressable>
          <MapLayerButton style={{ top: insets.top + 10, right: 12 }} />
          <Pressable
            style={[styles.bigFit, { top: insets.top + 64 }]}
            onPress={() => fitRoute(bigMapRef.current, 60)}
            accessibilityRole="button"
            accessibilityLabel={tx("Show the whole route", "Ver la ruta entera")}
          >
            <Ionicons name="scan-outline" size={22} color="#bf4e2a" />
          </Pressable>
          <LocateButton mapRef={bigMapRef} style={{ top: insets.top + 118, right: 12 }} />
          <DogLayerToggle
            layer={dogLayer}
            on={dogLayerOn}
            onToggle={() => setDogLayerOn((v) => !v)}
            style={{ top: insets.top + 64, left: 12 }}
          />
          {picked ? (
            <View style={[styles.pickCard, { bottom: insets.bottom + 16 }]}>
              <View style={{ flexDirection: "row", alignItems: "flex-start", gap: 10 }}>
                {picked.num != null && (
                  <View style={styles.pickNum}>
                    <Text style={styles.pickNumText}>{picked.num}</Text>
                  </View>
                )}
                {picked.placeId && (
                  <View style={[styles.pickNum, { backgroundColor: "#22201d" }]}>
                    <Ionicons name="location" size={14} color="#fff" />
                  </View>
                )}
                {picked.tone && (
                  <View style={[styles.pickNum, { backgroundColor: TONE_COLOR[picked.tone] }]}>
                    <Ionicons name="paw" size={14} color="#fff" />
                  </View>
                )}
                <View style={{ flex: 1, gap: 2 }}>
                  <Text style={styles.pickTitle}>{picked.title}</Text>
                  {pickedPhotos.length > 0 && (
                    <Pressable
                      onPress={() => pickedWp && openPoiPhotos(pickedWp, 0)}
                      style={styles.pickPhotosPill}
                      accessibilityRole="button"
                    >
                      <Ionicons name="images-outline" size={14} color="#8e3a1f" />
                      <Text style={styles.pickPhotosText}>
                        {tx(`See ${photoCount(pickedPhotos.length)}`, `Ver ${photoCount(pickedPhotos.length)}`)}
                      </Text>
                    </Pressable>
                  )}
                </View>
                <Pressable
                  onPress={() => setPicked(null)}
                  hitSlop={10}
                  accessibilityRole="button"
                  accessibilityLabel={tx("Close", "Cerrar")}
                >
                  <Ionicons name="close" size={20} color="#746a5e" />
                </Pressable>
              </View>
              {picked.placeId && <GooglePlaceInfo placeId={picked.placeId} name={picked.title} onOpen={(photos, i) => setViewer({ photos, index: i })} />}
              {pickedPin && (
                <Pressable
                  onPress={() => openPinPhoto(pickedPin.key)}
                  accessibilityRole="imagebutton"
                  accessibilityLabel={tx("See the photo", "Ver la foto")}
                >
                  <Image source={{ uri: pickedPin.uri }} style={styles.pickPhoto} contentFit="cover" transition={150} />
                  <View style={styles.pickPhotoHint}>
                    <Ionicons name="expand-outline" size={14} color="#fff" />
                  </View>
                </Pressable>
              )}
              {pickedWp && pickedPhotos.length > 0 && (
                <PoiPhotoStrip photos={pickedPhotos} onOpen={(i) => openPoiPhotos(pickedWp, i)} />
              )}
              {picked.description ? (
                <ScrollView style={{ maxHeight: pickedPhotos.length ? 120 : 180 }}>
                  <Text style={styles.pickBody}>{picked.description}</Text>
                </ScrollView>
              ) : null}
            </View>
          ) : null}
          {/* Inside the map's modal so it opens on top of it. */}
          {bigMap && viewer && <PhotoViewer photos={viewer.photos} index={viewer.index} onClose={() => setViewer(null)} />}
        </View>
      </Modal>
      {!bigMap && viewer && <PhotoViewer photos={viewer.photos} index={viewer.index} onClose={() => setViewer(null)} />}
      <View style={styles.content}>
        <Text style={styles.title}>{displayTitle(route.title)}</Text>
        <VariantToggle
          variants={route.variants ?? []}
          currentId={route.id}
          onPick={(vid) => router.replace(`/route/${vid}`)}
        />
        <DogBadge route={planRoute} totalKm={route.distance_km} banned={route.dogs?.banned === true} />
        {/* Wikiloc-style pill row: activity · difficulty · rating, matching RouteCard. */}
        <View style={styles.pillRow}>
          <View style={styles.activityPill}>
            <Ionicons
              name={ACTIVITY_ICONS[route.activity_type] ?? "navigate-outline"}
              size={13}
              color="#bf4e2a"
            />
            <Text style={styles.activityPillText}>
              {ACTIVITY_LABELS[route.activity_type] ?? route.activity_type}
            </Text>
          </View>
          <View style={styles.difficultyPill}>
            <View
              style={[
                styles.difficultyDot,
                { backgroundColor: difficultyColor(route.difficulty) },
              ]}
            />
            <Text
              style={[
                styles.difficultyPillText,
                { color: difficultyColor(route.difficulty) },
              ]}
            >
              {DIFFICULTY_LABELS[route.difficulty] ?? route.difficulty}
            </Text>
          </View>
          {route.rating_avg != null && (
            <StarsDisplay value={route.rating_avg} count={route.reviews_count} size={13} />
          )}
        </View>
        {markers.kind !== "" && (
          <View style={styles.kindChip}>
            <Ionicons
              name={
                markers.kind === "loop"
                  ? "refresh"
                  : markers.kind === "out_and_back"
                    ? "swap-horizontal"
                    : "arrow-forward"
              }
              size={14}
              color="#8e3a1f"
            />
            <Text style={styles.kindChipText}>
              {tr(`map.kind.${markers.kind}`)}
              {markers.kind === "out_and_back"
                ? ` · ${tr("map.turnAt", { km: markers.turnKm.toFixed(1).replace(".", tx(".", ",")) })}`
                : markers.kind === "point_to_point"
                  ? tx(" · both directions · out and back optional", " · en los dos sentidos · ida y vuelta opcional")
                  : ""}
            </Text>
          </View>
        )}
        <Pressable
          onPress={() => router.push(`/user/${route.user}`)}
          accessibilityRole="link"
          accessibilityLabel={tx(`View ${route.user}'s profile`, `Ver perfil de ${route.user}`)}
        >
          <Text style={styles.author}>{authorLine(route.user)}</Text>
        </Pressable>
        {route.completions_count > 0 && (
          <Text style={styles.socialProof}>
            <Ionicons name="checkmark-circle" size={13} color="#bf4e2a" />{" "}
            {tx("Completed by", "Completada por")} {route.completions_count}{" "}
            {route.completions_count === 1 ? tx("explorer", "persona") : tx("explorers", "personas")}
          </Text>
        )}

        <KeyStats
          items={[
            { label: tr("d.distance"), value: formatDistance(route.distance_km) },
            { label: tx("Climb", "Desnivel"), value: `+${formatElevation(facts.up)}` },
            { label: tx("With stops", "Con paradas"), value: formatRouteTime(route) },
          ]}
        />
        <GoPanel route={route} onPlan={(day) => planner.plan(route, day)} />
      </View>
        <AddToListModal
          routeId={Number(id)}
          visible={listModal}
          onClose={() => setListModal(false)}
        />
        <ReportModal
          visible={reportVisible}
          onClose={() => setReportVisible(false)}
          targetType="route"
          targetId={route.id}
          label="route"
        />

    </View>
    <RouteTabBar value={tab} onChange={pickTab} onMap={openMap} />
    <View style={styles.content}>
      {tab === "summary" ? (
        <>
            <View style={styles.actionRow}>
              <Pressable
                style={styles.likeBtn}
                onPress={toggleLike}
                accessibilityRole="button"
                accessibilityState={{ selected: liked }}
                accessibilityLabel={liked ? tr("d.unlike") : tr("d.like")}
              >
                <Ionicons
                  name={liked ? "heart" : "heart-outline"}
                  size={20}
                  color={liked ? "#dc2626" : "#bf4e2a"}
                />
                <Text style={styles.likeText}>{likes}</Text>
              </Pressable>
              <Pressable
                style={styles.likeBtn}
                onPress={toggleCompleted}
                accessibilityRole="button"
                accessibilityState={{ selected: completed }}
                accessibilityLabel={
                  completed ? tx("Remove completion", "Quitar hecha") : tx("Mark as done", "Marcar como hecha")
                }
              >
                <Ionicons
                  name={completed ? "checkmark-circle" : "checkmark-circle-outline"}
                  size={20}
                  color="#bf4e2a"
                />
                <Text style={styles.likeText}>{completed ? tx("Done", "Hecha") : tx("Mark done", "Marcar hecha")}</Text>
              </Pressable>
            </View>

            {displayDescription(route.description) ? (
              <MoreText text={displayDescription(route.description)} style={styles.description} />
            ) : null}
            <CrowdStats crowd={route.crowd} guide={route.guide} es={getLanguage() === "es"} />
            {route.elevation_profile?.length > 1 && (
              <>
                <Text style={styles.sectionTitle}>{tx("ELEVATION PROFILE", "PERFIL DE ALTURA")}</Text>
                <ElevationProfile profile={route.elevation_profile} />
              </>
            )}

            {waypoints.length > 0 && (
              <>
                <Text style={styles.sectionTitle}>
                  {tr("d.waypoints", { n: waypoints.length })}
                </Text>
                {(allPoints ? waypoints : waypoints.slice(0, POINTS_SHOWN)).map((w, i) => (
                  <View key={w.id} style={styles.waypoint}>
                    <View style={styles.waypointNum}>
                      <Text style={styles.waypointNumText}>{i + 1}</Text>
                    </View>
                    <View style={styles.waypointBody}>
                      <Text style={styles.waypointName}>{w.name}</Text>
                      {!!w.description && (
                        <MoreText text={w.description} lines={2} style={styles.waypointDesc} />
                      )}
                    </View>
                    <PoiThumb photos={wpPhotos[w.id] ?? []} onOpen={(idx) => openPoiPhotos(w, idx)} />
                  </View>
                ))}
                {waypoints.length > POINTS_SHOWN ? (
                  <Button
                    title={
                      allPoints
                        ? tx("Show fewer", "Ver menos")
                        : tx(`See all ${waypoints.length} points`, `Ver los ${waypoints.length} puntos`)
                    }
                    variant="secondary"
                    fullWidth
                    onPress={() => setAllPoints((v) => !v)}
                    style={{ marginTop: 10 }}
                  />
                ) : null}
              </>
            )}

            {route.featured_rank != null && (
              <View style={styles.featuredBox}>
                <Text style={styles.featuredTitle}>★ {tx("Emblematic route", "Ruta emblemática")}</Text>
                {route.featured_blurb ? <Text style={styles.featuredText}>{route.featured_blurb}</Text> : null}
              </View>
            )}
            {route.tags.length > 0 && (
              <View style={styles.tagRow}>
                {route.tags.map((t) => (
                  <Text key={t} style={styles.tag}>
                    {ROUTE_TAGS[t] ?? t}
                  </Text>
                ))}
              </View>
            )}

            {/* Route facts, like the web's "Trail stats" card. */}
            <View style={styles.factsCard}>
              <Text style={styles.factsTitle}>{tx("ROUTE FACTS", "DATOS DE LA RUTA")}</Text>
              <View style={styles.factsGrid}>
                <Fact label={tx("Descent", "Desnivel −")} value={`−${formatElevation(facts.down)}`} />
                {facts.max != null && <Fact label={tx("Highest point", "Altitud máx.")} value={formatElevation(facts.max)} />}
                {facts.min != null && <Fact label={tx("Lowest point", "Altitud mín.")} value={formatElevation(facts.min)} />}
                <Fact
                  label={tx("Type", "Tipo")}
                  value={ROUTE_TYPE_LABELS[route.route_type] ?? (route.route_type || "—")}
                />
              </View>
            </View>

            <NearbyRoutes routeId={Number(id)} />
        </>
      ) : null}
      {tab === "before" ? (
        <>
            {hasGuide(route.guide) ? (
          <RouteGuideView guide={route.guide} part="practical" />
        ) : coords.length > 1 ? (
          <GetThereCard lat={coords[0].latitude} lng={coords[0].longitude} />
        ) : null}
            {/* A guide that already says where to park needs no search. */}
            {coords.length > 1 && (parkingOf(route) || !(hasGuide(route.guide) && route.guide.start?.parking)) ? <ParkingRow route={route} start={{ lat: coords[0].latitude, lng: coords[0].longitude }} /> : null}
            {coords.length > 1 && PLACES_ENABLED ? <DriveTime to={{ lat: coords[0].latitude, lng: coords[0].longitude }} /> : null}

            <WeatherWidget
              lat={route.start_point?.coordinates[1] ?? null}
              lng={route.start_point?.coordinates[0] ?? null}
            />

            <TripWeatherPlanner
              lat={route.start_point?.coordinates[1] ?? null}
              lng={route.start_point?.coordinates[0] ?? null}
              durationMin={routeMinutes(route)}
              route={planRoute}
            />

            <DogsOnRoute route={planRoute} totalKm={route.distance_km} ban={route.dogs?.official_ban} />

            {coords.length > 1 ? (
              <QuickActions
                items={[
                  {
                    key: "offline",
                    icon: offlineSaved ? "checkmark-circle" : premium ? "cloud-download-outline" : "lock-closed-outline",
                    label: offlineSaved ? tr("d.dlDone") : tx("Save offline", "Sin conexión"),
                    on: offlineSaved,
                    busy: tilesProgress != null,
                    onPress: toggleOffline,
                  },
                  { key: "map", icon: "map-outline", label: tx("Big map", "Mapa grande"), onPress: () => setBigMap(true) },
                  ...(PLACES_ENABLED
                    ? [
                        {
                          key: "after",
                          icon: "restaurant-outline" as const,
                          label: tx("Eat after", "Comer después"),
                          onPress: () =>
                            router.push({
                              pathname: "/after-route",
                              params: {
                                lat: String(coords[0].latitude),
                                lng: String(coords[0].longitude),
                                at: String(Date.now() + routeMinutes(route) * 60_000),
                                name: route.title,
                              },
                            }),
                        },
                      ]
                    : []),
                ]}
              />
            ) : null}
            {tilesProgress && (
              <Text style={{ fontSize: 12, color: "#746a5e", textAlign: "center", marginTop: 6 }}>
                {tx(
                  `Downloading the map for offline use… ${Math.round((tilesProgress.d / tilesProgress.tot) * 100)}%`,
                  `Descargando el mapa para usarlo sin conexión… ${Math.round((tilesProgress.d / tilesProgress.tot) * 100)} %`,
                )}
              </Text>
            )}
            {hasGuide(route.guide) ? <RouteGuideView guide={route.guide} part="story" /> : null}

            <View style={styles.exportRow}>
              <Pressable
                style={styles.exportBtn}
                onPress={() => {
                  if (!user) {
                    router.push("/login");
                    return;
                  }
                  setListModal(true);
                }}
                accessibilityRole="button"
                accessibilityLabel={tx("Add to list", "Añadir a una lista")}
              >
                <Ionicons name="list-outline" size={16} color="#bf4e2a" />
                <Text style={styles.exportText}>{tr("d.addToList")}</Text>
              </Pressable>
              <Pressable
                style={styles.exportBtn}
                onPress={() => Linking.openURL(`${API_URL}/api/routes/${id}/gpx/`)}
                accessibilityRole="button"
                accessibilityLabel={tx("Download GPX", "Descargar GPX")}
              >
                <Ionicons name="download-outline" size={16} color="#bf4e2a" />
                <Text style={styles.exportText}>GPX</Text>
              </Pressable>
              <Pressable
                style={styles.exportBtn}
                onPress={() => Linking.openURL(`${API_URL}/api/routes/${id}/kml/`)}
                accessibilityRole="button"
                accessibilityLabel={tx("Download KML", "Descargar KML")}
              >
                <Ionicons name="download-outline" size={16} color="#bf4e2a" />
                <Text style={styles.exportText}>KML</Text>
              </Pressable>
              <Pressable
                style={styles.exportBtn}
                onPress={shareRoute}
                accessibilityRole="button"
                accessibilityLabel={tx("Share this route", "Compartir ruta")}
              >
                <Ionicons name="share-outline" size={16} color="#bf4e2a" />
                <Text style={styles.exportText}>{tx("Share", "Compartir")}</Text>
              </Pressable>
            </View>
        </>
      ) : null}
      {tab === "people" ? (
        <>
            {pendingPhotos > 0 && (
              <Button
                title={
                  photoProgress
                    ? tx(
                        `Uploading ${Math.min(photoProgress.d + 1, photoProgress.tot)} of ${photoProgress.tot}…`,
                        `Subiendo ${Math.min(photoProgress.d + 1, photoProgress.tot)} de ${photoProgress.tot}…`,
                      )
                    : tx(`Upload ${pendingPhotos} photo(s) from your walk`, `Subir ${pendingPhotos} foto(s) de tu ruta`)
                }
                icon="cloud-upload-outline"
                fullWidth
                loading={uploadingPhotos && !photoProgress}
                disabled={uploadingPhotos}
                onPress={uploadPendingPhotos}
                style={{ marginTop: 8 }}
              />
            )}

            <Text style={styles.sectionTitle}>{tr("d.conditions")}</Text>
            <Text style={styles.condHint}>
              {myCondition
                ? tx("Tap your status again to remove it.", "Toca tu estado otra vez para quitarlo.")
                : tx("How did you find it? Tap one.", "¿Cómo lo encontraste? Toca uno.")}
            </Text>
            <View style={styles.tagRow}>
              {Object.entries(CONDITION_LABELS).map(([key, label]) => {
                const mine = myCondition?.status === key;
                const sending = condBusy === key;
                return (
                  <Pressable
                    key={key}
                    style={[styles.condChip, mine && styles.condChipMine, !!condBusy && !sending && styles.condChipLocked]}
                    onPress={() => reportCondition(key)}
                    disabled={!!condBusy}
                    accessibilityRole="button"
                    accessibilityState={{ selected: mine, busy: sending }}
                    accessibilityLabel={label}
                  >
                    {sending ? (
                      <ActivityIndicator size="small" color={mine ? "#fff" : "#bf4e2a"} />
                    ) : mine ? (
                      <Ionicons name="checkmark" size={14} color="#fff" />
                    ) : null}
                    <Text style={[styles.condChipText, mine && styles.condChipTextMine]}>{label}</Text>
                  </Pressable>
                );
              })}
            </View>
            {conditions.slice(0, 5).map((c) => {
              const own = !!user && c.user === user.username;
              const canRemove = own || !!user?.can_moderate;
              return (
                <View key={c.id} style={styles.comment}>
                  <View style={styles.commentHead}>
                    <Text style={styles.commentUser}>{CONDITION_LABELS[c.status] ?? c.status_label}</Text>
                    <View style={styles.condMeta}>
                      <Text style={styles.author}>
                        {c.user} · {new Date(c.created_at).toLocaleDateString()}
                      </Text>
                      {canRemove &&
                        (condBusy === `del-${c.id}` ? (
                          <ActivityIndicator size="small" color="#746a5e" />
                        ) : (
                          <Pressable
                            onPress={() => removeCondition(c)}
                            disabled={!!condBusy}
                            hitSlop={10}
                            accessibilityRole="button"
                            accessibilityLabel={tx("Remove", "Quitar")}
                          >
                            <Ionicons name="close-circle" size={20} color="#a39787" />
                          </Pressable>
                        ))}
                    </View>
                  </View>
                  {!!c.note && <Text style={styles.commentBody}>{c.note}</Text>}
                </View>
              );
            })}

            <RoutePhotos routeId={Number(id)} />

            <TripReports routeId={Number(id)} />

            <View style={styles.reviewHead}>
              <Text style={styles.sectionTitle}>{tr("d.reviews", { n: route.reviews_count })}</Text>
              <StarsDisplay value={route.rating_avg} count={route.reviews_count} />
            </View>
            <View style={styles.rateRow}>
              <Text style={styles.rateLabel}>
                {myRating ? tx("Your rating", "Tu valoración") : tx("Tap to rate", "Toca para valorar")}
              </Text>
              <StarsInput value={myRating} onChange={rate} size={30} />
              {rateGuard.busy ? <ActivityIndicator size="small" color="#f59e0b" /> : null}
            </View>
            {reviews.map((rv) => (
              <View key={rv.id} style={styles.comment}>
                <View style={styles.commentHead}>
                  <Text style={styles.commentUser}>{rv.user}</Text>
                  <StarsDisplay value={rv.rating} size={12} />
                </View>
                {!!rv.body && <Text style={styles.commentBody}>{rv.body}</Text>}
              </View>
            ))}

            <Text style={styles.sectionTitle}>{tr("d.comments", { n: comments.length })}</Text>
            <View style={styles.commentForm}>
              <TextInput
                style={styles.commentInput}
                placeholder={user ? tr("d.addComment") : tr("d.loginComment")}
                value={body}
                onChangeText={setBody}
                editable={!!user && !commentGuard.busy}
              />
              <Pressable
                style={[styles.sendBtn, (!!commentGuard.busy || (!!user && !body.trim())) && { opacity: 0.5 }]}
                onPress={submitComment}
                disabled={!!commentGuard.busy}
                accessibilityRole="button"
                accessibilityState={{ busy: !!commentGuard.busy }}
                accessibilityLabel={tx("Post comment", "Publicar comentario")}
              >
                {commentGuard.busy ? (
                  <ActivityIndicator size="small" color="#fff" />
                ) : (
                  <Ionicons name="send" size={16} color="#fff" />
                )}
              </Pressable>
            </View>
            {comments.map((c) => (
              <View key={c.id} style={styles.comment}>
                <View style={styles.commentHead}>
                  <Pressable
                    onPress={() => router.push(`/user/${c.user}`)}
                    accessibilityRole="link"
                    accessibilityLabel={tx(`View ${c.user}'s profile`, `Ver perfil de ${c.user}`)}
                  >
                    <Text style={styles.commentUser}>{c.user}</Text>
                  </Pressable>
                  {user?.username === c.user && (
                    <Pressable
                      onPress={() => removeComment(c.id)}
                      accessibilityRole="button"
                      accessibilityLabel={tx("Delete comment", "Borrar comentario")}
                    >
                      <Ionicons name="trash-outline" size={16} color="#dc2626" />
                    </Pressable>
                  )}
                </View>
                <Text style={styles.commentBody}>{c.body}</Text>
              </View>
            ))}

        </>
      ) : null}
    </View>
    </ScrollView>
    {pinned ? (
      <View style={styles.pinnedBar}>
        <RouteTabBar value={tab} onChange={pickTab} onMap={openMap} pinned />
      </View>
    ) : null}
    {coords.length > 1 ? (
      <View style={[styles.sticky, { paddingBottom: Math.max(insets.bottom, 10) }]}>
        <Pressable
          style={[styles.stickySave, saved && styles.stickySaveOn]}
          onPress={toggleSave}
          accessibilityRole="button"
          accessibilityState={{ selected: saved }}
          accessibilityLabel={saved ? tx("Remove from saved", "Quitar de guardadas") : tx("Save this route", "Guardar ruta")}
        >
          <Ionicons name={saved ? "bookmark" : "bookmark-outline"} size={22} color={saved ? colors.onInk : colors.text} />
        </Pressable>
        <Button
          title={planned ? tx("Outing", "Ver salida") : tx("Plan", "Planear")}
          icon="calendar-outline"
          variant="secondary"
          size="lg"
          onPress={() => (planned ? router.push(`/outing/${planned.id}`) : planner.plan(route))}
        />
        <Button
          title={premium ? tx("Start", "Empezar") : tx("Start (Premium)", "Empezar (Premium)")}
          icon={premium ? "navigate" : "lock-closed"}
          size="lg"
          onPress={goStart}
          style={{ flex: 1 }}
        />
      </View>
    ) : null}
    {planner.sheet}
    </View>
  );
}

/** Waypoints listed before "see all". */
const POINTS_SHOWN = 4;

function Fact({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.fact}>
      <Text style={styles.factLabel}>{label}</Text>
      <Text style={styles.factValue}>{value}</Text>
    </View>
  );
}

function Stat({
  icon,
  label,
  value,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  value: string;
}) {
  return (
    <View style={styles.stat}>
      <Ionicons name={icon} size={18} color="#bf4e2a" />
      <Text style={styles.statLabel}>{label}</Text>
      <Text style={styles.statValue}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: "#f6f1e9" },
  pinnedBar: { position: "absolute", top: 0, left: 0, right: 0, zIndex: 5 },
  container: { flex: 1, backgroundColor: "#f6f1e9" },
  sticky: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    flexDirection: "row",
    gap: 10,
    paddingTop: 10,
    paddingHorizontal: 16,
    backgroundColor: "#ffffff",
    borderTopWidth: 1,
    borderTopColor: "#e8dfd2",
  },
  stickySave: { width: 54, alignItems: "center", justifyContent: "center", borderRadius: 16, borderWidth: 1, borderColor: "#e8dfd2", backgroundColor: "#ffffff" },
  stickySaveOn: { backgroundColor: "#22201d", borderColor: "#22201d" },
  center: { flex: 1, alignItems: "center", justifyContent: "center" },
  map: { width: "100%", height: 280 },
  expandBtn: {
    position: "absolute",
    top: 62,
    right: 10,
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#fff",
    elevation: 3,
    shadowColor: "#000",
    shadowOpacity: 0.15,
    shadowRadius: 4,
    shadowOffset: { width: 0, height: 2 },
  },
  bigClose: {
    position: "absolute",
    left: 12,
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#fff",
    elevation: 3,
    shadowColor: "#000",
    shadowOpacity: 0.15,
    shadowRadius: 4,
    shadowOffset: { width: 0, height: 2 },
  },
  bigFit: {
    position: "absolute",
    right: 12,
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#fff",
    elevation: 3,
    shadowColor: "#000",
    shadowOpacity: 0.15,
    shadowRadius: 4,
    shadowOffset: { width: 0, height: 2 },
  },
  pickNum: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: "#f59e0b",
    alignItems: "center",
    justifyContent: "center",
    marginTop: 1,
  },
  pickNumText: { color: "#fff", fontWeight: "900", fontSize: 13 },
  pickPhotosPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    alignSelf: "flex-start",
    marginTop: 4,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    backgroundColor: "#f8e4d9",
  },
  pickPhotosText: { color: "#8e3a1f", fontWeight: "800", fontSize: 13 },
  pickPhoto: { width: "100%", height: 170, borderRadius: 12, backgroundColor: "#eae2d5" },
  pickPhotoHint: {
    position: "absolute",
    right: 8,
    bottom: 8,
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: "rgba(34,32,29,0.7)",
    alignItems: "center",
    justifyContent: "center",
  },
  pickCard: {
    position: "absolute",
    left: 12,
    right: 12,
    backgroundColor: "#fff",
    borderRadius: 16,
    padding: 16,
    gap: 6,
    elevation: 6,
    shadowColor: "#000",
    shadowOpacity: 0.2,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 3 },
  },
  pickTitle: { fontSize: 17, fontWeight: "800", color: "#22201d" },
  pickBody: { fontSize: 14, lineHeight: 20, color: "#423c35" },
  content: { padding: 16, gap: 6 },
  title: { fontSize: 22, fontWeight: "800", color: "#22201d" },
  pillRow: { flexDirection: "row", alignItems: "center", flexWrap: "wrap", gap: 8, marginTop: 2 },
  activityPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    backgroundColor: "#fbf1ea",
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 3,
  },
  activityPillText: { fontSize: 12, fontWeight: "700", color: "#bf4e2a" },
  difficultyPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    backgroundColor: "#efe8dd",
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 3,
  },
  difficultyDot: { width: 7, height: 7, borderRadius: 999 },
  difficultyPillText: { fontSize: 12, fontWeight: "700" },
  author: { color: "#746a5e" },
  statsRow: { flexDirection: "row", flexWrap: "wrap", gap: 10, marginTop: 10 },
  featuredBox: {
    marginTop: 10,
    padding: 12,
    borderRadius: 12,
    backgroundColor: "#fef3c7",
    gap: 4,
  },
  featuredTitle: { fontSize: 13, fontWeight: "800", color: "#92400e" },
  featuredText: { fontSize: 13.5, color: "#78350f", lineHeight: 19 },
  factsCard: {
    marginTop: 16,
    padding: 16,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: "#e8dfd2",
    backgroundColor: "#fff",
  },
  factsTitle: { fontSize: 12, fontWeight: "800", color: "#746a5e", letterSpacing: 0.8, marginBottom: 10 },
  factsGrid: { flexDirection: "row", flexWrap: "wrap", rowGap: 14 },
  fact: { width: "50%" },
  factLabel: { fontSize: 12, color: "#746a5e" },
  factValue: { fontSize: 19, fontWeight: "800", color: "#22201d", marginTop: 2 },
  stat: {
    flexGrow: 1,
    minWidth: "45%",
    borderWidth: 1,
    borderColor: "#e8dfd2",
    borderRadius: 10,
    padding: 10,
  },
  statLabel: { fontSize: 12, color: "#746a5e", marginTop: 2 },
  statValue: { fontSize: 16, fontWeight: "700", color: "#22201d" },
  description: { marginTop: 12, fontSize: 14, lineHeight: 20, color: "#423c35" },
  exportRow: { flexDirection: "row", flexWrap: "wrap", gap: 10, marginTop: 14 },
  exportBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    borderWidth: 1,
    borderColor: "#bf4e2a",
    borderRadius: 8,
    paddingHorizontal: 14,
    paddingVertical: 7,
  },
  exportText: { color: "#bf4e2a", fontWeight: "600" },
  socialProof: { color: "#bf4e2a", fontWeight: "600", fontSize: 13, marginTop: 4 },
  followCta: { marginTop: 14 },
  actionRow: { flexDirection: "row", gap: 10, marginTop: 8 },
  likeBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    alignSelf: "flex-start",
    borderWidth: 1,
    borderColor: "#e8dfd2",
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  likeText: { fontWeight: "700", color: "#22201d" },
  sectionTitle: {
    fontSize: 12,
    fontWeight: "800",
    color: "#746a5e",
    letterSpacing: 0.8,
    textTransform: "uppercase",
    marginTop: 22,
    marginBottom: 8,
  },
  kindChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    alignSelf: "flex-start",
    backgroundColor: "#f8e4d9",
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 4,
    marginTop: 6,
  },
  kindChipText: { color: "#8e3a1f", fontWeight: "700", fontSize: 12 },
  routeType: { fontSize: 13, color: "#bf4e2a", fontWeight: "600", marginTop: 2 },
  tagRow: { flexDirection: "row", flexWrap: "wrap", gap: 6, marginTop: 8 },
  conditionBanner: {
    borderLeftWidth: 3,
    borderLeftColor: "#bf4e2a",
    backgroundColor: "#efe8dd",
    padding: 10,
    borderRadius: 8,
    marginTop: 8,
  },
  conditionStatus: { fontWeight: "700", color: "#22201d" },
  conditionNote: { color: "#5f574d", marginTop: 2 },
  condChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    minHeight: 32,
    borderWidth: 1,
    borderColor: "#d6caba",
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  condChipText: { fontSize: 12, color: "#423c35" },
  condChipMine: { backgroundColor: "#bf4e2a", borderColor: "#bf4e2a" },
  condChipTextMine: { color: "#fff", fontWeight: "700" },
  condChipLocked: { opacity: 0.5 },
  condHint: { fontSize: 12, color: "#746a5e", marginBottom: 6 },
  condMeta: { flexDirection: "row", alignItems: "center", gap: 8 },
  tag: {
    backgroundColor: "#efe8dd",
    color: "#5f574d",
    fontSize: 11,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
    overflow: "hidden",
  },
  reviewHead: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  rateRow: { flexDirection: "row", alignItems: "center", gap: 12, marginTop: 8 },
  rateLabel: { fontSize: 13, color: "#5f574d" },
  commentForm: { flexDirection: "row", gap: 8, marginTop: 8 },
  commentInput: {
    color: "#22201d",
    flex: 1,
    height: 42,
    borderWidth: 1,
    borderColor: "#e8dfd2",
    borderRadius: 10,
    paddingHorizontal: 12,
  },
  sendBtn: {
    width: 42,
    height: 42,
    borderRadius: 10,
    backgroundColor: "#bf4e2a",
    alignItems: "center",
    justifyContent: "center",
  },
  comment: {
    marginTop: 10,
    borderWidth: 1,
    borderColor: "#e8dfd2",
    borderRadius: 10,
    padding: 10,
  },
  commentHead: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  commentUser: { fontWeight: "700", fontSize: 13, color: "#22201d" },
  commentBody: { fontSize: 14, color: "#423c35", marginTop: 2 },
  waypoint: { flexDirection: "row", alignItems: "flex-start", gap: 10, marginTop: 10 },
  waypointNum: {
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: "#f59e0b",
    alignItems: "center",
    justifyContent: "center",
    marginTop: 1,
  },
  waypointNumText: { color: "#fff", fontWeight: "800", fontSize: 12 },
  waypointBody: { flex: 1 },
  waypointName: { fontWeight: "700", color: "#22201d" },
  waypointDesc: { color: "#5f574d", marginTop: 1, lineHeight: 19 },
});
