import React, { useEffect, useMemo, useState } from "react";
import { BookOpen, Eye, Play, RotateCcw, Trophy, WifiOff, Zap } from "lucide-react";
import type { Socket } from "socket.io-client";
import { HostLiveControls } from "../../components/HostLiveControls";
import { OnlineLobbyPanel } from "../../components/OnlineLobbyPanel";
import { SegmentedControl } from "../../components/SegmentedControl";
import { TactileButton } from "../../components/TactileButton";
import { sfx } from "../../lib/audio";
import { getEffectivePool, loadContentStore, type PubQuizContentItem } from "../../lib/contentStore";
import { haptics } from "../../lib/haptics";
import type { RoomSnapshot } from "../../lib/socket";

interface PubQuizState {
  roundId: number;
  maxRounds: number | null;
  finished: boolean;
  mode: "buzzer" | "mc";
  phase: "question" | "reveal";
  categoryFilter: string;
  question: {
    id: string;
    category: string;
    question: string;
    options?: string[];
  };
  buzzersOpen: boolean;
  activeBuzzerPlayerId: string | null;
  activeBuzzerName: string | null;
  lockedOutPlayerIds: string[];
  answeredPlayerIds: string[];
  revealedAnswer: string | null;
}

export const PubQuizGame: React.FC<{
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
  const [store, setStore] = useState(() => loadContentStore());
  const [quizMode, setQuizMode] = useState<"buzzer" | "mc">("buzzer");
  const [categoryFilter, setCategoryFilter] = useState("Alle");
  const [maxRounds, setMaxRounds] = useState<number>(0); // 0 = ∞

  useEffect(() => {
    setStore(loadContentStore());
  }, [contentVersion]);

  const customPool = useMemo(
    () => getEffectivePool<PubQuizContentItem>("pubquiz", store),
    [store]
  );

  const categories = useMemo(
    () => ["Alle", ...Array.from(new Set(customPool.map((q) => q.category)))],
    [customPool]
  );

  useEffect(() => {
    if (serverOnline && !room) onCreateOrEnsureRoom();
  }, [serverOnline, room, onCreateOrEnsureRoom]);

  const gState = room?.activeGame === "pubquiz" ? (room.gameState as PubQuizState | null) : null;

  useEffect(() => {
    if (!gState && room) {
      const ready = room.players.length >= 1;
      setStickyBottom(
        <TactileButton
          customBg="#3b82f6"
          customLip="#1d4ed8"
          customFg="#ffffff"
          className="w-full py-4 text-lg"
          disabled={!serverOnline || !ready}
          onClick={() =>
            socket?.emit("select_game", {
              code: room.code,
              game: "pubquiz",
              options: { mode: quizMode, categoryFilter, maxRounds, customPool }
            })
          }
        >
          <Play className="w-5 h-5" />
          {!ready ? "Min. 1 speler nodig..." : "Start Pubquiz →"}
        </TactileButton>
      );
    } else {
      setStickyBottom(null);
    }
    return () => setStickyBottom(null);
  }, [gState, room, serverOnline, quizMode, categoryFilter, maxRounds, customPool, socket, setStickyBottom]);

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
          accent="#3b82f6"
          onKickPlayer={onKickPlayer}
          hostName={hostName}
          onHostNameChange={onHostNameChange}
          onToggleHostPlaying={onToggleHostPlaying}
        />
        <div className="arcade-card p-4 space-y-4">
          <div>
            <p className="text-xs font-bold mb-2" style={{ color: "var(--text-muted)" }}>Vraagvorm</p>
            <SegmentedControl
              accent="#3b82f6"
              value={quizMode}
              onChange={setQuizMode}
              options={[
                { value: "buzzer", label: "Open Buzzer" },
                { value: "mc", label: "Meerkeuze (4 opties)" }
              ]}
            />
          </div>
          <div>
            <p className="text-xs font-bold mb-2" style={{ color: "var(--text-muted)" }}>Aantal vragen / rondes</p>
            <SegmentedControl
              accent="#3b82f6"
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
            <div className="flex items-center justify-between mb-2">
              <p className="text-xs font-bold" style={{ color: "var(--text-muted)" }}>Categorie</p>
              <button
                type="button"
                onClick={onOpenLists}
                className="inline-flex items-center gap-1 text-xs font-bold text-blue-400 cursor-pointer"
              >
                <BookOpen className="w-3.5 h-3.5" /> Lijsten & Vragen
              </button>
            </div>
            <div className="flex flex-wrap gap-2">
              {categories.map((cat) => {
                const active = cat === categoryFilter;
                return (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setCategoryFilter(cat)}
                    className="px-3 py-1.5 rounded-full text-xs font-bold border cursor-pointer"
                    style={
                      active
                        ? { backgroundColor: "#3b82f625", borderColor: "#3b82f6", color: "#60a5fa" }
                        : { backgroundColor: "transparent", borderColor: "var(--border-glass)", color: "var(--text-muted)" }
                    }
                  >
                    {cat}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (gState.finished) {
    const sorted = [...room.players].sort((a, b) => b.score - a.score);
    return (
      <div className="arcade-card p-6 text-center space-y-4">
        <Trophy className="w-16 h-16 mx-auto text-amber-400" />
        <h2 className="font-display text-3xl font-bold">Eindstand Pubquiz</h2>
        <div className="space-y-2">
          {sorted.map((p, i) => (
            <div key={p.id} className="flex justify-between px-4 py-2.5 rounded-xl" style={{ backgroundColor: "var(--bg-input)" }}>
              <span className="font-bold">#{i + 1} {p.name}</span>
              <span className="font-display font-bold text-blue-400">{p.score} pt</span>
            </div>
          ))}
        </div>
        <TactileButton
          customBg="#3b82f6"
          customLip="#1d4ed8"
          customFg="#ffffff"
          className="w-full py-4"
          onClick={() => socket?.emit("select_game", { code: room.code, game: "lobby" })}
        >
          <RotateCcw className="w-5 h-5" /> Terug naar lobby
        </TactileButton>
      </div>
    );
  }

  const hostLockedOut = Boolean(
    hostPlayerId && gState.lockedOutPlayerIds?.includes(hostPlayerId)
  );
  const hostBuzzed = Boolean(
    hostPlayerId && gState.activeBuzzerPlayerId === hostPlayerId
  );
  const hostAnswered = Boolean(
    hostPlayerId && gState.answeredPlayerIds.includes(hostPlayerId)
  );

  const forceNext = () => {
    if (gState.phase === "question") {
      socket?.emit("pq_reveal", { code: room.code });
    } else {
      socket?.emit("pq_next", { code: room.code, mode: quizMode, categoryFilter });
    }
  };

  return (
    <div className="space-y-4">
      <div className="arcade-card p-5 space-y-4 text-center">
        <span className="text-xs font-extrabold uppercase px-3 py-1 rounded-full bg-blue-500/20 text-blue-400">
          Vraag {gState.roundId}{gState.maxRounds ? ` / ${gState.maxRounds}` : ""} · {gState.question.category}
        </span>
        <h2 className="font-display text-xl font-bold">{gState.question.question}</h2>

        {gState.phase === "question" ? (
          gState.mode === "buzzer" ? (
            gState.activeBuzzerName ? (
              <div className="space-y-3 p-4 rounded-2xl border border-emerald-500/50 bg-emerald-500/10">
                <div className="flex items-center justify-center gap-2 font-display text-xl font-bold text-emerald-400">
                  <Zap className="w-5 h-5" />{" "}
                  {hostBuzzed ? "JIJ hebt gebuzzed!" : `${gState.activeBuzzerName} heeft gebuzzed!`}
                </div>
                <div className="grid grid-cols-2 gap-2.5">
                  <TactileButton variant="emerald" onClick={() => socket?.emit("pq_judge", { code: room.code, correct: true })}>
                    Goed (+2)
                  </TactileButton>
                  <TactileButton variant="coral" onClick={() => socket?.emit("pq_judge", { code: room.code, correct: false })}>
                    Fout (Heropen)
                  </TactileButton>
                </div>
              </div>
            ) : (
              <div className="space-y-3">
                {hostPlayerId && (
                  <TactileButton
                    variant="coral"
                    className="w-full py-5 text-xl"
                    disabled={!gState.buzzersOpen || hostLockedOut}
                    onClick={() => {
                      if (!gState.buzzersOpen || hostLockedOut) return;
                      sfx.buzzer();
                      haptics.medium();
                      socket?.emit("pq_buzz", {
                        code: room.code,
                        playerId: hostPlayerId,
                        roundId: gState.roundId
                      });
                    }}
                  >
                    <Zap className="w-6 h-6" />
                    {hostLockedOut ? "Fout — wacht op volgende vraag" : "BUZZ! (Ik weet 'm!)"}
                  </TactileButton>
                )}
                <p className="text-sm font-bold text-blue-400">Buzzers staan OPEN — wacht op snelste speler!</p>
                <TactileButton variant="neutral" className="w-full" onClick={() => socket?.emit("pq_reveal", { code: room.code })}>
                  <Eye className="w-4 h-4" /> Toon Antwoord
                </TactileButton>
              </div>
            )
          ) : (
            <div className="space-y-3">
              {hostPlayerId && (
                <div className="p-3.5 rounded-2xl border space-y-2" style={{ backgroundColor: "var(--bg-input)", borderColor: "var(--border-glass)" }}>
                  <div className="text-xs font-bold uppercase text-blue-400">Jouw antwoord</div>
                  {hostAnswered ? (
                    <p className="text-xs font-bold text-emerald-400">Jouw antwoord is verstuurd!</p>
                  ) : (
                    <div className="space-y-2">
                      {(gState.question.options ?? []).map((opt) => (
                        <TactileButton
                          key={opt}
                          variant="neutral"
                          className="w-full"
                          onClick={() =>
                            socket?.emit("pq_mc_answer", {
                              code: room.code,
                              playerId: hostPlayerId,
                              option: opt
                            })
                          }
                        >
                          {opt}
                        </TactileButton>
                      ))}
                    </div>
                  )}
                </div>
              )}
              <p className="text-sm font-bold" style={{ color: "var(--text-muted)" }}>
                Antwoorden binnen: {gState.answeredPlayerIds.length} / {room.players.length}
              </p>
              <TactileButton
                customBg="#3b82f6"
                customLip="#1d4ed8"
                customFg="#ffffff"
                className="w-full py-4"
                onClick={() => socket?.emit("pq_reveal", { code: room.code })}
              >
                <Eye className="w-5 h-5" /> Toon Antwoord & Scoor
              </TactileButton>
            </div>
          )
        ) : (
          <div className="space-y-3">
            <div className="p-4 rounded-2xl border border-emerald-500/40 bg-emerald-500/10">
              <div className="text-xs font-bold text-emerald-400">JUISTE ANTWOORD</div>
              <div className="font-display text-2xl font-bold mt-1">{gState.revealedAnswer}</div>
            </div>
            <TactileButton
              customBg="#3b82f6"
              customLip="#1d4ed8"
              customFg="#ffffff"
              className="w-full py-4"
              onClick={() => socket?.emit("pq_next", { code: room.code, mode: quizMode, categoryFilter })}
            >
              <RotateCcw className="w-5 h-5" /> Volgende Vraag
            </TactileButton>
          </div>
        )}
      </div>

      <HostLiveControls
        room={room}
        accent="#3b82f6"
        onForceNext={forceNext}
        onStopGame={() => socket?.emit("end_game", { code: room.code })}
        onKickPlayer={onKickPlayer}
      />
    </div>
  );
};
