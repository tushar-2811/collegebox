import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "CollegeBox",
    short_name: "CollegeBox",
    description: "Fast, transparent classroom attendance.",
    start_url: "/",
    display: "standalone",
    background_color: "#FFFDF8",
    theme_color: "#162033",
  };
}
