import React, { useEffect, useMemo, useRef, useState } from "react";
import { Flame, Heart, Play, RotateCcw, SkipForward, Timer, Trophy, WifiOff, Zap } from "lucide-react";
import type { Socket } from "socket.io-client";
import pimpampetData from "../../content/pimpampet.json";
import { CustomContentAccordion } from "../../components/CustomContentAccordion";
import { OnlineLobbyPanel } from "../../components/OnlineLobbyPanel";
import { PlayerChips } from "../../components/PlayerChips";
import { SegmentedControl } from "../../components/SegmentedControl";
import { SpinnerWheel } from "../../components/SpinnerWheel";
import { TactileButton } from "../../components/TactileButton";
import { sfx } from "../../lib/audio";
import { haptics } from "../../lib/haptics";
import type { RoomSnapshot } from "../../lib/socket";
import { loadCustomItems, loadHighscores, saveCustomItems, updateSoloHighscore } from "../../lib/storage";

type SubMode = "classic" | "bomb" | "elimination" | "solo" | "online";

interface QuestionItem {
  id: string;
  text: string;
  category: string;
}

interface LocalPlayer {
  name: string;
  score: number;
  lives: number;
  eliminated: boolean;
}

const FULL_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ".split("");
const EASY_ALPHABET = FULL_ALPHABET.filter((l) => l !== "Q" && l !== "X" && l !== "Y");

