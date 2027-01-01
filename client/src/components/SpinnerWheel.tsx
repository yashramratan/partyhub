import React, { useEffect, useRef, useState } from "react";
import { sfx } from "../lib/audio";
import { haptics } from "../lib/haptics";
import { cryptoRandomInt } from "../lib/shuffleBag";

const PALETTE = ["#6366f1", "#f97316", "#06b6d4", "#e11d48", "#10b981", "#8b5cf6"];

interface SpinnerWheelProps {
  letters: string[];
  currentLetter: string | null;
  spinTrigger?: { token: number; targetLetter: string } | null;
  accent?: string;
  size?: number;
  disabled?: boolean;
  pickLetter?: () => string;
  onRequestSpin?: (targetLetter: string) => void;
  onSpinFinished?: (letter: string) => void;
}

export const SpinnerWheel: React.FC<SpinnerWheelProps> = ({
  letters,
  currentLetter,
  spinTrigger,
  accent = "#ffaa00",
  size = 260,
  disabled = false,
  pickLetter,
  onRequestSpin,
  onSpinFinished
}) => {
  const [angle, setAngle] = useState(0);
  const [spinning, setSpinning] = useState(false);
  const angleRef = useRef(0);
  const rafRef = useRef<number | null>(null);
  const lastSegRef = useRef(-1);

  const count = Math.max(1, letters.length);
  const segDeg = 360 / count;

  const animateTo = (targetLetter: string) => {
    if (rafRef.current) cancelAnimationFrame(rafRef.current);
    const idx = Math.max(0, letters.indexOf(targetLetter));
    const chosen = letters[idx];
    const desiredMod = (360 - idx * segDeg) % 360;
    const start = angleRef.current;
    const startMod = ((start % 360) + 360) % 360;
    const deltaMod = (desiredMod - startMod + 360) % 360;
    const targetAngle = start + (4 + cryptoRandomInt(3)) * 360 + deltaMod;
    const startTime = performance.now();
    const duration = 2000;

    setSpinning(true);

    const step = (now: number) => {
      const t = Math.min(1, (now - startTime) / duration);
      const eased = 1 - Math.pow(1 - t, 3.3);
      const current = start + (targetAngle - start) * eased;
      angleRef.current = current;
      setAngle(current);

      const norm = ((-current % 360) + 360) % 360;
      const seg = Math.round(norm / segDeg) % count;
      if (seg !== lastSegRef.current) {
        lastSegRef.current = seg;
        sfx.wheelTick();
        haptics.light();
      }

      if (t < 1) {
        rafRef.current = requestAnimationFrame(step);
      } else {
        setSpinning(false);
        haptics.medium();
        onSpinFinished?.(chosen);
      }
    };

    rafRef.current = requestAnimationFrame(step);
  };

  useEffect(() => {
    if (spinTrigger?.token) {
      animateTo(spinTrigger.targetLetter);
    }
    return () => {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [spinTrigger?.token]);

  const handleTap = () => {
    if (disabled || spinning) return;
    const chosen = pickLetter ? pickLetter() : letters[cryptoRandomInt(count)];
    if (onRequestSpin) {
      onRequestSpin(chosen);
    } else {
      animateTo(chosen);
    }
  };

  const cx = size / 2;
  const cy = size / 2;
  const r = size / 2 - 8;

  const describeSlice = (i: number) => {
    const startDeg = -90 + i * segDeg - segDeg / 2;
    const endDeg = startDeg + segDeg;
    const startRad = (startDeg * Math.PI) / 180;
    const endRad = (endDeg * Math.PI) / 180;
    const x1 = cx + r * Math.cos(startRad);
    const y1 = cy + r * Math.sin(startRad);
    const x2 = cx + r * Math.cos(endRad);
    const y2 = cy + r * Math.sin(endRad);
    return `M ${cx} ${cy} L ${x1} ${y1} A ${r} ${r} 0 0 1 ${x2} ${y2} Z`;
  };

  const hasSelected = Boolean(currentLetter) && !spinning;

  return (
    <div className="flex flex-col items-center select-none">
      <div
        className="w-0 h-0 -mb-2 z-10"
        style={{
          borderLeft: "13px solid transparent",
          borderRight: "13px solid transparent",
          borderTop: `20px solid ${accent}`,
          filter: "drop-shadow(0 3px 6px rgba(0,0,0,0.5))"
        }}
      />

      <div className="relative flex items-center justify-center" style={{ width: size, height: size }}>
        <svg
          width={size}
          height={size}
          viewBox={`0 0 ${size} ${size}`}
          className="cursor-pointer"
          onClick={handleTap}
          style={{
            transform: `rotate(${angle}deg)`,
            filter: "drop-shadow(0 12px 24px rgba(0,0,0,0.45))"
          }}
        >
          <circle cx={cx} cy={cy} r={r + 4} fill="none" stroke={`${accent}55`} strokeWidth="3" />
          {letters.map((letter, i) => {
            const textAngle = i * segDeg;
            return (
              <g key={letter}>
                <path
                  d={describeSlice(i)}
                  fill={PALETTE[i % PALETTE.length]}
                  stroke="#070914"
                  strokeWidth="1.5"
                />
                <text
                  x={cx}
                  y={cy - r * 0.77}
                  fill="#ffffff"
                  fontSize={Math.max(11, r * 0.135)}
                  fontWeight="800"
                  fontFamily="Fredoka, sans-serif"
                  textAnchor="middle"
                  dominantBaseline="central"
                  transform={`rotate(${textAngle} ${cx} ${cy})`}
                >
                  {letter}
                </text>
              </g>
            );
          })}
          <circle cx={cx} cy={cy} r={r} fill="none" stroke="rgba(255,255,255,0.25)" strokeWidth="2.5" />
        </svg>

        <button
          type="button"
          onClick={handleTap}
          disabled={disabled || spinning}
          className="absolute w-20 h-20 rounded-full flex items-center justify-center font-display font-bold shadow-xl border-3 transition-transform active:scale-95 cursor-pointer"
          style={{
            backgroundColor: hasSelected ? accent : "var(--bg-card)",
            borderColor: hasSelected ? "#ffffff" : accent,
            color: hasSelected ? "#070914" : accent,
            fontSize: hasSelected ? "2rem" : "0.95rem"
          }}
        >
          {spinning ? "..." : currentLetter ?? "DRAAI"}
        </button>
      </div>
    </div>
  );
};
