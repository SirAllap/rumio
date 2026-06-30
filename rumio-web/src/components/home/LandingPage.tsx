"use client";

import Link from "next/link";
import {
  ArrowRight,
  Bike,
  Check,
  CloudDownload,
  Footprints,
  Gauge,
  Map,
  MapPin,
  Mountain,
  MountainSnow,
  Navigation,
  PersonStanding,
  Radio,
  Star,
  Sun,
  Timer,
  TrendingUp,
  Users,
} from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  APP_STORE_URL,
  PLAY_STORE_URL,
  PREMIUM_FEATURES,
  TRIAL_LABEL,
  TRIAL_MONTHS,
} from "@/lib/premium";

interface Props {
  totalRoutes: number;
}

export function LandingPage({ totalRoutes }: Props) {
  return (
    <div className="flex flex-col overflow-x-clip">
      <HeroSection />
      <StatsBar totalRoutes={totalRoutes} />
      <FeaturesGrid />
      <HowItWorks />
      <ActivityShowcase />
      <PremiumSection />
      <FaqSection />
      <FinalCTA />
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Reusable atoms                                                      */
/* ------------------------------------------------------------------ */

function Eyebrow({ children }: { children: React.ReactNode }) {
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full border border-primary/20 bg-primary/10 px-3 py-1 text-xs font-medium uppercase tracking-wide text-primary ring-1 ring-inset ring-primary/5">
      <span className="h-1.5 w-1.5 rounded-full bg-primary motion-safe:animate-pulse" />
      {children}
    </span>
  );
}

function GlowOrb({ className }: { className?: string }) {
  return (
    <div
      aria-hidden
      className={`pointer-events-none absolute -z-10 rounded-full bg-[radial-gradient(circle_at_center,hsl(142_71%_45%/0.25),transparent_60%)] opacity-70 blur-3xl dark:opacity-100 ${className ?? ""}`}
    />
  );
}

function GridPattern() {
  return (
    <div
      aria-hidden
      className="pointer-events-none absolute inset-0 -z-10 [background-image:linear-gradient(to_right,hsl(0_0%_50%/0.07)_1px,transparent_1px),linear-gradient(to_bottom,hsl(0_0%_50%/0.07)_1px,transparent_1px)] [background-size:64px_64px] [mask-image:radial-gradient(ellipse_at_center,black,transparent_75%)]"
    />
  );
}

/* ------------------------------------------------------------------ */
/* Product mockup (pure divs + SVG, no image assets)                   */
/* ------------------------------------------------------------------ */

/** Textured "map" surface with an animated route line and markers. */
function MapSurface({ className }: { className?: string }) {
  return (
    <div
      className={`relative overflow-hidden bg-[radial-gradient(120%_120%_at_20%_10%,hsl(150_30%_22%),hsl(222_47%_11%))] ${className ?? ""}`}
    >
      {/* contour texture */}
      <div
        aria-hidden
        className="absolute inset-0 opacity-40 [background-image:repeating-radial-gradient(circle_at_30%_40%,transparent_0,transparent_22px,hsl(150_25%_40%/0.18)_23px,transparent_24px)]"
      />
      {/* faint road grid */}
      <div
        aria-hidden
        className="absolute inset-0 opacity-30 [background-image:linear-gradient(hsl(0_0%_100%/0.05)_1px,transparent_1px),linear-gradient(90deg,hsl(0_0%_100%/0.05)_1px,transparent_1px)] [background-size:40px_40px]"
      />
      {/* the route */}
      <svg
        viewBox="0 0 400 300"
        className="absolute inset-0 h-full w-full"
        fill="none"
        preserveAspectRatio="xMidYMid slice"
        aria-hidden
      >
        <path
          d="M40 240 C 110 200, 120 120, 190 130 S 300 90, 360 60"
          stroke="hsl(142 71% 45%)"
          strokeWidth={10}
          strokeLinecap="round"
          opacity={0.25}
        />
        <path
          d="M40 240 C 110 200, 120 120, 190 130 S 300 90, 360 60"
          stroke="hsl(142 71% 55%)"
          strokeWidth={3.5}
          strokeLinecap="round"
          strokeDasharray="6 8"
          className="motion-safe:[animation:rumio-route-dash_3s_linear_infinite]"
        />
        <circle
          cx={40}
          cy={240}
          r={7}
          fill="hsl(222 47% 11%)"
          stroke="hsl(142 71% 50%)"
          strokeWidth={3}
        />
        <circle
          cx={360}
          cy={60}
          r={9}
          fill="hsl(142 71% 45%)"
          className="motion-safe:animate-pulse"
        />
        <circle cx={360} cy={60} r={3.5} fill="white" />
      </svg>
    </div>
  );
}

/** Mini elevation area-chart used in the hero map card. */
function ElevationStrip() {
  return (
    <div className="border-t border-white/5 bg-white/[0.02] px-4 py-3">
      <div className="mb-1.5 flex items-center justify-between text-[10px] uppercase tracking-wider text-white/50">
        <span>Elevation</span>
        <span>+820 m / −540 m</span>
      </div>
      <svg
        viewBox="0 0 320 48"
        className="h-12 w-full"
        preserveAspectRatio="none"
        aria-hidden
      >
        <defs>
          <linearGradient id="rumio-elev" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="hsl(142 71% 45%)" stopOpacity={0.5} />
            <stop offset="100%" stopColor="hsl(142 71% 45%)" stopOpacity={0} />
          </linearGradient>
        </defs>
        <path
          d="M0 40 L30 32 L70 36 L110 18 L150 24 L190 8 L240 20 L290 12 L320 16 L320 48 L0 48 Z"
          fill="url(#rumio-elev)"
        />
        <path
          d="M0 40 L30 32 L70 36 L110 18 L150 24 L190 8 L240 20 L290 12 L320 16"
          fill="none"
          stroke="hsl(142 71% 50%)"
          strokeWidth={2}
        />
      </svg>
    </div>
  );
}

/** Full hero product card: chrome + map + floating chips + elevation. */
function RouteMapCard() {
  return (
    <div className="relative">
      {/* glow puddle under the card */}
      <div
        aria-hidden
        className="absolute -inset-4 -z-10 rounded-[2rem] bg-[radial-gradient(60%_60%_at_50%_40%,hsl(142_71%_45%/0.25),transparent_70%)] blur-2xl"
      />
      <div className="relative overflow-hidden rounded-2xl bg-card ring-1 ring-black/5 shadow-[0_1px_0_0_rgba(255,255,255,0.06)_inset,0_2px_4px_-1px_rgba(0,0,0,0.4),0_24px_48px_-16px_rgba(0,0,0,0.45)] motion-safe:animate-in motion-safe:fade-in motion-safe:zoom-in-95 motion-safe:duration-700 dark:ring-white/10 lg:rotate-[-1.5deg] lg:transition-transform lg:duration-500 lg:hover:rotate-0">
        {/* app top bar */}
        <div className="flex items-center gap-1.5 border-b border-black/5 bg-black/[0.02] px-4 py-3 dark:border-white/5 dark:bg-white/[0.02]">
          <span className="h-2.5 w-2.5 rounded-full bg-red-400/70" />
          <span className="h-2.5 w-2.5 rounded-full bg-amber-400/70" />
          <span className="h-2.5 w-2.5 rounded-full bg-green-400/70" />
          <span className="ml-3 text-xs text-muted-foreground">rumio.app/plan</span>
        </div>

        <div className="relative">
          <MapSurface className="aspect-[4/3]" />

          {/* floating stats chip */}
          <div className="absolute left-4 top-4 flex items-center gap-3 rounded-full bg-background/70 px-4 py-2 text-foreground ring-1 ring-white/15 backdrop-blur-md shadow-[0_8px_20px_-6px_rgba(0,0,0,0.6)]">
            <span className="flex items-center gap-1.5 text-xs font-medium">
              <Mountain className="h-3.5 w-3.5 text-primary" /> 1,240 m
            </span>
            <span className="h-3 w-px bg-foreground/15" />
            <span className="flex items-center gap-1.5 text-xs font-medium">
              <MapPin className="h-3.5 w-3.5 text-primary" /> 18.4 km
            </span>
          </div>

          {/* weather pill */}
          <div className="absolute right-4 top-4 flex items-center gap-1.5 rounded-full bg-background/70 px-3 py-1.5 text-xs font-medium text-foreground ring-1 ring-white/15 backdrop-blur-md">
            <Sun className="h-3.5 w-3.5 text-amber-400" /> 14°C
          </div>
        </div>

        <ElevationStrip />
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Sections                                                            */
/* ------------------------------------------------------------------ */

function HeroSection() {
  return (
    <section className="relative overflow-hidden">
      <GlowOrb className="right-[-10%] top-[-15%] h-[40rem] w-[40rem]" />
      <div
        aria-hidden
        className="pointer-events-none absolute bottom-[-20%] left-[-5%] -z-10 h-[34rem] w-[34rem] rounded-full bg-[radial-gradient(circle_at_center,hsl(190_80%_50%/0.16),transparent_60%)] opacity-70 blur-3xl dark:opacity-100"
      />
      <GridPattern />

      <div className="container grid items-center gap-12 pb-16 pt-20 lg:grid-cols-[1.05fr_1fr] lg:gap-8 lg:pb-24 lg:pt-28">
        {/* copy */}
        <div className="flex flex-col items-start gap-6 motion-safe:animate-in motion-safe:fade-in motion-safe:slide-in-from-bottom-4 motion-safe:duration-700">
          <Eyebrow>Free route planner</Eyebrow>
          <h1 className="text-balance text-4xl font-bold tracking-tighter sm:text-6xl lg:text-7xl">
            Find your{" "}
            <span className="bg-gradient-to-br from-emerald-300 via-primary to-teal-400 bg-clip-text text-transparent">
              next trail
            </span>
          </h1>
          <p className="max-w-xl text-pretty text-base leading-relaxed text-muted-foreground sm:text-lg">
            Discover, plan and share hiking, cycling and trail-running routes on
            one interactive map — with distance, elevation and difficulty worked
            out for you. Free in your browser.
          </p>
          <div className="flex flex-wrap items-center gap-3">
            <Link href="/register">
              <Button
                size="lg"
                className="group gap-2 bg-gradient-to-b from-primary to-[hsl(142_71%_30%)] px-7 font-semibold text-white ring-1 ring-inset ring-white/15 shadow-[0_8px_24px_-8px_hsl(142_71%_36%/0.7)] transition-all duration-300 hover:-translate-y-0.5 hover:shadow-[0_12px_32px_-8px_hsl(142_71%_36%/0.9)]"
              >
                Get started free
                <ArrowRight className="h-4 w-4 transition-transform duration-300 group-hover:translate-x-0.5" />
              </Button>
            </Link>
            <Link href="/explore">
              <Button
                size="lg"
                variant="outline"
                className="gap-2 border-border/70 bg-background/40 px-7 backdrop-blur-sm hover:bg-accent"
              >
                <Map className="h-4 w-4" /> Explore the map
              </Button>
            </Link>
          </div>
          <div className="flex items-center gap-2 text-sm text-muted-foreground">
            <Check className="h-4 w-4 text-primary" />
            Free to use · no account needed to explore
          </div>
        </div>

        {/* product visual */}
        <div className="motion-safe:animate-in motion-safe:fade-in motion-safe:slide-in-from-bottom-6 motion-safe:duration-700 motion-safe:[animation-delay:150ms]">
          <RouteMapCard />
        </div>
      </div>
    </section>
  );
}

function StatsBar({ totalRoutes }: { totalRoutes: number }) {
  const stats = [
    {
      icon: MapPin,
      value: totalRoutes > 0 ? `${totalRoutes.toLocaleString()}+` : "Growing",
      label: "Routes shared",
    },
    { icon: Footprints, value: "5", label: "Activities covered" },
    { icon: Star, value: "Free", label: "To explore — no paywall" },
  ];

  return (
    <section className="container relative -mt-8">
      <div className="grid grid-cols-1 gap-px overflow-hidden rounded-2xl bg-border/60 ring-1 ring-black/5 shadow-[0_24px_48px_-24px_rgba(0,0,0,0.4)] backdrop-blur-xl dark:ring-white/10 sm:grid-cols-3">
        {stats.map(({ icon: Icon, value, label }) => (
          <div
            key={label}
            className="group bg-card/70 px-6 py-7 text-center transition-colors hover:bg-card"
          >
            <Icon className="mx-auto mb-2 h-5 w-5 text-primary" />
            <div className="bg-gradient-to-b from-foreground to-muted-foreground bg-clip-text text-3xl font-bold tracking-tight tabular-nums text-transparent sm:text-4xl">
              {value}
            </div>
            <div className="mt-1 text-sm text-muted-foreground">{label}</div>
          </div>
        ))}
      </div>
    </section>
  );
}

const FEATURES = [
  {
    icon: Map,
    title: "Maps that show where people go",
    body: "Browse an interactive map with a popular-trail heatmap, and filter by activity, difficulty or distance to find a route that fits today.",
    span: "md:col-span-2 md:row-span-2",
    visual: true,
  },
  {
    icon: TrendingUp,
    title: "See the climb",
    body: "Read the full elevation profile before you go, so a route never surprises you halfway up.",
    span: "md:row-span-2",
  },
  {
    icon: Sun,
    title: "Check the sky",
    body: "Live weather on every route helps you pick the right window and pack the right layers.",
  },
  {
    icon: Gauge,
    title: "Know the numbers",
    body: "Distance, elevation gain and difficulty are computed from the GPX automatically — no guesswork.",
  },
  {
    icon: Users,
    title: "A real community",
    body: "Star ratings, written reviews, trail-condition reports, challenges and leaderboards — all in one place.",
  },
];

function FeaturesGrid() {
  return (
    <section className="container py-20 lg:py-28">
      <div className="mx-auto mb-12 flex max-w-2xl flex-col items-center gap-4 text-center">
        <Eyebrow>Built for real days outside</Eyebrow>
        <h2 className="text-balance text-3xl font-semibold tracking-tight sm:text-4xl md:text-5xl">
          Plan smarter, not harder
        </h2>
        <p className="text-pretty text-muted-foreground">
          Everything you need to choose a route, know what you&apos;re in for, and
          head out with confidence.
        </p>
      </div>

      <div className="grid auto-rows-[180px] gap-4 md:grid-cols-3">
        {FEATURES.map(({ icon: Icon, title, body, span, visual }, i) => (
          <article
            key={title}
            className={`group relative overflow-hidden rounded-[--radius] border border-black/5 bg-card p-6 shadow-[0_1px_0_0_rgba(255,255,255,0.04)_inset,0_8px_24px_-12px_rgba(0,0,0,0.35)] transition-[transform,box-shadow,border-color] duration-300 hover:-translate-y-1 hover:border-primary/30 motion-safe:animate-in motion-safe:fade-in motion-safe:slide-in-from-bottom-3 dark:border-white/10 ${span ?? ""}`}
            style={{ animationDelay: `${i * 75}ms` }}
          >
            <div
              aria-hidden
              className="pointer-events-none absolute inset-0 bg-[radial-gradient(120%_120%_at_0%_0%,hsl(142_71%_45%/0.12),transparent_50%)] opacity-0 transition-opacity duration-500 group-hover:opacity-100"
            />
            <div className="relative inline-flex h-11 w-11 items-center justify-center rounded-xl bg-gradient-to-br from-primary/20 to-primary/5 ring-1 ring-inset ring-black/5 dark:ring-white/10">
              <Icon className="h-5 w-5 text-primary transition-transform duration-300 group-hover:-rotate-3 group-hover:scale-110" />
            </div>
            <h3 className="relative mt-4 text-lg font-semibold tracking-tight">
              {title}
            </h3>
            <p className="relative mt-2 max-w-md text-sm leading-relaxed text-muted-foreground">
              {body}
            </p>

            {visual && (
              <div className="pointer-events-none absolute -bottom-6 -right-6 hidden h-48 w-64 rotate-[-6deg] overflow-hidden rounded-xl opacity-90 ring-1 ring-white/10 md:block">
                <MapSurface className="h-full w-full" />
              </div>
            )}
          </article>
        ))}
      </div>
    </section>
  );
}

const STEPS = [
  {
    icon: Map,
    title: "Explore the map",
    body: "Browse routes near you or anywhere you're headed, with a heatmap showing where people actually go.",
  },
  {
    icon: TrendingUp,
    title: "Check the details",
    body: "Open a route for distance, elevation, difficulty, live weather and reviews from people who've done it.",
  },
  {
    icon: ArrowRight,
    title: "Head out",
    body: "Follow it on the day, then come back to rate it and share how it went with the community.",
  },
];

function HowItWorks() {
  return (
    <section className="relative border-y bg-muted/30 py-20 lg:py-28">
      <div className="container">
        <div className="mx-auto mb-14 flex max-w-2xl flex-col items-center gap-4 text-center">
          <Eyebrow>How it works</Eyebrow>
          <h2 className="text-balance text-3xl font-semibold tracking-tight sm:text-4xl md:text-5xl">
            From idea to trailhead in three steps
          </h2>
          <p className="text-pretty text-muted-foreground">
            No setup, no learning curve — just find a route and go.
          </p>
        </div>

        <ol className="relative mx-auto grid max-w-5xl gap-10 sm:grid-cols-3">
          {/* connector line (desktop) */}
          <div
            aria-hidden
            className="pointer-events-none absolute left-0 right-0 top-[1.375rem] hidden h-px bg-gradient-to-r from-transparent via-primary/30 to-transparent sm:block"
          />
          {STEPS.map(({ icon: Icon, title, body }, i) => (
            <li key={title} className="relative flex flex-col items-center text-center">
              <span className="relative z-10 flex h-11 w-11 items-center justify-center rounded-full bg-card font-semibold text-primary ring-1 ring-primary/30 shadow-[0_0_0_4px_hsl(142_71%_45%/0.08),0_8px_24px_-8px_hsl(142_71%_45%/0.5)]">
                {i + 1}
              </span>
              <Icon className="mt-4 h-6 w-6 text-primary" />
              <h3 className="mt-3 text-lg font-semibold tracking-tight">{title}</h3>
              <p className="mt-1.5 max-w-xs text-sm leading-relaxed text-muted-foreground">
                {body}
              </p>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}

const ACTIVITIES = [
  {
    slug: "hiking",
    label: "Hiking",
    icon: MountainSnow,
    tint: "from-emerald-600/40",
    accent: "text-emerald-300",
  },
  {
    slug: "cycling",
    label: "Cycling",
    icon: Bike,
    tint: "from-sky-600/40",
    accent: "text-sky-300",
  },
  {
    slug: "trail_running",
    label: "Trail Running",
    icon: Timer,
    tint: "from-orange-600/40",
    accent: "text-orange-300",
  },
  {
    slug: "mountain_biking",
    label: "Mountain Biking",
    icon: Footprints,
    tint: "from-violet-600/40",
    accent: "text-violet-300",
  },
  {
    slug: "walking",
    label: "Walking",
    icon: PersonStanding,
    tint: "from-teal-600/40",
    accent: "text-teal-300",
  },
];

function ActivityShowcase() {
  return (
    <section className="container py-20 lg:py-28">
      <div className="mx-auto mb-12 flex max-w-2xl flex-col items-center gap-4 text-center">
        <Eyebrow>For every kind of adventurer</Eyebrow>
        <h2 className="text-balance text-3xl font-semibold tracking-tight sm:text-4xl md:text-5xl">
          Whatever moves you
        </h2>
        <p className="text-pretty text-muted-foreground">
          Hiking, cycling, trail running, mountain biking and walking — five ways
          to use the same trusted map.
        </p>
      </div>

      <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-5">
        {ACTIVITIES.map(({ slug, label, icon: Icon, tint, accent }) => (
          <Link
            key={slug}
            href={`/explore?activity_type=${slug}`}
            className="group relative aspect-[4/5] overflow-hidden rounded-2xl ring-1 ring-black/5 shadow-[0_24px_48px_-24px_rgba(0,0,0,0.4)] transition-shadow hover:shadow-[0_32px_64px_-24px_rgba(0,0,0,0.55)] dark:ring-white/10"
          >
            <div
              className={`absolute inset-0 bg-gradient-to-br ${tint} via-card to-card transition-transform duration-700 group-hover:scale-105`}
            />
            {/* layered ridge silhouettes */}
            <svg
              className="absolute bottom-0 w-full"
              viewBox="0 0 400 120"
              preserveAspectRatio="none"
              aria-hidden
            >
              <path
                d="M0 80 L80 40 L160 75 L240 30 L320 70 L400 45 L400 120 L0 120Z"
                fill="hsl(142 30% 14%)"
              />
              <path
                d="M0 100 L100 60 L200 95 L300 55 L400 90 L400 120 L0 120Z"
                fill="hsl(222 47% 8%)"
              />
            </svg>

            <div className="relative flex h-full flex-col justify-between p-4">
              <span className="inline-flex h-11 w-11 items-center justify-center rounded-2xl bg-white/10 ring-1 ring-white/15 backdrop-blur-md">
                <Icon className={`h-5 w-5 ${accent}`} />
              </span>
              <div>
                <h3 className="text-base font-semibold tracking-tight text-white">
                  {label}
                </h3>
                <span className="mt-1 inline-flex items-center gap-1 text-xs text-white/60 transition-colors group-hover:text-white/90">
                  Browse routes
                  <ArrowRight className="h-3 w-3 transition-transform group-hover:translate-x-0.5" />
                </span>
              </div>
            </div>
          </Link>
        ))}
      </div>
    </section>
  );
}

const PREMIUM_ICONS = [Navigation, CloudDownload, Radio];

function PremiumSection() {
  return (
    <section className="container py-12 lg:py-16">
      <div className="relative overflow-hidden rounded-3xl bg-[radial-gradient(120%_120%_at_80%_0%,hsl(142_40%_18%),hsl(222_47%_9%))] px-6 py-14 text-white ring-1 ring-white/10 shadow-[0_40px_80px_-32px_rgba(0,0,0,0.8)] lg:px-16 lg:py-20">
        <GlowOrb className="right-[-5%] top-[-20%] h-[30rem] w-[30rem]" />
        <div
          aria-hidden
          className="pointer-events-none absolute inset-0 [background-image:radial-gradient(hsl(0_0%_100%/0.06)_1px,transparent_1px)] [background-size:24px_24px] [mask-image:radial-gradient(ellipse_at_top_right,black,transparent_70%)]"
        />

        <div className="relative grid items-center gap-12 lg:grid-cols-2">
          {/* copy */}
          <div>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/10 px-3 py-1 text-xs font-medium uppercase tracking-wide text-white/90 ring-1 ring-inset ring-white/5">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-300 motion-safe:animate-pulse" />
              Rumio Mobile
            </span>
            <h2 className="mt-5 text-balance text-3xl font-semibold tracking-tight sm:text-4xl md:text-5xl">
              Your trail, even{" "}
              <span className="bg-gradient-to-r from-emerald-300 to-teal-300 bg-clip-text text-transparent">
                without signal
              </span>
            </h2>
            <p className="mt-4 max-w-md text-pretty leading-relaxed text-white/70">
              The Rumio mobile app adds Premium tools for the moments the web
              can&apos;t reach — out on the trail, deep in the valley, miles from a
              bar of signal. It&apos;s {TRIAL_LABEL} to try.
            </p>

            <ul className="mt-6 space-y-3">
              {PREMIUM_FEATURES.map((feature, i) => {
                const Icon = PREMIUM_ICONS[i] ?? Navigation;
                return (
                  <li key={feature.title} className="flex items-start gap-3">
                    <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-primary/20 ring-1 ring-inset ring-primary/40">
                      <Icon className="h-3.5 w-3.5 text-emerald-300" />
                    </span>
                    <div>
                      <span className="text-sm font-medium text-white">
                        {feature.title}
                      </span>
                      <p className="text-sm text-white/60">{feature.body}</p>
                    </div>
                  </li>
                );
              })}
            </ul>

            <div className="mt-8 flex flex-col gap-3 sm:flex-row sm:items-center">
              <a href={APP_STORE_URL} target="_blank" rel="noopener noreferrer">
                <Button
                  size="lg"
                  className="w-full gap-2 bg-white font-semibold text-[hsl(222_47%_11%)] hover:bg-white/90 sm:w-auto"
                >
                  Get the app — {TRIAL_MONTHS} months free
                </Button>
              </a>
              <a
                href={PLAY_STORE_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="text-sm font-medium text-emerald-300 hover:underline"
              >
                Also on Android →
              </a>
            </div>
            <Link
              href="/pricing"
              className="mt-3 inline-block text-sm font-medium text-white/60 hover:text-white hover:underline"
            >
              What&apos;s included in Premium →
            </Link>
          </div>

          {/* phone frame */}
          <div className="relative mx-auto w-[260px]">
            <div
              aria-hidden
              className="absolute -inset-6 -z-10 rounded-[3rem] bg-[radial-gradient(60%_60%_at_50%_30%,hsl(142_71%_45%/0.35),transparent_70%)] blur-2xl"
            />
            <div className="relative aspect-[9/19] overflow-hidden rounded-[2.5rem] border-[6px] border-white/10 bg-card ring-1 ring-white/15 shadow-[0_40px_80px_-24px_rgba(0,0,0,0.9),0_1px_0_0_rgba(255,255,255,0.1)_inset]">
              <div className="absolute left-1/2 top-0 z-10 h-6 w-28 -translate-x-1/2 rounded-b-2xl bg-black/60" />
              <MapSurface className="h-full w-full" />
              <div className="absolute inset-x-3 bottom-3 rounded-xl bg-background/80 p-3 ring-1 ring-white/10 backdrop-blur-md">
                <div className="flex items-center gap-2 text-sm font-medium text-foreground">
                  <Navigation className="h-4 w-4 text-primary" /> In 200 m, turn
                  left
                </div>
                <div className="mt-1 text-xs text-muted-foreground">
                  2.1 km to summit · 38 min
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

const FAQS = [
  {
    q: "Is Rumio really free?",
    a: "Yes. The web app is 100% free and you don't need an account to explore routes. You only sign up if you want to save, review or share.",
  },
  {
    q: "Do I need the app?",
    a: "No — everything to discover and plan a route works in your browser. The app adds Premium tools like offline maps and turn-by-turn for when you're out on the trail.",
  },
  {
    q: "What's the deal with Premium?",
    a: `Premium is included free for ${TRIAL_MONTHS} months when you get the mobile app. It's there to try — no purchase needed to start.`,
  },
  {
    q: "Where do the routes come from?",
    a: "From the community. People share GPX files, and Rumio works out the distance, elevation and difficulty automatically.",
  },
  {
    q: "Which activities does Rumio support?",
    a: "Hiking, cycling, trail running, mountain biking and walking.",
  },
];

function FaqSection() {
  return (
    <section className="border-t bg-muted/30 py-20 lg:py-28">
      <div className="container">
        <div className="mx-auto mb-12 flex max-w-2xl flex-col items-center gap-4 text-center">
          <Eyebrow>Good questions</Eyebrow>
          <h2 className="text-balance text-3xl font-semibold tracking-tight sm:text-4xl md:text-5xl">
            Everything you might be wondering
          </h2>
        </div>
        <div className="mx-auto max-w-3xl divide-y divide-border overflow-hidden rounded-2xl border bg-card shadow-sm">
          {FAQS.map(({ q, a }) => (
            <details
              key={q}
              className="group px-6 py-4 [&_summary::-webkit-details-marker]:hidden"
            >
              <summary className="flex cursor-pointer items-center justify-between gap-4 text-base font-medium">
                {q}
                <ArrowRight className="h-4 w-4 shrink-0 text-muted-foreground transition-transform duration-300 group-open:rotate-90 group-open:text-primary" />
              </summary>
              <p className="mt-3 text-sm leading-relaxed text-muted-foreground">
                {a}
              </p>
            </details>
          ))}
        </div>
      </div>
    </section>
  );
}

function FinalCTA() {
  return (
    <section className="relative overflow-hidden">
      <div
        aria-hidden
        className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-border to-transparent"
      />
      <GlowOrb className="left-1/2 top-1/2 h-[36rem] w-[60rem] -translate-x-1/2 -translate-y-1/2" />
      <GridPattern />

      <div className="container flex flex-col items-center gap-6 py-24 text-center">
        <Eyebrow>The trail&apos;s waiting</Eyebrow>
        <h2 className="text-balance text-4xl font-bold tracking-tighter sm:text-5xl md:text-6xl">
          Your next adventure{" "}
          <span className="bg-gradient-to-br from-emerald-300 via-primary to-teal-400 bg-clip-text text-transparent">
            starts here
          </span>
        </h2>
        <p className="max-w-md text-pretty text-muted-foreground">
          Join the people sharing and discovering routes on Rumio — and find the
          one you&apos;ll do this weekend.
        </p>
        <div className="flex flex-wrap items-center justify-center gap-3">
          <Link href="/register">
            <Button
              size="lg"
              className="group gap-2 bg-gradient-to-b from-primary to-[hsl(142_71%_30%)] px-8 font-semibold text-white ring-1 ring-inset ring-white/15 shadow-[0_8px_24px_-8px_hsl(142_71%_36%/0.7)] transition-all duration-300 hover:-translate-y-0.5 hover:shadow-[0_12px_32px_-8px_hsl(142_71%_36%/0.9)]"
            >
              Create free account
              <ArrowRight className="h-4 w-4 transition-transform duration-300 group-hover:translate-x-0.5" />
            </Button>
          </Link>
          <Link href="/explore">
            <Button size="lg" variant="outline" className="gap-2 px-8">
              <Map className="h-4 w-4" /> Explore the map
            </Button>
          </Link>
        </div>
        <p className="text-xs text-muted-foreground">
          No credit card · no account needed to explore
        </p>
      </div>
    </section>
  );
}
