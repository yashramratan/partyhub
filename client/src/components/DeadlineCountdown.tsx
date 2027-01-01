import React, { useEffect, useState } from "react";

interface DeadlineCountdownProps {
  deadlineAt?: number | null;
  serverNow?: number;
  tvMode?: boolean;
}

export const DeadlineCountdown: React.FC<DeadlineCountdownProps> = ({
  deadlineAt,
  serverNow,
  tvMode = false
}) => {
  const [now, setNow] = useState(() => serverNow ?? Date.now());

  useEffect(() => {
    if (!deadlineAt) return;
    const skew = (serverNow ?? Date.now()) - Date.now();
    setNow(Date.now() + skew);
    const id = setInterval(() => {
      setNow(Date.now() + skew);
    }, 250);
    return () => clearInterval(id);
  }, [deadlineAt, serverNow]);

  if (!deadlineAt || typeof deadlineAt !== "number") return null;

  const remainingSec = Math.max(0, Math.ceil((deadlineAt - now) / 1000));
  const urgent = remainingSec <= 10;

  if (tvMode) {
    return (
      <div
        style={{
          display: "inline-block",
          fontFamily: "var(--font-display)",
          fontSize: 28,
          fontWeight: 700,
          padding: "6px 20px",
          borderRadius: 999,
          backgroundColor: urgent ? "rgba(255,61,110,0.24)" : "rgba(0,212,255,0.16)",
          border: urgent ? "2px solid #ff3d6e" : "2px solid rgba(0,212,255,0.5)",
          color: urgent ? "#ff5a82" : "#00d4ff",
          marginTop: 8,
          marginBottom: 8
        }}
      >
        ⏱ {remainingSec}s
      </div>
    );
  }

  return (
    <span
      className="inline-flex items-center px-3 py-1 rounded-full font-display font-bold text-sm border"
      style={{
        backgroundColor: urgent ? "rgba(255,61,110,0.2)" : "rgba(0,212,255,0.15)",
        borderColor: urgent ? "#ff3d6e" : "rgba(0,212,255,0.45)",
        color: urgent ? "#ff5a82" : "#00d4ff"
      }}
    >
      ⏱ {remainingSec}s
    </span>
  );
};
