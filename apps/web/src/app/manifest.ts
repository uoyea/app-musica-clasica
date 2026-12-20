import { DEFAULT_LOCALE } from "@music/schemas";
import type { MetadataRoute } from "next";
import { COLORS, APP_NAME, APP_SHORT_NAME } from "@/config/brand";

export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: APP_NAME[DEFAULT_LOCALE],
    short_name: APP_SHORT_NAME,
    lang: DEFAULT_LOCALE,
    start_url: "/",
    scope: "/",
    display: "standalone",
    background_color: COLORS.paper,
    theme_color: COLORS.burgundy,
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
      {
        src: "/icons/icon-512-maskable.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "maskable",
      },
    ],
  };
}
