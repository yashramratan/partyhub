import React from "react";

interface HangmanSvgProps {
  wrongCount: number;
  maxMistakes: number;
  size?: number;
}

/**
 * Step-by-step SVG gallows supporting 6, 8, or 10 max mistakes.
 */
export const HangmanSvg: React.FC<HangmanSvgProps> = ({
  wrongCount,
  maxMistakes,
  size = 180
}) => {
  // Normalize wrongCount onto a 10-part gallows & figure progression
  const totalParts = 10;
  const shownParts =
    maxMistakes <= 6
      ? wrongCount === 0
        ? 0
        : Math.min(totalParts, Math.round((wrongCount / 6) * 6) + 4)
      : maxMistakes <= 8
        ? wrongCount === 0
          ? 0
          : Math.min(totalParts, Math.round((wrongCount / 8) * 8) + 2)
        : Math.min(totalParts, wrongCount);

  const strokeColor = wrongCount >= maxMistakes ? "#ef4444" : "#14b8a6";

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 200 200"
      style={{ display: "block", margin: "0 auto" }}
      aria-label={`Galgje: ${wrongCount} van ${maxMistakes} fouten`}
    >
      {/* Base (part 1) */}
      {shownParts >= 1 && (
        <line x1="20" y1="180" x2="120" y2="180" stroke="#94a3b8" strokeWidth="6" strokeLinecap="round" />
      )}
      {/* Pole (part 2) */}
      {shownParts >= 2 && (
        <line x1="50" y1="180" x2="50" y2="24" stroke="#94a3b8" strokeWidth="6" strokeLinecap="round" />
      )}
      {/* Top beam + brace (part 3) */}
      {shownParts >= 3 && (
        <>
          <line x1="50" y1="24" x2="140" y2="24" stroke="#94a3b8" strokeWidth="6" strokeLinecap="round" />
          <line x1="50" y1="54" x2="80" y2="24" stroke="#94a3b8" strokeWidth="5" strokeLinecap="round" />
        </>
      )}
      {/* Rope (part 4) */}
      {shownParts >= 4 && (
        <line x1="140" y1="24" x2="140" y2="48" stroke="#cbd5e1" strokeWidth="4" strokeLinecap="round" />
      )}
      {/* Head (part 5) */}
      {shownParts >= 5 && (
        <circle cx="140" cy="64" r="16" stroke={strokeColor} strokeWidth="5" fill="none" />
      )}
      {/* Body (part 6) */}
      {shownParts >= 6 && (
        <line x1="140" y1="80" x2="140" y2="126" stroke={strokeColor} strokeWidth="5" strokeLinecap="round" />
      )}
      {/* Left arm (part 7) */}
      {shownParts >= 7 && (
        <line x1="140" y1="92" x2="118" y2="114" stroke={strokeColor} strokeWidth="5" strokeLinecap="round" />
      )}
      {/* Right arm (part 8) */}
      {shownParts >= 8 && (
        <line x1="140" y1="92" x2="162" y2="114" stroke={strokeColor} strokeWidth="5" strokeLinecap="round" />
      )}
      {/* Left leg (part 9) */}
      {shownParts >= 9 && (
        <line x1="140" y1="126" x2="120" y2="156" stroke={strokeColor} strokeWidth="5" strokeLinecap="round" />
      )}
      {/* Right leg (part 10) */}
      {shownParts >= 10 && (
        <line x1="140" y1="126" x2="160" y2="156" stroke={strokeColor} strokeWidth="5" strokeLinecap="round" />
      )}
    </svg>
  );
};
