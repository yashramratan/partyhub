import React from "react";
import { ChevronDown, Crown, FastForward, Square, Trophy, UserX } from "lucide-react";
import type { RoomSnapshot } from "../lib/socket";

interface HostLiveControlsProps {
  room: RoomSnapshot;
  accent?: string;
  forceLabel?: string;
  onForceNext?: () => void;
  onStopGame: () => void;
  onKickPlayer: (playerId: string) => void;
}

export const HostLiveControls: React.FC<HostLiveControlsProps> = ({
  room,
  accent = "#00d4ff",
  forceLabel = "Forceer volgende stap",
  onForceNext,
  onStopGame,
  onKickPlayer
}) => {
  const sorted = [...room.players].sort((a, b) => b.score - a.score);

  return (
    <div className="arcade-card p-3.5 space-y-3">
      <div className={`grid gap-2 ${onForceNext ? "grid-cols-2" : "grid-cols-1"}`}>
        {onForceNext && (
          <button
            type="button"
            onClick={onForceNext}
            className="px-3 py-2.5 rounded-xl text-xs font-bold border inline-flex items-center justify-center gap-1.5 cursor-pointer active:scale-95 transition-transform"
            style={{
              backgroundColor: "var(--bg-surface-raised)",
              borderColor: "var(--border-glass)"
            }}
          >
            <FastForward className="w-3.5 h-3.5" style={{ color: accent }} />
            {forceLabel}
          </button>
        )}
        <button
          type="button"
          onClick={onStopGame}
          className="px-3 py-2.5 rounded-xl text-xs font-bold border border-rose-500/40 bg-rose-500/15 text-rose-400 inline-flex items-center justify-center gap-1.5 cursor-pointer active:scale-95 transition-transform"
        >
          <Square className="w-3.5 h-3.5" />
          Stop spel
        </button>
      </div>

      <details className="group">
        <summary className="list-none cursor-pointer flex items-center justify-between text-xs font-bold py-1 select-none" style={{ color: "var(--text-muted)" }}>
          <span className="inline-flex items-center gap-1.5">
            <Trophy className="w-3.5 h-3.5 text-amber-400" />
            Scorebord & Spelers ({room.players.length})
          </span>
          <ChevronDown className="w-4 h-4 transition-transform group-open:rotate-180" />
        </summary>
        <div className="space-y-1.5 pt-2 max-h-48 overflow-y-auto">
          {sorted.map((p, idx) => {
            const isHost = p.id === room.hostPlayerId;
            return (
              <div
                key={p.id}
                className="flex items-center justify-between px-3 py-2 rounded-xl text-xs font-bold"
                style={{ backgroundColor: "var(--bg-input)" }}
              >
                <div className="flex items-center gap-1.5 min-w-0">
                  <span style={{ color: "var(--text-muted)" }}>#{idx + 1}</span>
                  {isHost && <Crown className="w-3.5 h-3.5 text-amber-400 shrink-0" />}
                  <span className="truncate">{p.name}</span>
                  {!p.connected && <span className="text-[10px] text-rose-400">(offline)</span>}
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <span style={{ color: accent }}>{p.score} pt</span>
                  {!isHost && (
                    <button
                      type="button"
                      onClick={() => onKickPlayer(p.id)}
                      aria-label={`Kick ${p.name}`}
                      className="p-1 rounded-lg text-rose-400 hover:bg-rose-500/20 cursor-pointer"
                    >
                      <UserX className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </details>
    </div>
  );
};
