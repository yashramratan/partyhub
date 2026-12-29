import React, { useEffect, useState } from "react";
import { Eye, Play, RotateCcw, Send, Vote, WifiOff } from "lucide-react";
import type { Socket } from "socket.io-client";
import { OnlineLobbyPanel } from "../../components/OnlineLobbyPanel";
import { TactileButton } from "../../components/TactileButton";
import type { RoomSnapshot } from "../../lib/socket";

interface BlufState {
  roundId: number;
  phase: "submit_lies" | "vote" | "reveal";
  category: string;
  prompt: string;
  submittedPlayerIds: string[];
  votedPlayerIds: string[];
  options: Array<{
    id: string;
    text: string;
    isReal?: boolean;
    authorId?: string;
    authorName?: string;
    voterNames?: string[];
  }>;
  realAnswer: string | null;
}

export const BlufQuizGame: React.FC<{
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
  const [lieInput, setLieInput] = useState("");
  const [lieFeedback, setLieFeedback] = useState("");

  useEffect(() => {
    if (serverOnline && !room) onCreateOrEnsureRoom();
  }, [serverOnline, room, onCreateOrEnsureRoom]);

  const gState = room?.activeGame === "blufquiz" ? (room.gameState as BlufState | null) : null;

  useEffect(() => {
    setLieInput("");
    setLieFeedback("");
  }, [gState?.roundId]);

  useEffect(() => {
    if (!gState && room) {
      const ready = room.players.length >= 2;
      setStickyBottom(
        <TactileButton
          variant="purple"
          className="w-full py-4 text-lg"
          disabled={!serverOnline || !ready}
          onClick={() => socket?.emit("select_game", { code: room.code, game: "blufquiz" })}
        >
          <Play className="w-5 h-5" />
          {!ready ? "Min. 2 spelers nodig..." : "Start Bluf-Quiz →"}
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
        accent="#a855f7"
        onKickPlayer={onKickPlayer}
        hostName={hostName}
        onHostNameChange={onHostNameChange}
        onToggleHostPlaying={onToggleHostPlaying}
      />
    );
  }

  const hostSubmitted = Boolean(hostPlayerId && gState.submittedPlayerIds.includes(hostPlayerId));
  const hostVoted = Boolean(hostPlayerId && gState.votedPlayerIds.includes(hostPlayerId));

  return (
    <div className="space-y-4">
      <div className="arcade-card p-5 space-y-3 text-center">
        <span className="text-xs font-extrabold uppercase px-3 py-1 rounded-full bg-purple-500/20 text-purple-400">
          Ronde {gState.roundId} · {gState.category}
        </span>
        <h2 className="font-display text-xl font-bold">{gState.prompt}</h2>

        {gState.phase === "submit_lies" && (
          <div className="space-y-3 pt-2">
            {hostPlayerId && (
              <div className="p-3.5 rounded-2xl border space-y-2.5" style={{ backgroundColor: "var(--bg-input)", borderColor: "var(--border-glass)" }}>
                <div className="text-xs font-bold uppercase text-purple-400">Jouw bluf</div>
                {hostSubmitted ? (
                  <p className="text-xs font-bold text-emerald-400">Jouw bluf is verstuurd!</p>
                ) : (
                  <div className="space-y-2">
                    <input
                      type="text"
                      maxLength={60}
                      value={lieInput}
                      onChange={(e) => setLieInput(e.target.value)}
                      placeholder="Verzin een geloofwaardig nep-antwoord..."
                      className="w-full px-3.5 py-2.5 rounded-xl border text-sm font-bold outline-none"
                      style={{ backgroundColor: "var(--bg-surface)", borderColor: "var(--border-glass)" }}
                    />
                    {lieFeedback && <p className="text-xs text-rose-400 font-bold">{lieFeedback}</p>}
                    <TactileButton
                      variant="purple"
                      className="w-full"
                      onClick={() => {
                        socket?.emit(
                          "bluf_submit_lie",
                          { code: room.code, playerId: hostPlayerId, text: lieInput },
                          (res: { ok: boolean; reason?: string }) => {
                            if (res?.ok) {
                              setLieInput("");
                              setLieFeedback("");
                            } else {
                              setLieFeedback(res?.reason ?? "Probeer opnieuw.");
                            }
                          }
                        );
                      }}
                    >
                      <Send className="w-4 h-4" /> Verstuur Bluf
                    </TactileButton>
                  </div>
                )}
              </div>
            )}

            <p className="text-sm font-bold" style={{ color: "var(--text-muted)" }}>
              Nep-antwoorden binnen: {gState.submittedPlayerIds.length} / {room.players.length}
            </p>
            <TactileButton
              variant="purple"
              className="w-full py-4"
              onClick={() => socket?.emit("bluf_start_vote", { code: room.code })}
            >
              <Vote className="w-5 h-5" /> Open Stemming
            </TactileButton>
          </div>
        )}

        {gState.phase === "vote" && (
          <div className="space-y-3 pt-2">
            {hostPlayerId && (
              <div className="p-3.5 rounded-2xl border space-y-2" style={{ backgroundColor: "var(--bg-input)", borderColor: "var(--border-glass)" }}>
                <div className="text-xs font-bold uppercase text-purple-400">Jouw stem</div>
                {hostVoted ? (
                  <p className="text-xs font-bold text-emerald-400">Jouw stem is opgeslagen!</p>
                ) : (
                  <div className="space-y-2">
                    {gState.options
                      .filter((o) => o.authorId !== hostPlayerId)
                      .map((o) => (
                        <TactileButton
                          key={o.id}
                          variant="neutral"
                          className="w-full"
                          onClick={() =>
                            socket?.emit("bluf_vote", {
                              code: room.code,
                              playerId: hostPlayerId,
                              optionId: o.id
                            })
                          }
                        >
                          {o.text}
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
              variant="gold"
              className="w-full py-4"
              onClick={() => socket?.emit("bluf_reveal", { code: room.code })}
            >
              <Eye className="w-5 h-5" /> Toon Uitslag!
            </TactileButton>
          </div>
        )}

        {gState.phase === "reveal" && (
          <div className="space-y-2.5 text-left pt-2">
            {gState.options.map((opt) => (
              <div
                key={opt.id}
                className="p-3 rounded-xl border"
                style={{
                  backgroundColor: opt.isReal ? "rgba(0,230,118,0.16)" : "var(--bg-input)",
                  borderColor: opt.isReal ? "#00e676" : "var(--border-glass)"
                }}
              >
                <div className="flex justify-between items-center gap-2">
                  <span className="font-bold">{opt.text}</span>
                  <span className="text-xs font-extrabold" style={{ color: opt.isReal ? "#00e676" : "#a855f7" }}>
                    {opt.isReal ? "ECHT (+2)" : `Bluf: ${opt.authorName}`}
                  </span>
                </div>
                {opt.voterNames && opt.voterNames.length > 0 && (
                  <div className="text-xs mt-1" style={{ color: "var(--text-muted)" }}>
                    Gekozen door: {opt.voterNames.join(", ")}
                  </div>
                )}
              </div>
            ))}

            <TactileButton
              variant="purple"
              className="w-full py-4 mt-2"
              onClick={() => socket?.emit("bluf_next", { code: room.code })}
            >
              <RotateCcw className="w-5 h-5" /> Volgende Vraag
            </TactileButton>
          </div>
        )}
      </div>
    </div>
  );
};
