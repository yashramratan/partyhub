import React, { useEffect, useMemo, useRef, useState } from "react";
import { BookOpen, Check, Play, RotateCcw, SkipForward, Smartphone, X } from "lucide-react";
import { PlayerChips } from "../../components/PlayerChips";
import { SegmentedControl } from "../../components/SegmentedControl";
import { TactileButton } from "../../components/TactileButton";
import { sfx } from "../../lib/audio";
import {
  getCategoriesForGame,
  getEffectivePool,
  loadContentStore,
  toggleCategoryInStore,
  type HeadsUpContentItem
} from "../../lib/contentStore";
import { haptics } from "../../lib/haptics";
import { lockLandscape, lockPortrait } from "../../lib/orientation";
import { ShuffleBag } from "../../lib/shuffleBag";

interface ReviewEntry {
  word: string;
  guessed: boolean;
  isLastOpen?: boolean;
}

export const HeadsUpGame: React.FC<{
  contentVersion?: number;
  onOpenLists: () => void;
  setStickyBottom: (node: React.ReactNode) => void;
}> = ({ contentVersion = 0, onOpenLists, setStickyBottom }) => {
  const [store, setStore] = useState(() => loadContentStore());
  const [duration, setDuration] = useState<number>(60); // 0 = ∞
  const [players, setPlayers] = useState<string[]>(["Speler 1", "Speler 2"]);
  const [extraSecondsMap, setExtraSecondsMap] = useState<Record<string, number>>({});
  const [scores, setScores] = useState<Record<string, number>>({});
  const [activePlayerIdx, setActivePlayerIdx] = useState(0);
  const [phase, setPhase] = useState<"setup" | "ready" | "play" | "review" | "recap">("setup");

  const [currentCard, setCurrentCard] = useState<HeadsUpContentItem | null>(null);
  const [timeLeft, setTimeLeft] = useState(60);
  const [flash, setFlash] = useState<"correct" | "pass" | null>(null);
  const [results, setResults] = useState<ReviewEntry[]>([]);
  const [lastTurnScore, setLastTurnScore] = useState(0);
  const [dragX, setDragX] = useState(0);
  const swipeStartX = useRef<number | null>(null);
  const cooldownRef = useRef(0);
  const bagRef = useRef<ShuffleBag<HeadsUpContentItem> | null>(null);

  useEffect(() => {
    setStore(loadContentStore());
  }, [contentVersion]);

  const categories = useMemo(() => getCategoriesForGame("headsup", store), [store]);
  const pool = useMemo(() => getEffectivePool<HeadsUpContentItem>("headsup", store), [store]);

  useEffect(() => {
    bagRef.current = new ShuffleBag<HeadsUpContentItem>(pool, (item) => item.id);
  }, [pool]);

  const drawNextCard = (): HeadsUpContentItem | null => {
    if (pool.length === 0) return null;
    if (!bagRef.current) {
      bagRef.current = new ShuffleBag<HeadsUpContentItem>(pool, (item) => item.id);
    }
    return bagRef.current.next();
  };

  const activePlayer = players[activePlayerIdx % Math.max(1, players.length)] ?? "Speler 1";
  const activeExtra = extraSecondsMap[activePlayer] ?? 0;
  const activeTurnDuration = duration === 0 ? 0 : duration + activeExtra;

  const startMatch = () => {
    const fresh: Record<string, number> = {};
    players.forEach((p) => {
      fresh[p] = 0;
    });
    setScores(fresh);
    setActivePlayerIdx(0);
    setPhase("ready");
  };

  const startTurn = () => {
    const first = drawNextCard();
    setCurrentCard(first);
    setResults([]);
    setTimeLeft(activeTurnDuration);
    setFlash(null);
    setDragX(0);
    setPhase("play");
    lockLandscape();
  };

  const finishTurnToReview = (finalResults?: ReviewEntry[], openCard?: HeadsUpContentItem | null) => {
    lockPortrait();
    const list = [...(finalResults ?? results)];
    const open = openCard !== undefined ? openCard : currentCard;
    if (open) {
      list.push({ word: open.word, guessed: false, isLastOpen: true });
    }
    setResults(list);
    setPhase("review");
  };

  const handleAnswer = (guessed: boolean) => {
    const now = Date.now();
    if (now - cooldownRef.current < 550) return;
    cooldownRef.current = now;

    if (!currentCard) return;

    const nextResults = [...results, { word: currentCard.word, guessed }];
    setResults(nextResults);
    setFlash(guessed ? "correct" : "pass");
    if (guessed) {
      sfx.guessed();
      haptics.success();
    } else {
      sfx.wrong();
      haptics.error();
    }
    setTimeout(() => setFlash(null), 350);
    setCurrentCard(drawNextCard());
  };

  useEffect(() => {
    return () => {
      lockPortrait();
    };
  }, []);

  useEffect(() => {
    if (phase !== "play" || activeTurnDuration === 0) return;
    const id = setInterval(() => {
      setTimeLeft((t) => {
        if (t <= 1) {
          clearInterval(id);
          sfx.buzzer();
          finishTurnToReview();
          return 0;
        }
        return t - 1;
      });
    }, 1000);
    return () => clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase, activeTurnDuration, results, currentCard]);

  useEffect(() => {
    if (phase === "setup") {
      setStickyBottom(
        <TactileButton
          variant="emerald"
          className="w-full py-4 text-lg"
          disabled={pool.length === 0 || players.length < 1}
          onClick={startMatch}
        >
          <Play className="w-5 h-5" /> Start Guess Who →
        </TactileButton>
      );
    } else {
      setStickyBottom(null);
    }
    return () => setStickyBottom(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase, duration, pool.length, players, extraSecondsMap]);

  if (phase === "setup") {
    return (
      <div className="space-y-4">
        <div className="arcade-card p-4 space-y-2.5">
          <div className="flex items-center gap-2 text-emerald-400 font-bold text-sm">
            <Smartphone className="w-4 h-4" /> Zo werkt Guess Who:
          </div>
          <p className="text-xs leading-relaxed" style={{ color: "var(--text-muted)" }}>
            Het scherm draait automatisch naar <strong>landscape</strong>. <strong>Swipe naar rechts</strong> (of tik rechts) voor <strong>Goed (+1)</strong> en <strong>swipe naar links</strong> (of tik links) voor <strong>Pas</strong>.
          </p>
        </div>

        <div className="arcade-card p-4 space-y-3">
          <h3 className="font-display font-bold text-base">Spelers ({players.length}/20)</h3>
          <PlayerChips
            players={players}
            onChange={setPlayers}
            minPlayers={1}
            maxPlayers={20}
            accent="#00e676"
          />
          {duration > 0 && (
            <div className="space-y-2 pt-2 max-h-60 overflow-y-auto">
              <p className="text-xs font-bold" style={{ color: "var(--text-muted)" }}>
                Extra tijd per speler (basis {duration}s)
              </p>
              {players.map((p) => (
                <div key={p} className="flex items-center justify-between gap-2 text-xs font-bold">
                  <span className="truncate">{p} ({duration + (extraSecondsMap[p] ?? 0)}s)</span>
                  <div className="flex gap-1 shrink-0">
                    {[0, 15, 30].map((extra) => {
                      const active = (extraSecondsMap[p] ?? 0) === extra;
                      return (
                        <button
                          key={extra}
                          type="button"
                          onClick={() => {
                            sfx.tap();
                            setExtraSecondsMap((prev) => ({ ...prev, [p]: extra }));
                          }}
                          className="px-2 py-1 rounded-lg border cursor-pointer"
                          style={
                            active
                              ? { backgroundColor: "#00e67628", borderColor: "#00e676", color: "#00e676" }
                              : { borderColor: "var(--border-glass)", color: "var(--text-muted)" }
                          }
                        >
                          +{extra}s
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="arcade-card p-4 space-y-4">
          <div>
            <p className="text-xs font-bold mb-2" style={{ color: "var(--text-muted)" }}>Basis speelduur</p>
            <SegmentedControl
              accent="#00e676"
              value={duration}
              onChange={setDuration}
              options={[
                { value: 45, label: "45 sec" },
                { value: 60, label: "60 sec" },
                { value: 90, label: "90 sec" },
                { value: 0, label: "∞" }
              ]}
            />
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <p className="text-xs font-bold" style={{ color: "var(--text-muted)" }}>
                Categorieën ({pool.length} woorden actief)
              </p>
              <button
                type="button"
                onClick={onOpenLists}
                className="inline-flex items-center gap-1 text-xs font-bold text-emerald-400 cursor-pointer"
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
                    setStore(toggleCategoryInStore(store, "headsup", cat.name));
                  }}
                  className="px-3 py-1.5 rounded-full text-xs font-bold border cursor-pointer"
                  style={
                    cat.enabled
                      ? { backgroundColor: "#00e67625", borderColor: "#00e676", color: "#00e676" }
                      : { backgroundColor: "transparent", borderColor: "var(--border-glass)", color: "var(--text-muted)", opacity: 0.55 }
                  }
                >
                  {cat.name} ({cat.count})
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (phase === "ready") {
    return (
      <div className="arcade-card p-6 text-center space-y-4">
        <span className="inline-block text-xs font-extrabold uppercase px-3 py-1 rounded-full bg-emerald-500/20 text-emerald-400">
          {activeTurnDuration > 0 ? `${activeTurnDuration} seconden` : "Geen tijdslimiet"}
        </span>
        <h2 className="font-display text-3xl font-bold">{activePlayer} is aan de beurt!</h2>
        <p className="text-sm" style={{ color: "var(--text-muted)" }}>
          Zet de telefoon op je voorhoofd. Swipe rechts = Goed, swipe links = Pas.
        </p>
        <TactileButton variant="emerald" className="w-full py-4 text-lg" onClick={startTurn}>
          <Play className="w-5 h-5" /> Start beurt!
        </TactileButton>
        <button
          type="button"
          onClick={() => setPhase("setup")}
          className="text-xs font-bold underline cursor-pointer"
          style={{ color: "var(--text-muted)" }}
        >
          Terug naar setup
        </button>
      </div>
    );
  }

  if (phase === "play") {
    return (
      <div
        className="fixed inset-0 z-50 flex flex-col justify-between p-4 select-none transition-colors touch-pan-y"
        style={{
          backgroundColor:
            flash === "correct"
              ? "#00b85c"
              : flash === "pass"
              ? "#e62958"
              : dragX > 45
              ? "rgba(0, 184, 92, 0.35)"
              : dragX < -45
              ? "rgba(230, 41, 88, 0.35)"
              : "#070914"
        }}
        onPointerDown={(e) => {
          swipeStartX.current = e.clientX;
        }}
        onPointerMove={(e) => {
          if (swipeStartX.current === null) return;
          setDragX(e.clientX - swipeStartX.current);
        }}
        onPointerUp={() => {
          if (swipeStartX.current !== null) {
            if (dragX > 75) handleAnswer(true);
            else if (dragX < -75) handleAnswer(false);
          }
          swipeStartX.current = null;
          setDragX(0);
        }}
        onPointerCancel={() => {
          swipeStartX.current = null;
          setDragX(0);
        }}
      >
        <div className="flex items-center justify-between safe-top">
          <span className="font-display text-lg font-bold text-emerald-400">
            {activePlayer}: {results.filter((r) => r.guessed).length}
          </span>
          <span className="font-display text-2xl font-bold text-white bg-white/10 px-4 py-1 rounded-full">
            {activeTurnDuration > 0 ? `${timeLeft}s` : "∞"}
          </span>
          <button
            type="button"
            onClick={() => finishTurnToReview()}
            className="px-3.5 py-1.5 rounded-xl bg-white/15 text-white text-xs font-bold cursor-pointer"
          >
            Stop & Overzicht
          </button>
        </div>

        <div className="flex-1 flex items-center justify-center relative">
          <button
            type="button"
            aria-label="Pas"
            onClick={() => handleAnswer(false)}
            className="absolute left-0 top-0 bottom-0 w-1/4 flex items-center justify-start pl-3 opacity-50 hover:opacity-90 cursor-pointer"
          >
            <span className="px-3 py-2 rounded-xl bg-rose-500/30 text-rose-200 text-xs font-bold">
              ◀ PAS
            </span>
          </button>

          <div
            className="text-center px-6 pointer-events-none transition-transform"
            style={{ transform: `translateX(${Math.max(-80, Math.min(80, dragX * 0.45))}px)` }}
          >
            <span className="text-xs uppercase tracking-widest text-slate-400 font-bold">
              {currentCard?.category}
            </span>
            <h2 className="font-display text-4xl sm:text-6xl font-bold text-white mt-2">
              {flash === "correct" ? "GOED!" : flash === "pass" ? "PAS!" : currentCard?.word}
            </h2>
          </div>

          <button
            type="button"
            aria-label="Goed"
            onClick={() => handleAnswer(true)}
            className="absolute right-0 top-0 bottom-0 w-1/4 flex items-center justify-end pr-3 opacity-50 hover:opacity-90 cursor-pointer"
          >
            <span className="px-3 py-2 rounded-xl bg-emerald-500/30 text-emerald-200 text-xs font-bold">
              GOED ▶
            </span>
          </button>
        </div>

        <div className="text-center text-xs text-slate-400 safe-bottom">
          Swipe naar rechts = Goed · Swipe naar links = Pas (of tik links/rechts)
        </div>
      </div>
    );
  }

  if (phase === "review") {
    const score = results.filter((r) => r.guessed).length;
    return (
      <div className="arcade-card p-5 space-y-4">
        <div className="text-center">
          <h2 className="font-display text-2xl font-bold">Toch goed? Controleer de kaarten</h2>
          <p className="text-xs mt-1" style={{ color: "var(--text-muted)" }}>
            Tik per woord om verkeerd geswipete kaarten te corrigeren ({score} goed).
          </p>
        </div>

        <div className="space-y-1.5 max-h-72 overflow-y-auto">
          {results.map((r, i) => (
            <button
              key={`${r.word}-${i}`}
              type="button"
              onClick={() => {
                sfx.tap();
                setResults((prev) =>
                  prev.map((item, idx) => (idx === i ? { ...item, guessed: !item.guessed } : item))
                );
              }}
              className="w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl text-sm font-bold border cursor-pointer"
              style={{
                backgroundColor: r.guessed ? "rgba(0, 230, 118, 0.16)" : "var(--bg-input)",
                borderColor: r.guessed ? "#00e676" : "var(--border-glass)"
              }}
            >
              <span>
                {r.word}
                {r.isLastOpen && (
                  <span className="ml-2 text-[10px] uppercase text-amber-400">laatste kaart</span>
                )}
              </span>
              {r.guessed ? (
                <Check className="w-4 h-4 text-emerald-400 shrink-0" />
              ) : (
                <X className="w-4 h-4 text-rose-400 shrink-0" />
              )}
            </button>
          ))}
        </div>

        <TactileButton
          variant="emerald"
          className="w-full py-4 text-lg"
          onClick={() => {
            sfx.guessed();
            setLastTurnScore(score);
            setScores((prev) => ({ ...prev, [activePlayer]: (prev[activePlayer] ?? 0) + score }));
            setPhase("recap");
          }}
        >
          Bevestig score ({score} pt) →
        </TactileButton>
      </div>
    );
  }

  const ranked = [...players].sort((a, b) => (scores[b] ?? 0) - (scores[a] ?? 0));
  return (
    <div className="arcade-card p-6 space-y-4">
      <div className="text-center">
        <h2 className="font-display text-3xl font-bold text-emerald-400">
          {activePlayer}: +{lastTurnScore} pt!
        </h2>
        <p className="text-xs mt-1" style={{ color: "var(--text-muted)" }}>
          Tussenstand na {results.length} kaarten
        </p>
      </div>

      <div className="space-y-1.5 max-h-60 overflow-y-auto">
        {ranked.map((name, i) => (
          <div
            key={name}
            className="flex items-center justify-between px-3.5 py-2 rounded-xl text-sm font-bold"
            style={{ backgroundColor: "var(--bg-input)" }}
          >
            <span>#{i + 1} {name}</span>
            <span className="font-display text-emerald-400">{scores[name] ?? 0} pt</span>
          </div>
        ))}
      </div>

      <TactileButton
        variant="emerald"
        className="w-full py-4"
        onClick={() => {
          setActivePlayerIdx((i) => (i + 1) % Math.max(1, players.length));
          setPhase("ready");
        }}
      >
        <SkipForward className="w-5 h-5" /> Volgende speler
      </TactileButton>
      <TactileButton variant="neutral" className="w-full" onClick={() => setPhase("setup")}>
        <RotateCcw className="w-4 h-4" /> Terug naar setup
      </TactileButton>
    </div>
  );
};
