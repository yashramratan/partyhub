import React, { useEffect, useState } from "react";
import { BookOpen, Eye, Play, RotateCcw, Send, Trophy, Vote, WifiOff } from "lucide-react";
import type { Socket } from "socket.io-client";
import { DeadlineCountdown } from "../../components/DeadlineCountdown";
import { HostLiveControls } from "../../components/HostLiveControls";
import { OnlineLobbyPanel } from "../../components/OnlineLobbyPanel";
import { SegmentedControl } from "../../components/SegmentedControl";
import { TactileButton } from "../../components/TactileButton";
import { getEffectivePool, loadContentStore, type BlufQuizContentItem } from "../../lib/contentStore";
import type { RoomSnapshot } from "../../lib/socket";

interface BlufState {
  roundId: number;
  maxRounds: number | null;
  finished: boolean;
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
  inputSeconds?: number | null;
  deadlineAt?: number | null;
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
  contentVersion?: number;
  onOpenLists: () => void;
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
  contentVersion = 0,
  onOpenLists,
  setStickyBottom
}) => {
  const [maxRounds, setMaxRounds] = useState<number>(0); // 0 = ∞
  const [inputSeconds, setInputSeconds] = useState<number>(60); // 0 = ∞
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
          onClick={() => {
            const store = loadContentStore();
            const customPool = getEffectivePool<BlufQuizContentItem>("blufquiz", store);
            socket?.emit("select_game", {
              code: room.code,
              game: "blufquiz",
              options: { maxRounds, inputSeconds, customPool }
            });
          }}
        >
          <Play className="w-5 h-5" />
          {!ready ? "Min. 2 spelers nodig..." : "Start Bluf-Quiz →"}
        </TactileButton>
      );
    } else {
      setStickyBottom(null);
    }
    return () => setStickyBottom(null);
  }, [gState, room, serverOnline, maxRounds, inputSeconds, contentVersion, socket, setStickyBottom]);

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
      <div className="space-y-4">
        <OnlineLobbyPanel
          room={room}
          serverUrl={serverUrl}
          accent="#a855f7"
          onKickPlayer={onKickPlayer}
          hostName={hostName}
          onHostNameChange={onHostNameChange}
          onToggleHostPlaying={onToggleHostPlaying}
        />
        <div className="arcade-card p-4 space-y-3">
          <div>
            <p className="text-xs font-bold mb-2" style={{ color: "var(--text-muted)" }}>Aantal rondes</p>
            <SegmentedControl
              accent="#a855f7"
              value={maxRounds}
              onChange={setMaxRounds}
              options={[
                { value: 5, label: "5 rondes" },
                { value: 10, label: "10 rondes" },
                { value: 0, label: "∞" }
              ]}
            />
          </div>
          <div>
            <p className="text-xs font-bold mb-2" style={{ color: "var(--text-muted)" }}>Invoertijd</p>
            <SegmentedControl
              accent="#a855f7"
              value={inputSeconds}
              onChange={setInputSeconds}
              options={[
                { value: 45, label: "45s" },
                { value: 60, label: "60s" },
                { value: 90, label: "90s" },
                { value: 0, label: "∞" }
              ]}
            />
          </div>
          <button
            type="button"
            onClick={onOpenLists}
            className="inline-flex items-center gap-1.5 text-xs font-bold text-purple-400 cursor-pointer"
          >
            <BookOpen className="w-3.5 h-3.5" /> Lijsten & Vragen beheren
          </button>
        </div>
      </div>
    );
  }

  if (gState.finished) {
    const sorted = [...room.players].sort((a, b) => b.score - a.score);
    return (
      <div className="arcade-card p-6 text-center space-y-4">
        <Trophy className="w-16 h-16 mx-auto text-amber-400" />
        <h2 className="font-display text-3xl font-bold">Eindstand Bluf-Quiz</h2>
        <div className="space-y-2">
          {sorted.map((p, i) => (
            <div key={p.id} className="flex justify-between px-4 py-2.5 rounded-xl" style={{ backgroundColor: "var(--bg-input)" }}>
              <span className="font-bold">#{i + 1} {p.name}</span>
              <span className="font-display font-bold text-purple-400">{p.score} pt</span>
            </div>
          ))}
        </div>
        <TactileButton
          variant="purple"
          className="w-full py-4"
          onClick={() => socket?.emit("select_game", { code: room.code, game: "lobby" })}
        >
          <RotateCcw className="w-5 h-5" /> Terug naar lobby
        </TactileButton>
      </div>
    );
  }

  const hostSubmitted = Boolean(hostPlayerId && gState.submittedPlayerIds.includes(hostPlayerId));
  const hostVoted = Boolean(hostPlayerId && gState.votedPlayerIds.includes(hostPlayerId));

  const forceNext = () => {
    if (gState.phase === "submit_lies") socket?.emit("bluf_start_vote", { code: room.code });
    else if (gState.phase === "vote") socket?.emit("bluf_reveal", { code: room.code });
    else socket?.emit("bluf_next", { code: room.code });
  };

  return (
    <div className="space-y-4">
      <div className="arcade-card p-5 space-y-3 text-center">
        <span className="text-xs font-extrabold uppercase px-3 py-1 rounded-full bg-purple-500/20 text-purple-400">
          Ronde {gState.roundId}{gState.maxRounds ? ` / ${gState.maxRounds}` : ""} · {gState.category}
        </span>
        <h2 className="font-display text-xl font-bold">{gState.prompt}</h2>

        {gState.phase === "submit_lies" && (
          <div className="space-y-3 pt-2">
            {gState.deadlineAt && (
              <div className="flex items-center justify-center gap-2">
                <DeadlineCountdown deadlineAt={gState.deadlineAt} serverNow={room.serverNow} />
                <button
                  type="button"
                  onClick={() => socket?.emit("extend_timer", { code: room.code })}
                  className="px-3 py-1 rounded-full text-xs font-bold border border-amber-500/50 bg-amber-500/15 text-amber-300 cursor-pointer active:scale-95 transition-transform"
                >
                  +15s
                </button>
              </div>
            )}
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

      <HostLiveControls
        room={room}
        accent="#a855f7"
        onForceNext={forceNext}
        onStopGame={() => socket?.emit("end_game", { code: room.code })}
        onKickPlayer={onKickPlayer}
      />
    </div>
  );
};
