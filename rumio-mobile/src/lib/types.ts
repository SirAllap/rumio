import { getLanguage, localized, option } from "./i18n";
import { Ionicons } from "@expo/vector-icons";

export interface GeoPoint {
  type: "Point";
  coordinates: [number, number]; // [lng, lat]
}

export interface GeoLineString {
  type: "LineString";
  coordinates: [number, number][];
}

export interface User {
  id: number;
  username: string;
  name: string;
  email?: string;
  email_verified?: boolean;
  avatar: string | null;
  bio: string;
  created_at: string;
  is_premium?: boolean;
  /** Only returned for your own account. */
  is_superuser?: boolean;
  can_moderate?: boolean;
  routes_count: number;
  followers_count: number;
  following_count: number;
  is_following: boolean;
  is_blocked?: boolean;
}

export type ReportTargetType = "route" | "comment" | "user";
export type ReportReason =
  | "spam"
  | "inappropriate"
  | "harassment"
  | "dangerous"
  | "other";

export interface RouteListItem {
  id: number;
  title: string;
  user: string;
  activity_type: string;
  difficulty: string;
  route_type: string;
  /** Autonomous community slug, derived by the server ("" outside Spain). */
  region?: string;
  province?: string;
  /** Curated emblematic route: rank (lower first) and a short blurb. */
  featured_rank?: number | null;
  featured_blurb?: string;
  tags: string[];
  distance_km: number;
  elevation_gain_m: number;
  duration_min: number;
  /** Worked out from distance and climb: nobody recorded it. */
  duration_estimated?: boolean;
  thumbnail: string | null;
  start_point: GeoPoint | null;
  likes_count: number;
  rating_avg: number | null;
  rating_count: number;
  /** Dog facts from OpenStreetMap; null until the route has been checked. */
  dogs?: RouteDogs | null;
  created_at: string;
  /** Day of the last walk ("YYYY-MM-DD"), only in the list of routes done. */
  completed_on?: string;
}

export interface RouteDogs {
  water: boolean | null;
  shade: boolean | null;
  /** Cattle grids, stiles, ladders: places you must carry them. */
  blockers: number | null;
  banned: boolean | null;
  pasture: boolean;
  pine: boolean;
  /** An official trail closed to dogs: which one and the rule it comes from. */
  official_ban?: OfficialBan | null;
}

export interface Review {
  id: number;
  user: string;
  user_avatar: string | null;
  rating: number;
  body: string;
  created_at: string;
  updated_at: string;
}

export interface RouteDetail extends RouteListItem {
  description: string;
  path: GeoLineString;
  elevation_profile: [number, number][];
  gpx_file: string | null;
  is_public: boolean;
  comments_count: number;
  reviews_count: number;
  rating_avg: number | null;
  my_rating: number | null;
  latest_condition: LatestCondition | null;
  is_completed: boolean;
  completions_count: number;
  is_liked: boolean;
  is_saved: boolean;
  parking?: ParkingSpot | Record<string, never>;
  /** Hand-written guide (empty object when the route has none). */
  guide?: RouteGuide | Record<string, never>;
  /** The same walk done other ways (out-and-back / loop); [] when just one. */
  variants?: RouteVariant[];
  /** What walkers who did it say: time taken and months they go. */
  crowd?: RouteCrowd;
  variant_label?: string;
}

/** Closest public car park to the start, from OpenStreetMap. */
export interface ParkingSpot {
  lat: number;
  lng: number;
  dist_m: number;
  name?: string;
  fee?: boolean;
  capacity?: number;
}

export interface RouteGuideStage {
  title: string;
  text: string;
}

export interface RouteGuide {
  summary: string;
  highlights?: string[];
  start?: { text: string; lat?: number; lng?: number; parking?: string; place_id?: string };
  stages?: RouteGuideStage[];
  warnings?: string[];
  facts?: {
    signposted?: boolean | null;
    water?: string;
    dogs?: string;
    permit?: string;
    autocaravana?: boolean | null;
    season?: string;
    best_months?: number[];
    duration_text?: string;
  };
  photos?: { place_id: string; caption?: string }[];
  sources?: { title: string; url: string }[];
}

export interface RouteVariant {
  id: number;
  label: string;
  route_type: string;
  distance_km: number;
  elevation_gain_m: number;
  duration_min: number;
  popular: boolean;
}

export interface RouteCrowd {
  count: number;
  timed: number;
  median_min: number | null;
  /** Completions per month, January first. */
  months: number[];
}

export interface CompletionPhoto {
  id: number;
  photo: string;
  created_at: string;
}

/** A photo of a point of interest: a walker's, a free one from Wikimedia
 *  Commons, or (fetched live on the phone) one from Google Maps. */
export interface WaypointPhoto {
  source: "rumio" | "commons" | "google";
  url: string;
  thumb: string;
  author: string;
  license: string;
  /** Page to credit (Commons file page / Google contributor profile). */
  page: string;
  dist_m?: number;
}

