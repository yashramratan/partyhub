import React from "react";

export interface WavelengthMarker {
  id: string;
  name: string;
  value: number;
  color: string;
  points?: number;
}

interface WavelengthDialProps {
  variant?: "mobile" | "tv";
  theme?: string;
  leftLabel: string;
  rightLabel: string;
  guessValue: number;
  revealedTarget?: number | null;
  size?: number;
  showGuessNeedle?: boolean;
  markers?: WavelengthMarker[];
}

export const PLAYER_MARKER_COLORS = [
  "#ff3d6e",
  "#00d4ff",
  "#a855f7",
  "#f59e0b",
  "#ec4899",
  "#38bdf8",
  "#f97316",
  "#84cc16"
];

export const WavelengthDial: React.FC<WavelengthDialProps> = ({
  variant = "mobile",
  theme,
  leftLabel,
  rightLabel,
  guessValue,
  revealedTarget = null,
  size = 300,
  showGuessNeedle = true,
  markers = []
}) => {
  const cx = size / 2;
  const cy = size * 0.54;
  const r = size * 0.42;

  const valueToPt = (val: number, radius: number) => {
    const angleDeg = 180 - (val / 100) * 180;
    const rad = (angleDeg * Math.PI) / 180;
    return {
      x: cx + radius * Math.cos(rad),
      y: cy - radius * Math.sin(rad)
    };
  };

  const arcForRange = (fromVal: number, toVal: number) => {
    const start = Math.max(0, fromVal);
    const end = Math.min(100, toVal);
    const p1 = valueToPt(start, r);
    const p2 = valueToPt(end, r);
    return `M ${cx} ${cy} L ${p1.x} ${p1.y} A ${r} ${r} 0 0 1 ${p2.x} ${p2.y} Z`;
  };

  const needleEnd = valueToPt(guessValue, r * 0.88);
  const hasMarkers = markers.length > 0;
  const isTv = variant === "tv";

  return (
    <div style={{ display: "flex", flexDirection: "column", alignItems: "center", width: "100%" }}>
      {theme && (
        <div
          style={{
            width: "100%",
            maxWidth: isTv ? 540 : 440,
            padding: "10px 18px",
            borderRadius: 16,
            border: "2px solid #14b8a6",
            backgroundColor: "rgba(20, 184, 166, 0.16)",
            boxShadow: "0 0 24px rgba(20, 184, 166, 0.25)",
            textAlign: "center",
            marginBottom: 10
          }}
        >
          <div
            style={{
              fontSize: 10,
              fontWeight: 800,
              textTransform: "uppercase",
              letterSpacing: "0.1em",
              color: "#5eead4"
            }}
          >
            Onderwerp / Thema
          </div>
          <div
            className="font-display"
            style={{
              fontWeight: 700,
              color: "#ffffff",
              lineHeight: 1.15,
              fontSize: isTv ? 32 : 24
            }}
          >
            {theme}
          </div>
        </div>
      )}

      <svg width={size} height={size * 0.62} viewBox={`0 0 ${size} ${size * 0.62}`}>
        {/* Base semicircle */}
        <path
          d={`M ${cx - r} ${cy} A ${r} ${r} 0 0 1 ${cx + r} ${cy} Z`}
          fill="#1c223b"
          stroke="rgba(255,255,255,0.14)"
          strokeWidth="2"
        />

        {/* Target zones when revealed (or for psychic) */}
        {revealedTarget !== null && (
          <>
            <path d={arcForRange(revealedTarget - 18, revealedTarget + 18)} fill="#3b82f6" opacity="0.45" />
            <path d={arcForRange(revealedTarget - 10, revealedTarget + 10)} fill="#ffaa00" opacity="0.72" />
            <path d={arcForRange(revealedTarget - 4, revealedTarget + 4)} fill="#00e676" opacity="0.95" />
          </>
        )}

        {/* Multiple player needles when revealed */}
        {hasMarkers &&
          markers.map((m) => {
            const pt = valueToPt(m.value, r * 0.88);
            return (
              <g key={m.id}>
                <line
                  x1={cx}
                  y1={cy}
                  x2={pt.x}
                  y2={pt.y}
                  stroke={m.color}
                  strokeWidth="4"
                  strokeLinecap="round"
                />
                <circle cx={pt.x} cy={pt.y} r="6" fill={m.color} stroke="#ffffff" strokeWidth="1.5" />
              </g>
            );
          })}

        {/* Single guess needle */}
        {!hasMarkers && showGuessNeedle && (
          <line
            x1={cx}
            y1={cy}
            x2={needleEnd.x}
            y2={needleEnd.y}
            stroke="#ff3d6e"
            strokeWidth="5"
            strokeLinecap="round"
          />
        )}

        {(showGuessNeedle || hasMarkers) && (
          <circle cx={cx} cy={cy} r="10" fill="#ff3d6e" stroke="#ffffff" strokeWidth="2.5" />
        )}
      </svg>

      <div
        className="font-display"
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          width: "100%",
          maxWidth: isTv ? 560 : 380,
          padding: "0 8px",
          fontWeight: 700,
          fontSize: isTv ? 26 : 18
        }}
      >
        <span style={{ color: "#22d3ee", textAlign: "left", marginRight: 12 }}>◀ {leftLabel}</span>
        <span style={{ color: "#fbbf24", textAlign: "right", marginLeft: 12 }}>{rightLabel} ▶</span>
      </div>

      {revealedTarget !== null && (
        <div style={{ fontSize: isTv ? 14 : 11, fontWeight: 700, color: "#94a3b8", marginTop: 8 }}>
          <span style={{ color: "#4ade80" }}>■ 4 pt kern</span> ·{" "}
          <span style={{ color: "#fbbf24" }}>■ 3 pt binnen</span> ·{" "}
          <span style={{ color: "#60a5fa" }}>■ 2 pt buiten</span>
        </div>
      )}

      {hasMarkers && (
        <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "center", marginTop: 10 }}>
          {markers.map((m) => (
            <span
              key={m.id}
              style={{
                display: "inline-flex",
                alignItems: "center",
                padding: "4px 10px",
                borderRadius: 999,
                fontSize: isTv ? 15 : 12,
                fontWeight: 700,
                backgroundColor: "rgba(7, 9, 20, 0.85)",
                border: `1.5px solid ${m.color}`,
                color: "#f8fafc",
                margin: 4
              }}
            >
              <span
                style={{
                  width: 10,
                  height: 10,
                  borderRadius: "50%",
                  backgroundColor: m.color,
                  marginRight: 6
                }}
              />
              {m.name}
              {typeof m.points === "number" && (
                <span style={{ color: "#4ade80", marginLeft: 6 }}>+{m.points} pt</span>
              )}
            </span>
          ))}
        </div>
      )}
    </div>
  );
};
