import React, { useEffect, useMemo, useRef, useState } from "react";
import { BookOpen, Eye, EyeOff, Play, RotateCcw, Trophy, Vote, WifiOff } from "lucide-react";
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
  type InfiltrantContentItem
} from "../../lib/contentStore";
import { haptics } from "../../lib/haptics";
import { ShuffleBag } from "../../lib/shuffleBag";
import type { HostSecretPayload, RoomSnapshot } from "../../lib/socket";

interface InfiltrantState {
  roundId: number;
  maxRounds: number | null;
  finished: boolean;
  variant: "spyfall" | "undercover";
  phase: "roles" | "voting" | "reveal";
  category: string;
  discussionSeconds: number;
  infiltrantCount: number;
  votedPlayerIds: string[];
  voteResults: Array<{ targetId: string; targetName: string; votes: number }>;
  revealedLocation: string | null;
  revealedUndercoverWord: string | null;
  revealedInfiltrants: Array<{ id: string; name: string }>;
  citizensWon: boolean | null;
}

export const InfiltrantGame: React.FC<{
  socket: Socket | null;
  room: RoomSnapshot | null;
  serverUrl: string;
  serverOnline: boolean;
  onCreateOrEnsureRoom: () => void;
  onKickPlayer: (id: string) => void;
  hostPlayerId: string | null;
  hostSecret: HostSecretPayload | null;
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
  hostSecret,
  hostName,
  onHostNameChange,
  onToggleHostPlaying,
  contentVersion = 0,
  onOpenLists,
  setStickyBottom
}) => {
  const [playMode, setPlayMode] = useState<"online" | "offline">(
    serverOnline ? "online" : "offline"
  );
  const [undercoverMode, setUndercoverMode] = useState<boolean>(false);
  const [infiltrantCount, setInfiltrantCount] = useState<number>(1);
  const [discussionMinutes, setDiscussionMinutes] = useState<number>(4); // 0 = ∞
  const [maxRounds, setMaxRounds] = useState<number>(0); // 0 = ∞
  const [timerSec, setTimerSec] = useState<number>(0);
  const [showRole, setShowRole] = useState(false);

  // Offline Pass-and-Play state
  const [offlinePlayers, setOfflinePlayers] = useState<string[]>([
    "Sanne",
    "Bram",
    "Lisa",
    "Daan"
  ]);
  const [offlinePhase, setOfflinePhase] = useState<
    "setup" | "pass" | "discuss" | "reveal"
  >("setup");
  const [offlinePassIdx, setOfflinePassIdx] = useState(0);
  const [offlineRoleVisible, setOfflineRoleVisible] = useState(false);
  const [offlineItem, setOfflineItem] = useState<InfiltrantContentItem | null>(null);
  const [offlineImposterIndices, setOfflineImposterIndices] = useState<number[]>([]);
  const [offlineTimerSec, setOfflineTimerSec] = useState(0);

  const [store, setStore] = useState(() => loadContentStore());
  useEffect(() => {
    setStore(loadContentStore());
  }, [contentVersion]);

  const pool = useMemo(
    () => getEffectivePool<InfiltrantContentItem>("infiltrant", store),
    [store]
  );

  const variant: "spyfall" | "undercover" = undercoverMode ? "undercover" : "spyfall";

  useEffect(() => {
    if (playMode === "online" && serverOnline && !room) onCreateOrEnsureRoom();
  }, [playMode, serverOnline, room, onCreateOrEnsureRoom]);

  const gState =
    playMode === "online" && room?.activeGame === "infiltrant"
      ? (room.gameState as InfiltrantState | null)
      : null;

  useEffect(() => {
    setShowRole(false);
  }, [gState?.roundId, gState?.phase]);

  // Online discussion timer (0 = ∞)
  useEffect(() => {
    if (!gState || gState.phase !== "roles" || gState.discussionSeconds === 0) return;
    setTimerSec(gState.discussionSeconds);
    const id = setInterval(() => {
      setTimerSec((t) => Math.max(0, t - 1));
    }, 1000);
    return () => clearInterval(id);
  }, [gState?.roundId, gState?.phase, gState?.discussionSeconds]);

  // Offline discussion timer (0 = ∞)
  useEffect(() => {
    if (offlinePhase !== "discuss" || discussionMinutes === 0) return;
    const id = setInterval(() => {
      setOfflineTimerSec((t) => Math.max(0, t - 1));
    }, 1000);
    return () => clearInterval(id);
  }, [offlinePhase, discussionMinutes]);

  const offlineItemBagRef = useRef<ShuffleBag<InfiltrantContentItem> | null>(null);
  const offlineRoleBagRef = useRef<{ key: string; bag: ShuffleBag<number> } | null>(null);

  const startOfflineRound = () => {
    if (!offlineItemBagRef.current) {
      offlineItemBagRef.current = new ShuffleBag(pool, (it) => it.id);
    }
    const item = offlineItemBagRef.current.next();
    const count = infiltrantCount === 2 && offlinePlayers.length >= 5 ? 2 : 1;
    const indicesAll = offlinePlayers.map((_, i) => i);
    const key = indicesAll.join(",");
    if (!offlineRoleBagRef.current || offlineRoleBagRef.current.key !== key) {
      offlineRoleBagRef.current = { key, bag: new ShuffleBag(indicesAll) };
    }
    const picked = new Set<number>();
    for (let i = 0; i < indicesAll.length * 4 && picked.size < count; i++) {
      picked.add(offlineRoleBagRef.current.bag.next());
    }
    const indices = Array.from(picked);
    setOfflineItem(item);
    setOfflineImposterIndices(indices);
    setOfflinePassIdx(0);
    setOfflineRoleVisible(false);
    setOfflineTimerSec(discussionMinutes * 60);
    setOfflinePhase("pass");
  };

  useEffect(() => {
    if (playMode === "offline") {
      if (offlinePhase === "setup") {
        const ready = offlinePlayers.length >= 3;
        setStickyBottom(
          <TactileButton
            variant="coral"
            className="w-full py-4 text-lg"
            disabled={!ready}
            onClick={startOfflineRound}
          >
            <Play className="w-5 h-5" />
            {!ready ? "Min. 3 spelers nodig..." : "Start Offline Imposter →"}
          </TactileButton>
        );
      } else {
        setStickyBottom(null);
      }
      return () => setStickyBottom(null);
    }

    if (!gState && room) {
      const ready = room.players.length >= 3;
      setStickyBottom(
        <TactileButton
          variant="coral"
          className="w-full py-4 text-lg"
          disabled={!serverOnline || !ready}
          onClick={() => {
            socket?.emit("select_game", {
              code: room.code,
              game: "infiltrant",
              options: {
                variant,
                infiltrantCount,
                discussionSeconds: discussionMinutes * 60,
                maxRounds,
                customPool: pool
              }
            });
          }}
        >
          <Play className="w-5 h-5" />
          {!ready ? "Min. 3 spelers nodig..." : "Deel geheime rollen uit →"}
        </TactileButton>
      );
    } else {
      setStickyBottom(null);
    }
    return () => setStickyBottom(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    playMode,
    offlinePhase,
    offlinePlayers,
    gState,
    room,
    serverOnline,
    variant,
    infiltrantCount,
    discussionMinutes,
    maxRounds,
    pool,
    socket
  ]);

  const sharedSettingsCard = (
    <div className="arcade-card p-4 space-y-4">
      <div className="flex items-center justify-between gap-2">
        <div>
          <p className="text-sm font-bold">Undercover-modus</p>
          <p className="text-[11px]" style={{ color: "var(--text-muted)" }}>
            Imposter krijgt een verwant woord i.p.v. niets
          </p>
        </div>
        <div className="w-40 shrink-0">
          <SegmentedControl
            accent="#ff3d6e"
            value={undercoverMode ? "on" : "off"}
            onChange={(v) => setUndercoverMode(v === "on")}
            options={[
              { value: "off", label: "Uit" },
              { value: "on", label: "Aan" }
            ]}
          />
        </div>
      </div>

      <div>
        <p className="text-xs font-bold mb-2" style={{ color: "var(--text-muted)" }}>Aantal Imposters</p>
        <SegmentedControl
          accent="#ff3d6e"
          value={infiltrantCount}
          onChange={setInfiltrantCount}
          options={[
            { value: 1, label: "1 Imposter" },
            { value: 2, label: "2 (vanaf 5 sp.)" }
          ]}
        />
      </div>

      <div>
        <p className="text-xs font-bold mb-2" style={{ color: "var(--text-muted)" }}>Discussietijd</p>
        <SegmentedControl
          accent="#ff3d6e"
          value={discussionMinutes}
          onChange={setDiscussionMinutes}
          options={[
            { value: 3, label: "3 min" },
            { value: 4, label: "4 min" },
            { value: 6, label: "6 min" },
            { value: 0, label: "∞" }
          ]}
        />
      </div>

      {playMode === "online" && (
        <div>
          <p className="text-xs font-bold mb-2" style={{ color: "var(--text-muted)" }}>Aantal rondes</p>
          <SegmentedControl
            accent="#ff3d6e"
            value={maxRounds}
            onChange={setMaxRounds}
            options={[
              { value: 3, label: "3 rondes" },
              { value: 5, label: "5 rondes" },
              { value: 0, label: "∞" }
            ]}
          />
        </div>
      )}

      <button
        type="button"
        onClick={onOpenLists}
        className="inline-flex items-center gap-1.5 text-xs font-bold text-rose-400 cursor-pointer"
      >
        <BookOpen className="w-3.5 h-3.5" /> Lijsten & Locaties beheren ({pool.length} actief)
      </button>
    </div>
  );

  // --- OFFLINE PASS & PLAY ---
  if (playMode === "offline") {
    if (offlinePhase === "setup") {
      return (
        <div className="space-y-4">
          <SegmentedControl
            accent="#ff3d6e"
            value={playMode}
            onChange={setPlayMode}
            options={[
              { value: "online", label: "Online (TV + /play)" },
              { value: "offline", label: "Offline (1 telefoon)" }
            ]}
          />
          <div className="arcade-card p-4 space-y-3">
            <p className="text-xs font-bold" style={{ color: "var(--text-muted)" }}>
              Spelers ({offlinePlayers.length}/12)
            </p>
            <PlayerChips
              players={offlinePlayers}
              onChange={setOfflinePlayers}
              accent="#ff3d6e"
              minPlayers={3}
              maxPlayers={20}
            />
          </div>
          {sharedSettingsCard}
        </div>
      );
    }

    if (offlinePhase === "pass" && offlineItem) {
      const currentName = offlinePlayers[offlinePassIdx];
      const isImp = offlineImposterIndices.includes(offlinePassIdx);
      const isLast = offlinePassIdx + 1 >= offlinePlayers.length;

      return (
        <div className="arcade-card p-6 text-center space-y-4">
          <span className="text-xs font-extrabold uppercase px-3 py-1 rounded-full bg-rose-500/20 text-rose-400">
            Speler {offlinePassIdx + 1} van {offlinePlayers.length}
          </span>
          <h2 className="font-display text-3xl font-bold">{currentName}</h2>
          <p className="text-xs" style={{ color: "var(--text-muted)" }}>
            Zorg dat niemand anders meekijkt op het scherm!
          </p>

          {!offlineRoleVisible ? (
            <TactileButton
              variant="coral"
              className="w-full py-5 text-lg"
              onClick={() => {
                sfx.tap();
                haptics.light();
                setOfflineRoleVisible(true);
              }}
            >
              <Eye className="w-5 h-5" /> Tik om rol te zien
            </TactileButton>
          ) : (
            <div className="space-y-4">
              <div className="p-4 rounded-2xl border" style={{ backgroundColor: "var(--bg-input)", borderColor: "var(--border-glass)" }}>
                {isImp ? (
                  <>
                    <div className="font-display text-2xl font-bold text-rose-400">
                      JIJ BENT DE IMPOSTER!
                    </div>
                    <p className="text-xs mt-1" style={{ color: "var(--text-muted)" }}>
                      {undercoverMode
                        ? `Jouw verwante woord: ${offlineItem.undercoverWord}`
                        : "Je weet de geheime locatie niet. Doe alsof!"}
                    </p>
                  </>
                ) : (
                  <>
                    <div className="text-xs font-bold text-emerald-400">
                      GEHEIME LOCATIE ({offlineItem.category})
                    </div>
                    <div className="font-display text-3xl font-bold mt-1">
                      {offlineItem.location}
                    </div>
                  </>
                )}
              </div>

              <TactileButton
                variant="emerald"
                className="w-full py-4"
                onClick={() => {
                  sfx.tap();
                  setOfflineRoleVisible(false);
                  if (isLast) {
                    setOfflinePhase("discuss");
                  } else {
                    setOfflinePassIdx((i) => i + 1);
                  }
                }}
              >
                <EyeOff className="w-5 h-5" />
                {isLast ? "Verberg & start discussie!" : "Verberg & geef door →"}
              </TactileButton>
            </div>
          )}
        </div>
      );
    }

    if (offlinePhase === "discuss" && offlineItem) {
      const mm = String(Math.floor(offlineTimerSec / 60)).padStart(2, "0");
      const ss = String(offlineTimerSec % 60).padStart(2, "0");
      return (
        <div className="arcade-card p-6 text-center space-y-4">
          <span className="text-xs font-extrabold uppercase px-3 py-1 rounded-full bg-rose-500/20 text-rose-400">
            Discussie · {offlineItem.category}
          </span>
          <h2 className="font-display text-5xl font-bold text-rose-400">
            {discussionMinutes === 0 ? "∞" : `${mm}:${ss}`}
          </h2>
          <p className="text-sm" style={{ color: "var(--text-muted)" }}>
            Stel elkaar om de beurt vragen en wijs hardop de Imposter aan!
          </p>
          <TactileButton
            variant="gold"
            className="w-full py-4 text-lg"
            onClick={() => {
              sfx.victory();
              setOfflinePhase("reveal");
            }}
          >
            <Eye className="w-5 h-5" /> Onthul Imposter
          </TactileButton>
        </div>
      );
    }

    if (offlinePhase === "reveal" && offlineItem) {
      const imposterNames = offlineImposterIndices.map((i) => offlinePlayers[i]).join(", ");
      return (
        <div className="arcade-card p-6 text-center space-y-4">
          <h2 className="font-display text-2xl font-bold">Onthulling!</h2>
          <div className="p-4 rounded-2xl" style={{ backgroundColor: "var(--bg-input)" }}>
            <div className="text-xs font-bold" style={{ color: "var(--text-muted)" }}>Geheime locatie</div>
            <div className="font-display text-2xl font-bold text-cyan-400">{offlineItem.location}</div>
            {undercoverMode && (
              <div className="text-xs mt-1 text-amber-400">
                Undercover woord: <strong>{offlineItem.undercoverWord}</strong>
              </div>
            )}
          </div>
          <div className="p-4 rounded-2xl" style={{ backgroundColor: "var(--bg-input)" }}>
            <div className="text-xs font-bold" style={{ color: "var(--text-muted)" }}>De Imposter(s)</div>
            <div className="font-display text-2xl font-bold text-rose-400">{imposterNames}</div>
          </div>
          <div className="grid grid-cols-2 gap-2.5">
            <TactileButton variant="coral" onClick={startOfflineRound}>
              <RotateCcw className="w-4 h-4" /> Volgende ronde
            </TactileButton>
            <TactileButton variant="neutral" onClick={() => setOfflinePhase("setup")}>
              Instellingen
            </TactileButton>
          </div>
        </div>
      );
    }
  }

  // --- ONLINE MULTIPLAYER ---
  if (!serverOnline) {
    return (
      <div className="space-y-4">
        <SegmentedControl
          accent="#ff3d6e"
          value={playMode}
          onChange={setPlayMode}
          options={[
            { value: "online", label: "Online (TV + /play)" },
            { value: "offline", label: "Offline (1 telefoon)" }
          ]}
        />
        <div className="arcade-card p-6 text-center space-y-2">
          <WifiOff className="w-10 h-10 mx-auto text-rose-400" />
          <p className="font-bold">Server niet bereikbaar</p>
          <p className="text-xs" style={{ color: "var(--text-muted)" }}>
            Kies &quot;Offline (1 telefoon)&quot; om direct op één toestel te spelen!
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
          accent="#ff3d6e"
          value={playMode}
          onChange={setPlayMode}
          options={[
            { value: "online", label: "Online (TV + /play)" },
            { value: "offline", label: "Offline (1 telefoon)" }
          ]}
        />
        <OnlineLobbyPanel
          room={room}
          serverUrl={serverUrl}
          accent="#ff3d6e"
          onKickPlayer={onKickPlayer}
          hostName={hostName}
          onHostNameChange={onHostNameChange}
          onToggleHostPlaying={onToggleHostPlaying}
        />
        {sharedSettingsCard}
      </div>
    );
  }

  if (gState.finished) {
    const sorted = [...room.players].sort((a, b) => b.score - a.score);
    return (
      <div className="arcade-card p-6 text-center space-y-4">
        <Trophy className="w-16 h-16 mx-auto text-amber-400" />
        <h2 className="font-display text-3xl font-bold">Eindstand Imposter</h2>
        <div className="space-y-2">
          {sorted.map((p, i) => (
            <div key={p.id} className="flex justify-between px-4 py-2.5 rounded-xl" style={{ backgroundColor: "var(--bg-input)" }}>
              <span className="font-bold">#{i + 1} {p.name}</span>
              <span className="font-display font-bold text-rose-400">{p.score} pt</span>
            </div>
          ))}
        </div>
        <TactileButton
          variant="coral"
          className="w-full py-4"
          onClick={() => socket?.emit("select_game", { code: room.code, game: "lobby" })}
        >
          <RotateCcw className="w-5 h-5" /> Terug naar lobby
        </TactileButton>
      </div>
    );
  }

  const mm = String(Math.floor(timerSec / 60)).padStart(2, "0");
  const ss = String(timerSec % 60).padStart(2, "0");
  const sec = (hostSecret?.game === "infiltrant" ? hostSecret.data : null) as {
    isInfiltrant: boolean;
    word: string | null;
    category: string;
  } | null;
  const hostVoted = Boolean(hostPlayerId && gState.votedPlayerIds.includes(hostPlayerId));

  const forceNext = () => {
    if (gState.phase === "roles") socket?.emit("infiltrant_start_vote", { code: room.code });
    else if (gState.phase === "voting") socket?.emit("infiltrant_reveal", { code: room.code });
    else
      socket?.emit("infiltrant_next", {
        code: room.code,
        options: { variant, infiltrantCount, discussionSeconds: discussionMinutes * 60 }
      });
  };

  return (
    <div className="space-y-4">
      <div className="arcade-card p-5 text-center space-y-2">
        <span className="text-xs font-extrabold uppercase px-3 py-1 rounded-full bg-rose-500/20 text-rose-400">
          Ronde {gState.roundId}{gState.maxRounds ? ` / ${gState.maxRounds}` : ""} · {gState.category}
        </span>

        {gState.phase === "roles" && (
          <>
            <h2 className="font-display text-4xl font-bold text-rose-400">
              {gState.discussionSeconds === 0 ? "∞" : `${mm}:${ss}`}
            </h2>
            <p className="text-sm" style={{ color: "var(--text-muted)" }}>
              Iedereen bekijkt zijn geheime rol op zijn eigen telefoon. Stel elkaar vragen!
            </p>
            {hostPlayerId && (
              <div className="p-3.5 rounded-2xl border space-y-2.5 text-center" style={{ backgroundColor: "var(--bg-input)", borderColor: "var(--border-glass)" }}>
                <div className="text-xs font-bold uppercase text-rose-400">Jouw Geheime Rol</div>
                <TactileButton variant="neutral" className="w-full" onClick={() => setShowRole((v) => !v)}>
                  {showRole ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  {showRole ? "Verberg rol" : "Tik om jouw rol te bekijken"}
                </TactileButton>
                {showRole && sec && (
                  <div className="p-3 rounded-xl border" style={{ backgroundColor: "var(--bg-surface)", borderColor: "var(--border-glass)" }}>
                    {sec.isInfiltrant ? (
                      <>
                        <div className="font-display text-xl font-bold text-rose-400">JIJ BENT DE IMPOSTER!</div>
                        <p className="text-xs mt-1" style={{ color: "var(--text-muted)" }}>
                          {sec.word ? `Jouw verwante woord: ${sec.word}` : "Je weet de geheime locatie niet. Doe alsof!"}
                        </p>
                      </>
                    ) : (
                      <>
                        <div className="text-xs font-bold text-emerald-400">GEHEIME LOCATIE</div>
                        <div className="font-display text-xl font-bold mt-1">{sec.word}</div>
                      </>
                    )}
                  </div>
                )}
              </div>
            )}
            <TactileButton
              variant="coral"
              className="w-full py-4 mt-2"
              onClick={() => socket?.emit("infiltrant_start_vote", { code: room.code })}
            >
              <Vote className="w-5 h-5" /> Start Anonieme Stemming
            </TactileButton>
          </>
        )}

        {gState.phase === "voting" && (
          <>
            <h2 className="font-display text-2xl font-bold">Stemmen op de Imposter!</h2>
            <p className="text-sm" style={{ color: "var(--text-muted)" }}>
              Gestemd: {gState.votedPlayerIds.length} / {room.players.length}
            </p>
            {hostPlayerId && (
              <div className="p-3.5 rounded-2xl border space-y-2 text-center" style={{ backgroundColor: "var(--bg-input)", borderColor: "var(--border-glass)" }}>
                <div className="text-xs font-bold uppercase text-rose-400">Jouw stem</div>
                {hostVoted ? (
                  <p className="text-xs font-bold text-emerald-400">Jouw stem is opgeslagen!</p>
                ) : (
                  <div className="space-y-2">
                    {room.players
                      .filter((p) => p.id !== hostPlayerId)
                      .map((p) => (
                        <TactileButton
                          key={p.id}
                          variant="neutral"
                          className="w-full"
                          onClick={() =>
                            socket?.emit("infiltrant_vote", {
                              code: room.code,
                              playerId: hostPlayerId,
                              targetId: p.id
                            })
                          }
                        >
                          Stem op {p.name}
                        </TactileButton>
                      ))}
                  </div>
                )}
              </div>
            )}
            <TactileButton
              variant="gold"
              className="w-full py-4 mt-2"
              onClick={() => socket?.emit("infiltrant_reveal", { code: room.code })}
            >
              <Eye className="w-5 h-5" /> Onthul Imposter & Locatie
            </TactileButton>
          </>
        )}

        {gState.phase === "reveal" && (
          <div className="space-y-3 text-left pt-2">
            <div className="p-3.5 rounded-2xl text-center" style={{ backgroundColor: "var(--bg-input)" }}>
              <div className="text-xs font-bold" style={{ color: "var(--text-muted)" }}>Geheime locatie</div>
              <div className="font-display text-2xl font-bold text-cyan-400">{gState.revealedLocation}</div>
              {gState.revealedUndercoverWord && (
                <div className="text-xs mt-1 text-amber-400">
                  Undercover woord: <strong>{gState.revealedUndercoverWord}</strong>
                </div>
              )}
            </div>

            <div className="p-3.5 rounded-2xl text-center" style={{ backgroundColor: "var(--bg-input)" }}>
              <div className="text-xs font-bold" style={{ color: "var(--text-muted)" }}>De Imposter(s)</div>
              <div className="font-display text-xl font-bold text-rose-400">
                {gState.revealedInfiltrants.map((i) => i.name).join(", ")}
              </div>
              <div className="text-xs font-bold mt-1" style={{ color: gState.citizensWon ? "#00e676" : "#ff3d6e" }}>
                {gState.citizensWon ? "Burgers winnen (+2 pt)!" : "Imposter ontsnapt (+3 pt)!"}
              </div>
            </div>

            <TactileButton
              variant="coral"
              className="w-full py-4"
              onClick={() =>
                socket?.emit("infiltrant_next", {
                  code: room.code,
                  options: { variant, infiltrantCount, discussionSeconds: discussionMinutes * 60 }
                })
              }
            >
              <RotateCcw className="w-5 h-5" /> Volgende Ronde
            </TactileButton>
          </div>
        )}
      </div>

      <HostLiveControls
        room={room}
        accent="#ff3d6e"
        onForceNext={forceNext}
        onStopGame={() => socket?.emit("end_game", { code: room.code })}
        onKickPlayer={onKickPlayer}
      />
    </div>
  );
};
