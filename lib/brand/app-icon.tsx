import { ImageResponse } from "next/og";

// The CollegeBox app icon: "CB" in white with the berry dot on the dark ink square. Full-bleed so phones can mask it to
// their own shape; small favicons get rounded corners instead.
export function appIcon(size: number, rounded = false) {
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", alignItems: "center", justifyContent: "center", background: "#162033", borderRadius: rounded ? size * 0.22 : 0 }}>
        <div style={{ display: "flex", alignItems: "flex-end", color: "#ffffff", fontSize: size * 0.42, fontWeight: 800, letterSpacing: -size * 0.02, lineHeight: 1 }}>
          CB
          <div style={{ width: size * 0.1, height: size * 0.1, marginLeft: size * 0.02, marginBottom: size * 0.04, borderRadius: size, background: "#b33f6a" }} />
        </div>
      </div>
    ),
    { width: size, height: size },
  );
}
