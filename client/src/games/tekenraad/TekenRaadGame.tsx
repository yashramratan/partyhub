import React, { useEffect, useState } from "react";
import { BookOpen, Eye, EyeOff, FastForward, Lightbulb, Play, RotateCcw, WifiOff } from "lucide-react";
import type { Socket } from "socket.io-client";
import { DrawingCanvas, type DrawStroke } from "../../components/DrawingCanvas";
import { HostLiveControls } from "../../components/HostLiveControls";
import { OnlineLobbyPanel } from "../../components/OnlineLobbyPanel";
import { SegmentedControl } from "../../components/SegmentedControl";
import { TactileButton } from "../../components/TactileButton";
import { sfx } from "../../lib/audio";
import { getEffectivePool, loadContentStore } from "../../lib/contentStore";
import { haptics } from "../../lib/haptics";
import type { HostSecretPayload, RoomSnapshot } from "../../lib/socket";

interface TekenRaadGameProps {
  socket: Socket | null;
  room: RoomSnapshot | null;
  serverUrl: string;
  serverOnline: boolean;
  onCreateOrEnsureRoom: () => void;
  onKickPlayer: (playerId: string) => void;
  hostPlayerId: string | null;
  hostSecret: HostSecretPayload | null;
  hostName: string;
  onHostNameChange: (name: string) => void;
  onToggleHostPlaying: (playing: boolean, nameOverride?: string) => void;
  contentVersion: number;
  onOpenLists: () => void;
  setStickyBottom: (node: React.ReactNode) => void;
}

interface TekenRaadSecretData {
  mode: "skribbl" | "fake_artist";
  category: string;
  word: string | null;
  isDrawer: boolean;
  isFakeArtist: boolean;
  myColor: string | null;
}

const ACCENT = "#0ea5e9";

