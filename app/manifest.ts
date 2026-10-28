import type { MetadataRoute } from "next";

// Lets phones install CollegeBox to the home screen and open it full screen, like an app.
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "CollegeBox",
    short_name: "CollegeBox",
    description: "Fast, transparent classroom attendance.",
    id: "/",
    start_url: "/sign-in",
    scope: "/",
    display: "standalone",
    orientation: "portrait",
    background_color: "#FFFDF8",
    theme_color: "#162033",
    icons: [
      { src: "/icon/192", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icon/512", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icon/512", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
