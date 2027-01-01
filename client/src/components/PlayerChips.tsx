import React from "react";
import { Plus, X } from "lucide-react";
import { sfx } from "../lib/audio";
import { haptics } from "../lib/haptics";

interface PlayerChipsProps {
  players: string[];
  onChange: (players: string[]) => void;
  minPlayers?: number;
  maxPlayers?: number;
  accent?: string;
}

export const PlayerChips: React.FC<PlayerChipsProps> = ({
  players,
  onChange,
  minPlayers = 2,
  maxPlayers = 20,
  accent = "#00d4ff"
}) => {
  const updateName = (idx: number, val: string) => {
    const next = [...players];
    next[idx] = val.slice(0, 18);
    onChange(next);
  };

  const removePlayer = (idx: number) => {
    if (players.length <= minPlayers) return;
    sfx.tap();
    haptics.light();
    onChange(players.filter((_, i) => i !== idx));
  };

  const addPlayer = () => {
    if (players.length >= maxPlayers) return;
    sfx.tap();
    haptics.light();
    onChange([...players, `Speler ${players.length + 1}`]);
  };

  return (
    <div className="flex flex-wrap gap-2 max-h-64 overflow-y-auto pr-1">
      {players.map((name, idx) => (
        <div
          key={idx}
          className="inline-flex items-center gap-1.5 pl-3 pr-1.5 py-1.5 rounded-full border"
          style={{
            backgroundColor: "var(--bg-surface-raised)",
            borderColor: "var(--border-glass)"
          }}
        >
          <input
            type="text"
            value={name}
            onChange={(e) => updateName(idx, e.target.value)}
            aria-label={`Speler ${idx + 1}`}
            className="bg-transparent outline-none text-sm font-bold w-24"
            style={{ color: "var(--text-primary)" }}
          />
          {players.length > minPlayers && (
            <button
              type="button"
              onClick={() => removePlayer(idx)}
              aria-label="Speler verwijderen"
              className="w-6 h-6 rounded-full flex items-center justify-center hover:opacity-80 cursor-pointer"
              style={{ backgroundColor: "rgba(255,61,110,0.18)", color: "#ff5a82" }}
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      ))}

      {players.length < maxPlayers && (
        <button
          type="button"
          onClick={addPlayer}
          className="inline-flex items-center gap-1 px-3.5 py-1.5 rounded-full text-sm font-bold border border-dashed cursor-pointer active:scale-95 transition-transform"
          style={{
            borderColor: accent,
            color: accent
          }}
        >
          <Plus className="w-4 h-4" /> Speler
        </button>
      )}
    </div>
  );
};
