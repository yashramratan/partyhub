import React from "react";
import {
  BookOpen,
  ChevronRight,
  Disc,
  EyeOff,
  Flame,
  HelpCircle,
  MessageSquareWarning,
  Settings,
  SlidersHorizontal,
  Smartphone,
  Users,
  WifiOff,
  Zap
} from "lucide-react";
import { GAMES_META, type GameId } from "../lib/gamesMeta";
import { sfx } from "../lib/audio";
import { haptics } from "../lib/haptics";

function gameIcon(id: GameId) {
  switch (id) {
    case "woordrush":
      return Flame;
    case "pimpampet":
      return Disc;
    case "headsup":
      return Smartphone;
    case "infiltrant":
      return EyeOff;
    case "blufquiz":
      return MessageSquareWarning;
    case "mostlikely":
      return Users;
    case "pubquiz":
      return Zap;
    case "wavelength":
      return SlidersHorizontal;
  }
}

export const HubHome: React.FC<{
  serverOnline: boolean;
  onSelectGame: (id: GameId) => void;
  onOpenSettings: () => void;
  onOpenLists: () => void;
}> = ({ serverOnline, onSelectGame, onOpenSettings, onOpenLists }) => {
  return (
    <div className="space-y-6">
      {/* Hero Banner */}
      <div className="arcade-card p-4 flex items-center justify-between gap-3">
        <div>
          <p className="text-xs font-extrabold uppercase tracking-wider text-cyan-400">
            Welkom bij PartyHub
          </p>
          <p className="text-sm mt-0.5" style={{ color: "var(--text-secondary)" }}>
            8 Nederlandse partygames — speel direct op één telefoon of verbind samen via TV.
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => {
              sfx.tap();
              haptics.light();
              onOpenLists();
            }}
            aria-label="Lijsten en Vragen"
            title="Lijsten & Vragen"
            className="h-11 px-3 rounded-2xl border flex items-center gap-1.5 text-xs font-bold cursor-pointer active:scale-95 transition-transform"
            style={{
              backgroundColor: "var(--bg-surface-raised)",
              borderColor: "var(--border-glass)"
            }}
          >
            <BookOpen className="w-4 h-4 text-cyan-400" />
            <span className="hidden sm:inline">Lijsten</span>
          </button>
          <button
            type="button"
            onClick={() => {
              sfx.tap();
              haptics.light();
              onOpenSettings();
            }}
            aria-label="Instellingen"
            className="w-11 h-11 rounded-2xl border flex items-center justify-center cursor-pointer active:scale-95 transition-transform"
            style={{
              backgroundColor: "var(--bg-surface-raised)",
              borderColor: "var(--border-glass)"
            }}
          >
            <Settings className="w-5 h-5" />
          </button>
        </div>
      </div>

      {/* Offline & Hybrid */}
      <section className="space-y-2.5">
        <h2 className="text-xs font-extrabold uppercase tracking-wider px-1" style={{ color: "var(--text-muted)" }}>
          Offline & Hybride
        </h2>
        <div className="space-y-2.5">
          {GAMES_META.filter((g) => !g.isOnline || g.isHybrid).map((game) => {
            const Icon = gameIcon(game.id);
            return (
              <button
                key={game.id}
                type="button"
                onClick={() => {
                  sfx.tap();
                  haptics.light();
                  onSelectGame(game.id);
                }}
                className="w-full arcade-card p-4 flex items-center gap-3.5 text-left transition-transform active:scale-[0.98] cursor-pointer"
              >
                <div
                  className="w-13 h-13 rounded-2xl flex items-center justify-center shrink-0"
                  style={{ backgroundColor: `${game.accent}22`, color: game.accent }}
                >
                  <Icon className="w-7 h-7" />
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="font-display font-bold text-lg">{game.title}</span>
                  </div>
                  <p className="text-xs line-clamp-2 mt-0.5" style={{ color: "var(--text-muted)" }}>
                    {game.subtitle}
                  </p>
                  <span
                    className="inline-block mt-2 text-[11px] font-bold px-2.5 py-0.5 rounded-full"
                    style={{ backgroundColor: `${game.accent}1f`, color: game.accent }}
                  >
                    {game.badge}
                  </span>
                </div>
                <ChevronRight className="w-5 h-5 shrink-0" style={{ color: "var(--text-muted)" }} />
              </button>
            );
          })}
        </div>
      </section>

      {/* Online Multiplayer */}
      <section className="space-y-2.5">
        <div className="flex items-center justify-between px-1">
          <h2 className="text-xs font-extrabold uppercase tracking-wider" style={{ color: "var(--text-muted)" }}>
            Online Multiplayer + TV
          </h2>
          {!serverOnline && (
            <span className="inline-flex items-center gap-1 text-[11px] font-bold text-rose-400">
              <WifiOff className="w-3 h-3" /> Server Offline
            </span>
          )}
        </div>
        <div className="space-y-2.5">
          {GAMES_META.filter((g) => g.isOnline && !g.isHybrid).map((game) => {
            const Icon = gameIcon(game.id);
            return (
              <button
                key={game.id}
                type="button"
                onClick={() => {
                  sfx.tap();
                  haptics.light();
                  onSelectGame(game.id);
                }}
                className="w-full arcade-card p-4 flex items-center gap-3.5 text-left transition-transform active:scale-[0.98] cursor-pointer"
                style={!serverOnline ? { opacity: 0.72 } : undefined}
              >
                <div
                  className="w-13 h-13 rounded-2xl flex items-center justify-center shrink-0"
                  style={{ backgroundColor: `${game.accent}22`, color: game.accent }}
                >
                  <Icon className="w-7 h-7" />
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="font-display font-bold text-lg">{game.title}</span>
                    {!serverOnline && (
                      <span className="text-[10px] font-extrabold uppercase px-2 py-0.5 rounded-full bg-rose-500/20 text-rose-400">
                        Offline
                      </span>
                    )}
                  </div>
                  <p className="text-xs line-clamp-2 mt-0.5" style={{ color: "var(--text-muted)" }}>
                    {game.subtitle}
                  </p>
                  <span
                    className="inline-block mt-2 text-[11px] font-bold px-2.5 py-0.5 rounded-full"
                    style={{ backgroundColor: `${game.accent}1f`, color: game.accent }}
                  >
                    {game.badge}
                  </span>
                </div>
                <ChevronRight className="w-5 h-5 shrink-0" style={{ color: "var(--text-muted)" }} />
              </button>
            );
          })}
        </div>
      </section>

      <div className="arcade-card p-3.5 flex items-center gap-3 text-xs" style={{ color: "var(--text-muted)" }}>
        <HelpCircle className="w-4 h-4 shrink-0 text-cyan-400" />
        <span>
          Spelers doen mee via <strong>/play</strong> op elke smartphonebrowser; cast of open <strong>/tv</strong> op je Smart TV.
        </span>
      </div>
    </div>
  );
};
