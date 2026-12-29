import React from "react";

interface WavelengthDialProps {
  leftLabel: string;
  rightLabel: string;
  guessValue: number;
  revealedTarget?: number | null;
  size?: number;
}

export const WavelengthDial: React.FC<WavelengthDialProps> = ({
  leftLabel,
  rightLabel,
  guessValue,
  revealedTarget = null,
  size = 300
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

  return (
    <div className="flex flex-col items-center w-full">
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

        {/* Guess needle */}
        <line
          x1={cx}
          y1={cy}
          x2={needleEnd.x}
          y2={needleEnd.y}
          stroke="#ff3d6e"
          strokeWidth="5"
          strokeLinecap="round"
        />
        <circle cx={cx} cy={cy} r="10" fill="#ff3d6e" stroke="#ffffff" strokeWidth="2.5" />
      </svg>

      <div className="flex justify-between w-full max-w-xs text-xs sm:text-sm font-bold px-2 -mt-2">
        <span className="text-cyan-400">◀ {leftLabel}</span>
        <span className="text-amber-400">{rightLabel} ▶</span>
      </div>
    </div>
  );
};
