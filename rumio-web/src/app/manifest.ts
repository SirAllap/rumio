import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Rumio — outdoor GPS routes",
    short_name: "Rumio",
    description:
      "Discover, plan and share hiking, cycling and trail running routes.",
    start_url: "/",
    display: "standalone",
    background_color: "#f6f1e9",
    theme_color: "#bf4e2a",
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
      {
        src: "/icons/maskable-192.png",
        sizes: "192x192",
        type: "image/png",
        purpose: "maskable",
      },
      {
        src: "/icons/maskable-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "maskable",
      },
    ],
  };
}
