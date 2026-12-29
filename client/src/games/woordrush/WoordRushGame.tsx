import React, { useEffect, useMemo, useState } from "react";
import { BookOpen, Check, Play, RotateCcw, SkipForward, Square, Trophy, Users } from "lucide-react";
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
}

function shuffleWords(items: string[]): string[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

export const WoordRushGame: React.FC<{
  contentVersion?: number;
  onOpenLists: () => void;
  setStickyBottom: (node: React.ReactNode) => void;
}> = ({ contentVersion = 0, onOpenLists, setStickyBottom }) => {
  const [phase, setPhase] = useState<"setup" | "ready" | "play" | "recap" | "end">("setup");
  const [store, setStore] = useState(() => loadContentStore());
  const [roundSeconds, setRoundSeconds] = useState<number>(30); // 0 = ∞
  const [targetScore, setTargetScore] = useState<number>(30); // 0 = ∞
  const [skipPenalty, setSkipPenalty] = useState<boolean>(false);

  const [teams, setTeams] = useState<Team[]>([
    { name: "Team Vlam", color: "#00d4ff", score: 0, players: ["Speler 1", "Speler 2"], playerIdx: 0 },
    { name: "Team Storm", color: "#ff3d6e", score: 0, players: ["Speler 3", "Speler 4"], playerIdx: 0 }
  ]);
  const [activeTeamIdx, setActiveTeamIdx] = useState(0);
  const [deck, setDeck] = useState<string[]>([]);
  const [cardWords, setCardWords] = useState<string[]>([]);
  const [guessedMask, setGuessedMask] = useState<boolean[]>([false, false, false, false, false]);
  const [timeLeft, setTimeLeft] = useState(30);
  const [roundDelta, setRoundDelta] = useState(0);

  useEffect(() => {
    setStore(loadContentStore());
  }, [contentVersion]);

  const categories = useMemo(
    () => getCategoriesForGame("woordrush", store),
    [store]
  );

  const totalPool = useMemo(() => {
    const items = getEffectivePool<WoordRushItem>("woordrush", store);
    return Array.from(new Set(items.map((i) => i.word)));
  }, [store]);

  const drawFive = (currentDeck: string[]): { words: string[]; nextDeck: string[] } => {
    let working = [...currentDeck];
    if (working.length < 5) {
      working = [...working, ...shuffleWords(totalPool)];
    }
    return {
      words: working.slice(0, 5),
      nextDeck: working.slice(5)
    };
  };

  const startMatch = () => {
    const freshTeams = teams.map((t) => ({ ...t, score: 0, playerIdx: 0 }));
    setTeams(freshTeams);
    setActiveTeamIdx(0);
    setDeck(shuffleWords(totalPool));
    setPhase("ready");
  };

  const startTurn = () => {
    const { words, nextDeck } = drawFive(deck);
    setDeck(nextDeck);
    setCardWords(words);
    setGuessedMask([false, false, false, false, false]);
    setTimeLeft(roundSeconds);
    setPhase("play");
  };

  const finishTurn = (finalMask = guessedMask) => {
    const guessedCount = finalMask.filter(Boolean).length;
    const skippedCount = 5 - guessedCount;
    const delta = skipPenalty ? guessedCount - skippedCount : guessedCount;
    setRoundDelta(delta);
    setTeams((prev) =>
      prev.map((t, idx) =>
        idx === activeTeamIdx
          ? { ...t, score: Math.max(0, t.score + delta) }
          : t
      )
    );
    sfx.buzzer();
    haptics.error();
    setPhase("recap");
  };

  useEffect(() => {
    if (phase !== "play" || roundSeconds === 0) return;
    const id = setInterval(() => {
      setTimeLeft((prev) => {
        if (prev <= 1) {
          clearInterval(id);
          finishTurn();
          return 0;
        }
        if (prev <= 6) sfx.tick();
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase, guessedMask, roundSeconds]);

  const toggleWord = (idx: number) => {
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
      const { words, nextDeck } = drawFive(deck);
      setDeck(nextDeck);
      setTeams((prev) =>
        prev.map((t, i) => (i === activeTeamIdx ? { ...t, score: t.score + 5 } : t))
      );
      setCardWords(words);
      setGuessedMask([false, false, false, false, false]);
    }
  };

  const nextTeamOrEnd = () => {
    const winner = targetScore > 0 ? teams.find((t) => t.score >= targetScore) : undefined;
    if (winner) {
      sfx.victory();
      haptics.success();
      setPhase("end");
      return;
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
          disabled={totalPool.length < 5}
          onClick={startMatch}
        >
          <Play className="w-5 h-5" /> Start 30 Seconds →
        </TactileButton>
      );
    } else {
      setStickyBottom(null);
    }
    return () => setStickyBottom(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase, totalPool.length, roundSeconds, targetScore, skipPenalty, teams]);

  if (phase === "setup") {
    return (
      <div className="space-y-4">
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
                      playerIdx: 0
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
                  maxPlayers={6}
                  onChange={(players) => {
                    const next = [...teams];
                    next[idx] = { ...next[idx], players };
                    setTeams(next);
                  }}
                />
              </div>
            ))}
          </div>
        </div>

        <div className="arcade-card p-4 space-y-4">
          <div>
            <p className="text-xs font-bold mb-2" style={{ color: "var(--text-muted)" }}>Ronde-tijd</p>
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

  const activeTeam = teams[activeTeamIdx];
  const activePlayer = activeTeam.players[activeTeam.playerIdx % activeTeam.players.length];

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
                {t.score} {targetScore > 0 ? `/ ${targetScore}` : "pt"}
              </div>
            </div>
          ))}
        </div>

        <div className="arcade-card p-6 text-center space-y-4">
          <span
            className="inline-block text-xs font-extrabold uppercase px-3 py-1 rounded-full"
            style={{ backgroundColor: `${activeTeam.color}25`, color: activeTeam.color }}
          >
            {activeTeam.name}
          </span>
          <h2 className="font-display text-3xl font-bold">{activePlayer} is aan de beurt!</h2>
          <p className="text-sm" style={{ color: "var(--text-muted)" }}>
            Omschrijf de 5 begrippen {roundSeconds > 0 ? `in ${roundSeconds} seconden` : "zonder tijdslimiet"} zonder het woord te noemen.
          </p>
          <TactileButton
            customBg={activeTeam.color}
            customLip="#00000055"
            customFg="#070914"
            className="w-full py-4 text-lg"
            onClick={startTurn}
          >
            <Play className="w-5 h-5" /> Kaart Tonen!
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
              backgroundColor: roundSeconds > 0 && timeLeft <= 5 ? "rgba(255,61,110,0.22)" : "var(--bg-surface-raised)",
              color: roundSeconds > 0 && timeLeft <= 5 ? "#ff3d6e" : "#00d4ff"
            }}
          >
            {roundSeconds > 0 ? `${timeLeft}s` : "∞"}
          </div>
        </div>

        <div className="space-y-2.5">
          {cardWords.map((word, idx) => {
            const done = guessedMask[idx];
            return (
              <button
                key={`${word}-${idx}`}
                type="button"
                onClick={() => toggleWord(idx)}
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

        <TactileButton variant="coral" className="w-full py-3.5" onClick={() => finishTurn()}>
          Beurt afronden →
        </TactileButton>
      </div>
    );
  }

  if (phase === "recap") {
    return (
      <div className="arcade-card p-6 text-center space-y-4">
        <h2 className="font-display text-2xl font-bold">
          {roundSeconds > 0 ? "Tijd is om!" : "Beurt afgerond!"}
        </h2>
        <p className="text-lg font-bold" style={{ color: activeTeam.color }}>
          {activeTeam.name}: {roundDelta >= 0 ? `+${roundDelta}` : roundDelta} punten
        </p>
        <div className="space-y-2">
          {teams.map((t, i) => (
            <div key={i} className="flex justify-between px-4 py-2.5 rounded-xl" style={{ backgroundColor: "var(--bg-input)" }}>
              <span className="font-bold" style={{ color: t.color }}>{t.name}</span>
              <span className="font-display font-bold">
                {t.score} {targetScore > 0 ? `/ ${targetScore}` : "pt"}
              </span>
            </div>
          ))}
        </div>
        <TactileButton variant="cyan" className="w-full py-4 text-lg" onClick={nextTeamOrEnd}>
          <SkipForward className="w-5 h-5" /> Volgende beurt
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
