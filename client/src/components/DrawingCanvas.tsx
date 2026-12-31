import React, { useEffect, useRef, useState } from "react";
import { Eraser, Trash2, Undo2 } from "lucide-react";

export interface DrawPoint {
  x: number;
  y: number;
}

export interface DrawStroke {
  id?: string;
  playerId?: string;
  points: DrawPoint[];
  color: string;
  width: number;
  isEraser?: boolean;
}

const PALETTE = [
  "#0f172a",
  "#ef4444",
  "#f97316",
  "#eab308",
  "#22c55e",
  "#0ea5e9",
  "#8b5cf6",
  "#ec4899"
];

const WIDTHS = [
  { label: "Dun", value: 3 },
  { label: "Normaal", value: 6 },
  { label: "Dik", value: 11 }
];

interface DrawingCanvasProps {
  strokes: DrawStroke[];
  interactive?: boolean;
  singleStrokeMode?: boolean;
  fixedColor?: string | null;
  onStrokeComplete?: (stroke: DrawStroke) => void;
  onUndo?: () => void;
  onClear?: () => void;
  className?: string;
  tvMode?: boolean;
}

export const DrawingCanvas: React.FC<DrawingCanvasProps> = ({
  strokes,
  interactive = false,
  singleStrokeMode = false,
  fixedColor = null,
  onStrokeComplete,
  onUndo,
  onClear,
  className = "",
  tvMode = false
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [color, setColor] = useState(fixedColor || PALETTE[0]);
  const [width, setWidth] = useState(6);
  const [isEraser, setIsEraser] = useState(false);
  const activePointsRef = useRef<DrawPoint[] | null>(null);
  const [tick, setTick] = useState(0);

  useEffect(() => {
    if (fixedColor) {
      setColor(fixedColor);
      setIsEraser(false);
    }
  }, [fixedColor]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const w = canvas.width;
    const h = canvas.height;
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, w, h);

    const drawOne = (s: DrawStroke) => {
      if (!s.points || s.points.length === 0) return;
      ctx.save();
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      ctx.strokeStyle = s.isEraser ? "#ffffff" : s.color;
      ctx.lineWidth = s.width * (w / 400);
      ctx.beginPath();
      const first = s.points[0];
      ctx.moveTo(first.x * w, first.y * h);
      if (s.points.length === 1) {
        ctx.lineTo(first.x * w + 0.01, first.y * h + 0.01);
      } else {
        for (let i = 1; i < s.points.length; i++) {
          ctx.lineTo(s.points[i].x * w, s.points[i].y * h);
        }
      }
      ctx.stroke();
      ctx.restore();
    };

    for (const s of strokes) {
      drawOne(s);
    }

    if (activePointsRef.current && activePointsRef.current.length > 0) {
      drawOne({
        points: activePointsRef.current,
        color: fixedColor || color,
        width,
        isEraser: singleStrokeMode ? false : isEraser
      });
    }
  }, [strokes, tick, color, width, isEraser, fixedColor, singleStrokeMode]);

  const toNormPoint = (e: React.PointerEvent<HTMLCanvasElement>): DrawPoint => {
    const rect = e.currentTarget.getBoundingClientRect();
    const x = Math.max(0, Math.min(1, (e.clientX - rect.left) / Math.max(1, rect.width)));
    const y = Math.max(0, Math.min(1, (e.clientY - rect.top) / Math.max(1, rect.height)));
    return { x, y };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!interactive) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    activePointsRef.current = [toNormPoint(e)];
    setTick((t) => t + 1);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!interactive || !activePointsRef.current) return;
    const pt = toNormPoint(e);
    const pts = activePointsRef.current;
    const last = pts[pts.length - 1];
    if (!last || Math.hypot(pt.x - last.x, pt.y - last.y) >= 0.005) {
      if (pts.length < 280) {
        pts.push(pt);
        setTick((t) => t + 1);
      }
    }
  };

  const finishStroke = () => {
    if (!interactive || !activePointsRef.current) return;
    const pts = activePointsRef.current;
    activePointsRef.current = null;
    if (pts.length > 0) {
      onStrokeComplete?.({
        points: pts,
        color: fixedColor || color,
        width,
        isEraser: singleStrokeMode ? false : isEraser
      });
    }
    setTick((t) => t + 1);
  };

  return (
    <div className={className}>
      <div
        className={tvMode ? "tv-canvas-wrap" : "relative rounded-2xl overflow-hidden border-2 border-white/15 bg-white shadow-inner"}
        style={{ touchAction: "none", overscrollBehavior: "none" }}
      >
        <canvas
          ref={canvasRef}
          width={800}
          height={520}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={finishStroke}
          onPointerCancel={finishStroke}
          style={{
            display: "block",
            width: "100%",
            height: "auto",
            aspectRatio: "800 / 520",
            touchAction: "none",
            overscrollBehavior: "none",
            cursor: interactive ? "crosshair" : "default"
          }}
        />
      </div>

      {interactive && (
        <div className="mt-2.5 space-y-2">
          {!singleStrokeMode && (
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 flex-wrap">
                {PALETTE.map((c) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => {
                      setColor(c);
                      setIsEraser(false);
                    }}
                    className={`w-7 h-7 rounded-full border-2 transition-transform ${
                      !isEraser && color === c
                        ? "border-white scale-110 ring-2 ring-sky-400"
                        : "border-white/30"
                    }`}
                    style={{ backgroundColor: c }}
                    aria-label={`Kleur ${c}`}
                  />
                ))}
                <button
                  type="button"
                  onClick={() => setIsEraser((v) => !v)}
                  className={`px-2.5 py-1 rounded-xl text-xs font-semibold flex items-center gap-1 border ${
                    isEraser
                      ? "bg-sky-500 text-white border-sky-400"
                      : "bg-white/10 text-white/80 border-white/15"
                  }`}
                >
                  <Eraser className="w-3.5 h-3.5" /> Gum
                </button>
              </div>
            </div>
          )}

          <div className="flex items-center justify-between gap-2 flex-wrap">
            <div className="flex items-center gap-1.5">
              {WIDTHS.map((wOpt) => (
                <button
                  key={wOpt.value}
                  type="button"
                  onClick={() => setWidth(wOpt.value)}
                  className={`px-2.5 py-1 rounded-xl text-xs font-semibold border ${
                    width === wOpt.value
                      ? "bg-sky-500 text-white border-sky-400"
                      : "bg-white/10 text-white/80 border-white/15"
                  }`}
                >
                  {wOpt.label}
                </button>
              ))}
            </div>

            {!singleStrokeMode && (
              <div className="flex items-center gap-1.5">
                {onUndo && (
                  <button
                    type="button"
                    onClick={onUndo}
                    className="px-2.5 py-1 rounded-xl text-xs font-semibold bg-white/10 text-white/80 border border-white/15 flex items-center gap-1"
                  >
                    <Undo2 className="w-3.5 h-3.5" /> Undo
                  </button>
                )}
                {onClear && (
                  <button
                    type="button"
                    onClick={onClear}
                    className="px-2.5 py-1 rounded-xl text-xs font-semibold bg-rose-500/20 text-rose-300 border border-rose-500/30 flex items-center gap-1"
                  >
                    <Trash2 className="w-3.5 h-3.5" /> Wissen
                  </button>
                )}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
