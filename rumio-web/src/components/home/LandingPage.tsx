"use client";

import Link from "next/link";
import {
  Bike,
  CloudDownload,
  Footprints,
  Map,
  MountainSnow,
  Navigation,
  PersonStanding,
  Radio,
  Share2,
  Smartphone,
  Timer,
  TrendingUp,
  Trophy,
  Users,
} from "lucide-react";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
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
    <div className="flex flex-col">
      <HeroSection />
      <StatsBar totalRoutes={totalRoutes} />
      <FeaturesGrid />
      <HowItWorks />
      <ActivityShowcase />
      <PremiumSection />
      <FinalCTA />
    </div>
  );
}

function HeroSection() {
  return (
    <section className="relative overflow-hidden bg-gradient-to-br from-primary to-primary/75 text-primary-foreground">
      {/* Decorative blob */}
      <div aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden">
        <svg
          className="absolute -right-32 -top-32 h-[500px] w-[500px] opacity-10"
          viewBox="0 0 200 200"
          xmlns="http://www.w3.org/2000/svg"
        >
          <path
            fill="white"
            d="M47.3,-57.1C59.4,-45.3,65.8,-28.2,67.3,-11C68.8,6.3,65.4,23.7,55.6,36.4C45.8,49.1,29.6,57.1,12.1,61.2C-5.4,65.3,-24.2,65.6,-39.2,57.4C-54.3,49.3,-65.6,32.8,-68.6,14.9C-71.6,-3,-66.3,-22.3,-56.1,-36.8C-45.9,-51.4,-30.8,-61.3,-14.6,-63.4C1.7,-65.4,18.9,-59.8,35.2,-68.9Z"
            transform="translate(100 100)"
          />
        </svg>
        <svg
          className="absolute -bottom-20 -left-20 h-[400px] w-[400px] opacity-5"
          viewBox="0 0 200 200"
          xmlns="http://www.w3.org/2000/svg"
        >
          <path
            fill="white"
            d="M39.9,-51.3C52.2,-40.5,63,-28.2,66.3,-13.9C69.7,0.4,65.7,16.7,57.1,29.5C48.6,42.3,35.5,51.6,21,57.4C6.4,63.2,-9.6,65.4,-24.5,61C-39.3,56.6,-53,45.6,-60.4,31.2C-67.8,16.7,-68.9,-1.2,-63.8,-16.7C-58.7,-32.3,-47.3,-45.6,-34.2,-56.3C-21.1,-67.1,-6.2,-75.4,6.9,-73.8C20,-72.3,27.6,-62,39.9,-51.3Z"
            transform="translate(100 100)"
          />
        </svg>
      </div>

      <div className="container relative py-24 text-center sm:py-32 lg:py-40">
        <h1 className="text-balance text-5xl font-extrabold tracking-tight sm:text-6xl lg:text-7xl">
          Every trail,
          <br />
          <span className="opacity-90">mapped and free.</span>
        </h1>
        <p className="mx-auto mt-6 max-w-xl text-balance text-lg text-primary-foreground/80 sm:text-xl">
          Discover, plan and share hiking, cycling and trail running routes —
          free in your browser. Then take navigation, offline maps and live
          tracking with you on the Rumio mobile app.
        </p>
        <div className="mt-8 flex flex-wrap justify-center gap-4">
          <Link href="/register">
            <Button
              size="lg"
              className="bg-white px-8 font-semibold text-primary hover:bg-white/90"
            >
              Get started free
            </Button>
          </Link>
          <Link href="/explore">
            <Button
              size="lg"
              variant="outline"
              className="border-white/60 bg-transparent px-8 text-white hover:bg-white/10 hover:text-white"
            >
              Explore routes
            </Button>
          </Link>
        </div>
        <p className="mt-4 text-sm text-primary-foreground/60">
          No account needed to explore
        </p>
      </div>
    </section>
  );
}

