import React, { useEffect, useState } from "react";
import { BookOpen, FastForward, Play, RotateCcw, Trophy, WifiOff } from "lucide-react";
import type { Socket } from "socket.io-client";
import { HangmanSvg } from "../../components/HangmanSvg";
import { HostLiveControls } from "../../components/HostLiveControls";
import { OnlineLobbyPanel } from "../../components/OnlineLobbyPanel";
import { SegmentedControl } from "../../components/SegmentedControl";
import { TactileButton } from "../../components/TactileButton";
import { sfx } from "../../lib/audio";
import { getEffectivePool, loadContentStore, type GalgjeContentItem } from "../../lib/contentStore";
import { haptics } from "../../lib/haptics";
import { cryptoRandomInt } from "../../lib/shuffleBag";
import type { RoomSnapshot } from "../../lib/socket";

interface GalgjeGameProps {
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

const ACCENT = "#14b8a6";
const ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ".split("");

function normalizeWord(raw: string): string {
  return raw
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toUpperCase()
    .replace(/[^A-Z]/g, "")
    .slice(0, 24);
}

export const GalgjeGame: React.FC<GalgjeGameProps> = ({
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
  const [playMode, setPlayMode] = useState<"online" | "offline">("offline");
  const [customWordMode, setCustomWordMode] = useState(false);
  const [maxMistakes, setMaxMistakes] = useState<6 | 8 | 10>(8);
  const [maxRounds, setMaxRounds] = useState<number | null>(5);

  const [secretWordInput, setSecretWordInput] = useState("");
  const [secretCatInput, setSecretCatInput] = useState("");
  const [onlineErr, setOnlineErr] = useState("");
  const [selectError, setSelectError] = useState("");

  useEffect(() => {
    if (playMode === "online" && serverOnline && !room) onCreateOrEnsureRoom();
  }, [playMode, serverOnline, room, onCreateOrEnsureRoom]);

  // Offline state
  const [offlineActive, setOfflineActive] = useState(false);
  const [offlineSettingWord, setOfflineSettingWord] = useState(false);
  const [offlineWord, setOfflineWord] = useState("");
  const [offlineCat, setOfflineCat] = useState("");
  const [offlineGuessed, setOfflineGuessed] = useState<string[]>([]);
  const [offlineWrong, setOfflineWrong] = useState<string[]>([]);
  const [offlineCustomInput, setOfflineCustomInput] = useState("");
  const [offlineCustomCat, setOfflineCustomCat] = useState("");

  const gs = room?.activeGame === "galgje" && room.gameState ? (room.gameState as any) : null;
  const poolCount = React.useMemo(
    () => getEffectivePool<GalgjeContentItem>("galgje", loadContentStore()).length,
    [contentVersion]
  );

  useEffect(() => {
    setSecretWordInput("");
    setSecretCatInput("");
    setOnlineErr("");
  }, [gs?.roundId, gs?.phase]);

  const startOnline = React.useCallback(() => {
    if (!socket || !room) return;
    setSelectError("");
    sfx.tap();
    haptics.medium();
    const customPool = getEffectivePool<GalgjeContentItem>("galgje", loadContentStore());
    socket.emit(
      "select_game",
      {
        code: room.code,
        game: "galgje",
        options: { customWordMode, maxMistakes, maxRounds, customPool }
      },
      (res: { ok?: boolean; reason?: string }) => {
        if (res && res.ok === false) {
          setSelectError(res.reason || "Kon spel niet starten.");
        }
      }
    );
  }, [socket, room, customWordMode, maxMistakes, maxRounds]);

  const startOfflineRound = React.useCallback(() => {
    sfx.tap();
    haptics.medium();
    setOfflineGuessed([]);
    setOfflineWrong([]);
    if (customWordMode) {
      setOfflineCustomInput("");
      setOfflineCustomCat("");
      setOfflineSettingWord(true);
      setOfflineActive(true);
    } else {
      const pool = getEffectivePool<GalgjeContentItem>("galgje", loadContentStore());
      const pick = pool[cryptoRandomInt(pool.length)] ?? {
        word: "APPELTAART",
        category: "Algemeen"
      };
      setOfflineWord(normalizeWord(pick.word));
      setOfflineCat(pick.category);
      setOfflineSettingWord(false);
      setOfflineActive(true);
    }
  }, [customWordMode]);

  useEffect(() => {
    if (playMode === "offline") {
      if (!offlineActive) {
        setStickyBottom(
          <TactileButton
            customBg={ACCENT}
            customLip="#0f766e"
            customFg="#070914"
            className="w-full py-3.5 text-base"
            onClick={startOfflineRound}
          >
            <Play className="w-5 h-5" /> Start Offline Galgje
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
          customLip="#0f766e"
          customFg="#070914"
          className="w-full py-3.5 text-base"
          disabled={!serverOnline || !room || room.players.length < 2}
          onClick={startOnline}
        >
          <Play className="w-5 h-5" /> Start Online Galgje ({room?.players.length ?? 0}/2+)
        </TactileButton>
      );
    } else if (gs.finished) {
      setStickyBottom(
        <TactileButton
          customBg={ACCENT}
          customLip="#0f766e"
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
          customLip="#0f766e"
          customFg="#070914"
          className="w-full py-3.5 text-base"
          onClick={() => {
            sfx.tap();
            socket?.emit("gal_next", { code: room?.code, customWordMode, maxMistakes });
          }}
        >
          Volgende ronde →
        </TactileButton>
      );
    } else {
      setStickyBottom(null);
    }
    return () => setStickyBottom(null);
  }, [playMode, offlineActive, gs, room, serverOnline, socket, startOnline, startOfflineRound, customWordMode, maxMistakes, setStickyBottom]);

  // OFFLINE FLOW
  if (playMode === "offline" && offlineActive) {
    if (offlineSettingWord) {
      return (
        <div className="arcade-card p-5 space-y-3">
          <h3 className="font-display font-bold text-lg">Kies stiekem een woord</h3>
          <p className="text-xs" style={{ color: "var(--text-muted)" }}>
            Typ een woord (alleen letters A-Z) en geef daarna de telefoon door.
          </p>
          <input
            type="password"
            value={offlineCustomInput}
            onChange={(e) => setOfflineCustomInput(e.target.value)}
            placeholder="Geheim woord (min. 3 letters)"
            className="w-full px-3 py-2.5 rounded-xl border text-sm font-bold outline-none"
            style={{ backgroundColor: "var(--bg-input)", borderColor: "var(--border-glass)" }}
          />
          <input
            type="text"
            value={offlineCustomCat}
            onChange={(e) => setOfflineCustomCat(e.target.value)}
            placeholder="Categorie / hint (optioneel)"
            className="w-full px-3 py-2 rounded-xl border text-sm font-bold outline-none"
            style={{ backgroundColor: "var(--bg-input)", borderColor: "var(--border-glass)" }}
          />
          <TactileButton
            customBg={ACCENT}
            customLip="#0f766e"
            customFg="#070914"
            className="w-full"
            disabled={normalizeWord(offlineCustomInput).length < 3}
            onClick={() => {
              sfx.tap();
              setOfflineWord(normalizeWord(offlineCustomInput));
              setOfflineCat(offlineCustomCat.trim() || "Eigen woord");
              setOfflineSettingWord(false);
            }}
          >
            Start raden!
          </TactileButton>
        </div>
      );
    }

    const letters = Array.from(offlineWord);
    const won = letters.length > 0 && letters.every((c) => offlineGuessed.includes(c));
    const lost = offlineWrong.length >= maxMistakes;
    const ended = won || lost;

    return (
      <div className="space-y-4">
        <div className="arcade-card p-5 space-y-4 text-center">
          <div className="flex justify-between text-xs font-bold" style={{ color: "var(--text-muted)" }}>
            <span>Categorie: <span className="text-teal-400">{offlineCat}</span></span>
            <span>Fouten: {offlineWrong.length} / {maxMistakes}</span>
          </div>

          <HangmanSvg wrongCount={offlineWrong.length} maxMistakes={maxMistakes} size={170} />

          <div className="flex flex-wrap justify-center gap-1.5">
            {letters.map((ch, idx) => {
              const show = ended || offlineGuessed.includes(ch);
              return (
                <div
                  key={idx}
                  className="w-8 h-10 rounded-lg border-b-2 flex items-center justify-center font-display font-bold text-xl"
                  style={{
                    borderColor: show ? ACCENT : "var(--border-glass)",
                    backgroundColor: "var(--bg-glass)",
                    color: lost && !offlineGuessed.includes(ch) ? "#f43f5e" : "var(--text-primary)"
                  }}
                >
                  {show ? ch : ""}
                </div>
              );
            })}
          </div>

          {ended ? (
            <div className="space-y-3">
              <p className={`font-display font-bold text-xl ${won ? "text-emerald-400" : "text-rose-400"}`}>
                {won ? "🎉 Woord geraden!" : `💀 Verloren! Het woord was ${offlineWord}`}
              </p>
              <div className="flex gap-2">
                <TactileButton customBg={ACCENT} customLip="#0f766e" customFg="#070914" className="flex-1" onClick={startOfflineRound}>
                  Volgend woord
                </TactileButton>
                <TactileButton customBg="#334155" customLip="#1e293b" customFg="#fff" onClick={() => setOfflineActive(false)}>
                  Setup
                </TactileButton>
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-7 gap-1.5">
              {ALPHABET.map((l) => {
                const used = offlineGuessed.includes(l) || offlineWrong.includes(l);
                const hit = offlineGuessed.includes(l);
                return (
                  <button
                    key={l}
                    type="button"
                    disabled={used}
                    onClick={() => {
                      if (offlineWord.includes(l)) {
                        sfx.guessed();
                        setOfflineGuessed((g) => [...g, l]);
                      } else {
                        sfx.wrong();
                        haptics.light();
                        setOfflineWrong((w) => [...w, l]);
                      }
                    }}
                    className="py-2 rounded-lg font-display font-bold text-sm border cursor-pointer disabled:opacity-35"
                    style={{
                      borderColor: hit ? "#10b981" : "var(--border-glass)",
                      backgroundColor: hit ? "rgba(16,185,129,0.2)" : "var(--bg-glass)"
                    }}
                  >
                    {l}
                  </button>
                );
              })}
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
              { label: "Offline · 1 telefoon", value: "offline" },
              { label: "Online + TV", value: "online" }
            ]}
          />
        </div>

        {playMode === "online" && (
          !room ? (
            <div className="arcade-card p-5 text-center space-y-3">
              {serverOnline ? (
                <>
                  <p className="text-sm font-semibold" style={{ color: "var(--text-muted)" }}>
                    Open een gedeelde online lobby voor alle spelers en de TV.
                  </p>
                  <TactileButton customBg={ACCENT} customLip="#0f766e" customFg="#070914" onClick={onCreateOrEnsureRoom}>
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
              Woordbron
            </label>
            <SegmentedControl
              accent={ACCENT}
              value={customWordMode ? "custom" : "list"}
              onChange={(v) => setCustomWordMode(v === "custom")}
              options={[
                { label: "Woordenlijst", value: "list" },
                { label: "Eigen woord-modus", value: "custom" }
              ]}
            />
          </div>

          <div>
            <label className="text-xs font-bold block mb-1.5" style={{ color: "var(--text-muted)" }}>
              Aantal toegestane fouten
            </label>
            <SegmentedControl
              accent={ACCENT}
              value={String(maxMistakes)}
              onChange={(v) => setMaxMistakes(Number(v) as 6 | 8 | 10)}
              options={[
                { label: "6", value: "6" },
                { label: "8", value: "8" },
                { label: "10", value: "10" }
              ]}
            />
          </div>

          {playMode === "online" && (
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
        <Trophy className="w-10 h-10 mx-auto text-teal-400" />
        <h2 className="font-display font-bold text-2xl">{sorted[0]?.name ?? "Winnaar"} wint!</h2>
        <div className="space-y-2 text-left">
          {sorted.map((p, idx) => (
            <div
              key={p.id}
              className="flex justify-between px-3 py-2 rounded-xl border"
              style={{ borderColor: "var(--border-glass)", backgroundColor: "var(--bg-glass)" }}
            >
              <span className="font-bold text-sm">#{idx + 1} {p.name}</span>
              <span className="font-display font-bold text-teal-400">{p.score} pt</span>
            </div>
          ))}
        </div>
      </div>
    );
  }

  const isHostWordSetter = Boolean(hostPlayerId) && gs.wordSetterId === hostPlayerId;
  const isHostTurn = Boolean(hostPlayerId) && gs.currentTurnPlayerId === hostPlayerId;

  return (
    <div className="space-y-4">
      <div className="arcade-card p-5 space-y-3 text-center">
        <div className="flex justify-between text-xs font-bold" style={{ color: "var(--text-muted)" }}>
          <span>Ronde {gs.roundId}{gs.maxRounds ? `/${gs.maxRounds}` : ""}</span>
          <span className="text-teal-400">{gs.category}</span>
        </div>

        {gs.phase === "set_word" ? (
          <div className="space-y-3">
            <p className="font-display font-bold text-lg">
              ✍️ {gs.wordSetterName} bedenkt nu een geheim woord...
            </p>
            {isHostWordSetter && (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  socket?.emit(
                    "gal_set_word",
                    {
                      code: room?.code,
                      playerId: hostPlayerId,
                      word: secretWordInput,
                      category: secretCatInput
                    },
                    (res: { ok?: boolean; reason?: string }) => {
                      if (!res?.ok) setOnlineErr(res?.reason || "Ongeldig woord.");
                    }
                  );
                }}
                className="space-y-2 text-left"
              >
                <input
                  type="text"
                  value={secretWordInput}
                  onChange={(e) => setSecretWordInput(e.target.value)}
                  placeholder="Typ geheim woord (A-Z)"
                  className="w-full px-3 py-2 rounded-xl border text-sm font-bold outline-none"
                  style={{ backgroundColor: "var(--bg-input)", borderColor: "var(--border-glass)" }}
                />
                <input
                  type="text"
                  value={secretCatInput}
                  onChange={(e) => setSecretCatInput(e.target.value)}
                  placeholder="Categorie (optioneel)"
                  className="w-full px-3 py-2 rounded-xl border text-sm font-bold outline-none"
                  style={{ backgroundColor: "var(--bg-input)", borderColor: "var(--border-glass)" }}
                />
                {onlineErr && <p className="text-xs text-rose-400 font-bold">{onlineErr}</p>}
                <TactileButton type="submit" customBg={ACCENT} customLip="#0f766e" customFg="#070914" className="w-full">
                  Stel woord in
                </TactileButton>
              </form>
            )}
          </div>
        ) : (
          <>
            <HangmanSvg wrongCount={gs.wrongLetters?.length ?? 0} maxMistakes={gs.maxMistakes} size={160} />

            <div className="flex flex-wrap justify-center gap-1.5">
              {(gs.maskedWord ?? []).map((ch: string, idx: number) => (
                <div
                  key={idx}
                  className="w-8 h-10 rounded-lg border-b-2 flex items-center justify-center font-display font-bold text-xl"
                  style={{
                    borderColor: ch ? ACCENT : "var(--border-glass)",
                    backgroundColor: "var(--bg-glass)"
                  }}
                >
                  {ch || (gs.revealedWord ? gs.revealedWord[idx] : "")}
                </div>
              ))}
            </div>

            <p className="text-xs font-bold" style={{ color: "var(--text-muted)" }}>
              Fouten ({gs.wrongLetters?.length ?? 0}/{gs.maxMistakes}):{" "}
              <span className="text-rose-400">{(gs.wrongLetters ?? []).join(", ") || "Geen"}</span>
            </p>

            {gs.phase === "play" ? (
              <>
                <p className="font-display font-bold text-base text-teal-400">
                  Beurt: {gs.currentTurnPlayerName}
                </p>
                {isHostTurn && (
                  <div className="grid grid-cols-7 gap-1.5 pt-2">
                    {ALPHABET.map((l) => {
                      const used = (gs.guessedLetters ?? []).includes(l);
                      return (
                        <button
                          key={l}
                          type="button"
                          disabled={used}
                          onClick={() => {
                            socket?.emit("gal_guess_letter", {
                              code: room?.code,
                              playerId: hostPlayerId,
                              letter: l
                            });
                          }}
                          className="py-2 rounded-lg font-display font-bold text-sm border cursor-pointer disabled:opacity-35"
                          style={{ borderColor: "var(--border-glass)", backgroundColor: "var(--bg-glass)" }}
                        >
                          {l}
                        </button>
                      );
                    })}
                  </div>
                )}
                <button
                  type="button"
                  onClick={() => socket?.emit("gal_reveal", { code: room?.code })}
                  className="w-full py-2 px-3 rounded-xl text-xs font-bold border border-teal-500/40 text-teal-400 bg-teal-500/10 inline-flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <FastForward className="w-3.5 h-3.5" /> Forceer onthulling
                </button>
              </>
            ) : (
              <p className={`font-display font-bold text-lg ${gs.won ? "text-emerald-400" : "text-rose-400"}`}>
                {gs.won
                  ? `🎉 ${gs.winnerName} heeft het woord "${gs.revealedWord}" gekraakt!`
                  : `💀 Helaas! Het woord was "${gs.revealedWord}"`}
              </p>
            )}
          </>
        )}
      </div>

      {room && (
        <HostLiveControls
          room={room}
          accent={ACCENT}
          onForceNext={
            gs.phase !== "reveal" ? () => socket?.emit("gal_reveal", { code: room.code }) : undefined
          }
          onStopGame={() => socket?.emit("end_game", { code: room.code })}
          onKickPlayer={onKickPlayer}
        />
      )}
    </div>
  );
};
