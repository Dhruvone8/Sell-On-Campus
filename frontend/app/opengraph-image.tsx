import { ImageResponse } from "next/og";

export const alt = "SellOnCampus — Verified Student Marketplace";
export const size = {
  width: 1200,
  height: 630,
};
export const contentType = "image/png";

export default function OpenGraphImage() {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          padding: "64px 72px",
          background: "linear-gradient(135deg, #fffaf5 0%, #fff1e6 55%, #ffe4d1 100%)",
          color: "#18181b",
          fontFamily: "sans-serif",
        }}
      >
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: "14px",
            fontSize: "28px",
            fontWeight: 800,
            color: "#f95a1e",
          }}
        >
          <span>SellOnCampus</span>
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: "18px", maxWidth: "960px" }}>
          <div style={{ fontSize: "62px", fontWeight: 900, lineHeight: 1.1, letterSpacing: "-0.02em" }}>
            Buy &amp; Sell Campus Gear With Verified Students
          </div>
          <div style={{ fontSize: "28px", color: "#52525b", lineHeight: 1.35 }}>
            Textbooks • Electronics • Cycles • Hostel Essentials • 0% Platform Fees
          </div>
        </div>

        <div style={{ display: "flex", fontSize: "22px", fontWeight: 700, color: "#71717a" }}>
          selloncampus.site
        </div>
      </div>
    ),
    {
      ...size,
    }
  );
}