function StatsBar({ totalRoutes }: { totalRoutes: number }) {
  const stats = [
    {
      value: totalRoutes > 0 ? `${totalRoutes.toLocaleString()}+` : "1,000+",
      label: "Routes shared",
    },
    { value: "5", label: "Activity types" },
    { value: `${TRIAL_MONTHS} mo`, label: "Premium free to try" },
  ];

  return (
    <section className="border-b bg-muted/40">
      <div className="container py-8">
        <dl className="grid grid-cols-3 divide-x divide-border text-center">
          {stats.map(({ value, label }) => (
            <div key={label} className="px-4 py-2">
              <dt className="text-3xl font-extrabold text-primary sm:text-4xl">
                {value}
              </dt>
              <dd className="mt-1 text-sm text-muted-foreground">{label}</dd>
            </div>
          ))}
        </dl>
      </div>
    </section>
  );
}

const FEATURES = [
  {
    icon: Map,
    title: "Route discovery",
    body: "Browse an interactive map, filter by activity, difficulty or distance, and explore popular areas via the heatmap.",
  },
  {
    icon: TrendingUp,
    title: "Elevation & weather",
    body: "Auto-computed distance, elevation gain and difficulty from GPX — plus live weather and an elevation profile for every route.",
  },
  {
    icon: Users,
    title: "Community",
    body: "Star ratings, written reviews, trail condition reports, follows, comments and challenges — all in one place.",
  },
  {
    icon: Trophy,
    title: "Challenges",
    body: "Join community challenges, track your completions and earn your place on the leaderboard.",
  },
];

function FeaturesGrid() {
  return (
    <section className="container py-16">
      <h2 className="mb-3 text-center text-3xl font-bold tracking-tight sm:text-4xl">
        Everything you need for the outdoors
      </h2>
      <p className="mx-auto mb-10 max-w-xl text-center text-muted-foreground">
        From your first hike to your hundredth summit — Rumio has the tools.
      </p>
      <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
        {FEATURES.map(({ icon: Icon, title, body }) => (
          <Card key={title} className="flex flex-col">
            <CardHeader>
              <div className="mb-3 flex h-11 w-11 items-center justify-center rounded-lg bg-primary/10">
                <Icon className="h-6 w-6 text-primary" />
              </div>
              <CardTitle className="text-base">{title}</CardTitle>
            </CardHeader>
            <CardContent className="flex-1">
              <p className="text-sm text-muted-foreground">{body}</p>
            </CardContent>
          </Card>
        ))}
      </div>
    </section>
  );
}

const STEPS = [
  {
    number: "01",
    icon: Map,
    title: "Find a route",
    body: "Search by location, filter by activity type or difficulty, and browse the community's top-rated trails.",
  },
  {
    number: "02",
    icon: TrendingUp,
    title: "Plan your adventure",
    body: "Study the elevation profile, check live weather, read condition reports and save routes to your collections.",
  },
  {
    number: "03",
    icon: Share2,
    title: "Go — then share",
    body: "Upload your GPX or record on mobile, log your completion and share your adventure with the community.",
  },
];

