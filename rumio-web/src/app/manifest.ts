import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Rumio — outdoor GPS routes",
    short_name: "Rumio",
    description:
      "Discover, plan and share hiking, cycling and trail running routes.",
    start_url: "/",
    display: "standalone",
    background_color: "#ffffff",
    theme_color: "#15803d",
    categories: ["sports", "navigation", "travel", "lifestyle"],
    // Dropped the redundant favicon.ico entry (favicon is wired via metadata).
    icons: [
      {
        src: "/icons/icon-192.png",
        sizes: "192x192",
        type: "image/png",
        purpose: "any",
      },
      {
        src: "/icons/icon-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "any",
      },
      // NOTE: a 192px maskable icon (/icons/maskable-192.png) should be added
      // for crisper small-size maskable rendering; the 512 maskable below is
      // the only one currently shipped.
      {
        src: "/icons/maskable-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "maskable",
      },
    ],
  };
}
