import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/app",
    name: "CheckIn Call",
    short_name: "CheckIn",
    description: "Scheduled phone check-ins for the people you love. You hear how they are a minute after they hang up.",
    start_url: "/app/start",
    scope: "/",
    display: "standalone",
    orientation: "portrait",
    background_color: "#f3f4f3",
    theme_color: "#f3f4f3",
    categories: ["health", "lifestyle", "social"],
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
    screenshots: [
      {
        src: "/screenshots/wide.png",
        sizes: "1280x720",
        type: "image/png",
        form_factor: "wide",
        label: "Six people around the world, each getting their check-in call",
      },
      {
        src: "/screenshots/narrow.png",
        sizes: "780x1688",
        type: "image/png",
        form_factor: "narrow",
        label: "CheckIn Call on a phone, with tabs at the bottom",
      },
    ],
    shortcuts: [
      { name: "Add someone", url: "/app/new", icons: [{ src: "/icons/icon-192.png", sizes: "192x192" }] },
      { name: "Your check-ins", url: "/app", icons: [{ src: "/icons/icon-192.png", sizes: "192x192" }] },
    ],
  };
}
