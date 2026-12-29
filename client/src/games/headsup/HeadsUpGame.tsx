import React, { useEffect, useMemo, useRef, useState } from "react";
import { Motion } from "@capacitor/motion";
import { Check, Play, RotateCcw, Smartphone, X } from "lucide-react";
import headsupData from "../../content/headsup.json";
import { CustomContentAccordion } from "../../components/CustomContentAccordion";
import { SegmentedControl } from "../../components/SegmentedControl";
import { TactileButton } from "../../components/TactileButton";
import { sfx } from "../../lib/audio";
import { haptics } from "../../lib/haptics";
import { loadCustomItems, saveCustomItems } from "../../lib/storage";

interface CardItem {
  id: string;
  word: string;
  category: string;
}

export const HeadsUpGame: React.FC<{
  setStickyBottom: (node: React.ReactNode) => void;
}> = ({ setStickyBottom }) => {
  const categories = useMemo(
    () => ["Alle", ...Array.from(new Set(headsupData.map((d) => d.category)))],
    []
  );
  const [selectedCat, setSelectedCat] = useState("Alle");
  const [duration, setDuration] = useState(60);
  const [customCards, setCustomCards] = useState<string[]>(() => loadCustomItems<string>("headsup"));
  const [phase, setPhase] = useState<"setup" | "play" | "recap">("setup");

  const [deck, setDeck] = useState<CardItem[]>([]);
  const [idx, setIdx] = useState(0);
  const [timeLeft, setTimeLeft] = useState(60);
  const [flash, setFlash] = useState<"correct" | "pass" | null>(null);
  const [results, setResults] = useState<Array<{ word: string; guessed: boolean }>>([]);
  const cooldownRef = useRef(0);

  const pool = useMemo(() => {
    const customMapped = customCards.map((w, i) => ({ id: `hu_c_${i}`, word: w, category: "Eigen" }));
    const base = selectedCat === "Alle" ? headsupData : headsupData.filter((d) => d.category === selectedCat);
    return [...base, ...customMapped];
  }, [selectedCat, customCards]);

  const startRound = () => {
    const shuffled = [...pool].sort(() => Math.random() - 0.5);
    setDeck(shuffled);
    setIdx(0);
    setResults([]);
    setTimeLeft(duration);
    setFlash(null);
    setPhase("play");
    try {
      (screen.orientation as unknown as { lock?: (o: string) => Promise<void> })?.lock?.("landscape")?.catch(() => {});
    } catch {
      // ignore
    }
  };

  const exitPlay = () => {
    try {
      (screen.orientation as unknown as { unlock?: () => void })?.unlock?.();
    } catch {
      // ignore
    }
    setPhase("setup");
  };

  const handleAnswer = (guessed: boolean) => {
    const now = Date.now();
    if (now - cooldownRef.current < 850) return;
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
    setTimeout(() => setFlash(null), 420);
    setIdx((i) => i + 1);
  };

  // Timer
  useEffect(() => {
    if (phase !== "play") return;
    const id = setInterval(() => {
      setTimeLeft((t) => {
        if (t <= 1) {
          clearInterval(id);
          sfx.buzzer();
          setPhase("recap");
          try {
            (screen.orientation as unknown as { unlock?: () => void })?.unlock?.();
          } catch {
            // ignore
          }
          return 0;
        }
        return t - 1;
      });
    }, 1000);
    return () => clearInterval(id);
  }, [phase]);

  // @capacitor/motion tilt listener
  useEffect(() => {
    if (phase !== "play") return;
    let removeHandle: { remove: () => Promise<void> } | null = null;
    let cancelled = false;

    Motion.addListener("accel", (event) => {
      if (cancelled) return;
      // When phone is held upright against forehead in landscape, z-axis tilts:
      // Forward tilt (nod down) -> positive z > 6.8, Backward tilt -> negative z < -6.8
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
        // Browser fallback tap zones remain active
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
          <Play className="w-5 h-5" /> Start Voorhoofd-Raadspel →
        </TactileButton>
      );
    } else {
      setStickyBottom(null);
    }
    return () => setStickyBottom(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase, selectedCat, duration, pool]);

  if (phase === "setup") {
    return (
      <div className="space-y-4">
        <div className="arcade-card p-4 space-y-3">
          <div className="flex items-center gap-2 text-emerald-400 font-bold text-sm">
            <Smartphone className="w-4 h-4" /> Zo werkt het:
          </div>
          <p className="text-xs leading-relaxed" style={{ color: "var(--text-muted)" }}>
            Houd je telefoon horizontaal tegen je voorhoofd. Kantel naar voren voor <strong>Goed (+1)</strong> of naar achteren voor <strong>Pas</strong> (of tik links/rechts in de browser).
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
                { value: 90, label: "90 sec" }
              ]}
            />
          </div>

          <div>
            <p className="text-xs font-bold mb-2" style={{ color: "var(--text-muted)" }}>Categorie</p>
            <div className="flex flex-wrap gap-2">
              {categories.map((cat) => {
                const active = cat === selectedCat;
                return (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => {
                      sfx.tap();
                      setSelectedCat(cat);
                    }}
                    className="px-3 py-1.5 rounded-full text-xs font-bold border cursor-pointer"
                    style={
                      active
                        ? { backgroundColor: "#00e67625", borderColor: "#00e676", color: "#00e676" }
                        : { backgroundColor: "transparent", borderColor: "var(--border-glass)", color: "var(--text-muted)" }
                    }
                  >
                    {cat}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        <CustomContentAccordion
          title="Eigen raadwoorden"
          placeholder="Bijv. Sinterklaas"
          items={customCards}
          accent="#00e676"
          onAdd={(w) => {
            const next = [...customCards, w];
            setCustomCards(next);
            saveCustomItems("headsup", next);
          }}
          onRemove={(i) => {
            const next = customCards.filter((_, idx2) => idx2 !== i);
            setCustomCards(next);
            saveCustomItems("headsup", next);
          }}
        />
      </div>
    );
  }

  if (phase === "play") {
    const current = deck[idx % deck.length];
    return (
      <div
        className="fixed inset-0 z-50 flex flex-col justify-between p-4 select-none transition-colors"
        style={{
          backgroundColor:
            flash === "correct"
              ? "#00b85c"
              : flash === "pass"
              ? "#e62958"
              : "#070914"
        }}
      >
        <div className="flex items-center justify-between safe-top">
          <span className="font-display text-lg font-bold text-emerald-400">
            Score: {results.filter((r) => r.guessed).length}
          </span>
          <span className="font-display text-2xl font-bold text-white bg-white/10 px-4 py-1 rounded-full">
            {timeLeft}s
          </span>
          <button
            type="button"
            onClick={exitPlay}
            className="px-3 py-1.5 rounded-xl bg-white/10 text-white text-xs font-bold cursor-pointer"
          >
            Stop
          </button>
        </div>

        <div className="flex-1 flex items-center justify-center relative">
          {/* Browser / fallback left-right tap zones */}
          <button
            type="button"
            aria-label="Pas"
            onClick={() => handleAnswer(false)}
            className="absolute left-0 top-0 bottom-0 w-1/3 flex items-center justify-start pl-4 opacity-40 hover:opacity-80 cursor-pointer"
          >
            <span className="px-3 py-2 rounded-xl bg-rose-500/30 text-rose-200 text-xs font-bold">
              ◀ PAS
            </span>
          </button>

          <div className="text-center px-6 pointer-events-none">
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
            className="absolute right-0 top-0 bottom-0 w-1/3 flex items-center justify-end pr-4 opacity-40 hover:opacity-80 cursor-pointer"
          >
            <span className="px-3 py-2 rounded-xl bg-emerald-500/30 text-emerald-200 text-xs font-bold">
              GOED ▶
            </span>
          </button>
        </div>

        <div className="text-center text-xs text-slate-400 safe-bottom">
          Kantel naar voren = Goed · Kantel naar achteren = Pas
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
