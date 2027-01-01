import React, { useEffect, useMemo, useRef, useState } from "react";
import { BarChart3, BookOpen, Flame, Heart, Play, RotateCcw, Trophy, WifiOff } from "lucide-react";
import type { Socket } from "socket.io-client";
import { HostLiveControls } from "../../components/HostLiveControls";
import { OnlineLobbyPanel } from "../../components/OnlineLobbyPanel";
import { PlayerChips } from "../../components/PlayerChips";
import { SegmentedControl } from "../../components/SegmentedControl";
import { TactileButton } from "../../components/TactileButton";
import { sfx } from "../../lib/audio";
import {
  getEffectivePool,
  loadContentStore,
  type MostLikelyContentItem
} from "../../lib/contentStore";
import { haptics } from "../../lib/haptics";
import { cryptoRandomInt } from "../../lib/shuffleBag";
import type { RoomSnapshot } from "../../lib/socket";

interface MostLikelyState {
  roundId: number;
  maxRounds: number | null;
  finished: boolean;
  phase: "vote" | "reveal";
  category: string;
  prompt: string;
  votedPlayerIds: string[];
  results: Array<{ playerId: string; playerName: string; votes: number; percentage: number }>;
}

interface BombPlayer {
  name: string;
  lives: number;
  hits: number;
  eliminated: boolean;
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
  const [playMode, setPlayMode] = useState<"online" | "bomb">(
    serverOnline ? "online" : "bomb"
  );
  const [maxRounds, setMaxRounds] = useState<number>(0); // 0 = ∞

  // Offline Tijdbom state
  const [bombPlayerNames, setBombPlayerNames] = useState<string[]>([
    "Sanne",
    "Bram",
    "Lisa",
    "Daan"
  ]);
  const [startingLives, setStartingLives] = useState<number>(3); // 0 = ∞ (tel ontploffingen)
  const [bombPhase, setBombPhase] = useState<"setup" | "play" | "end">("setup");
  const [bombPlayers, setBombPlayers] = useState<BombPlayer[]>([]);
  const [currentPrompt, setCurrentPrompt] = useState<MostLikelyContentItem | null>(null);
  const [bombExploded, setBombExploded] = useState(false);
  const bombDurationRef = useRef(30000);
  const bombElapsedRef = useRef(0);
  const usedIdsRef = useRef<Set<string>>(new Set());

  const [store, setStore] = useState(() => loadContentStore());
  useEffect(() => {
    setStore(loadContentStore());
  }, [contentVersion]);

  const pool = useMemo(
    () => getEffectivePool<MostLikelyContentItem>("mostlikely", store),
    [store]
  );

  const drawPrompt = (): MostLikelyContentItem => {
    let available = pool.filter((p) => !usedIdsRef.current.has(p.id));
    if (available.length === 0) {
      usedIdsRef.current.clear();
      available = pool;
    }
    const item = available[cryptoRandomInt(available.length)];
    usedIdsRef.current.add(item.id);
    return item;
  };

  useEffect(() => {
    if (playMode === "online" && serverOnline && !room) onCreateOrEnsureRoom();
  }, [playMode, serverOnline, room, onCreateOrEnsureRoom]);

  const gState =
    playMode === "online" && room?.activeGame === "mostlikely"
      ? (room.gameState as MostLikelyState | null)
      : null;

  // Offline Tijdbom ticking loop
  useEffect(() => {
    if (playMode !== "bomb" || bombPhase !== "play" || bombExploded) return;
    let lastTick = 0;
    const id = setInterval(() => {
      bombElapsedRef.current += 100;
      const urgency = Math.min(1, bombElapsedRef.current / bombDurationRef.current);
      const tickGap = 820 - urgency * 650;
      if (bombElapsedRef.current - lastTick >= tickGap) {
        lastTick = bombElapsedRef.current;
        sfx.bombTick(urgency);
        if (urgency > 0.65) haptics.light();
      }
      if (bombElapsedRef.current >= bombDurationRef.current) {
        clearInterval(id);
        sfx.explosion();
        haptics.error();
        setBombExploded(true);
      }
    }, 100);
    return () => clearInterval(id);
  }, [playMode, bombPhase, bombExploded]);

