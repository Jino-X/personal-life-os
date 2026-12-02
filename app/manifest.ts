import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/overview",
    name: "Personal Life OS",
    short_name: "Life OS",
    description: "Private finance, bills, vault, learning, news and Bible — in one app.",
    start_url: "/overview?source=pwa",
    scope: "/",
    display: "standalone",
    display_override: ["window-controls-overlay", "standalone"],
    orientation: "portrait",
    background_color: "#16171d",
    theme_color: "#16171d",
    categories: ["finance", "productivity", "lifestyle"],
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
      { src: "/icons/icon.svg", sizes: "any", type: "image/svg+xml" },
    ],
    shortcuts: [
      { name: "Add expense", url: "/finance?action=add-expense", icons: [{ src: "/icons/icon-192.png", sizes: "192x192" }] },
      { name: "Upload bill", url: "/bills?action=upload", icons: [{ src: "/icons/icon-192.png", sizes: "192x192" }] },
      { name: "Today's Bible", url: "/bible", icons: [{ src: "/icons/icon-192.png", sizes: "192x192" }] },
      { name: "Voice assistant", url: "/assistant?listen=1", icons: [{ src: "/icons/icon-192.png", sizes: "192x192" }] },
    ],
  };
}
