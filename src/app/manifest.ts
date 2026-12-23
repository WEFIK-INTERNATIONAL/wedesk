import type { MetadataRoute } from "next";

/** Lets a shop owner put WeDesk on the phone's home screen. It opens on the job list. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "WeDesk",
    short_name: "WeDesk",
    description: "Your shop's jobs in one list",
    start_url: "/dashboard",
    display: "standalone",
    background_color: "#ebeef1",
    theme_color: "#ffd42a",
    icons: [
      { src: "/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png" },
      { src: "/icon-maskable.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
