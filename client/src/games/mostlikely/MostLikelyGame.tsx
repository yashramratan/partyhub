import React, { useEffect } from "react";
import { BarChart3, Play, RotateCcw, WifiOff } from "lucide-react";
import type { Socket } from "socket.io-client";
import { OnlineLobbyPanel } from "../../components/OnlineLobbyPanel";
import { TactileButton } from "../../components/TactileButton";
import type { RoomSnapshot } from "../../lib/socket";

interface MostLikelyState {
  roundId: number;
  phase: "vote" | "reveal";
  category: string;
  prompt: string;
  votedPlayerIds: string[];
  results: Array<{ playerId: string; playerName: string; votes: number; percentage: number }>;
}

export const MostLikelyGame: React.FC<{
  socket: Socket | null;
  room: RoomSnapshot | null;
  serverUrl: string;
  serverOnline: boolean;
  onCreateOrEnsureRoom: () => void;
  onKickPlayer: (id: string) => void;
  hostPlayerId: string | null;
  hostName: string;
  onHostNameChange: (name: string) => void;
  onToggleHostPlaying: (playing: boolean, name?: string) => void;
  setStickyBottom: (node: React.ReactNode) => void;
}> = ({
  socket,
  room,
  serverUrl,
  serverOnline,
  onCreateOrEnsureRoom,
  onKickPlayer,
  hostPlayerId,
  hostName,
  onHostNameChange,
  onToggleHostPlaying,
  setStickyBottom
}) => {
  useEffect(() => {
    if (serverOnline && !room) onCreateOrEnsureRoom();
  }, [serverOnline, room, onCreateOrEnsureRoom]);

  const gState = room?.activeGame === "mostlikely" ? (room.gameState as MostLikelyState | null) : null;

  useEffect(() => {
    if (!gState && room) {
      const ready = room.players.length >= 2;
      setStickyBottom(
        <TactileButton
          customBg="#ec4899"
          customLip="#9d174d"
          customFg="#ffffff"
          className="w-full py-4 text-lg"
          disabled={!serverOnline || !ready}
          onClick={() => socket?.emit("select_game", { code: room.code, game: "mostlikely" })}
        >
          <Play className="w-5 h-5" />
          {!ready ? "Min. 2 spelers nodig..." : "Start Wie zou het eerst... →"}
        </TactileButton>
      );
    } else {
      setStickyBottom(null);
    }
    return () => setStickyBottom(null);
  }, [gState, room, serverOnline, socket, setStickyBottom]);

  if (!serverOnline) {
    return (
      <div className="arcade-card p-6 text-center space-y-2">
        <WifiOff className="w-10 h-10 mx-auto text-rose-400" />
        <p className="font-bold">Server niet bereikbaar</p>
      </div>
    );
  }
  if (!room) return <div className="arcade-card p-5 text-center text-sm">Kamer aanmaken...</div>;
  if (!gState) {
    return (
      <OnlineLobbyPanel
        room={room}
        serverUrl={serverUrl}
        accent="#ec4899"
        onKickPlayer={onKickPlayer}
        hostName={hostName}
        onHostNameChange={onHostNameChange}
        onToggleHostPlaying={onToggleHostPlaying}
      />
    );
  }

  const hostVoted = Boolean(hostPlayerId && gState.votedPlayerIds.includes(hostPlayerId));

  return (
    <div className="arcade-card p-5 space-y-4 text-center">
      <span className="text-xs font-extrabold uppercase px-3 py-1 rounded-full bg-pink-500/20 text-pink-400">
        Ronde {gState.roundId} · {gState.category}
      </span>
      <h2 className="font-display text-2xl font-bold">{gState.prompt}</h2>

      {gState.phase === "vote" ? (
        <div className="space-y-3">
          {hostPlayerId && (
            <div className="p-3.5 rounded-2xl border space-y-2" style={{ backgroundColor: "var(--bg-input)", borderColor: "var(--border-glass)" }}>
              <div className="text-xs font-bold uppercase text-pink-400">Jouw stem</div>
              {hostVoted ? (
                <p className="text-xs font-bold text-emerald-400">Jouw stem is ontvangen!</p>
              ) : (
                <div className="space-y-2">
                  {room.players.map((p) => (
                    <TactileButton
                      key={p.id}
                      variant="neutral"
                      className="w-full"
                      onClick={() =>
                        socket?.emit("ml_vote", {
                          code: room.code,
                          playerId: hostPlayerId,
                          targetId: p.id
                        })
                      }
                    >
                      {p.name}
                    </TactileButton>
                  ))}
                </div>
              )}
            </div>
          )}

          <p className="text-sm font-bold" style={{ color: "var(--text-muted)" }}>
            Gestemd: {gState.votedPlayerIds.length} / {room.players.length}
          </p>
          <TactileButton
            customBg="#ec4899"
            customLip="#9d174d"
            customFg="#ffffff"
            className="w-full py-4"
            onClick={() => socket?.emit("ml_reveal", { code: room.code })}
          >
            <BarChart3 className="w-5 h-5" /> Toon Uitslag!
          </TactileButton>
        </div>
      ) : (
        <div className="space-y-3 text-left">
          {gState.results.map((bar) => (
            <div key={bar.playerId} className="space-y-1">
              <div className="flex justify-between text-xs font-bold">
                <span>{bar.playerName}</span>
                <span className="text-pink-400">{bar.votes} stemmen ({bar.percentage}%)</span>
              </div>
              <div className="h-4 rounded-full overflow-hidden" style={{ backgroundColor: "var(--bg-input)" }}>
                <div
                  className="h-full rounded-full transition-all duration-700"
                  style={{ width: `${bar.percentage}%`, backgroundColor: "#ec4899" }}
                />
              </div>
            </div>
          ))}

          <TactileButton
            customBg="#ec4899"
            customLip="#9d174d"
            customFg="#ffffff"
            className="w-full py-4 mt-2"
            onClick={() => socket?.emit("ml_next", { code: room.code })}
          >
            <RotateCcw className="w-5 h-5" /> Volgende Stelling
          </TactileButton>
        </div>
      )}
    </div>
  );
};
