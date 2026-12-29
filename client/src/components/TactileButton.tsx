import React from "react";
import { sfx } from "../lib/audio";
import { haptics } from "../lib/haptics";

export type ButtonVariant = "cyan" | "coral" | "gold" | "emerald" | "purple" | "neutral";

const VARIANT_STYLES: Record<ButtonVariant, { bg: string; lip: string; fg: string }> = {
  cyan: { bg: "#00d4ff", lip: "#0082a3", fg: "#041926" },
  coral: { bg: "#ff3d6e", lip: "#a8153d", fg: "#ffffff" },
  gold: { bg: "#ffaa00", lip: "#ad6700", fg: "#1f1100" },
  emerald: { bg: "#00e676", lip: "#008f48", fg: "#022112" },
  purple: { bg: "#a855f7", lip: "#6b21a8", fg: "#ffffff" },
  neutral: { bg: "var(--bg-surface-raised)", lip: "rgba(0,0,0,0.45)", fg: "var(--text-primary)" }
};

interface TactileButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  customBg?: string;
  customLip?: string;
  customFg?: string;
  silent?: boolean;
}

export const TactileButton: React.FC<TactileButtonProps> = ({
  variant = "cyan",
  customBg,
  customLip,
  customFg,
  silent = false,
  className = "",
  onClick,
  children,
  style,
  ...rest
}) => {
  const palette = VARIANT_STYLES[variant];
  return (
    <button
      type="button"
      onClick={(e) => {
        if (!silent) {
          sfx.tap();
          haptics.light();
        }
        onClick?.(e);
      }}
      className={`btn-arcade px-4 py-3.5 text-base inline-flex items-center justify-center gap-2 ${className}`}
      style={{
        backgroundColor: customBg ?? palette.bg,
        borderBottomColor: customLip ?? palette.lip,
        color: customFg ?? palette.fg,
        ...style
      }}
      {...rest}
    >
      {children}
    </button>
  );
};
