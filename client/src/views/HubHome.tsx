import React, { useState } from "react";
import {
  BookOpen,
  ChevronRight,
  Compass,
  Flame,
  Gauge,
  HelpCircle,
  MessageSquareQuote,
  PencilRuler,
  Search,
  Smartphone,
  SmilePlus,
  Sparkles,
  Timer,
  Type,
  Users,
  WifiOff,
  Zap
} from "lucide-react";
import { GAMES_META, type GameId, type GameMeta } from "../lib/gamesMeta";
import { sfx } from "../lib/audio";
import { haptics } from "../lib/haptics";

interface HubHomeProps {
  serverOnline: boolean;
  onSelectGame: (id: GameId) => void;
  onOpenLists: () => void;
  onJoinRoom: () => void;
}

type FilterTab = "all" | "offline" | "online";

function gameIcon(id: GameId) {
  switch (id) {
    case "woordrush":
      return <Timer className="w-6 h-6" />;
    case "pimpampet":
      return <Sparkles className="w-6 h-6" />;
    case "headsup":
      return <Smartphone className="w-6 h-6" />;
    case "infiltrant":
      return <Search className="w-6 h-6" />;
    case "blufquiz":
      return <MessageSquareQuote className="w-6 h-6" />;
    case "mostlikely":
      return <Flame className="w-6 h-6" />;
    case "pubquiz":
      return <Zap className="w-6 h-6" />;
    case "wavelength":
      return <Compass className="w-6 h-6" />;
    case "tekenraad":
      return <PencilRuler className="w-6 h-6" />;
    case "schattingen":
      return <Gauge className="w-6 h-6" />;
    case "mememaker":
      return <SmilePlus className="w-6 h-6" />;
    case "galgje":
      return <Type className="w-6 h-6" />;
    default:
      return <HelpCircle className="w-6 h-6" />;
  }
}

export const HubHome: React.FC<HubHomeProps> = ({
  serverOnline,
  onSelectGame,
  onOpenLists,
  onJoinRoom
}) => {
  const [filter, setFilter] = useState<FilterTab>("all");

  const filteredGames = GAMES_META.filter((g) => {
    if (filter === "offline") return g.isOfflineCapable;
    if (filter === "online") return g.isOnlineCapable;
    return true;
  });

  const renderCard = (game: GameMeta) => {
    const offlineBlocked = !game.isOfflineCapable && !serverOnline;
    return (
      <button
        key={game.id}
        type="button"
        onClick={() => {
          sfx.tap();
          haptics.light();
          onSelectGame(game.id);
        }}
        className="w-full text-left arcade-card p-3.5 flex items-center gap-3.5 transition-transform active:scale-[0.985] cursor-pointer"
        style={{
          borderColor: `${game.accent}44`
        }}
      >
        <div
          className="w-12 h-12 rounded-2xl flex items-center justify-center shrink-0"
          style={{
            backgroundColor: `${game.accent}22`,
            color: game.accent,
            border: `1.5px solid ${game.accent}55`
          }}
        >
          {gameIcon(game.id)}
        </div>

        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-1.5 flex-wrap">
            <h3 className="font-display font-bold text-base leading-tight">
              {game.title}
            </h3>
            {offlineBlocked && (
              <span className="inline-flex items-center gap-1 text-[10px] font-bold uppercase px-2 py-0.5 rounded-full bg-rose-500/20 text-rose-400 border border-rose-500/30">
                <WifiOff className="w-2.5 h-2.5" /> Offline
              </span>
            )}
          </div>

          <p className="text-xs mt-0.5 line-clamp-2" style={{ color: "var(--text-muted)" }}>
            {game.subtitle}
          </p>

          <div className="flex items-center gap-1.5 flex-wrap mt-2">
            <span
              className="inline-block text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full"
              style={{
                backgroundColor: `${game.accent}1f`,
                color: game.accent
              }}
            >
              {game.modeTag}
            </span>
            <span
              className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full border"
              style={{
                backgroundColor: "var(--bg-glass)",
                borderColor: "var(--border-glass)",
                color: "var(--text-muted)"
              }}
            >
              <Users className="w-2.5 h-2.5" /> {game.playersLabel}
            </span>
          </div>
        </div>

        <ChevronRight className="w-5 h-5 shrink-0" style={{ color: "var(--text-muted)" }} />
      </button>
    );
  };

  return (
    <div className="space-y-4">
      {/* Compact action bar: Lijsten & Join kamer */}
      <div className="grid grid-cols-2 gap-2.5">
        <button
          type="button"
          onClick={() => {
            sfx.tap();
            haptics.light();
            onOpenLists();
          }}
          className="arcade-card px-3.5 py-3 flex items-center justify-center gap-2 font-display font-bold text-sm cursor-pointer active:scale-[0.98] transition-transform"
          style={{
            borderColor: "rgba(16, 185, 129, 0.35)"
          }}
        >
          <BookOpen className="w-4 h-4 text-emerald-400 shrink-0" />
          <span>Lijsten & Vragen</span>
        </button>

        <button
          type="button"
          onClick={() => {
            sfx.tap();
            haptics.light();
            onJoinRoom();
          }}
          className="arcade-card px-3.5 py-3 flex items-center justify-center gap-2 font-display font-bold text-sm cursor-pointer active:scale-[0.98] transition-transform"
          style={{
            borderColor: "rgba(59, 130, 246, 0.4)",
            backgroundColor: "rgba(59, 130, 246, 0.12)"
          }}
        >
          <Users className="w-4 h-4 text-sky-400 shrink-0" />
          <span>Join kamer</span>
        </button>
      </div>

      {/* Filter pills */}
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div className="flex items-center gap-1.5">
          {(
            [
              { id: "all", label: `Alle (${GAMES_META.length})` },
              {
                id: "offline",
                label: `Offline (${GAMES_META.filter((g) => g.isOfflineCapable).length})`
              },
              {
                id: "online",
                label: `Online (${GAMES_META.filter((g) => g.isOnlineCapable).length})`
              }
            ] as const
          ).map((tab) => {
            const active = filter === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  sfx.tap();
                  haptics.light();
                  setFilter(tab.id);
                }}
                className="px-3.5 py-1.5 rounded-full text-xs font-bold border cursor-pointer transition-colors"
                style={
                  active
                    ? {
                        backgroundColor: "rgba(59, 130, 246, 0.2)",
                        borderColor: "#3b82f6",
                        color: "#60a5fa"
                      }
                    : {
                        backgroundColor: "var(--bg-glass)",
                        borderColor: "var(--border-glass)",
                        color: "var(--text-muted)"
                      }
                }
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        {!serverOnline && (
          <span className="text-[11px] font-semibold text-amber-400 inline-flex items-center gap-1">
            <WifiOff className="w-3 h-3" /> Alleen offline actief
          </span>
        )}
      </div>

      {/* 2-column responsive game grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        {filteredGames.map(renderCard)}
      </div>
    </div>
  );
};
