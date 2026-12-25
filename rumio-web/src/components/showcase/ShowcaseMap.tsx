"use client";

import dynamic from "next/dynamic";

import type { MapRoute } from "./ShowcaseMapInner";

const Inner = dynamic(() => import("./ShowcaseMapInner"), {
  ssr: false,
  loading: () => <div className="maploading" aria-hidden />,
});

/** Real OpenStreetMap map with the routes drawn and numbered pins at their start. */
export default function ShowcaseMap({ routes, numbered = true }: { routes: MapRoute[]; numbered?: boolean }) {
  return <Inner routes={routes} numbered={numbered} />;
}
