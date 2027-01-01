import React, { useEffect, useState } from "react";
import { BookOpen, Eye, Play, RotateCcw, Trophy, WifiOff } from "lucide-react";
import type { Socket } from "socket.io-client";
import { DeadlineCountdown } from "../../components/DeadlineCountdown";
import { HostLiveControls } from "../../components/HostLiveControls";
import { OnlineLobbyPanel } from "../../components/OnlineLobbyPanel";
import { PlayerChips } from "../../components/PlayerChips";
import { SegmentedControl } from "../../components/SegmentedControl";
import { TactileButton } from "../../components/TactileButton";
import { sfx } from "../../lib/audio";
import { getEffectivePool, loadContentStore, type SchattingenContentItem } from "../../lib/contentStore";
import { haptics } from "../../lib/haptics";
import { cryptoShuffle } from "../../lib/shuffleBag";
import type { RoomSnapshot } from "../../lib/socket";

interface SchattingenGameProps {
  socket: Socket | null;
  room: RoomSnapshot | null;
  serverUrl: string;
  serverOnline: boolean;
  onCreateOrEnsureRoom: () => void;
  onKickPlayer: (playerId: string) => void;
  hostPlayerId: string | null;
  hostName: string;
  onHostNameChange: (name: string) => void;
  onToggleHostPlaying: (playing: boolean, nameOverride?: string) => void;
  contentVersion: number;
  onOpenLists: () => void;
  setStickyBottom: (node: React.ReactNode) => void;
}

const ACCENT = "#84cc16";