export const TekenRaadGame: React.FC<TekenRaadGameProps> = ({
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
  contentVersion,
  onOpenLists,
  setStickyBottom
}) => {
  const [mode, setMode] = useState<"skribbl" | "fake_artist">("skribbl");
  const [roundSeconds, setRoundSeconds] = useState<number>(75);
  const [allowHints, setAllowHints] = useState<boolean>(true);
  const [maxRounds, setMaxRounds] = useState<number | null>(5);
  const [guessText, setGuessText] = useState("");
  const [guessMsg, setGuessMsg] = useState("");
  const [showHostSecret, setShowHostSecret] = useState(true);
  const [selectError, setSelectError] = useState("");
  const [recentAttempts, setRecentAttempts] = useState<
    Array<{ playerId: string; playerName: string; guess: string; at: number }>
  >([]);

  useEffect(() => {
    if (serverOnline && !room) onCreateOrEnsureRoom();
  }, [serverOnline, room, onCreateOrEnsureRoom]);

  const gs = room?.activeGame === "tekenraad" && room.gameState ? (room.gameState as any) : null;

  useEffect(() => {
    setRecentAttempts([]);
  }, [gs?.roundId, gs?.phase]);

  useEffect(() => {
    if (!socket) return;
    const onAttempt = (data: { playerId: string; playerName: string; guess: string; at: number }) => {
      setRecentAttempts((prev) => [data, ...prev].slice(0, 8));
    };
    socket.on("tr_guess_attempt", onAttempt);
    return () => {
      socket.off("tr_guess_attempt", onAttempt);
    };
  }, [socket]);
  const poolCount = React.useMemo(
    () => getEffectivePool("tekenraad", loadContentStore()).length,
    [contentVersion]
  );

  useEffect(() => {
    setGuessText("");
    setGuessMsg("");
  }, [gs?.roundId, gs?.phase]);

  const startOnline = React.useCallback(() => {
    if (!socket || !room) return;
    setSelectError("");
    sfx.tap();
    haptics.medium();
    const customPool = getEffectivePool("tekenraad", loadContentStore());
    socket.emit(
      "select_game",
      {
        code: room.code,
        game: "tekenraad",
        options: { mode, roundSeconds, allowHints, maxRounds, customPool }
      },
      (res: { ok?: boolean; reason?: string }) => {
        if (res && res.ok === false) {
          setSelectError(res.reason || "Kon spel niet starten.");
        }
      }
    );
  }, [socket, room, mode, roundSeconds, allowHints, maxRounds]);

  const minPlayers = mode === "fake_artist" ? 3 : 2;

  useEffect(() => {
    if (!gs) {
      setStickyBottom(
        <TactileButton
          customBg={ACCENT}
          customLip="#0369a1"
          customFg="#ffffff"
          className="w-full py-3.5 text-base"
          disabled={!serverOnline || !room || room.players.length < minPlayers}
          onClick={startOnline}
        >
          <Play className="w-5 h-5" /> Start Teken & Raad ({room?.players.length ?? 0}/{minPlayers}+)
        </TactileButton>
      );
    } else if (gs.finished) {
      setStickyBottom(
        <TactileButton
          customBg={ACCENT}
          customLip="#0369a1"
          customFg="#ffffff"
          className="w-full py-3.5 text-base"
          onClick={startOnline}
        >
          <RotateCcw className="w-5 h-5" /> Nieuw potje starten
        </TactileButton>
      );
    } else if (gs.phase === "reveal") {
      setStickyBottom(
        <TactileButton
          customBg="#10b981"
          customLip="#047857"
          customFg="#070914"
          className="w-full py-3.5 text-base"
          onClick={() => {
            sfx.tap();
            socket?.emit("tr_next", { code: room?.code, mode, roundSeconds, allowHints });
          }}
        >
          Volgende ronde →
        </TactileButton>
      );
    } else {
      setStickyBottom(null);
    }
    return () => setStickyBottom(null);
  }, [gs, room, serverOnline, socket, startOnline, minPlayers, mode, roundSeconds, allowHints, setStickyBottom]);

  if (!gs) {
    return (
      <div className="space-y-4">
        {!room ? (
          <div className="arcade-card p-5 text-center space-y-3">
            {serverOnline ? (
              <>
                <p className="text-sm font-semibold" style={{ color: "var(--text-muted)" }}>
                  Open een gedeelde online lobby voor alle spelers en de TV.
                </p>
                <TactileButton customBg={ACCENT} customLip="#0369a1" customFg="#ffffff" onClick={onCreateOrEnsureRoom}>
                  Maak online kamer
                </TactileButton>
              </>
            ) : (
              <div className="flex flex-col items-center gap-2 text-rose-400">
                <WifiOff className="w-7 h-7" />
                <p className="text-sm font-bold">Server niet bereikbaar</p>
                <p className="text-xs" style={{ color: "var(--text-muted)" }}>
                  Controleer de server-URL in Instellingen.
                </p>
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
              Speelmodus
            </label>
            <SegmentedControl
              accent={ACCENT}
              value={mode}
              onChange={setMode}
              options={[
                { label: "Skribbl", value: "skribbl" },
                { label: "Nep-Kunstenaar", value: "fake_artist" }
              ]}
            />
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
                { label: "3", value: "3" },
                { label: "5", value: "5" },
                { label: "8", value: "8" },
                { label: "∞", value: "inf" }
              ]}
            />
          </div>

          {mode === "skribbl" && (
            <>
              <div>
                <label className="text-xs font-bold block mb-1.5" style={{ color: "var(--text-muted)" }}>
                  Tekentijd
                </label>
                <SegmentedControl
                  accent={ACCENT}
                  value={String(roundSeconds)}
                  onChange={(v) => setRoundSeconds(Number(v))}
                  options={[
                    { label: "60s", value: "60" },
                    { label: "75s", value: "75" },
                    { label: "90s", value: "90" },
                    { label: "120s", value: "120" }
                  ]}
                />
              </div>
              <div>
                <label className="text-xs font-bold block mb-1.5" style={{ color: "var(--text-muted)" }}>
                  Letter-hints
                </label>
                <SegmentedControl
                  accent={ACCENT}
                  value={allowHints ? "on" : "off"}
                  onChange={(v) => setAllowHints(v === "on")}
                  options={[
                    { label: "Aan", value: "on" },
                    { label: "Uit", value: "off" }
                  ]}
                />
              </div>
            </>
          )}
        </div>
      </div>
    );
  }

  if (gs.finished) {
    const sorted = [...(room?.players ?? [])].sort((a, b) => b.score - a.score);
    return (
      <div className="arcade-card p-6 text-center space-y-4">
        <p className="text-xs font-bold uppercase tracking-wider text-sky-400">Eindstand</p>
        <h2 className="font-display font-bold text-3xl">🎨 {sorted[0]?.name ?? "Winnaar"} wint!</h2>
        <div className="space-y-2 text-left">
          {sorted.map((p, idx) => (
            <div
              key={p.id}
              className="flex items-center justify-between px-3 py-2 rounded-xl border"
              style={{ borderColor: "var(--border-glass)", backgroundColor: "var(--bg-glass)" }}
            >
              <span className="font-bold text-sm">#{idx + 1} {p.name}</span>
              <span className="font-display font-bold text-sky-400">{p.score} pt</span>
            </div>
          ))}
        </div>
      </div>
    );
  }

  const secret =
    hostSecret?.game === "tekenraad" ? (hostSecret.data as TekenRaadSecretData | null) : null;
  const hostIsDrawer =
    Boolean(hostPlayerId) &&
    ((gs.mode === "skribbl" && gs.drawerId === hostPlayerId) ||
      (gs.mode === "fake_artist" && gs.currentTurnPlayerId === hostPlayerId)) &&
    gs.phase === "draw";
  const hostAlreadyGuessed =
    Boolean(hostPlayerId) && Array.isArray(gs.guessedPlayerIds) && gs.guessedPlayerIds.includes(hostPlayerId);

  return (
    <div className="space-y-4">
      <div className="arcade-card p-4 space-y-3">
        <div className="flex items-center justify-between text-xs font-bold" style={{ color: "var(--text-muted)" }}>
          <span>
            {gs.mode === "skribbl" ? "Skribbl" : "Nep-Kunstenaar"} · Ronde {gs.roundId}
            {gs.maxRounds ? `/${gs.maxRounds}` : ""}
          </span>
          <span className="text-sky-400">{gs.category}</span>
        </div>

        {gs.mode === "skribbl" ? (
          <div className="text-center space-y-1">
            <p className="text-sm font-bold">
              ✏️ Tekenaar: <span className="text-sky-400">{gs.drawerName}</span>
            </p>
            <p className="font-mono text-xl font-bold tracking-widest">
              {gs.revealedWord ?? gs.wordMask}
            </p>
          </div>
        ) : (
          <div className="text-center space-y-1">
            <p className="text-sm font-bold">
              {gs.phase === "draw"
                ? `🖌️ Beurt ${gs.turnIndex + 1}/${gs.totalTurns}: ${gs.currentTurnPlayerName}`
                : gs.phase === "vote"
                ? `🗳️ Stem wie de Nep-Kunstenaar is (${gs.votedPlayerIds?.length ?? 0}/${room?.players.length ?? 0})`
                : gs.fakeArtistCaught
                ? `🎯 Ontmaskerd! ${gs.revealedFakeArtistName} was de Nep-Kunstenaar!`
                : `😈 Ontsnapt! ${gs.revealedFakeArtistName} was de Nep-Kunstenaar!`}
            </p>
            {gs.revealedWord && (
              <p className="text-base font-display font-bold text-emerald-400">
                Woord: {gs.revealedWord}
              </p>
            )}
          </div>
        )}

        <DrawingCanvas
          strokes={(gs.strokes as DrawStroke[]) ?? []}
          interactive={hostIsDrawer}
          singleStrokeMode={gs.mode === "fake_artist"}
          fixedColor={gs.mode === "fake_artist" ? secret?.myColor ?? null : null}
          onStrokeComplete={(stroke) => {
            if (!hostPlayerId) return;
            socket?.emit("tr_stroke", { code: room?.code, playerId: hostPlayerId, stroke });
          }}
          onUndo={() => {
            if (!hostPlayerId) return;
            socket?.emit("tr_undo", { code: room?.code, playerId: hostPlayerId });
          }}
          onClear={() => {
            if (!hostPlayerId) return;
            socket?.emit("tr_clear", { code: room?.code, playerId: hostPlayerId });
          }}
        />

        {gs.phase === "draw" && (
          <div className="flex flex-wrap gap-2">
            {gs.mode === "skribbl" && gs.allowHints && (
              <button
                type="button"
                onClick={() => socket?.emit("tr_hint", { code: room?.code })}
                className="flex-1 py-2 px-3 rounded-xl text-xs font-bold border border-amber-500/40 text-amber-400 bg-amber-500/10 inline-flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Lightbulb className="w-3.5 h-3.5" /> Geef letter-hint
              </button>
            )}
            <button
              type="button"
              onClick={() => socket?.emit("tr_force_next", { code: room?.code })}
              className="flex-1 py-2 px-3 rounded-xl text-xs font-bold border border-sky-500/40 text-sky-400 bg-sky-500/10 inline-flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <FastForward className="w-3.5 h-3.5" /> Forceer volgende stap
            </button>
          </div>
        )}

        {gs.phase === "vote" && (
          <button
            type="button"
            onClick={() => socket?.emit("tr_force_next", { code: room?.code })}
            className="w-full py-2 px-3 rounded-xl text-xs font-bold border border-sky-500/40 text-sky-400 bg-sky-500/10 inline-flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <FastForward className="w-3.5 h-3.5" /> Forceer onthulling
          </button>
        )}
      </div>

      {/* Host manual approve card for close Skribbl guesses */}
      {gs.mode === "skribbl" && gs.phase === "draw" && recentAttempts.length > 0 && (
        <div className="arcade-card p-4 space-y-2 border-amber-500/40">
          <p className="text-xs font-bold uppercase tracking-wider text-amber-400">
            Recente pogingen
          </p>
          <div className="space-y-1.5">
            {recentAttempts.map((a, idx) => (
              <div
                key={`${a.playerId}-${a.at}-${idx}`}
                className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl border text-xs"
                style={{ borderColor: "var(--border-glass)", backgroundColor: "var(--bg-glass)" }}
              >
                <span className="truncate">
                  <strong>{a.playerName}:</strong> {a.guess}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    sfx.guessed();
                    socket?.emit("tr_approve_guess", { code: room?.code, playerId: a.playerId });
                    setRecentAttempts((prev) => prev.filter((item) => item.playerId !== a.playerId));
                  }}
                  className="px-2.5 py-1 rounded-lg font-bold bg-emerald-500/20 border border-emerald-500/50 text-emerald-300 shrink-0 cursor-pointer"
                >
                  Toch goedkeuren
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Host play-along panel */}
      {hostPlayerId && secret && (
        <div className="arcade-card p-4 space-y-3 border-sky-500/40">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold uppercase tracking-wider text-sky-400">
              Jouw geheime info ({hostName})
            </span>
            <button
              type="button"
              onClick={() => setShowHostSecret((v) => !v)}
              className="text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
              style={{ color: "var(--text-muted)" }}
            >
              {showHostSecret ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
              {showHostSecret ? "Verberg" : "Toon"}
            </button>
          </div>

          {showHostSecret && (
            <div className="text-center p-3 rounded-xl bg-white/5">
              {secret.word ? (
                <p className="font-display font-bold text-xl text-emerald-400">
                  Woord: {secret.word}
                </p>
              ) : secret.isFakeArtist ? (
                <p className="font-display font-bold text-lg text-rose-400">
                  Jij bent de Nep-Kunstenaar! (Categorie: {secret.category})
                </p>
              ) : (
                <p className="text-sm font-semibold" style={{ color: "var(--text-muted)" }}>
                  Raad het woord via het invoerveld hieronder!
                </p>
              )}
            </div>
          )}

          {gs.mode === "skribbl" && gs.phase === "draw" && !secret.isDrawer && (
            hostAlreadyGuessed ? (
              <p className="text-center text-sm font-bold text-emerald-400">✓ Je hebt het woord geraden!</p>
            ) : (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!guessText.trim()) return;
                  socket?.emit(
                    "tr_guess",
                    { code: room?.code, playerId: hostPlayerId, guess: guessText.trim() },
                    (res: { matched?: boolean }) => {
                      if (res?.matched) {
                        sfx.guessed();
                        setGuessMsg("✓ Goed geraden!");
                      } else {
                        sfx.wrong();
                        setGuessMsg("Helaas, probeer opnieuw!");
                      }
                      setGuessText("");
                    }
                  );
                }}
                className="flex gap-2"
              >
                <input
                  type="text"
                  value={guessText}
                  onChange={(e) => setGuessText(e.target.value)}
                  placeholder="Typ je gok..."
                  className="flex-1 px-3 py-2 rounded-xl border text-sm font-bold outline-none"
                  style={{ backgroundColor: "var(--bg-input)", borderColor: "var(--border-glass)" }}
                />
                <TactileButton type="submit" customBg={ACCENT} customLip="#0369a1" customFg="#fff">
                  Raad
                </TactileButton>
              </form>
            )
          )}
          {guessMsg && <p className="text-xs font-bold text-center text-sky-400">{guessMsg}</p>}

          {gs.mode === "fake_artist" && gs.phase === "vote" && (
            <div className="space-y-2">
              <p className="text-xs font-bold text-center">Stem op de Nep-Kunstenaar:</p>
              <div className="grid grid-cols-2 gap-2">
                {(room?.players ?? []).map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => {
                      sfx.tap();
                      socket?.emit("tr_vote", { code: room?.code, playerId: hostPlayerId, targetId: p.id });
                    }}
                    className="py-2 px-3 rounded-xl text-xs font-bold border cursor-pointer"
                    style={{ borderColor: "var(--border-glass)", backgroundColor: "var(--bg-glass)" }}
                  >
                    {p.name}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {room && (
        <HostLiveControls
          room={room}
          accent={ACCENT}
          onForceNext={
            gs.phase !== "reveal" ? () => socket?.emit("tr_force_next", { code: room.code }) : undefined
          }
          onStopGame={() => socket?.emit("end_game", { code: room.code })}
          onKickPlayer={onKickPlayer}
        />
      )}
    </div>
  );
};