  const startBombGame = () => {
    usedIdsRef.current.clear();
    setBombPlayers(
      bombPlayerNames.map((n) => ({
        name: n.trim() || "Speler",
        lives: startingLives,
        hits: 0,
        eliminated: false
      }))
    );
    bombDurationRef.current = 20000 + Math.floor(Math.random() * 40000);
    bombElapsedRef.current = 0;
    setBombExploded(false);
    setCurrentPrompt(drawPrompt());
    setBombPhase("play");
  };

  useEffect(() => {
    if (playMode === "bomb") {
      if (bombPhase === "setup") {
        setStickyBottom(
          <TactileButton
            customBg="#ec4899"
            customLip="#9d174d"
            customFg="#ffffff"
            className="w-full py-4 text-lg"
            disabled={bombPlayerNames.length < 2}
            onClick={startBombGame}
          >
            <Play className="w-5 h-5" /> Start Offline Tijdbom →
          </TactileButton>
        );
      } else {
        setStickyBottom(null);
      }
      return () => setStickyBottom(null);
    }

    if (!gState && room) {
      const ready = room.players.length >= 2;
      setStickyBottom(
        <TactileButton
          customBg="#ec4899"
          customLip="#9d174d"
          customFg="#ffffff"
          className="w-full py-4 text-lg"
          disabled={!serverOnline || !ready}
          onClick={() =>
            socket?.emit("select_game", {
              code: room.code,
              game: "mostlikely",
              options: { maxRounds, customPool: pool }
            })
          }
        >
          <Play className="w-5 h-5" />
          {!ready ? "Min. 2 spelers nodig..." : "Start Wie zou het eerst... →"}
        </TactileButton>
      );
    } else {
      setStickyBottom(null);
    }
    return () => setStickyBottom(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playMode, bombPhase, bombPlayerNames, startingLives, gState, room, serverOnline, maxRounds, pool, socket]);

  // --- OFFLINE TIJDBOM ---
  if (playMode === "bomb") {
    if (bombPhase === "setup") {
      return (
        <div className="space-y-4">
          <SegmentedControl
            accent="#ec4899"
            value={playMode}
            onChange={setPlayMode}
            options={[
              { value: "online", label: "Online (Stemmen + TV)" },
              { value: "bomb", label: "Offline (Tijdbom)" }
            ]}
          />
          <div className="arcade-card p-4 space-y-3">
            <p className="text-xs font-bold" style={{ color: "var(--text-muted)" }}>Spelers</p>
            <PlayerChips players={bombPlayerNames} onChange={setBombPlayerNames} accent="#ec4899" />
          </div>
          <div className="arcade-card p-4 space-y-3">
            <div>
              <p className="text-xs font-bold mb-2" style={{ color: "var(--text-muted)" }}>Aantal levens</p>
              <SegmentedControl
                accent="#ec4899"
                value={startingLives}
                onChange={setStartingLives}
                options={[
                  { value: 2, label: "2 ❤️" },
                  { value: 3, label: "3 ❤️" },
                  { value: 5, label: "5 ❤️" },
                  { value: 0, label: "∞" }
                ]}
              />
            </div>
            <button
              type="button"
              onClick={onOpenLists}
              className="inline-flex items-center gap-1.5 text-xs font-bold text-pink-400 cursor-pointer"
            >
              <BookOpen className="w-3.5 h-3.5" /> Lijsten & Stellingen beheren ({pool.length} actief)
            </button>
          </div>
        </div>
      );
    }

    if (bombPhase === "end") {
      const sorted =
        startingLives > 0
          ? [...bombPlayers].sort((a, b) => b.lives - a.lives)
          : [...bombPlayers].sort((a, b) => a.hits - b.hits);
      return (
        <div className="arcade-card p-6 text-center space-y-4">
          <Trophy className="w-16 h-16 mx-auto text-amber-400" />
          <h2 className="font-display text-3xl font-bold">Winnaar: {sorted[0]?.name}!</h2>
          <div className="space-y-2">
            {sorted.map((p, i) => (
              <div key={i} className="flex justify-between px-4 py-2.5 rounded-xl" style={{ backgroundColor: "var(--bg-input)" }}>
                <span className="font-bold">#{i + 1} {p.name}</span>
                <span className="font-display font-bold text-pink-400">
                  {startingLives > 0 ? `${p.lives} ❤️` : `${p.hits} 💥`}
                </span>
              </div>
            ))}
          </div>
          <TactileButton
            customBg="#ec4899"
            customLip="#9d174d"
            customFg="#ffffff"
            className="w-full py-4"
            onClick={() => setBombPhase("setup")}
          >
            <RotateCcw className="w-5 h-5" /> Opnieuw spelen
          </TactileButton>
        </div>
      );
    }

    const alivePlayers = bombPlayers.filter((p) => !p.eliminated);

    return (
      <div className={`space-y-4 ${bombExploded ? "rounded-3xl p-2 bg-rose-500/25" : ""}`}>
        <div className="arcade-card p-5 text-center space-y-2">
          <span className="text-xs font-extrabold uppercase px-3 py-1 rounded-full bg-pink-500/20 text-pink-400">
            {currentPrompt?.category ?? "Stelling"}
          </span>
          <h2 className="font-display text-2xl font-bold">{currentPrompt?.prompt}</h2>
        </div>

        <div
          className="mx-auto w-36 h-36 rounded-full flex flex-col items-center justify-center border-4 shadow-xl"
          style={{
            backgroundColor: bombExploded ? "#ff3d6e" : "#ec4899",
            borderColor: "#ffffff",
            color: "#ffffff"
          }}
        >
          <Flame className="w-9 h-9" />
          <span className="font-display text-2xl font-bold mt-1">
            {bombExploded ? "BOEM!" : "TIK..."}
          </span>
        </div>

        {bombExploded ? (
          <div className="arcade-card p-4 space-y-3 text-center">
            <p className="font-display text-lg font-bold text-rose-400">
              💥 Wie had de telefoon vast?
            </p>
            <div className="grid grid-cols-2 gap-2">
              {alivePlayers.map((p) => (
                <TactileButton
                  key={p.name}
                  variant="coral"
                  onClick={() => {
                    const updated = bombPlayers.map((bp) => {
                      if (bp.name !== p.name) return bp;
                      const nl = startingLives > 0 ? Math.max(0, bp.lives - 1) : 0;
                      return {
                        ...bp,
                        lives: nl,
                        hits: bp.hits + 1,
                        eliminated: startingLives > 0 && nl === 0
                      };
                    });
                    setBombPlayers(updated);
                    if (startingLives > 0 && updated.filter((u) => !u.eliminated).length <= 1) {
                      sfx.victory();
                      setBombPhase("end");
                    } else {
                      bombDurationRef.current = 20000 + Math.floor(Math.random() * 40000);
                      bombElapsedRef.current = 0;
                      setBombExploded(false);
                      setCurrentPrompt(drawPrompt());
                    }
                  }}
                >
                  {p.name} {startingLives > 0 ? `(${p.lives} ❤️)` : `(${p.hits} 💥)`}
                </TactileButton>
              ))}
            </div>
          </div>
        ) : (
          <div className="space-y-2.5">
            <p className="text-xs text-center font-bold" style={{ color: "var(--text-muted)" }}>
              Lees hardop voor, geef de telefoon aan degene die het best past en tik op Doorgeven!
            </p>
            <TactileButton
              customBg="#ec4899"
              customLip="#9d174d"
              customFg="#ffffff"
              className="w-full py-5 text-xl"
              onClick={() => {
                sfx.tap();
                haptics.medium();
                setCurrentPrompt(drawPrompt());
              }}
            >
              DOORGEVEN (Nieuwe stelling) →
            </TactileButton>
            <div className="flex flex-wrap justify-center gap-2 pt-1">
              {alivePlayers.map((p) => (
                <span key={p.name} className="px-2.5 py-1 rounded-full text-xs font-bold inline-flex items-center gap-1" style={{ backgroundColor: "var(--bg-surface)" }}>
                  {p.name}
                  {startingLives > 0 ? (
                    <span className="inline-flex items-center text-rose-400">
                      {p.lives} <Heart className="w-3 h-3 ml-0.5 fill-rose-500" />
                    </span>
                  ) : (
                    <span className="text-pink-400">{p.hits} 💥</span>
                  )}
                </span>
              ))}
            </div>
            <button
              type="button"
              onClick={() => setBombPhase("end")}
              className="w-full py-2 text-xs font-bold text-rose-400 cursor-pointer"
            >
              Stop spel & bekijk eindstand
            </button>
          </div>
        )}
      </div>
    );
  }

  // --- ONLINE ---
  if (!serverOnline) {
    return (
      <div className="space-y-4">
        <SegmentedControl
          accent="#ec4899"
          value={playMode}
          onChange={setPlayMode}
          options={[
            { value: "online", label: "Online (Stemmen + TV)" },
            { value: "bomb", label: "Offline (Tijdbom)" }
          ]}
        />
        <div className="arcade-card p-6 text-center space-y-2">
          <WifiOff className="w-10 h-10 mx-auto text-rose-400" />
          <p className="font-bold">Server niet bereikbaar</p>
          <p className="text-xs" style={{ color: "var(--text-muted)" }}>
            Kies &quot;Offline (Tijdbom)&quot; om direct op één toestel te spelen!
          </p>
        </div>
      </div>
    );
  }
  if (!room) return <div className="arcade-card p-5 text-center text-sm">Kamer aanmaken...</div>;

  if (!gState) {
    return (
      <div className="space-y-4">
        <SegmentedControl
          accent="#ec4899"
          value={playMode}
          onChange={setPlayMode}
          options={[
            { value: "online", label: "Online (Stemmen + TV)" },
            { value: "bomb", label: "Offline (Tijdbom)" }
          ]}
        />
        <OnlineLobbyPanel
          room={room}
          serverUrl={serverUrl}
          accent="#ec4899"
          onKickPlayer={onKickPlayer}
          hostName={hostName}
          onHostNameChange={onHostNameChange}
          onToggleHostPlaying={onToggleHostPlaying}
        />
        <div className="arcade-card p-4 space-y-3">
          <div>
            <p className="text-xs font-bold mb-2" style={{ color: "var(--text-muted)" }}>Aantal rondes</p>
            <SegmentedControl
              accent="#ec4899"
              value={maxRounds}
              onChange={setMaxRounds}
              options={[
                { value: 5, label: "5 rondes" },
                { value: 10, label: "10 rondes" },
                { value: 0, label: "∞" }
              ]}
            />
          </div>
          <button
            type="button"
            onClick={onOpenLists}
            className="inline-flex items-center gap-1.5 text-xs font-bold text-pink-400 cursor-pointer"
          >
            <BookOpen className="w-3.5 h-3.5" /> Lijsten & Stellingen beheren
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
        <h2 className="font-display text-3xl font-bold">Eindstand Wie zou het eerst...</h2>
        <div className="space-y-2">
          {sorted.map((p, i) => (
            <div key={p.id} className="flex justify-between px-4 py-2.5 rounded-xl" style={{ backgroundColor: "var(--bg-input)" }}>
              <span className="font-bold">#{i + 1} {p.name}</span>
              <span className="font-display font-bold text-pink-400">{p.score} pt</span>
            </div>
          ))}
        </div>
        <TactileButton
          customBg="#ec4899"
          customLip="#9d174d"
          customFg="#ffffff"
          className="w-full py-4"
          onClick={() => socket?.emit("select_game", { code: room.code, game: "lobby" })}
        >
          <RotateCcw className="w-5 h-5" /> Terug naar lobby
        </TactileButton>
      </div>
    );
  }

  const hostVoted = Boolean(hostPlayerId && gState.votedPlayerIds.includes(hostPlayerId));
  const forceNext = () => {
    if (gState.phase === "vote") socket?.emit("ml_reveal", { code: room.code });
    else socket?.emit("ml_next", { code: room.code });
  };

  return (
    <div className="space-y-4">
      <div className="arcade-card p-5 space-y-4 text-center">
        <span className="text-xs font-extrabold uppercase px-3 py-1 rounded-full bg-pink-500/20 text-pink-400">
          Ronde {gState.roundId}{gState.maxRounds ? ` / ${gState.maxRounds}` : ""} · {gState.category}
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

      <HostLiveControls
        room={room}
        accent="#ec4899"
        onForceNext={forceNext}
        onStopGame={() => socket?.emit("end_game", { code: room.code })}
        onKickPlayer={onKickPlayer}
      />
    </div>
  );
};