export interface Waypoint {
  id: number;
  name: string;
  description: string;
  point: GeoPoint;
  photo: string | null;
  /** Older servers / offline copies may not have these. */
  photos?: WaypointPhoto[];
  google_place_id?: string;
}

export interface RoutePhoto {
  id: number;
  photo: string;
  point: GeoPoint | null;
  user: string;
  created_at: string;
}

export interface Completion {
  id: number;
  user: string;
  user_avatar: string | null;
  completed_on: string;
  note: string;
  duration_min?: number | null;
  photos: CompletionPhoto[];
  created_at: string;
}

export interface Collection {
  id: number;
  name: string;
  description: string;
  is_public: boolean;
  owner: string;
  route_count: number;
  cover: string | null;
  created_at: string;
  updated_at: string;
}

export interface CollectionDetail extends Collection {
  routes: RouteListItem[];
}

export interface Badge {
  slug: string;
  name: string;
  icon: string;
  description: string;
  earned: boolean;
  progress: number;
  target: number;
}

export interface UserBadges {
  earned_count: number;
  total_count: number;
  badges: Badge[];
}

export interface UserStats {
  routes_created: number;
  routes_completed: number;
  total_activities: number;
  total_distance_km: number;
  total_elevation_m: number;
  by_activity: { activity_type: string; count: number; distance_km: number }[];
}

export interface Comment {
  id: number;
  user: string;
  body: string;
  created_at: string;
}

export interface ConditionReport {
  id: number;
  user: string;
  status: string;
  status_label: string;
  note: string;
  created_at: string;
}

export type DogReportKind =
  | "processionary"
  | "livestock"
  | "guard_dogs"
  | "dry_fountain"
  | "water_ok"
  | "no_gate"
  | "hunting"
  | "poison"
  | "banned_sign"
  | "foxtails"
  | "other";

export interface DogReport {
  id: number;
  user: string;
  kind: DogReportKind;
  kind_label: string;
  note: string;
  km: number | null;
  created_at: string;
}

export interface LatestCondition {
  status: string;
  status_label: string;
  note: string;
  user: string;
  created_at: string;
}

export interface Notification {
  id: number;
  actor: string;
  verb: string;
  verb_label: string;
  route_id: number | null;
  route_title: string | null;
  read: boolean;
  created_at: string;
}

export interface Challenge {
  id: number;
  title: string;
  description: string;
  activity_type: string;
  target_count: number;
  start_date: string;
  end_date: string;
  participants_count: number;
  joined: boolean;
  progress: number;
  completed: boolean;
}

export interface TrackPing {
  point: GeoPoint;
  altitude: number | null;
  created_at: string;
}

export interface TrackingSession {
  token: string;
  title: string;
  owner: string;
  owner_name: string;
  started_at: string;
  updated_at: string;
  ended_at: string | null;
  is_active: boolean;
  share_url: string;
  pings: TrackPing[];
}

// Heatmap cell: [latitude, longitude, weight].
export type HeatPoint = [number, number, number];

export interface Paginated<T> {
  count: number;
  next: string | null;
  previous: string | null;
  results: T[];
}

export interface AuthTokens {
  access: string;
  refresh: string;
}

export interface RouteFilters {
  activity_type?: string;
  difficulty?: string;
  route_type?: string;
  tags?: string;
  search?: string;
  min_distance?: number;
  max_distance?: number;
  min_elevation?: number;
  max_elevation?: number;
  min_rating?: number;
  ordering?: string;
  near?: string; // "lng,lat"
  province?: string; // "sevilla", "malaga"… (core/provinces.py)
  featured?: string; // "1" → curated emblematic routes, in their order
  bbox?: string; // "minLng,minLat,maxLng,maxLat"
  radius_km?: number;
  // Premium filters (Wikiloc-style): routes by authors you follow, and routes
  // recorded in given calendar months ("6" or "6,7,8").
  following?: boolean;
  month?: string;
  // "Con perros" (see lib/dogFilters.ts). dogs_today/dogs_hot are app-side and
  // become the API's dogs_allowed/dogs_no_alerts/dogs_no_pine/dogs_water.
  dogs_water?: boolean;
  dogs_shade?: boolean;
  dogs_no_blockers?: boolean;
  dogs_today?: boolean;
  dogs_hot?: boolean;
  dogs_allowed?: boolean;
  dogs_no_alerts?: boolean;
  dogs_no_pine?: boolean;
  page?: number;
}

// Upper bounds for the Wikiloc-style range sliders in the filter sheet. A route
// at/above the max reads as "no upper limit" (the filter is dropped).
export const DISTANCE_MAX_KM = 200;
export const ELEVATION_MAX_M = 2000;

