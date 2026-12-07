import { ImageResponse } from "next/og";

export const alt = "ToLet Dhaka: rent a home in Dhaka";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

/** The preview card used when a page without its own photo is shared. */
export default function OpengraphImage() {
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", justifyContent: "space-between", padding: 80, background: "#f8f7f4", color: "#1c1b18" }}>
        <div style={{ display: "flex", fontSize: 36, fontWeight: 700 }}>ToLet Dhaka</div>
        <div style={{ display: "flex", flexDirection: "column" }}>
          <div style={{ display: "flex", fontSize: 76, lineHeight: 1.1 }}>Rent your next home in Dhaka.</div>
          <div style={{ display: "flex", marginTop: 24, fontSize: 32, color: "#22573e" }}>Full monthly cost up front. Viewings and agreements online.</div>
        </div>
        <div style={{ display: "flex", width: 160, height: 10, background: "#22573e" }} />
      </div>
    ),
    size,
  );
}
