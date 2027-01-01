import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  BookOpen,
  Check,
  Mic,
  Play,
  RotateCcw,
  SkipForward,
  Square,
  Trophy,
  Users,
  X
} from "lucide-react";
import { PlayerChips } from "../../components/PlayerChips";
import { SegmentedControl } from "../../components/SegmentedControl";
import { TactileButton } from "../../components/TactileButton";
import { sfx } from "../../lib/audio";
import {
  getCategoriesForGame,
  getEffectivePool,
  loadContentStore,
  toggleCategoryInStore,
  type WoordRushItem
} from "../../lib/contentStore";
import { haptics } from "../../lib/haptics";
import { cryptoRandomInt, cryptoShuffle } from "../../lib/shuffleBag";
import { useSpeechTranscriber } from "../../lib/speech";

const TEAM_COLORS = [
  { name: "Team Vlam", hex: "#00d4ff" },
  { name: "Team Storm", hex: "#ff3d6e" },
  { name: "Team Blitz", hex: "#00e676" },
  { name: "Team Oranje", hex: "#ffd43b" }
];

interface Team {
  name: string;
  color: string;
  score: number;
  players: string[];
  playerIdx: number;
  extraSeconds: number;
}

interface ReviewItem {
  word: string;
  guessed: boolean;
  isLastOpen?: boolean;
}

type Phase = "setup" | "roundIntro" | "ready" | "play" | "review" | "recap" | "end";

const POT_ROUND_INFO: Record<1 | 2 | 3, { title: string; rule: string }> = {
  1: {
    title: "Ronde 1 — Verboden woord",
    rule: "Leg het woord uit zonder het woord zelf (of delen ervan) te noemen."
  },
  2: {
    title: "Ronde 2 — In 1 woord",
    rule: "Dezelfde woorden, opnieuw geschud. Je mag maximaal ÉÉN woord als hint zeggen!"
  },
  3: {
    title: "Ronde 3 — Uitbeelden",
    rule: "Dezelfde woorden, laatste keer! Alleen uitbeelden zonder geluid."
  }
};

