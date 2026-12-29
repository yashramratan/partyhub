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

  return (
    <div className="flex flex-col items-center w-full space-y-2.5">
      {theme && (
        <div
          className="w-full max-w-md px-4 py-2.5 rounded-2xl border-2 text-center shadow-lg"
          style={{
            backgroundColor: "rgba(20, 184, 166, 0.16)",
            borderColor: "#14b8a6",
            boxShadow: "0 0 24px rgba(20, 184, 166, 0.25)"
          }}
        >
          <div className="text-[10px] font-extrabold uppercase tracking-widest text-teal-300">
            Onderwerp / Thema
          </div>
          <div
            className={`font-display font-bold text-white leading-tight ${
              variant === "tv" ? "text-3xl xl:text-4xl" : "text-2xl sm:text-3xl"
            }`}
          >
            {theme}
          </div>
        </div>
      )}

      <svg width={size} height={size * 0.62} viewBox={`0 0 ${size} ${size * 0.62}`}>
        {/* Base semicircle */}
        <path
          d={`M ${cx - r} ${cy} A ${r} ${r} 0 0 1 ${cx + r} ${cy} Z`}
          fill="var(--bg-surface-raised)"
          stroke="var(--border-glass)"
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
        className={`flex justify-between items-center gap-3 w-full px-2 -mt-1 font-display font-bold ${
          variant === "tv" ? "max-w-xl text-2xl xl:text-3xl" : "max-w-sm text-base sm:text-lg"
        }`}
      >
        <span className="text-cyan-400 text-left">◀ {leftLabel}</span>
        <span className="text-amber-400 text-right">{rightLabel} ▶</span>
      </div>

      {revealedTarget !== null && (
        <div className="text-[11px] font-bold" style={{ color: "var(--text-muted)" }}>
          <span className="text-emerald-400">■ 4 pt kern</span> ·{" "}
          <span className="text-amber-400">■ 3 pt binnen</span> ·{" "}
          <span className="text-blue-400">■ 2 pt buiten</span>
        </div>
      )}

      {hasMarkers && (
        <div className="flex flex-wrap justify-center gap-1.5 pt-1">
          {markers.map((m) => (
            <span
              key={m.id}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-bold border"
              style={{
                backgroundColor: "var(--bg-input)",
                borderColor: m.color
              }}
            >
              <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: m.color }} />
              {m.name}
              {typeof m.points === "number" && (
                <span className="text-emerald-400">+{m.points} pt</span>
              )}
            </span>
          ))}
        </div>
      )}
    </div>
  );
};