export const PimPamPetGame: React.FC<{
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
  const [subMode, setSubMode] = useState<SubMode>("classic");
  const [phase, setPhase] = useState<"setup" | "play" | "end">("setup");
  const [excludeDifficult, setExcludeDifficult] = useState(true);
  const [playerNames, setPlayerNames] = useState<string[]>(["Sanne", "Bram", "Lisa"]);
  const [targetScore, setTargetScore] = useState<number>(10);
  const [startingLives, setStartingLives] = useState<number>(3);
  const [turnSec, setTurnSec] = useState<number>(7);
  const [soloSec, setSoloSec] = useState<60 | 90>(60);

  const [customQs, setCustomQs] = useState<string[]>(() => loadCustomItems<string>("pimpampet"));
  const allQuestions = useMemo<QuestionItem[]>(() => {
    const customMapped = customQs.map((text, idx) => ({ id: `c_${idx}`, text, category: "Eigen vraag" }));
    return [...pimpampetData, ...customMapped];
  }, [customQs]);

  const letters = excludeDifficult ? EASY_ALPHABET : FULL_ALPHABET;

  // Local game state
  const [players, setPlayers] = useState<LocalPlayer[]>([]);
  const [activeIdx, setActiveIdx] = useState(0);
  const [question, setQuestion] = useState<QuestionItem>(pimpampetData[0]);
  const [currentLetter, setCurrentLetter] = useState<string | null>(null);
  const [spinTrigger, setSpinTrigger] = useState<{ token: number; targetLetter: string } | null>(null);
  const [timerVal, setTimerVal] = useState(0);
  const [bombExploded, setBombExploded] = useState(false);
  const [explodedName, setExplodedName] = useState<string | null>(null);
  const [soloScore, setSoloScore] = useState(0);
  const [isNewRecord, setIsNewRecord] = useState(false);
  const usedIdsRef = useRef<Set<string>>(new Set());
  const bombDurationRef = useRef<number>(30000);
  const bombElapsedRef = useRef<number>(0);

  const drawQuestion = (): QuestionItem => {
    let pool = allQuestions.filter((q) => !usedIdsRef.current.has(q.id));
    if (pool.length === 0) {
      usedIdsRef.current.clear();
      pool = allQuestions;
    }
    const q = pool[Math.floor(Math.random() * pool.length)];
    usedIdsRef.current.add(q.id);
    return q;
  };

  const triggerSpin = (forcedLetter?: string) => {
    const target = forcedLetter ?? letters[Math.floor(Math.random() * letters.length)];
    setCurrentLetter(null);
    setSpinTrigger({ token: Date.now() + Math.random(), targetLetter: target });
  };

  const startLocalGame = () => {
    usedIdsRef.current.clear();
    const initialPlayers: LocalPlayer[] = playerNames.map((n) => ({
      name: n.trim() || "Speler",
      score: 0,
      lives: startingLives,
      eliminated: false
    }));
    setPlayers(initialPlayers);
    setActiveIdx(0);
    setQuestion(drawQuestion());
    setCurrentLetter(null);
    setBombExploded(false);
    setExplodedName(null);
    setSoloScore(0);
    setIsNewRecord(false);

    if (subMode === "bomb") {
      bombDurationRef.current = 20000 + Math.floor(Math.random() * 40000);
      bombElapsedRef.current = 0;
      const l = letters[Math.floor(Math.random() * letters.length)];
      setCurrentLetter(l);
    } else if (subMode === "elimination") {
      setTimerVal(turnSec);
      setCurrentLetter(letters[Math.floor(Math.random() * letters.length)]);
    } else if (subMode === "solo") {
      setTimerVal(soloSec);
      setCurrentLetter(letters[Math.floor(Math.random() * letters.length)]);
    }

    setPhase("play");
  };

  // Start Online Party mode via Socket.IO
  useEffect(() => {
    if (subMode === "online" && serverOnline && !room) {
      onCreateOrEnsureRoom();
    }
  }, [subMode, serverOnline, room, onCreateOrEnsureRoom]);

  // Listen for spin events from server when in online mode
  useEffect(() => {
    if (!socket) return;
    const onSpin = (data: { targetLetter: string }) => {
      setSpinTrigger({ token: Date.now() + Math.random(), targetLetter: data.targetLetter });
    };
    socket.on("ppp_spin_started", onSpin);
    return () => {
      socket.off("ppp_spin_started", onSpin);
    };
  }, [socket]);

  // Bomb loop
  useEffect(() => {
    if (phase !== "play" || subMode !== "bomb" || bombExploded) return;
    let lastTick = 0;
    const interval = setInterval(() => {
      bombElapsedRef.current += 100;
      const urgency = Math.min(1, bombElapsedRef.current / bombDurationRef.current);
      const tickGap = 820 - urgency * 650;
      if (bombElapsedRef.current - lastTick >= tickGap) {
        lastTick = bombElapsedRef.current;
        sfx.bombTick(urgency);
        if (urgency > 0.65) haptics.light();
      }
      if (bombElapsedRef.current >= bombDurationRef.current) {
        clearInterval(interval);
        sfx.explosion();
        haptics.error();
        setBombExploded(true);
        setPlayers((prev) => {
          const loser = prev[activeIdx];
          setExplodedName(loser.name);
          const updated = prev.map((p, i) => {
            if (i !== activeIdx) return p;
            const nl = Math.max(0, p.lives - 1);
            return { ...p, lives: nl, eliminated: nl === 0 };
          });
          if (updated.filter((p) => !p.eliminated).length <= 1) {
            setTimeout(() => {
              sfx.victory();
              setPhase("end");
            }, 1100);
          }
          return updated;
        });
      }
    }, 100);
    return () => clearInterval(interval);
  }, [phase, subMode, bombExploded, activeIdx]);

  // Elimination & Solo second timer
  useEffect(() => {
    if (phase !== "play") return;
    if (subMode !== "elimination" && subMode !== "solo") return;
    const id = setInterval(() => {
      setTimerVal((prev) => {
        if (prev <= 1) {
          if (subMode === "solo") {
            clearInterval(id);
            const record = updateSoloHighscore(soloSec, soloScore);
            setIsNewRecord(record);
            sfx.victory();
            setPhase("end");
            return 0;
          } else {
            // Elimination timeout -> lose 1 life
            sfx.wrong();
            haptics.error();
            handleEliminationWrong();
            return turnSec;
          }
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase, subMode, soloScore, activeIdx]);

  const nextAliveIdx = (list: LocalPlayer[], curr: number): number => {
    for (let o = 1; o <= list.length; o++) {
      const idx = (curr + o) % list.length;
      if (!list[idx].eliminated) return idx;
    }
    return curr;
  };

  const handleEliminationWrong = () => {
    setPlayers((prev) => {
      const updated = prev.map((p, i) => {
        if (i !== activeIdx) return p;
        const nl = Math.max(0, p.lives - 1);
        return { ...p, lives: nl, eliminated: nl === 0 };
      });
      const alive = updated.filter((p) => !p.eliminated);
      if (alive.length <= 1) {
        sfx.victory();
        setPhase("end");
      } else {
        setActiveIdx(nextAliveIdx(updated, activeIdx));
        setQuestion(drawQuestion());
        setCurrentLetter(letters[Math.floor(Math.random() * letters.length)]);
        setTimerVal(turnSec);
      }
      return updated;
    });
  };

  useEffect(() => {
    if (phase !== "setup") {
      setStickyBottom(null);
      return;
    }
    if (subMode === "online") {
      const ready = Boolean(room && room.players.length >= 2);
      setStickyBottom(
        <TactileButton
          variant="gold"
          className="w-full py-4 text-lg"
          disabled={!serverOnline || !ready}
          onClick={() => {
            if (!room || !socket) return;
            socket.emit("select_game", {
              code: room.code,
              game: "pimpampet",
              options: { excludeDifficult, targetScore }
            });
            setPhase("play");
          }}
        >
          <Play className="w-5 h-5" />
          {!serverOnline
            ? "Server offline"
            : !ready
            ? "Wachten op min. 2 spelers..."
            : "Start Online Party →"}
        </TactileButton>
      );
    } else {
      setStickyBottom(
        <TactileButton variant="gold" className="w-full py-4 text-lg" onClick={startLocalGame}>
          <Play className="w-5 h-5" /> Start Pim Pam Pet →
        </TactileButton>
      );
    }
    return () => setStickyBottom(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase, subMode, serverOnline, room, playerNames, targetScore, startingLives, turnSec, soloSec, excludeDifficult]);

  // --- SETUP ---
  if (phase === "setup") {
    const hs = loadHighscores();
    return (
      <div className="space-y-4">
        <SegmentedControl
          accent="#ffaa00"
          value={subMode}
          onChange={(v) => setSubMode(v)}
          options={[
            { value: "classic", label: "Klassiek" },
            { value: "bomb", label: "Tijdbom" },
            { value: "elimination", label: "Eliminatie" },
            { value: "solo", label: "Solo" },
            { value: "online", label: "Online Party" }
          ]}
        />

        {subMode === "online" ? (
          !serverOnline ? (
            <div className="arcade-card p-5 text-center space-y-2">
              <WifiOff className="w-10 h-10 mx-auto text-rose-400" />
              <p className="font-bold">Server niet bereikbaar</p>
              <p className="text-xs" style={{ color: "var(--text-muted)" }}>
                De offline modi blijven gewoon werken. Controleer de server-URL in Instellingen.
              </p>
            </div>
          ) : room ? (
            <OnlineLobbyPanel
              room={room}
              serverUrl={serverUrl}
              accent="#ffaa00"
              onKickPlayer={onKickPlayer}
              hostName={hostName}
              onHostNameChange={onHostNameChange}
              onToggleHostPlaying={onToggleHostPlaying}
            />
          ) : (
            <div className="arcade-card p-5 text-center text-sm">Kamer aanmaken...</div>
          )
        ) : subMode !== "solo" ? (
          <div className="arcade-card p-4 space-y-3">
            <p className="text-xs font-bold" style={{ color: "var(--text-muted)" }}>Spelers</p>
            <PlayerChips players={playerNames} onChange={setPlayerNames} accent="#ffaa00" />
          </div>
        ) : null}

        <div className="arcade-card p-4 space-y-4">
          {(subMode === "classic" || subMode === "online") && (
            <div>
              <p className="text-xs font-bold mb-2" style={{ color: "var(--text-muted)" }}>Doelscore</p>
              <SegmentedControl
                accent="#ffaa00"
                value={targetScore}
                onChange={setTargetScore}
                options={[
                  { value: 5, label: "5 pt" },
                  { value: 10, label: "10 pt" },
                  { value: 15, label: "15 pt" }
                ]}
              />
            </div>
          )}

          {(subMode === "bomb" || subMode === "elimination") && (
            <div>
              <p className="text-xs font-bold mb-2" style={{ color: "var(--text-muted)" }}>Aantal levens</p>
              <SegmentedControl
                accent="#ffaa00"
                value={startingLives}
                onChange={setStartingLives}
                options={[
                  { value: 2, label: "2 ❤️" },
                  { value: 3, label: "3 ❤️" },
                  { value: 5, label: "5 ❤️" }
                ]}
              />
            </div>
          )}

          {subMode === "elimination" && (
            <div>
              <p className="text-xs font-bold mb-2" style={{ color: "var(--text-muted)" }}>Beurt-timer</p>
              <SegmentedControl
                accent="#ffaa00"
                value={turnSec}
                onChange={setTurnSec}
                options={[
                  { value: 7, label: "7 sec" },
                  { value: 10, label: "10 sec" }
                ]}
              />
            </div>
          )}

          {subMode === "solo" && (
            <div className="space-y-2">
              <p className="text-xs font-bold" style={{ color: "var(--text-muted)" }}>Speelduur</p>
              <SegmentedControl
                accent="#ffaa00"
                value={soloSec}
                onChange={setSoloSec}
                options={[
                  { value: 60, label: "60 sec" },
                  { value: 90, label: "90 sec" }
                ]}
              />
              <p className="text-xs font-bold text-amber-400">
                Highscore ({soloSec}s): {soloSec === 90 ? hs.solo90 : hs.solo60} punten
              </p>
            </div>
          )}

          <div className="flex items-center justify-between">
            <span className="text-sm font-bold">Q, X, Y uitsluiten</span>
            <SegmentedControl
              accent="#ffaa00"
              value={excludeDifficult ? "yes" : "no"}
              onChange={(v) => setExcludeDifficult(v === "yes")}
              options={[
                { value: "yes", label: "Uitgesloten" },
                { value: "no", label: "Alle 26" }
              ]}
            />
          </div>
        </div>

        {subMode !== "online" && (
          <CustomContentAccordion
            title="Eigen Pim Pam Pet vragen"
            placeholder="Bijv. Iets wat in een garage staat"
            items={customQs}
            accent="#ffaa00"
            onAdd={(q) => {
              const next = [...customQs, q];
              setCustomQs(next);
              saveCustomItems("pimpampet", next);
            }}
            onRemove={(idx) => {
              const next = customQs.filter((_, i) => i !== idx);
              setCustomQs(next);
              saveCustomItems("pimpampet", next);
            }}
          />
        )}
      </div>
    );
  }

  // --- ONLINE PARTY PLAY ---
  if (subMode === "online" && room) {
    const pState = room.gameState as {
      roundId: number;
      question: QuestionItem;
      currentLetter: string | null;
      isSpinning: boolean;
      buzzersOpen: boolean;
      activeBuzzerPlayerId: string | null;
      activeBuzzerName: string | null;
      lockedOutPlayerIds: string[];
      winnerName: string | null;
    } | null;

    const hostLockedOut = Boolean(
      hostPlayerId && pState?.lockedOutPlayerIds?.includes(hostPlayerId)
    );
    const hostBuzzed = Boolean(
      hostPlayerId && pState?.activeBuzzerPlayerId === hostPlayerId
    );

    if (pState?.winnerName) {
      const sorted = [...room.players].sort((a, b) => b.score - a.score);
      return (
        <div className="arcade-card p-6 text-center space-y-4">
          <Trophy className="w-16 h-16 mx-auto text-amber-400" />
          <h2 className="font-display text-3xl font-bold">Winnaar: {pState.winnerName}!</h2>
          <div className="space-y-2">
            {sorted.map((p, i) => (
              <div key={p.id} className="flex justify-between px-4 py-2.5 rounded-xl" style={{ backgroundColor: "var(--bg-input)" }}>
                <span className="font-bold">#{i + 1} {p.name}</span>
                <span className="font-display font-bold text-amber-400">{p.score} pt</span>
              </div>
            ))}
          </div>
          <TactileButton variant="gold" className="w-full py-4" onClick={() => setPhase("setup")}>
            <RotateCcw className="w-5 h-5" /> Terug naar lobby
          </TactileButton>
        </div>
      );
    }

    return (
      <div className="space-y-4">
        <div className="arcade-card p-4 text-center space-y-1">
          <span className="text-[11px] font-extrabold uppercase px-2.5 py-0.5 rounded-full bg-amber-500/20 text-amber-400">
            {pState?.question?.category ?? "Algemeen"}
          </span>
          <h2 className="font-display text-xl font-bold">{pState?.question?.text}</h2>
        </div>

        <SpinnerWheel
          letters={letters}
          currentLetter={pState?.isSpinning ? null : pState?.currentLetter ?? null}
          spinTrigger={spinTrigger}
          size={235}
          onRequestSpin={() => socket?.emit("ppp_spin", { code: room.code })}
          onSpinFinished={() => socket?.emit("ppp_spin_done", { code: room.code })}
        />

        {pState?.activeBuzzerName ? (
          <div className="arcade-card p-4 space-y-3 border-emerald-500/50" style={{ backgroundColor: "rgba(0, 230, 118, 0.12)" }}>
            <div className="flex items-center justify-center gap-2 font-display text-xl font-bold text-emerald-400">
              <Zap className="w-5 h-5" />{" "}
              {hostBuzzed ? "JIJ hebt gebuzzed!" : `${pState.activeBuzzerName} heeft gebuzzed!`}
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              <TactileButton variant="emerald" onClick={() => socket?.emit("ppp_judge", { code: room.code, correct: true })}>
                Goed (+1)
              </TactileButton>
              <TactileButton variant="coral" onClick={() => socket?.emit("ppp_judge", { code: room.code, correct: false })}>
                Fout (Heropen)
              </TactileButton>
            </div>
          </div>
        ) : (
          <div className="space-y-3">
            {hostPlayerId && pState && (
              <TactileButton
                variant="coral"
                className="w-full py-5 text-xl"
                disabled={!pState.buzzersOpen || hostLockedOut}
                onClick={() => {
                  if (!pState.buzzersOpen || hostLockedOut) return;
                  sfx.buzzer();
                  haptics.medium();
                  socket?.emit("ppp_buzz", {
                    code: room.code,
                    playerId: hostPlayerId,
                    roundId: pState.roundId
                  });
                }}
              >
                <Zap className="w-6 h-6" />
                {hostLockedOut ? "Fout — wacht op volgende ronde" : "BUZZ! (Ik weet 'm!)"}
              </TactileButton>
            )}
            <div className="arcade-card p-3.5 text-center text-sm font-bold">
              {pState?.buzzersOpen ? "Buzzers staan OPEN — wacht op spelers!" : "Tik op de schijf om te draaien"}
            </div>
          </div>
        )}

        <TactileButton variant="neutral" className="w-full" onClick={() => socket?.emit("ppp_skip", { code: room.code })}>
          <SkipForward className="w-4 h-4" /> Niemand / Volgende ronde
        </TactileButton>
      </div>
    );
  }

  // --- LOCAL END ---
  if (phase === "end") {
    const sorted = [...players].sort((a, b) => b.score - a.score || b.lives - a.lives);
    return (
      <div className="arcade-card p-6 text-center space-y-4">
        <Trophy className="w-16 h-16 mx-auto text-amber-400" />
        {subMode === "solo" ? (
          <>
            <h2 className="font-display text-3xl font-bold">{soloScore} punten!</h2>
            {isNewRecord && (
              <span className="inline-block px-3 py-1 rounded-full text-xs font-extrabold bg-amber-500/20 text-amber-400">
                🎉 NIEUWE HIGHSCORE!
              </span>
            )}
          </>
        ) : (
          <>
            <h2 className="font-display text-3xl font-bold">Winnaar: {sorted[0]?.name}!</h2>
            <div className="space-y-2">
              {sorted.map((p, i) => (
                <div key={i} className="flex justify-between px-4 py-2.5 rounded-xl" style={{ backgroundColor: "var(--bg-input)" }}>
                  <span className="font-bold">#{i + 1} {p.name}</span>
                  <span className="font-display font-bold text-amber-400">
                    {subMode === "classic" ? `${p.score} pt` : `${p.lives} ❤️`}
                  </span>
                </div>
              ))}
            </div>
          </>
        )}
        <TactileButton variant="gold" className="w-full py-4" onClick={() => setPhase("setup")}>
          <RotateCcw className="w-5 h-5" /> Opnieuw spelen
        </TactileButton>
      </div>
    );
  }

  // --- LOCAL PLAY MODES ---
  const activePlayer = players[activeIdx];

  return (
    <div className={`space-y-4 ${bombExploded ? "rounded-3xl p-2 bg-rose-500/20" : ""}`}>
      <div className="arcade-card p-4 text-center space-y-1">
        <span className="text-[11px] font-extrabold uppercase px-2.5 py-0.5 rounded-full bg-amber-500/20 text-amber-400">
          {question.category}
        </span>
        <h2 className="font-display text-xl font-bold">{question.text}</h2>
      </div>

      {subMode === "bomb" ? (
        <div className="space-y-4 text-center">
          <div className="arcade-card p-3 flex items-center justify-between">
            <span className="font-display text-lg font-bold">{activePlayer?.name}</span>
            <span className="inline-flex items-center gap-1 text-rose-400 font-bold">
              {Array.from({ length: activePlayer?.lives ?? 0 }).map((_, i) => (
                <Heart key={i} className="w-4 h-4 fill-rose-500 text-rose-500" />
              ))}
            </span>
          </div>

          <div
            className="mx-auto w-40 h-40 rounded-full flex flex-col items-center justify-center border-4 shadow-xl"
            style={{
              backgroundColor: bombExploded ? "#ff3d6e" : "#ffaa00",
              borderColor: "#ffffff",
              color: "#070914"
            }}
          >
            <Flame className="w-7 h-7" />
            <span className="font-display text-5xl font-bold">{bombExploded ? "BOEM" : currentLetter}</span>
          </div>

          {bombExploded ? (
            <div className="space-y-3">
              <p className="font-bold text-rose-400">💥 {explodedName} verliest een leven!</p>
              <TactileButton
                variant="gold"
                className="w-full py-4"
                onClick={() => {
                  bombDurationRef.current = 20000 + Math.floor(Math.random() * 40000);
                  bombElapsedRef.current = 0;
                  setBombExploded(false);
                  setActiveIdx(nextAliveIdx(players, activeIdx));
                  setQuestion(drawQuestion());
                  setCurrentLetter(letters[Math.floor(Math.random() * letters.length)]);
                }}
              >
                Volgende ronde →
              </TactileButton>
            </div>
          ) : (
            <TactileButton
              variant="gold"
              className="w-full py-5 text-xl"
              onClick={() => {
                sfx.tap();
                haptics.medium();
                setActiveIdx(nextAliveIdx(players, activeIdx));
                setCurrentLetter(letters[Math.floor(Math.random() * letters.length)]);
              }}
            >
              DOORGEVEN →
            </TactileButton>
          )}
        </div>
      ) : (
        <>
          {subMode === "elimination" && activePlayer && (
            <div className="arcade-card p-3 flex items-center justify-between">
              <div>
                <span className="font-display font-bold text-lg">{activePlayer.name}</span>
                <div className="flex gap-1 mt-0.5">
                  {Array.from({ length: activePlayer.lives }).map((_, i) => (
                    <Heart key={i} className="w-4 h-4 fill-rose-500 text-rose-500" />
                  ))}
                </div>
              </div>
              <span className="font-display text-2xl font-bold text-amber-400">{timerVal}s</span>
            </div>
          )}

          {subMode === "solo" && (
            <div className="flex justify-between arcade-card px-4 py-3">
              <span className="font-display text-lg font-bold text-cyan-400">Score: {soloScore}</span>
              <span className="font-display text-xl font-bold text-amber-400 inline-flex items-center gap-1">
                <Timer className="w-5 h-5" /> {timerVal}s
              </span>
            </div>
          )}

          <SpinnerWheel
            letters={letters}
            currentLetter={currentLetter}
            spinTrigger={spinTrigger}
            size={235}
            onRequestSpin={(l) => triggerSpin(l)}
            onSpinFinished={(l) => setCurrentLetter(l)}
          />

          {subMode === "classic" && (
            <div className="space-y-2">
              <div className="grid grid-cols-2 gap-2">
                {players.map((p, idx) => (
                  <TactileButton
                    key={idx}
                    variant="gold"
                    onClick={() => {
                      sfx.guessed();
                      haptics.success();
                      const next = players.map((pl, i) => (i === idx ? { ...pl, score: pl.score + 1 } : pl));
                      setPlayers(next);
                      if (next[idx].score >= targetScore) {
                        sfx.victory();
                        setPhase("end");
                      } else {
                        setQuestion(drawQuestion());
                        setCurrentLetter(null);
                      }
                    }}
                  >
                    {p.name} ({p.score})
                  </TactileButton>
                ))}
              </div>
              <TactileButton
                variant="neutral"
                className="w-full"
                onClick={() => {
                  setQuestion(drawQuestion());
                  setCurrentLetter(null);
                }}
              >
                <SkipForward className="w-4 h-4" /> Niemand / Volgende ronde
              </TactileButton>
            </div>
          )}

          {subMode === "elimination" && (
            <div className="grid grid-cols-2 gap-2.5">
              <TactileButton
                variant="emerald"
                onClick={() => {
                  sfx.guessed();
                  setActiveIdx(nextAliveIdx(players, activeIdx));
                  setCurrentLetter(letters[Math.floor(Math.random() * letters.length)]);
                  setTimerVal(turnSec);
                }}
              >
                Goed
              </TactileButton>
              <TactileButton variant="coral" onClick={handleEliminationWrong}>
                Fout (-1 ❤️)
              </TactileButton>
            </div>
          )}

          {subMode === "solo" && (
            <div className="grid grid-cols-2 gap-2.5">
              <TactileButton
                variant="emerald"
                onClick={() => {
                  sfx.guessed();
                  setSoloScore((s) => s + 1);
                  setQuestion(drawQuestion());
                  setCurrentLetter(letters[Math.floor(Math.random() * letters.length)]);
                }}
              >
                Goed (+1)
              </TactileButton>
              <TactileButton
                variant="coral"
                onClick={() => {
                  sfx.wrong();
                  setTimerVal((t) => Math.max(0, t - 3));
                  setQuestion(drawQuestion());
                  setCurrentLetter(letters[Math.floor(Math.random() * letters.length)]);
                }}
              >
                Pas (-3s)
              </TactileButton>
            </div>
          )}
        </>
      )}
    </div>
  );
};