export const WoordRushGame: React.FC<{
  contentVersion?: number;
  onOpenLists: () => void;
  setStickyBottom: (node: React.ReactNode) => void;
}> = ({ contentVersion = 0, onOpenLists, setStickyBottom }) => {
  const [phase, setPhase] = useState<Phase>("setup");
  const [store, setStore] = useState(() => loadContentStore());
  const [gameMode, setGameMode] = useState<"classic" | "pot">("classic");
  const [potSize, setPotSize] = useState<20 | 30 | 40>(20);
  const [roundSeconds, setRoundSeconds] = useState<number>(30); // 0 = ∞
  const [targetScore, setTargetScore] = useState<number>(30); // 0 = ∞
  const [skipPenalty, setSkipPenalty] = useState<boolean>(false);
  const [speechEnabled, setSpeechEnabled] = useState<boolean>(false);

  const [teams, setTeams] = useState<Team[]>([
    { name: "Team Vlam", color: "#00d4ff", score: 0, players: ["Speler 1", "Speler 2"], playerIdx: 0, extraSeconds: 0 },
    { name: "Team Storm", color: "#ff3d6e", score: 0, players: ["Speler 3", "Speler 4"], playerIdx: 0, extraSeconds: 0 }
  ]);
  const [activeTeamIdx, setActiveTeamIdx] = useState(0);

  // Classic state
  const [deck, setDeck] = useState<string[]>([]);
  const [cardWords, setCardWords] = useState<string[]>([]);
  const [guessedMask, setGuessedMask] = useState<boolean[]>([false, false, false, false, false]);
  const [classicTurnLog, setClassicTurnLog] = useState<ReviewItem[]>([]);

  // Pot mode state
  const [potWords, setPotWords] = useState<string[]>([]);
  const [potRound, setPotRound] = useState<1 | 2 | 3>(1);
  const [potRemaining, setPotRemaining] = useState<string[]>([]);
  const [potTurnGuessed, setPotTurnGuessed] = useState<string[]>([]);

  // Shared turn / review state
  const [reviewItems, setReviewItems] = useState<ReviewItem[]>([]);
  const [timeLeft, setTimeLeft] = useState(30);
  const [roundDelta, setRoundDelta] = useState(0);
  const lastHitRef = useRef<string | null>(null);

  useEffect(() => {
    setStore(loadContentStore());
  }, [contentVersion]);

  const categories = useMemo(() => getCategoriesForGame("woordrush", store), [store]);

  const totalPool = useMemo(() => {
    const items = getEffectivePool<WoordRushItem>("woordrush", store);
    return Array.from(new Set(items.map((i) => i.word)));
  }, [store]);

  const speechTargets = useMemo(() => {
    if (phase !== "play") return [];
    if (gameMode === "pot") return potRemaining[0] ? [potRemaining[0]] : [];
    return cardWords.filter((_, idx) => !guessedMask[idx]);
  }, [phase, gameMode, potRemaining, cardWords, guessedMask]);

  const speech = useSpeechTranscriber(speechEnabled && phase === "play", speechTargets);

  useEffect(() => {
    if (speech.hit && speech.hit !== lastHitRef.current) {
      lastHitRef.current = speech.hit;
      haptics.error();
      sfx.wrong();
    } else if (!speech.hit) {
      lastHitRef.current = null;
    }
  }, [speech.hit]);

  const drawFive = (currentDeck: string[]): { words: string[]; nextDeck: string[] } => {
    let working = [...currentDeck];
    if (working.length < 5) {
      working = [...working, ...cryptoShuffle(totalPool)];
    }
    return {
      words: working.slice(0, 5),
      nextDeck: working.slice(5)
    };
  };

  const activeTeam = teams[activeTeamIdx] ?? teams[0];
  const activePlayer = activeTeam.players[activeTeam.playerIdx % activeTeam.players.length];
  const activeTurnSeconds = roundSeconds === 0 ? 0 : roundSeconds + (activeTeam.extraSeconds || 0);

  const startMatch = () => {
    const freshTeams = teams.map((t) => ({ ...t, score: 0, playerIdx: 0 }));
    setTeams(freshTeams);
    setActiveTeamIdx(0);

    if (gameMode === "pot") {
      const selected = cryptoShuffle(totalPool).slice(0, Math.min(potSize, totalPool.length));
      setPotWords(selected);
      setPotRound(1);
      setPotRemaining(cryptoShuffle(selected));
      setPotTurnGuessed([]);
      setPhase("roundIntro");
    } else {
      setDeck(cryptoShuffle(totalPool));
      setClassicTurnLog([]);
      setPhase("ready");
    }
  };

  const startTurn = () => {
    setTimeLeft(activeTurnSeconds);
    if (gameMode === "pot") {
      setPotTurnGuessed([]);
      setPhase("play");
    } else {
      const { words, nextDeck } = drawFive(deck);
      setDeck(nextDeck);
      setCardWords(words);
      setGuessedMask([false, false, false, false, false]);
      setClassicTurnLog([]);
      setPhase("play");
    }
  };

  const enterReview = (
    overrideClassicMask?: boolean[],
    overrideClassicLog?: ReviewItem[],
    overridePotGuessed?: string[],
    overridePotRemaining?: string[]
  ) => {
    sfx.buzzer();
    haptics.error();
    if (gameMode === "pot") {
      const guessed = overridePotGuessed ?? potTurnGuessed;
      const rem = overridePotRemaining ?? potRemaining;
      const items: ReviewItem[] = guessed.map((word) => ({ word, guessed: true }));
      if (rem[0]) {
        items.push({ word: rem[0], guessed: false, isLastOpen: true });
      }
      setReviewItems(items);
    } else {
      const log = overrideClassicLog ?? classicTurnLog;
      const mask = overrideClassicMask ?? guessedMask;
      const currentRows: ReviewItem[] = cardWords.map((word, idx) => ({
        word,
        guessed: mask[idx],
        isLastOpen: !mask[idx]
      }));
      setReviewItems([...log, ...currentRows]);
    }
    setPhase("review");
  };

  useEffect(() => {
    if (phase !== "play" || activeTurnSeconds === 0) return;
    const id = setInterval(() => {
      setTimeLeft((prev) => {
        if (prev <= 1) {
          clearInterval(id);
          enterReview();
          return 0;
        }
        if (prev <= 6) sfx.tick();
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase, activeTurnSeconds, gameMode, cardWords, guessedMask, classicTurnLog, potTurnGuessed, potRemaining]);

  const toggleClassicWord = (idx: number) => {
    const next = [...guessedMask];
    next[idx] = !next[idx];
    setGuessedMask(next);
    if (next[idx]) {
      sfx.guessed();
      haptics.light();
    } else {
      sfx.skipped();
    }
    if (next.every(Boolean)) {
      const finishedRows = cardWords.map((word) => ({ word, guessed: true }));
      const nextLog = [...classicTurnLog, ...finishedRows];
      setClassicTurnLog(nextLog);
      const { words, nextDeck } = drawFive(deck);
      setDeck(nextDeck);
      setCardWords(words);
      setGuessedMask([false, false, false, false, false]);
    }
  };

  const handlePotGood = () => {
    const current = potRemaining[0];
    if (!current) return;
    sfx.guessed();
    haptics.light();
    const nextGuessed = [...potTurnGuessed, current];
    const nextRemaining = potRemaining.slice(1);
    setPotTurnGuessed(nextGuessed);
    setPotRemaining(nextRemaining);
    if (nextRemaining.length === 0) {
      enterReview(undefined, undefined, nextGuessed, nextRemaining);
    }
  };

  const handlePotPass = () => {
    if (potRemaining.length <= 1) {
      sfx.skipped();
      return;
    }
    sfx.skipped();
    haptics.light();
    const [head, ...rest] = potRemaining;
    const insertAt = 1 + cryptoRandomInt(rest.length);
    const nextRemaining = [...rest.slice(0, insertAt), head, ...rest.slice(insertAt)];
    setPotRemaining(nextRemaining);
  };

  const confirmReview = () => {
    sfx.tap();
    haptics.medium();

    if (gameMode === "pot") {
      const confirmedSet = new Set(reviewItems.filter((r) => r.guessed).map((r) => r.word));
      const delta = confirmedSet.size;
      setRoundDelta(delta);
      setTeams((prev) =>
        prev.map((t, idx) =>
          idx === activeTeamIdx ? { ...t, score: t.score + delta } : t
        )
      );
      // Put back any unconfirmed guessed words; remove confirmed words from remaining pot
      const unconfirmedFromTurn = potTurnGuessed.filter((w) => !confirmedSet.has(w));
      const remainingFiltered = potRemaining.filter((w) => !confirmedSet.has(w));
      const nextPotRem = [...remainingFiltered, ...unconfirmedFromTurn];
      setPotRemaining(nextPotRem);
      setPhase("recap");
    } else {
      const guessedCount = reviewItems.filter((r) => r.guessed).length;
      const notGuessedCount = reviewItems.length - guessedCount;
      const delta = skipPenalty ? guessedCount - notGuessedCount : guessedCount;
      setRoundDelta(delta);
      setTeams((prev) =>
        prev.map((t, idx) =>
          idx === activeTeamIdx ? { ...t, score: Math.max(0, t.score + delta) } : t
        )
      );
      setPhase("recap");
    }
  };

  const nextTeamOrEnd = () => {
    if (gameMode === "pot") {
      if (potRemaining.length === 0) {
        if (potRound < 3) {
          const nextR = (potRound + 1) as 2 | 3;
          setPotRound(nextR);
          setPotRemaining(cryptoShuffle(potWords));
          setTeams((prev) =>
            prev.map((t, idx) =>
              idx === activeTeamIdx ? { ...t, playerIdx: (t.playerIdx + 1) % t.players.length } : t
            )
          );
          setActiveTeamIdx((prev) => (prev + 1) % teams.length);
          setPhase("roundIntro");
          return;
        }
        sfx.victory();
        haptics.success();
        setPhase("end");
        return;
      }
    } else {
      const winner = targetScore > 0 ? teams.find((t) => t.score >= targetScore) : undefined;
      if (winner) {
        sfx.victory();
        haptics.success();
        setPhase("end");
        return;
      }
    }

    setTeams((prev) =>
      prev.map((t, idx) =>
        idx === activeTeamIdx ? { ...t, playerIdx: (t.playerIdx + 1) % t.players.length } : t
      )
    );
    setActiveTeamIdx((prev) => (prev + 1) % teams.length);
    setPhase("ready");
  };

  useEffect(() => {
    if (phase === "setup") {
      setStickyBottom(
        <TactileButton
          variant="cyan"
          className="w-full py-4 text-lg"
          disabled={totalPool.length < (gameMode === "pot" ? 10 : 5)}
          onClick={startMatch}
        >
          <Play className="w-5 h-5" />{" "}
          {gameMode === "pot" ? "Start 3 Rondes (De Pot) →" : "Start 30 Seconds →"}
        </TactileButton>
      );
    } else {
      setStickyBottom(null);
    }
    return () => setStickyBottom(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase, totalPool.length, gameMode, potSize, roundSeconds, targetScore, skipPenalty, teams, speechEnabled]);

  if (phase === "setup") {
    return (
      <div className="space-y-4">
        <div className="arcade-card p-4 space-y-3">
          <p className="text-xs font-bold" style={{ color: "var(--text-muted)" }}>Spelmodus</p>
          <SegmentedControl
            accent="#00d4ff"
            value={gameMode}
            onChange={setGameMode}
            options={[
              { value: "classic", label: "Standaard (5 begrippen)" },
              { value: "pot", label: "3 Rondes (De Pot)" }
            ]}
          />
          {gameMode === "pot" && (
            <div className="pt-1">
              <p className="text-xs font-bold mb-1.5" style={{ color: "var(--text-muted)" }}>
                Woorden in de pot
              </p>
              <SegmentedControl
                accent="#00d4ff"
                value={potSize}
                onChange={(v) => setPotSize(v as 20 | 30 | 40)}
                options={[
                  { value: 20, label: "20 woorden" },
                  { value: 30, label: "30 woorden" },
                  { value: 40, label: "40 woorden" }
                ]}
              />
            </div>
          )}
        </div>

        <div className="arcade-card p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="font-display font-bold text-base flex items-center gap-2">
              <Users className="w-4 h-4 text-cyan-400" /> Teams ({teams.length}/4)
            </h2>
            {teams.length < 4 && (
              <button
                type="button"
                onClick={() => {
                  const idx = teams.length;
                  const c = TEAM_COLORS[idx % TEAM_COLORS.length];
                  setTeams([
                    ...teams,
                    {
                      name: c.name,
                      color: c.hex,
                      score: 0,
                      players: [`Speler ${idx * 2 + 1}`, `Speler ${idx * 2 + 2}`],
                      playerIdx: 0,
                      extraSeconds: 0
                    }
                  ]);
                }}
                className="text-xs font-bold px-3 py-1.5 rounded-full border cursor-pointer"
                style={{ borderColor: "#00d4ff", color: "#00d4ff" }}
              >
                + Team
              </button>
            )}
          </div>

          <div className="space-y-3">
            {teams.map((team, idx) => (
              <div
                key={idx}
                className="p-3 rounded-2xl border space-y-2"
                style={{
                  backgroundColor: "var(--bg-input)",
                  borderColor: `${team.color}55`
                }}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 flex-1">
                    <span className="w-3 h-3 rounded-full shrink-0" style={{ backgroundColor: team.color }} />
                    <input
                      type="text"
                      value={team.name}
                      onChange={(e) => {
                        const next = [...teams];
                        next[idx] = { ...next[idx], name: e.target.value.slice(0, 18) };
                        setTeams(next);
                      }}
                      className="bg-transparent font-display font-bold text-sm outline-none w-full"
                    />
                  </div>
                  {teams.length > 2 && (
                    <button
                      type="button"
                      onClick={() => setTeams(teams.filter((_, i) => i !== idx))}
                      className="text-xs text-rose-400 font-bold cursor-pointer"
                    >
                      Verwijder
                    </button>
                  )}
                </div>
                <PlayerChips
                  players={team.players}
                  accent={team.color}
                  minPlayers={1}
                  maxPlayers={10}
                  onChange={(players) => {
                    const next = [...teams];
                    next[idx] = { ...next[idx], players };
                    setTeams(next);
                  }}
                />
                {roundSeconds > 0 && (
                  <div className="pt-1">
                    <p className="text-[11px] font-bold mb-1" style={{ color: "var(--text-muted)" }}>
                      Extra tijd ({roundSeconds + team.extraSeconds}s totaal)
                    </p>
                    <SegmentedControl
                      accent={team.color}
                      value={team.extraSeconds}
                      onChange={(v) => {
                        const next = [...teams];
                        next[idx] = { ...next[idx], extraSeconds: v as number };
                        setTeams(next);
                      }}
                      options={[
                        { value: 0, label: "+0s" },
                        { value: 5, label: "+5s" },
                        { value: 10, label: "+10s" },
                        { value: 15, label: "+15s" }
                      ]}
                    />
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>

        <div className="arcade-card p-4 space-y-4">
          <div>
            <p className="text-xs font-bold mb-2" style={{ color: "var(--text-muted)" }}>Basis ronde-tijd</p>
            <SegmentedControl
              accent="#00d4ff"
              value={roundSeconds}
              onChange={setRoundSeconds}
              options={[
                { value: 30, label: "30 sec" },
                { value: 45, label: "45 sec" },
                { value: 60, label: "60 sec" },
                { value: 0, label: "∞" }
              ]}
            />
          </div>

          {gameMode === "classic" && (
            <>
              <div>
                <p className="text-xs font-bold mb-2" style={{ color: "var(--text-muted)" }}>Doelscore</p>
                <SegmentedControl
                  accent="#00d4ff"
                  value={targetScore}
                  onChange={setTargetScore}
                  options={[
                    { value: 15, label: "15 pt" },
                    { value: 30, label: "30 pt" },
                    { value: 50, label: "50 pt" },
                    { value: 0, label: "∞" }
                  ]}
                />
              </div>

              <div className="flex items-center justify-between pt-1">
                <div>
                  <p className="text-sm font-bold">Strafpunt bij overslaan</p>
                  <p className="text-xs" style={{ color: "var(--text-muted)" }}>Niet-geraden begrippen kosten -1 punt</p>
                </div>
                <SegmentedControl
                  accent="#00d4ff"
                  value={skipPenalty ? "on" : "off"}
                  onChange={(v) => setSkipPenalty(v === "on")}
                  options={[
                    { value: "off", label: "Uit" },
                    { value: "on", label: "Aan" }
                  ]}
                />
              </div>
            </>
          )}

          <div className="flex items-center justify-between gap-3 pt-1">
            <div>
              <p className="text-sm font-bold inline-flex items-center gap-1.5">
                <Mic className="w-4 h-4 text-cyan-400" /> Live Spraak-transcriber (Bèta)
              </p>
              <p className="text-xs" style={{ color: "var(--text-muted)" }}>
                Waarschuwt met rood + trilling als je het woord zelf uitspreekt.
              </p>
            </div>
            <SegmentedControl
              accent="#00d4ff"
              value={speechEnabled ? "on" : "off"}
              onChange={(v) => setSpeechEnabled(v === "on")}
              options={[
                { value: "off", label: "Uit" },
                { value: "on", label: "Aan" }
              ]}
            />
          </div>
        </div>

        <div className="arcade-card p-4 space-y-3">
          <div className="flex items-center justify-between">
            <p className="text-xs font-bold" style={{ color: "var(--text-muted)" }}>
              Categorieën ({totalPool.length} woorden actief)
            </p>
            <button
              type="button"
              onClick={onOpenLists}
              className="inline-flex items-center gap-1 text-xs font-bold text-cyan-400 cursor-pointer"
            >
              <BookOpen className="w-3.5 h-3.5" /> Lijsten & Vragen
            </button>
          </div>
          <div className="flex flex-wrap gap-2">
            {categories.map((cat) => (
              <button
                key={cat.name}
                type="button"
                onClick={() => {
                  sfx.tap();
                  setStore(toggleCategoryInStore(store, "woordrush", cat.name));
                }}
                className="px-3 py-1.5 rounded-full text-xs font-bold border cursor-pointer"
                style={
                  cat.enabled
                    ? { backgroundColor: "#00d4ff25", borderColor: "#00d4ff", color: "#00d4ff" }
                    : { backgroundColor: "transparent", borderColor: "var(--border-glass)", color: "var(--text-muted)", opacity: 0.55 }
                }
              >
                {cat.name} ({cat.count})
              </button>
            ))}
          </div>
        </div>
      </div>
    );
  }

  if (phase === "roundIntro") {
    const info = POT_ROUND_INFO[potRound];
    return (
      <div className="arcade-card p-6 text-center space-y-4">
        <span className="inline-block text-xs font-extrabold uppercase px-3 py-1 rounded-full bg-cyan-500/20 text-cyan-400">
          3 Rondes (De Pot) · {potWords.length} woorden
        </span>
        <h2 className="font-display text-3xl font-bold">{info.title}</h2>
        <p className="text-sm" style={{ color: "var(--text-muted)" }}>{info.rule}</p>

        <div className="grid grid-cols-2 gap-2 pt-1">
          {teams.map((t, i) => (
            <div key={i} className="p-3 rounded-xl border" style={{ borderColor: `${t.color}55`, backgroundColor: "var(--bg-input)" }}>
              <div className="text-xs font-bold" style={{ color: t.color }}>{t.name}</div>
              <div className="font-display text-2xl font-bold">{t.score} pt</div>
            </div>
          ))}
        </div>

        <TactileButton variant="cyan" className="w-full py-4 text-lg" onClick={() => setPhase("ready")}>
          Verder naar beurt →
        </TactileButton>
      </div>
    );
  }

  if (phase === "ready") {
    return (
      <div className="space-y-4">
        <div className="grid grid-cols-2 gap-2.5">
          {teams.map((t, i) => (
            <div
              key={i}
              className="arcade-card p-3 border-2"
              style={{ borderColor: i === activeTeamIdx ? t.color : "var(--border-glass)" }}
            >
              <div className="text-xs font-bold" style={{ color: t.color }}>{t.name}</div>
              <div className="font-display text-2xl font-bold">
                {t.score} {gameMode === "classic" && targetScore > 0 ? `/ ${targetScore}` : "pt"}
              </div>
            </div>
          ))}
        </div>

        <div className="arcade-card p-6 text-center space-y-4">
          <span
            className="inline-block text-xs font-extrabold uppercase px-3 py-1 rounded-full"
            style={{ backgroundColor: `${activeTeam.color}25`, color: activeTeam.color }}
          >
            {activeTeam.name} {gameMode === "pot" ? `· Ronde ${potRound}/3 (${potRemaining.length} in pot)` : ""}
          </span>
          <h2 className="font-display text-3xl font-bold">{activePlayer} is aan de beurt!</h2>
          <p className="text-sm" style={{ color: "var(--text-muted)" }}>
            {gameMode === "pot"
              ? POT_ROUND_INFO[potRound].rule
              : `Omschrijf de 5 begrippen ${activeTurnSeconds > 0 ? `in ${activeTurnSeconds} seconden` : "zonder tijdslimiet"} zonder het woord te noemen.`}
          </p>
          <TactileButton
            customBg={activeTeam.color}
            customLip="#00000055"
            customFg="#070914"
            className="w-full py-4 text-lg"
            onClick={startTurn}
          >
            <Play className="w-5 h-5" /> {gameMode === "pot" ? "Start De Pot!" : "Kaart Tonen!"}
          </TactileButton>
          <button
            type="button"
            onClick={() => setPhase("end")}
            className="inline-flex items-center gap-1.5 text-xs font-bold text-rose-400 cursor-pointer pt-1"
          >
            <Square className="w-3.5 h-3.5" /> Stop spel & bekijk eindstand
          </button>
        </div>
      </div>
    );
  }

  if (phase === "play") {
    const speechBar = speechEnabled && (
      <div
        className={`arcade-card px-3.5 py-2.5 flex items-center gap-2 text-xs border ${
          speech.hit ? "ph-shake border-rose-500 bg-rose-500/25 text-rose-200" : ""
        }`}
        style={!speech.hit ? { borderColor: "var(--border-glass)" } : undefined}
      >
        <Mic className={`w-4 h-4 shrink-0 ${speech.hit ? "text-rose-400" : "text-cyan-400"}`} />
        <div className="min-w-0 flex-1">
          {speech.hit ? (
            <span className="font-bold">⚠️ Verboden woord gehoord: &quot;{speech.hit}&quot;!</span>
          ) : speech.error ? (
            <span style={{ color: "var(--text-muted)" }}>{speech.error}</span>
          ) : (
            <span className="truncate block" style={{ color: "var(--text-muted)" }}>
              {speech.transcript ? `…${speech.transcript.slice(-60)}` : "Luistert naar spraak (nl-NL)..."}
            </span>
          )}
        </div>
      </div>
    );

    if (gameMode === "pot") {
      const currentWord = potRemaining[0] ?? "";
      return (
        <div className="space-y-4">
          <div className="flex items-center justify-between arcade-card px-4 py-3">
            <div>
              <span className="text-xs font-bold" style={{ color: activeTeam.color }}>
                {activeTeam.name} · R{potRound}/3 ({potRemaining.length} over)
              </span>
              <p className="font-display font-bold">{activePlayer}</p>
            </div>
            <div
              className="font-display text-3xl font-bold px-4 py-1 rounded-xl"
              style={{
                backgroundColor: activeTurnSeconds > 0 && timeLeft <= 5 ? "rgba(255,61,110,0.22)" : "var(--bg-surface-raised)",
                color: activeTurnSeconds > 0 && timeLeft <= 5 ? "#ff3d6e" : "#00d4ff"
              }}
            >
              {activeTurnSeconds > 0 ? `${timeLeft}s` : "∞"}
            </div>
          </div>

          <div className="arcade-card p-8 text-center space-y-2">
            <span className="text-xs font-bold uppercase tracking-wider text-cyan-400">
              {POT_ROUND_INFO[potRound].title}
            </span>
            <h2 className="font-display text-4xl sm:text-5xl font-bold break-words">
              {currentWord}
            </h2>
            <p className="text-xs font-bold text-emerald-400 pt-2">
              Goed deze beurt: {potTurnGuessed.length}
            </p>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <TactileButton variant="coral" className="py-5 text-lg" onClick={handlePotPass}>
              <SkipForward className="w-5 h-5" /> Pas
            </TactileButton>
            <TactileButton variant="emerald" className="py-5 text-lg" onClick={handlePotGood}>
              <Check className="w-5 h-5" /> Goed
            </TactileButton>
          </div>

          {speechBar}

          <button
            type="button"
            onClick={() => enterReview()}
            className="w-full py-2.5 text-xs font-bold rounded-xl border border-rose-500/40 text-rose-400 cursor-pointer"
          >
            Beurt afronden & controleren →
          </button>
        </div>
      );
    }

    return (
      <div className="space-y-4">
        <div className="flex items-center justify-between arcade-card px-4 py-3">
          <div>
            <span className="text-xs font-bold" style={{ color: activeTeam.color }}>{activeTeam.name}</span>
            <p className="font-display font-bold">{activePlayer}</p>
          </div>
          <div
            className="font-display text-3xl font-bold px-4 py-1 rounded-xl"
            style={{
              backgroundColor: activeTurnSeconds > 0 && timeLeft <= 5 ? "rgba(255,61,110,0.22)" : "var(--bg-surface-raised)",
              color: activeTurnSeconds > 0 && timeLeft <= 5 ? "#ff3d6e" : "#00d4ff"
            }}
          >
            {activeTurnSeconds > 0 ? `${timeLeft}s` : "∞"}
          </div>
        </div>

        <div className="space-y-2.5">
          {cardWords.map((word, idx) => {
            const done = guessedMask[idx];
            return (
              <button
                key={`${word}-${idx}`}
                type="button"
                onClick={() => toggleClassicWord(idx)}
                className="w-full arcade-card px-4 py-4 flex items-center justify-between text-left transition-all active:scale-[0.98] cursor-pointer"
                style={{
                  borderColor: done ? "#00e676" : "var(--border-glass)",
                  backgroundColor: done ? "rgba(0, 230, 118, 0.16)" : "var(--bg-card)"
                }}
              >
                <span className="font-display text-xl font-bold">{word}</span>
                <span
                  className="w-8 h-8 rounded-full flex items-center justify-center"
                  style={{
                    backgroundColor: done ? "#00e676" : "var(--bg-surface-raised)",
                    color: done ? "#070914" : "var(--text-muted)"
                  }}
                >
                  <Check className="w-5 h-5" />
                </span>
              </button>
            );
          })}
        </div>

        {speechBar}

        <TactileButton variant="coral" className="w-full py-3.5" onClick={() => enterReview()}>
          Beurt afronden →
        </TactileButton>
      </div>
    );
  }

  if (phase === "review") {
    const guessedCount = reviewItems.filter((r) => r.guessed).length;
    return (
      <div className="arcade-card p-5 space-y-4">
        <div className="text-center">
          <h2 className="font-display text-2xl font-bold">Toch geraden? Controleer de beurt</h2>
          <p className="text-xs mt-1" style={{ color: "var(--text-muted)" }}>
            Tik op een woord om het alsnog goed (of fout) te rekenen ({guessedCount} goed).
          </p>
        </div>

        <div className="space-y-2 max-h-80 overflow-y-auto">
          {reviewItems.map((item, idx) => (
            <button
              key={`${item.word}-${idx}`}
              type="button"
              onClick={() => {
                sfx.tap();
                setReviewItems((prev) =>
                  prev.map((r, i) => (i === idx ? { ...r, guessed: !r.guessed } : r))
                );
              }}
              className="w-full flex items-center justify-between px-3.5 py-3 rounded-xl border text-left cursor-pointer"
              style={{
                borderColor: item.guessed ? "#00e676" : "var(--border-glass)",
                backgroundColor: item.guessed ? "rgba(0, 230, 118, 0.16)" : "var(--bg-input)"
              }}
            >
              <div>
                <span className="font-display font-bold text-base">{item.word}</span>
                {item.isLastOpen && (
                  <span className="ml-2 text-[10px] font-bold uppercase text-amber-400">
                    net buiten de tijd?
                  </span>
                )}
              </div>
              <span
                className="inline-flex items-center gap-1 text-xs font-bold px-2.5 py-1 rounded-full"
                style={{
                  backgroundColor: item.guessed ? "#00e676" : "rgba(255,61,110,0.2)",
                  color: item.guessed ? "#070914" : "#ff3d6e"
                }}
              >
                {item.guessed ? <><Check className="w-3.5 h-3.5" /> Geraden</> : <><X className="w-3.5 h-3.5" /> Toch goed?</>}
              </span>
            </button>
          ))}
        </div>

        <TactileButton variant="cyan" className="w-full py-4 text-lg" onClick={confirmReview}>
          Bevestig score ({guessedCount} goed) →
        </TactileButton>
      </div>
    );
  }

  if (phase === "recap") {
    return (
      <div className="arcade-card p-6 text-center space-y-4">
        <h2 className="font-display text-2xl font-bold">
          {activeTurnSeconds > 0 ? "Tijd is om!" : "Beurt afgerond!"}
        </h2>
        <p className="text-lg font-bold" style={{ color: activeTeam.color }}>
          {activeTeam.name}: {roundDelta >= 0 ? `+${roundDelta}` : roundDelta} punten
        </p>
        <div className="space-y-2">
          {teams.map((t, i) => (
            <div key={i} className="flex justify-between px-4 py-2.5 rounded-xl" style={{ backgroundColor: "var(--bg-input)" }}>
              <span className="font-bold" style={{ color: t.color }}>{t.name}</span>
              <span className="font-display font-bold">
                {t.score} {gameMode === "classic" && targetScore > 0 ? `/ ${targetScore}` : "pt"}
              </span>
            </div>
          ))}
        </div>
        <TactileButton variant="cyan" className="w-full py-4 text-lg" onClick={nextTeamOrEnd}>
          <SkipForward className="w-5 h-5" />{" "}
          {gameMode === "pot" && potRemaining.length === 0
            ? potRound < 3
              ? `Start Ronde ${potRound + 1} →`
              : "Bekijk eindstand →"
            : "Volgende beurt"}
        </TactileButton>
        <button
          type="button"
          onClick={() => setPhase("end")}
          className="inline-flex items-center gap-1.5 text-xs font-bold text-rose-400 cursor-pointer"
        >
          <Square className="w-3.5 h-3.5" /> Stop spel & bekijk eindstand
        </button>
      </div>
    );
  }

  const ranked = [...teams].sort((a, b) => b.score - a.score);
  return (
    <div className="arcade-card p-6 text-center space-y-4">
      <Trophy className="w-16 h-16 mx-auto text-amber-400" />
      <h2 className="font-display text-3xl font-bold">Winnaar: {ranked[0].name}!</h2>
      <div className="space-y-2">
        {ranked.map((t, i) => (
          <div key={i} className="flex justify-between px-4 py-3 rounded-xl" style={{ backgroundColor: "var(--bg-input)" }}>
            <span className="font-bold">#{i + 1} {t.name}</span>
            <span className="font-display font-bold" style={{ color: t.color }}>{t.score} pt</span>
          </div>
        ))}
      </div>
      <TactileButton variant="cyan" className="w-full py-4" onClick={() => setPhase("setup")}>
        <RotateCcw className="w-5 h-5" /> Opnieuw spelen
      </TactileButton>
    </div>
  );
};