export const SchattingenGame: React.FC<SchattingenGameProps> = ({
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
  contentVersion,
  onOpenLists,
  setStickyBottom
}) => {
  const [playMode, setPlayMode] = useState<"online" | "offline">("online");
  const [maxRounds, setMaxRounds] = useState<number | null>(5);
  const [inputSeconds, setInputSeconds] = useState<number>(60);
  const [hostGuess, setHostGuess] = useState("");
  const [selectError, setSelectError] = useState("");

  useEffect(() => {
    if (playMode === "online" && serverOnline && !room) onCreateOrEnsureRoom();
  }, [playMode, serverOnline, room, onCreateOrEnsureRoom]);

  // Offline state
  const [offlinePlayers, setOfflinePlayers] = useState(["Speler 1", "Speler 2", "Speler 3"]);
  const [offlineScores, setOfflineScores] = useState<Record<string, number>>({});
  const [offlinePool, setOfflinePool] = useState<SchattingenContentItem[]>([]);
  const [offlineIndex, setOfflineIndex] = useState(0);
  const [offlineActive, setOfflineActive] = useState(false);
  const [offlineRevealed, setOfflineRevealed] = useState(false);

  const gs = room?.activeGame === "schattingen" && room.gameState ? (room.gameState as any) : null;
  const poolCount = React.useMemo(
    () => getEffectivePool<SchattingenContentItem>("schattingen", loadContentStore()).length,
    [contentVersion]
  );

  useEffect(() => {
    setHostGuess("");
  }, [gs?.roundId, gs?.phase]);

  const startOnline = React.useCallback(() => {
    if (!socket || !room) return;
    setSelectError("");
    sfx.tap();
    haptics.medium();
    const customPool = getEffectivePool<SchattingenContentItem>("schattingen", loadContentStore());
    socket.emit(
      "select_game",
      {
        code: room.code,
        game: "schattingen",
        options: { maxRounds, inputSeconds, customPool }
      },
      (res: { ok?: boolean; reason?: string }) => {
        if (res && res.ok === false) {
          setSelectError(res.reason || "Kon spel niet starten.");
        }
      }
    );
  }, [socket, room, maxRounds, inputSeconds]);

  const startOffline = React.useCallback(() => {
    sfx.tap();
    haptics.medium();
    const pool = cryptoShuffle(getEffectivePool<SchattingenContentItem>("schattingen", loadContentStore()));
    const initScores: Record<string, number> = {};
    offlinePlayers.forEach((p) => (initScores[p] = 0));
    setOfflinePool(pool);
    setOfflineScores(initScores);
    setOfflineIndex(0);
    setOfflineRevealed(false);
    setOfflineActive(true);
  }, [offlinePlayers]);

  useEffect(() => {
    if (playMode === "offline") {
      if (!offlineActive) {
        setStickyBottom(
          <TactileButton
            customBg={ACCENT}
            customLip="#4d7c0f"
            customFg="#070914"
            className="w-full py-3.5 text-base"
            disabled={offlinePlayers.length < 2}
            onClick={startOffline}
          >
            <Play className="w-5 h-5" /> Start Offline Schattingen
          </TactileButton>
        );
      } else {
        setStickyBottom(null);
      }
      return () => setStickyBottom(null);
    }

    if (!gs) {
      setStickyBottom(
        <TactileButton
          customBg={ACCENT}
          customLip="#4d7c0f"
          customFg="#070914"
          className="w-full py-3.5 text-base"
          disabled={!serverOnline || !room || room.players.length < 2}
          onClick={startOnline}
        >
          <Play className="w-5 h-5" /> Start Schattingen ({room?.players.length ?? 0}/2+)
        </TactileButton>
      );
    } else if (gs.finished) {
      setStickyBottom(
        <TactileButton
          customBg={ACCENT}
          customLip="#4d7c0f"
          customFg="#070914"
          className="w-full py-3.5 text-base"
          onClick={startOnline}
        >
          <RotateCcw className="w-5 h-5" /> Opnieuw spelen
        </TactileButton>
      );
    } else if (gs.phase === "reveal") {
      setStickyBottom(
        <TactileButton
          customBg={ACCENT}
          customLip="#4d7c0f"
          customFg="#070914"
          className="w-full py-3.5 text-base"
          onClick={() => {
            sfx.tap();
            socket?.emit("sch_next", { code: room?.code });
          }}
        >
          Volgende vraag →
        </TactileButton>
      );
    } else {
      setStickyBottom(null);
    }
    return () => setStickyBottom(null);
  }, [playMode, offlineActive, offlinePlayers.length, gs, room, serverOnline, socket, startOnline, startOffline, setStickyBottom]);

  // OFFLINE FLOW
  if (playMode === "offline" && offlineActive) {
    const item = offlinePool[offlineIndex % Math.max(1, offlinePool.length)];
    const roundLimitReached = maxRounds !== null && offlineIndex >= maxRounds;

    if (roundLimitReached || !item) {
      const sorted = Object.entries(offlineScores).sort((a, b) => b[1] - a[1]);
      return (
        <div className="arcade-card p-6 text-center space-y-4">
          <Trophy className="w-10 h-10 mx-auto text-lime-400" />
          <h2 className="font-display font-bold text-2xl">{sorted[0]?.[0] ?? "Winnaar"} wint!</h2>
          <div className="space-y-2 text-left">
            {sorted.map(([name, sc], idx) => (
              <div
                key={name}
                className="flex justify-between px-3 py-2 rounded-xl border"
                style={{ borderColor: "var(--border-glass)", backgroundColor: "var(--bg-glass)" }}
              >
                <span className="font-bold text-sm">#{idx + 1} {name}</span>
                <span className="font-display font-bold text-lime-400">{sc} pt</span>
              </div>
            ))}
          </div>
          <TactileButton
            customBg={ACCENT}
            customLip="#4d7c0f"
            customFg="#070914"
            className="w-full"
            onClick={() => setOfflineActive(false)}
          >
            Terug naar setup
          </TactileButton>
        </div>
      );
    }

    return (
      <div className="space-y-4">
        <div className="arcade-card p-5 text-center space-y-4">
          <div className="flex justify-between text-xs font-bold" style={{ color: "var(--text-muted)" }}>
            <span>Vraag {offlineIndex + 1}{maxRounds ? `/${maxRounds}` : ""}</span>
            <span className="text-lime-400">{item.category}</span>
          </div>
          <h2 className="font-display font-bold text-xl">{item.question}</h2>

          {!offlineRevealed ? (
            <TactileButton
              customBg={ACCENT}
              customLip="#4d7c0f"
              customFg="#070914"
              className="w-full py-3"
              onClick={() => {
                sfx.guessed();
                haptics.medium();
                setOfflineRevealed(true);
              }}
            >
              <Eye className="w-5 h-5" /> Toon antwoord
            </TactileButton>
          ) : (
            <div className="space-y-3">
              <div className="p-4 rounded-2xl bg-lime-500/15 border border-lime-500/40">
                <p className="text-xs font-bold uppercase text-lime-400">Juiste antwoord</p>
                <p className="font-display font-bold text-3xl text-lime-300 mt-1">
                  {item.answer} {item.unit}
                </p>
              </div>
              <p className="text-xs font-bold" style={{ color: "var(--text-muted)" }}>
                Wie zat er het dichtstbij? Tik voor +1 punt:
              </p>
              <div className="grid grid-cols-2 gap-2">
                {offlinePlayers.map((p) => (
                  <button
                    key={p}
                    type="button"
                    onClick={() => {
                      sfx.guessed();
                      setOfflineScores((prev) => ({ ...prev, [p]: (prev[p] ?? 0) + 1 }));
                      setOfflineIndex((i) => i + 1);
                      setOfflineRevealed(false);
                    }}
                    className="py-2.5 px-3 rounded-xl font-bold text-sm border cursor-pointer active:scale-95 transition-transform"
                    style={{ borderColor: "var(--border-glass)", backgroundColor: "var(--bg-glass)" }}
                  >
                    {p} ({offlineScores[p] ?? 0})
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={() => {
                  setOfflineIndex((i) => i + 1);
                  setOfflineRevealed(false);
                }}
                className="text-xs font-bold underline cursor-pointer"
                style={{ color: "var(--text-muted)" }}
              >
                Overslaan zonder punt →
              </button>
            </div>
          )}
        </div>
      </div>
    );
  }

  // SETUP SCREEN
  if (!gs) {
    return (
      <div className="space-y-4">
        <div className="arcade-card p-4">
          <label className="text-xs font-bold block mb-1.5" style={{ color: "var(--text-muted)" }}>
            Speelwijze
          </label>
          <SegmentedControl
            accent={ACCENT}
            value={playMode}
            onChange={setPlayMode}
            options={[
              { label: "Online + TV", value: "online" },
              { label: "Offline · 1 telefoon", value: "offline" }
            ]}
          />
        </div>

        {playMode === "online" ? (
          !room ? (
            <div className="arcade-card p-5 text-center space-y-3">
              {serverOnline ? (
                <>
                  <p className="text-sm font-semibold" style={{ color: "var(--text-muted)" }}>
                    Open een gedeelde online lobby voor alle spelers en de TV.
                  </p>
                  <TactileButton customBg={ACCENT} customLip="#4d7c0f" customFg="#070914" onClick={onCreateOrEnsureRoom}>
                    Maak online kamer
                  </TactileButton>
                </>
              ) : (
                <div className="flex flex-col items-center gap-2 text-rose-400">
                  <WifiOff className="w-7 h-7" />
                  <p className="text-sm font-bold">Server niet bereikbaar</p>
                </div>
              )}
            </div>
          ) : (
            <OnlineLobbyPanel
              room={room}
              serverUrl={serverUrl}
              accent={ACCENT}
              onKickPlayer={onKickPlayer}
              hostName={hostName}
              onHostNameChange={onHostNameChange}
              onToggleHostPlaying={onToggleHostPlaying}
            />
          )
        ) : (
          <div className="arcade-card p-4 space-y-3">
            <h3 className="font-display font-bold text-base">Spelers (Offline)</h3>
            <PlayerChips players={offlinePlayers} onChange={setOfflinePlayers} accent={ACCENT} />
          </div>
        )}

        <div className="arcade-card p-4 space-y-4">
          {selectError && (
            <p className="text-xs font-bold text-rose-400 text-center">{selectError}</p>
          )}
          <div className="flex items-center justify-between gap-2">
            <h3 className="font-display font-bold text-base">Spelinstellingen</h3>
            <button
              type="button"
              onClick={onOpenLists}
              className="text-xs font-bold inline-flex items-center gap-1 px-2.5 py-1 rounded-full border cursor-pointer"
              style={{ borderColor: `${ACCENT}55`, color: ACCENT }}
            >
              <BookOpen className="w-3.5 h-3.5" /> Lijst ({poolCount})
            </button>
          </div>
          <div>
            <label className="text-xs font-bold block mb-1.5" style={{ color: "var(--text-muted)" }}>
              Aantal rondes
            </label>
            <SegmentedControl
              accent={ACCENT}
              value={maxRounds === null ? "inf" : String(maxRounds)}
              onChange={(v) => setMaxRounds(v === "inf" ? null : Number(v))}
              options={[
                { label: "5", value: "5" },
                { label: "8", value: "8" },
                { label: "10", value: "10" },
                { label: "∞", value: "inf" }
              ]}
            />
          </div>
          {playMode === "online" && (
            <div>
              <label className="text-xs font-bold block mb-1.5" style={{ color: "var(--text-muted)" }}>
                Invoertijd
              </label>
              <SegmentedControl
                accent={ACCENT}
                value={String(inputSeconds)}
                onChange={(v) => setInputSeconds(Number(v))}
                options={[
                  { label: "45s", value: "45" },
                  { label: "60s", value: "60" },
                  { label: "90s", value: "90" },
                  { label: "∞", value: "0" }
                ]}
              />
            </div>
          )}
        </div>
      </div>
    );
  }

  // ONLINE FINISHED
  if (gs.finished) {
    const sorted = [...(room?.players ?? [])].sort((a, b) => b.score - a.score);
    return (
      <div className="arcade-card p-6 text-center space-y-4">
        <Trophy className="w-10 h-10 mx-auto text-lime-400" />
        <h2 className="font-display font-bold text-2xl">{sorted[0]?.name ?? "Winnaar"} wint!</h2>
        <div className="space-y-2 text-left">
          {sorted.map((p, idx) => (
            <div
              key={p.id}
              className="flex justify-between px-3 py-2 rounded-xl border"
              style={{ borderColor: "var(--border-glass)", backgroundColor: "var(--bg-glass)" }}
            >
              <span className="font-bold text-sm">#{idx + 1} {p.name}</span>
              <span className="font-display font-bold text-lime-400">{p.score} pt</span>
            </div>
          ))}
        </div>
      </div>
    );
  }

  // ONLINE ACTIVE
  const hostSubmitted =
    Boolean(hostPlayerId) && Array.isArray(gs.submittedPlayerIds) && gs.submittedPlayerIds.includes(hostPlayerId);

  return (
    <div className="space-y-4">
      <div className="arcade-card p-5 space-y-3 text-center">
        <div className="flex justify-between text-xs font-bold" style={{ color: "var(--text-muted)" }}>
          <span>Ronde {gs.roundId}{gs.maxRounds ? `/${gs.maxRounds}` : ""}</span>
          <span className="text-lime-400">{gs.category}</span>
        </div>
        <h2 className="font-display font-bold text-xl">{gs.question}</h2>

        {gs.phase === "guess" ? (
          <div className="space-y-3">
            {gs.deadlineAt && (
              <div className="flex items-center justify-center gap-2">
                <DeadlineCountdown deadlineAt={gs.deadlineAt} serverNow={room?.serverNow} />
                <button
                  type="button"
                  onClick={() => socket?.emit("extend_timer", { code: room?.code })}
                  className="px-3 py-1 rounded-full text-xs font-bold border border-amber-500/50 bg-amber-500/15 text-amber-300 cursor-pointer active:scale-95 transition-transform"
                >
                  +15s
                </button>
              </div>
            )}
            <p className="text-xs font-bold" style={{ color: "var(--text-muted)" }}>
              Ingevuld: {gs.submittedPlayerIds?.length ?? 0} / {room?.players.length ?? 0}
            </p>
            <TactileButton
              customBg={ACCENT}
              customLip="#4d7c0f"
              customFg="#070914"
              className="w-full"
              onClick={() => socket?.emit("sch_reveal", { code: room?.code })}
            >
              <Eye className="w-4 h-4" /> Onthul antwoord & winnaar
            </TactileButton>
          </div>
        ) : (
          <div className="space-y-3">
            <div className="p-3 rounded-2xl bg-lime-500/15 border border-lime-500/40">
              <p className="text-xs font-bold uppercase text-lime-400">Juiste antwoord</p>
              <p className="font-display font-bold text-3xl text-lime-300">
                {gs.correctAnswer} {gs.unit}
              </p>
            </div>
            <div className="space-y-1.5 text-left">
              {(gs.guesses ?? []).map((g: any, idx: number) => (
                <div
                  key={g.playerId}
                  className="flex items-center justify-between px-3 py-2 rounded-xl border"
                  style={{
                    borderColor: g.isClosest ? ACCENT : "var(--border-glass)",
                    backgroundColor: g.isClosest ? "rgba(132,204,22,0.12)" : "var(--bg-glass)"
                  }}
                >
                  <span className="text-sm font-bold">
                    #{idx + 1} {g.playerName} {g.isExact ? "🎯" : g.isClosest ? "🏆" : ""}
                  </span>
                  <span className="text-sm font-display font-bold">
                    {g.value} {gs.unit} {g.points > 0 ? `(+${g.points})` : ""}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {hostPlayerId && gs.phase === "guess" && (
        <div className="arcade-card p-4 space-y-2 border-lime-500/40">
          <p className="text-xs font-bold uppercase text-lime-400">Jouw schatting ({hostName})</p>
          {hostSubmitted ? (
            <p className="text-sm font-bold text-emerald-400 text-center">✓ Jouw schatting staat vast!</p>
          ) : (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const val = Number(hostGuess.replace(",", "."));
                if (!Number.isFinite(val)) return;
                sfx.tap();
                socket?.emit("sch_submit", { code: room?.code, playerId: hostPlayerId, value: val });
              }}
              className="flex gap-2"
            >
              <input
                type="number"
                step="any"
                value={hostGuess}
                onChange={(e) => setHostGuess(e.target.value)}
                placeholder="Typ een getal..."
                className="flex-1 px-3 py-2 rounded-xl border text-sm font-bold outline-none"
                style={{ backgroundColor: "var(--bg-input)", borderColor: "var(--border-glass)" }}
              />
              <TactileButton type="submit" customBg={ACCENT} customLip="#4d7c0f" customFg="#070914">
                Zet vast
              </TactileButton>
            </form>
          )}
        </div>
      )}

      {room && (
        <HostLiveControls
          room={room}
          accent={ACCENT}
          onForceNext={
            gs.phase === "guess" ? () => socket?.emit("sch_reveal", { code: room.code }) : undefined
          }
          onStopGame={() => socket?.emit("end_game", { code: room.code })}
          onKickPlayer={onKickPlayer}
        />
      )}
    </div>
  );
};
