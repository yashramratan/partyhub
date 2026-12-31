import React from "react";

interface MemeCardProps {
  imageUrl: string;
  topText?: string;
  bottomText?: string;
  compact?: boolean;
  tvMode?: boolean;
}

const textStyle = (compact: boolean, tvMode: boolean): React.CSSProperties => ({
  fontFamily: "'Fredoka', Impact, 'Arial Black', sans-serif",
  fontWeight: 800,
  textTransform: "uppercase",
  color: "#ffffff",
  textAlign: "center",
  lineHeight: 1.1,
  letterSpacing: "0.02em",
  fontSize: tvMode ? "28px" : compact ? "15px" : "22px",
  textShadow:
    "-2px -2px 0 #000, 2px -2px 0 #000, -2px 2px 0 #000, 2px 2px 0 #000, 0 3px 6px rgba(0,0,0,0.85)",
  wordBreak: "break-word"
});

export const MemeCard: React.FC<MemeCardProps> = ({
  imageUrl,
  topText,
  bottomText,
  compact = false,
  tvMode = false
}) => {
  return (
    <div
      style={{
        position: "relative",
        borderRadius: tvMode ? "18px" : "14px",
        overflow: "hidden",
        backgroundColor: "#0b0f1f",
        border: "1px solid rgba(255,255,255,0.14)"
      }}
    >
      <img
        src={imageUrl}
        alt="Meme template"
        style={{
          display: "block",
          width: "100%",
          maxHeight: tvMode ? "420px" : compact ? "190px" : "320px",
          objectFit: "contain",
          backgroundColor: "#0b0f1f"
        }}
      />
      {topText && (
        <div
          style={{
            position: "absolute",
            top: "10px",
            left: "10px",
            right: "10px",
            pointerEvents: "none",
            ...textStyle(compact, tvMode)
          }}
        >
          {topText}
        </div>
      )}
      {bottomText && (
        <div
          style={{
            position: "absolute",
            bottom: "10px",
            left: "10px",
            right: "10px",
            pointerEvents: "none",
            ...textStyle(compact, tvMode)
          }}
        >
          {bottomText}
        </div>
      )}
    </div>
  );
};