function HowItWorks() {
  return (
    <section className="border-y bg-muted/30 py-16">
      <div className="container">
        <h2 className="mb-3 text-center text-3xl font-bold tracking-tight sm:text-4xl">
          Get out there in three steps
        </h2>
        <p className="mx-auto mb-12 max-w-xl text-center text-muted-foreground">
          Plan it free on the web, then take it with you on the Rumio mobile app.
        </p>
        <ol className="grid gap-10 sm:grid-cols-3">
          {STEPS.map(({ number, icon: Icon, title, body }) => (
            <li key={number} className="flex flex-col items-center text-center">
              <div className="mb-4 flex h-16 w-16 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-lg">
                <span className="text-xl font-extrabold">{number}</span>
              </div>
              <Icon className="mb-3 h-6 w-6 text-primary" />
              <h3 className="mb-2 text-lg font-semibold">{title}</h3>
              <p className="text-sm text-muted-foreground">{body}</p>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}

const ACTIVITIES = [
  { slug: "hiking", label: "Hiking", icon: MountainSnow },
  { slug: "cycling", label: "Cycling", icon: Bike },
  { slug: "trail_running", label: "Trail Running", icon: Timer },
  { slug: "mountain_biking", label: "Mountain Biking", icon: Footprints },
  { slug: "walking", label: "Walking", icon: PersonStanding },
];

function ActivityShowcase() {
  return (
    <section className="container py-16">
      <h2 className="mb-3 text-center text-3xl font-bold tracking-tight sm:text-4xl">
        For every kind of adventurer
      </h2>
      <p className="mx-auto mb-10 max-w-md text-center text-muted-foreground">
        Routes tagged by activity type so you always find exactly what fits your day.
      </p>
      <div className="flex gap-4 overflow-x-auto pb-2 sm:flex-wrap sm:justify-center sm:overflow-visible">
        {ACTIVITIES.map(({ slug, label, icon: Icon }) => (
          <Link
            key={slug}
            href={`/explore?activity_type=${slug}`}
            className="flex min-w-[140px] flex-col items-center gap-3 rounded-xl border bg-card p-6 shadow-sm transition-shadow hover:shadow-md sm:min-w-0 sm:w-40"
          >
            <div className="flex h-12 w-12 items-center justify-center rounded-full bg-primary/10">
              <Icon className="h-6 w-6 text-primary" />
            </div>
            <span className="text-sm font-medium">{label}</span>
          </Link>
        ))}
      </div>
    </section>
  );
}

const PREMIUM_ICONS = [Navigation, CloudDownload, Radio];

function PremiumSection() {
  return (
    <section className="border-y bg-muted/30 py-16">
      <div className="container">
        <div className="mx-auto max-w-2xl text-center">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-primary/10 px-3 py-1 text-sm font-semibold text-primary">
            <Smartphone className="h-4 w-4" /> Rumio Premium
          </span>
          <h2 className="mt-4 text-3xl font-bold tracking-tight sm:text-4xl">
            Plan on the web, go further on mobile
          </h2>
          <p className="mx-auto mt-3 max-w-xl text-muted-foreground">
            The web is your free planner and searcher. When you hit the trail,
            the Rumio mobile app unlocks Premium — and it&apos;s {TRIAL_LABEL} to
            try.
          </p>
        </div>

        <div className="mx-auto mt-10 grid max-w-4xl gap-6 sm:grid-cols-3">
          {PREMIUM_FEATURES.map((feature, i) => {
            const Icon = PREMIUM_ICONS[i] ?? Smartphone;
            return (
              <Card key={feature.title} className="flex flex-col">
                <CardHeader>
                  <div className="mb-3 flex h-11 w-11 items-center justify-center rounded-lg bg-primary/10">
                    <Icon className="h-6 w-6 text-primary" />
                  </div>
                  <CardTitle className="text-base">{feature.title}</CardTitle>
                </CardHeader>
                <CardContent className="flex-1">
                  <p className="text-sm text-muted-foreground">{feature.body}</p>
                </CardContent>
              </Card>
            );
          })}
        </div>

        <div className="mt-10 flex flex-col items-center gap-4">
          <div className="flex flex-wrap justify-center gap-3">
            <a href={APP_STORE_URL} target="_blank" rel="noopener noreferrer">
              <Button size="lg" className="px-6">
                <Smartphone className="h-4 w-4" /> Download for iOS
              </Button>
            </a>
            <a href={PLAY_STORE_URL} target="_blank" rel="noopener noreferrer">
              <Button size="lg" variant="outline" className="px-6">
                <Smartphone className="h-4 w-4" /> Download for Android
              </Button>
            </a>
          </div>
          <Link
            href="/pricing"
            className="text-sm font-medium text-primary hover:underline"
          >
            See everything in Premium — {TRIAL_MONTHS} months free →
          </Link>
        </div>
      </div>
    </section>
  );
}

function FinalCTA() {
  return (
    <section className="bg-primary text-primary-foreground">
      <div className="container py-20 text-center">
        <h2 className="mb-4 text-3xl font-extrabold tracking-tight sm:text-4xl">
          Ready to explore?
        </h2>
        <p className="mx-auto mb-8 max-w-md text-primary-foreground/80">
          Join thousands of outdoor enthusiasts already on Rumio. Plan and
          explore free in your browser, then go further with Premium on mobile.
        </p>
        <div className="flex flex-wrap justify-center gap-4">
          <Link href="/register">
            <Button
              size="lg"
              className="bg-white px-10 font-semibold text-primary hover:bg-white/90"
            >
              Create free account
            </Button>
          </Link>
          <Link href="/explore">
            <Button
              size="lg"
              variant="outline"
              className="border-white/60 bg-transparent px-10 text-white hover:bg-white/10 hover:text-white"
            >
              Browse routes
            </Button>
          </Link>
        </div>
      </div>
    </section>
  );
}
