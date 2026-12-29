import React, { useEffect, useMemo, useRef, useState } from "react";
import { Motion } from "@capacitor/motion";
import { BookOpen, Check, Play, RotateCcw, Smartphone, X } from "lucide-react";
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

export const HeadsUpGame: React.FC<{
  contentVersion?: number;
  onOpenLists: () => void;
  setStickyBottom: (node: React.ReactNode) => void;
}> = ({ contentVersion = 0, onOpenLists, setStickyBottom }) => {
  const [store, setStore] = useState(() => loadContentStore());
  const [duration, setDuration] = useState<number>(60); // 0 = ∞
  const [phase, setPhase] = useState<"setup" | "play" | "recap">("setup");

  const [deck, setDeck] = useState<HeadsUpContentItem[]>([]);
  const [idx, setIdx] = useState(0);
  const [timeLeft, setTimeLeft] = useState(60);
  const [flash, setFlash] = useState<"correct" | "pass" | null>(null);
  const [results, setResults] = useState<Array<{ word: string; guessed: boolean }>>([]);
  const [dragX, setDragX] = useState(0);
  const swipeStartX = useRef<number | null>(null);
  const cooldownRef = useRef(0);

  useEffect(() => {
    setStore(loadContentStore());
  }, [contentVersion]);

  const categories = useMemo(
    () => getCategoriesForGame("headsup", store),
    [store]
  );

  const pool = useMemo(
    () => getEffectivePool<HeadsUpContentItem>("headsup", store),
    [store]
  );

  const startRound = () => {
    const shuffled = [...pool].sort(() => Math.random() - 0.5);
    setDeck(shuffled);
    setIdx(0);
    setResults([]);
    setTimeLeft(duration);
    setFlash(null);
    setDragX(0);
    setPhase("play");
    lockLandscape();
  };

  const exitPlay = () => {
    lockPortrait();
    setPhase("recap");
  };

  const handleAnswer = (guessed: boolean) => {
    const now = Date.now();
    if (now - cooldownRef.current < 650) return;
    cooldownRef.current = now;

    const current = deck[idx % deck.length];
    if (!current) return;

    setResults((prev) => [...prev, { word: current.word, guessed }]);
    setFlash(guessed ? "correct" : "pass");
    if (guessed) {
      sfx.guessed();
      haptics.success();
    } else {
      sfx.wrong();
      haptics.error();
    }
    setTimeout(() => setFlash(null), 400);
    setIdx((i) => i + 1);
  };

  // Unlock back to portrait on unmount
  useEffect(() => {
    return () => {
      lockPortrait();
    };
  }, []);

  // Timer (disabled when duration === 0 / ∞)
  useEffect(() => {
    if (phase !== "play" || duration === 0) return;
    const id = setInterval(() => {
      setTimeLeft((t) => {
        if (t <= 1) {
          clearInterval(id);
          sfx.buzzer();
          lockPortrait();
          setPhase("recap");
          return 0;
        }
        return t - 1;
      });
    }, 1000);
    return () => clearInterval(id);
  }, [phase, duration]);

  // @capacitor/motion tilt listener
  useEffect(() => {
    if (phase !== "play") return;
    let removeHandle: { remove: () => Promise<void> } | null = null;
    let cancelled = false;

    Motion.addListener("accel", (event) => {
      if (cancelled) return;
      const z = event.accelerationIncludingGravity?.z ?? 0;
      if (z > 6.8) {
        handleAnswer(true);
      } else if (z < -6.8) {
        handleAnswer(false);
      }
    })
      .then((handle) => {
        if (cancelled) handle.remove();
        else removeHandle = handle;
      })
      .catch(() => {
        // Swipe & tap fallback remain active
      });

    return () => {
      cancelled = true;
      removeHandle?.remove().catch(() => {});
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase, idx, deck]);

  useEffect(() => {
    if (phase === "setup") {
      setStickyBottom(
        <TactileButton variant="emerald" className="w-full py-4 text-lg" onClick={startRound}>
          <Play className="w-5 h-5" /> Start Guess Who →
        </TactileButton>
      );
    } else {
      setStickyBottom(null);
    }
    return () => setStickyBottom(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase, duration, pool]);

  if (phase === "setup") {
    return (
      <div className="space-y-4">
        <div className="arcade-card p-4 space-y-2.5">
          <div className="flex items-center gap-2 text-emerald-400 font-bold text-sm">
            <Smartphone className="w-4 h-4" /> Zo werkt Guess Who:
          </div>
          <p className="text-xs leading-relaxed" style={{ color: "var(--text-muted)" }}>
            Het scherm draait automatisch naar <strong>landscape</strong>. Kantel naar voren voor <strong>Goed (+1)</strong> of naar achteren voor <strong>Pas</strong> — óf <strong>swipe naar rechts/links</strong> (of tik links/rechts).
          </p>
        </div>

        <div className="arcade-card p-4 space-y-4">
          <div>
            <p className="text-xs font-bold mb-2" style={{ color: "var(--text-muted)" }}>Speelduur</p>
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

  if (phase === "play") {
    const current = deck[idx % deck.length];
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
            Score: {results.filter((r) => r.guessed).length}
          </span>
          <span className="font-display text-2xl font-bold text-white bg-white/10 px-4 py-1 rounded-full">
            {duration > 0 ? `${timeLeft}s` : "∞"}
          </span>
          <button
            type="button"
            onClick={exitPlay}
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
              {current?.category}
            </span>
            <h2 className="font-display text-4xl sm:text-6xl font-bold text-white mt-2">
              {flash === "correct" ? "GOED!" : flash === "pass" ? "PAS!" : current?.word}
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
          Kantel of swipe naar rechts = Goed · Kantel of swipe naar links = Pas
        </div>
      </div>
    );
  }

  const score = results.filter((r) => r.guessed).length;
  return (
    <div className="arcade-card p-6 space-y-4">
      <div className="text-center">
        <h2 className="font-display text-3xl font-bold text-emerald-400">{score} goed geraden!</h2>
        <p className="text-xs mt-1" style={{ color: "var(--text-muted)" }}>
          Overzicht van deze ronde ({results.length} kaarten)
        </p>
      </div>

      <div className="space-y-1.5 max-h-64 overflow-y-auto">
        {results.map((r, i) => (
          <div
            key={i}
            className="flex items-center justify-between px-3.5 py-2 rounded-xl text-sm font-bold"
            style={{ backgroundColor: "var(--bg-input)" }}
          >
            <span>{r.word}</span>
            {r.guessed ? (
              <Check className="w-4 h-4 text-emerald-400" />
            ) : (
              <X className="w-4 h-4 text-rose-400" />
            )}
          </div>
        ))}
      </div>

      <TactileButton variant="emerald" className="w-full py-4" onClick={() => setPhase("setup")}>
        <RotateCcw className="w-5 h-5" /> Opnieuw spelen
      </TactileButton>
    </div>
  );
};