// "Time of year" month grid, in calendar order. `value` is the API `month` key.
export const MONTHS: { value: number; label: string }[] = [
  option(1, "Jan.", "ene."),
  option(2, "Feb.", "feb."),
  option(3, "Mar.", "mar."),
  option(4, "Apr.", "abr."),
  option(5, "May", "may."),
  option(6, "June", "jun."),
  option(7, "July", "jul."),
  option(8, "Aug.", "ago."),
  option(9, "Sept.", "sept."),
  option(10, "Oct.", "oct."),
  option(11, "Nov.", "nov."),
  option(12, "Dec.", "dic."),
];

export const ACTIVITY_LABELS: Record<string, string> = localized(
  {
    hiking: "Hiking",
    cycling: "Cycling",
    trail_running: "Trail running",
    mountain_biking: "Mountain biking",
    walking: "Walking",
  },
  {
    hiking: "Senderismo",
    cycling: "Ciclismo",
    trail_running: "Trail running",
    mountain_biking: "Bicicleta de montaña",
    walking: "Caminar",
  },
);

// Ionicons glyph for each activity, shared by the activity picker, record form,
// and route cards so an activity always reads the same across the app.
export const ACTIVITY_ICONS: Record<string, keyof typeof Ionicons.glyphMap> = {
  hiking: "walk-outline",
  cycling: "bicycle-outline",
  trail_running: "fitness-outline",
  mountain_biking: "bicycle",
  walking: "footsteps-outline",
};

// Grouping used by the full-screen activity picker, mirroring how Wikiloc bins
// activities ("On foot" vs "Bicycle"). Keys reference ACTIVITY_LABELS above.
export const ACTIVITY_GROUPS: { title: string; keys: string[] }[] = [
  {
    get title() {
      return getLanguage() === "es" ? "A pie" : "On foot";
    },
    keys: ["hiking", "walking", "trail_running"],
  },
  {
    get title() {
      return getLanguage() === "es" ? "En bicicleta" : "Bicycle";
    },
    keys: ["cycling", "mountain_biking"],
  },
];

export const CONDITION_LABELS: Record<string, string> = localized(
  {
    good: "Good / clear",
    dry: "Dry",
    muddy: "Muddy",
    wet: "Wet",
    snow: "Snow",
    icy: "Icy",
    overgrown: "Overgrown",
    flooded: "Flooded",
    closed: "Closed",
  },
  {
    good: "Bien / despejado",
    dry: "Seco",
    muddy: "Embarrado",
    wet: "Mojado",
    snow: "Nieve",
    icy: "Hielo",
    overgrown: "Con maleza",
    flooded: "Inundado",
    closed: "Cerrado",
  },
);

export const ROUTE_TAGS: Record<string, string> = localized(
  {
    dog_friendly: "Dog-friendly",
    kid_friendly: "Kid-friendly",
    wheelchair: "Wheelchair-friendly",
    paved: "Paved",
    forest: "Forest",
    waterfall: "Waterfall",
    lake: "Lake",
    river: "River",
    coastal: "Coastal",
    mountain: "Mountain",
    scenic: "Scenic views",
    wildlife: "Wildlife",
    historic: "Historic",
    camping: "Camping",
    swimming: "Swimming",
    no_shade: "No shade",
  },
  {
    dog_friendly: "Apto para perros",
    kid_friendly: "Apto para niños",
    wheelchair: "Accesible en silla de ruedas",
    paved: "Asfaltado",
    forest: "Bosque",
    waterfall: "Cascada",
    lake: "Lago",
    river: "Río",
    coastal: "Costero",
    mountain: "Montaña",
    scenic: "Vistas panorámicas",
    wildlife: "Fauna",
    historic: "Histórico",
    camping: "Acampada",
    swimming: "Baño",
    no_shade: "Sin sombra",
  },
);

export const ROUTE_TYPE_LABELS: Record<string, string> = localized(
  { loop: "Loop", out_and_back: "Out & back", point_to_point: "Point to point" },
  { loop: "Circular", out_and_back: "Ida y vuelta", point_to_point: "Lineal" },
);

// Sort options, mirroring the web Explore page. The `value`s are the exact
// `ordering` keys the API whitelists (apps/routes/views.py:_ORDERING).
export const ROUTE_ORDERING: { value: string; label: string }[] = [
  option("recent", "Newest", "Más recientes"),
  option("rating", "Top rated", "Mejor valoradas"),
  option("popular", "Most liked", "Más gustadas"),
  option("distance", "Shortest", "Más cortas"),
  option("-distance", "Longest", "Más largas"),
  option("elevation", "Most elevation", "Más desnivel"),
  option("oldest", "Oldest", "Más antiguas"),
];

export const DIFFICULTY_LABELS: Record<string, string> = localized(
  { easy: "Easy", moderate: "Moderate", hard: "Hard", very_hard: "Very hard" },
  { easy: "Fácil", moderate: "Moderada", hard: "Difícil", very_hard: "Muy difícil" },
);

/** A trail the park closes to dogs, and the rule that says so. */
export interface OfficialBan {
  trail: string;
  source: string;
}
