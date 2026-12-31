import React from "react";
import { ArrowLeft, Moon, Settings, Sun, Volume2, VolumeX, Wifi, WifiOff } from "lucide-react";
import { sfx } from "../lib/audio";
import { haptics } from "../lib/haptics";

interface ArcadeShellProps {
  title: string;
  subtitle?: string;
  accent?: string;
  onBack?: () => void;
  onOpenSettings?: () => void;
  wide?: boolean;
  soundEnabled: boolean;
  onToggleSound: () => void;
  theme: "dark" | "light";
  onToggleTheme: () => void;
  serverOnline?: boolean | null;
  rightSlot?: React.ReactNode;
  stickyBottom?: React.ReactNode;
  children: React.ReactNode;
}

export const ArcadeShell: React.FC<ArcadeShellProps> = ({
  title,
  subtitle,
  accent,
  onBack,
  onOpenSettings,
  wide = false,
  soundEnabled,
  onToggleSound,
  theme,
  onToggleTheme,
  serverOnline,
  rightSlot,
  stickyBottom,
  children
}) => {
  return (
    <div className="min-h-dvh flex flex-col">
      <header
        className="safe-top sticky top-0 z-30 px-4 pb-3 backdrop-blur-md border-b"
        style={{
          backgroundColor: "var(--bg-glass)",
          borderColor: "var(--border-glass)"
        }}
      >
        <div className={`${wide ? "max-w-4xl" : "max-w-2xl"} mx-auto flex items-center justify-between gap-2`}>
          <div className="flex items-center gap-3 min-w-0">
            {onBack && (
              <button
                type="button"
                aria-label="Terug"
                onClick={() => {
                  sfx.tap();
                  haptics.light();
                  onBack();
                }}
                className="w-10 h-10 rounded-xl flex items-center justify-center border shrink-0 cursor-pointer active:scale-95 transition-transform"
                style={{
                  backgroundColor: "var(--bg-card)",
                  borderColor: "var(--border-glass)"
                }}
              >
                <ArrowLeft className="w-5 h-5" />
              </button>
            )}
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h1
                  className="text-xl font-bold truncate"
                  style={accent ? { color: accent } : undefined}
                >
                  {title}
                </h1>
                {typeof serverOnline === "boolean" && (
                  <span
                    className="inline-flex items-center gap-1 text-[11px] font-bold px-2 py-0.5 rounded-full shrink-0"
                    style={{
                      backgroundColor: serverOnline
                        ? "rgba(0, 230, 118, 0.14)"
                        : "rgba(255, 61, 110, 0.16)",
                      color: serverOnline ? "#00e676" : "#ff5a82"
                    }}
                  >
                    {serverOnline ? (
                      <>
                        <Wifi className="w-3 h-3" /> Online
                      </>
                    ) : (
                      <>
                        <WifiOff className="w-3 h-3" /> Offline
                      </>
                    )}
                  </span>
                )}
              </div>
              {subtitle && (
                <p className="text-xs truncate" style={{ color: "var(--text-muted)" }}>
                  {subtitle}
                </p>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {rightSlot}
            <button
              type="button"
              aria-label={soundEnabled ? "Geluid dempen" : "Geluid aanzetten"}
              onClick={() => {
                haptics.light();
                onToggleSound();
              }}
              className="w-10 h-10 rounded-xl flex items-center justify-center border cursor-pointer active:scale-95 transition-transform"
              style={{
                backgroundColor: "var(--bg-card)",
                borderColor: "var(--border-glass)",
                color: soundEnabled ? "var(--text-primary)" : "var(--text-muted)"
              }}
            >
              {soundEnabled ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
            </button>
            <button
              type="button"
              aria-label="Thema wisselen"
              onClick={() => {
                sfx.tap();
                haptics.light();
                onToggleTheme();
              }}
              className="w-10 h-10 rounded-xl flex items-center justify-center border cursor-pointer active:scale-95 transition-transform"
              style={{
                backgroundColor: "var(--bg-card)",
                borderColor: "var(--border-glass)"
              }}
            >
              {theme === "dark" ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
            {onOpenSettings && (
              <button
                type="button"
                aria-label="Instellingen"
                onClick={() => {
                  sfx.tap();
                  haptics.light();
                  onOpenSettings();
                }}
                className="w-10 h-10 rounded-xl flex items-center justify-center border cursor-pointer active:scale-95 transition-transform"
                style={{
                  backgroundColor: "var(--bg-card)",
                  borderColor: "var(--border-glass)"
                }}
              >
                <Settings className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>
      </header>

      <main
        className={`flex-1 w-full ${wide ? "max-w-4xl" : "max-w-2xl"} mx-auto px-4 pt-4 ${
          stickyBottom ? "pb-32" : "pb-10 safe-bottom"
        }`}
      >
        {children}
      </main>

      {stickyBottom && (
        <div className="sticky-cta-bar">
          <div className="max-w-2xl mx-auto">{stickyBottom}</div>
        </div>
      )}
    </div>
  );
};
