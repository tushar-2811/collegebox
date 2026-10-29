import { ImageResponse } from "next/og";

// The small monochrome icon Android shows in the status bar for CollegeBox notifications: white "CB" on transparent.
export function GET() {
  return new ImageResponse(
    <div style={{ width: "100%", height: "100%", display: "flex", alignItems: "center", justifyContent: "center", color: "#ffffff", fontSize: 44, fontWeight: 800, letterSpacing: -2 }}>CB</div>,
    { width: 96, height: 96, headers: { "cache-control": "public, max-age=86400" } },
  );
}
