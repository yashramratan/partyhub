import React, { useEffect, useMemo, useRef, useState } from "react";
import { BookOpen, Check, Eye, EyeOff, Play, Plus, RotateCcw, Trophy, WifiOff } from "lucide-react";
import type { Socket } from "socket.io-client";
import { HostLiveControls } from "../../components/HostLiveControls";
import { OnlineLobbyPanel } from "../../components/OnlineLobbyPanel";
import { PlayerChips } from "../../components/PlayerChips";
import { SegmentedControl } from "../../components/SegmentedControl";
import { TactileButton } from "../../components/TactileButton";
import { PLAYER_MARKER_COLORS, WavelengthDial } from "../../components/WavelengthDial";
import { sfx } from "../../lib/audio";
import {
  addCustomItemToStore,
  getCategoriesForGame,
  getEffectivePool,
  loadContentStore,
  type WavelengthContentItem
} from "../../lib/contentStore";
import { haptics } from "../../lib/haptics";
import { cryptoRandomInt, ShuffleBag } from "../../lib/shuffleBag";
import type { HostSecretPayload, RoomSnapshot } from "../../lib/socket";

interface WavelengthState {
  roundId: number;
  maxRounds: number | null;
  finished: boolean;
  mode: "group" | "1v1";
  themes: string[];
  phase: "clue" | "guess" | "reveal";
  theme: string;
  leftLabel: string;
  rightLabel: string;
  psychicPlayerId: string;
  psychicName: string;
  activeGuesserIds: string[];
  activeGuesserNames: string[];
  hint: string | null;
  guessValue: number;
  lockedPlayerIds: string[];
  playerGuesses: Array<{
    playerId: string;
    playerName: string;
    value: number;
    locked: boolean;
    points?: number;
  }>;
  revealedTarget: number | null;
  pointsAwarded: number | null;
}

export const WavelengthGame: React.FC<{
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
  const [onlineMode, setOnlineMode] = useState<"group" | "1v1">("group");
  const [maxRounds, setMaxRounds] = useState<number>(0); // 0 = ∞
  const [selectedThemes, setSelectedThemes] = useState<string[]>([]);
  const [showAddTheme, setShowAddTheme] = useState(false);
  const [newThemeName, setNewThemeName] = useState("");
  const [newLeft, setNewLeft] = useState("");
  const [newRight, setNewRight] = useState("");

  const [hintInput, setHintInput] = useState("");
  const [showTarget, setShowTarget] = useState(false);
  const [hostGuess, setHostGuess] = useState(50);

  // Offline Pass-and-Play state
  const [offlinePlayers, setOfflinePlayers] = useState<string[]>(["Sanne", "Bram", "Lisa"]);
  const [offlineScores, setOfflineScores] = useState<Record<string, number>>({});
  const [offlinePhase, setOfflinePhase] = useState<"setup" | "clue" | "guess" | "reveal">("setup");
  const [offlineRound, setOfflineRound] = useState(1);
  const [offlineCard, setOfflineCard] = useState<WavelengthContentItem | null>(null);
  const [offlineTarget, setOfflineTarget] = useState(50);
  const [offlineTargetVisible, setOfflineTargetVisible] = useState(false);
  const [offlineHint, setOfflineHint] = useState("");
  const [offlineGuess, setOfflineGuess] = useState(50);
  const [offlinePoints, setOfflinePoints] = useState(0);

  const [store, setStore] = useState(() => loadContentStore());
  useEffect(() => {
    setStore(loadContentStore());
  }, [contentVersion]);

  const themeCategories = useMemo(
    () => getCategoriesForGame("wavelength", store),
    [store]
  );

  const pool = useMemo(
    () => getEffectivePool<WavelengthContentItem>("wavelength", store, selectedThemes),
    [store, selectedThemes]
  );

  useEffect(() => {
    if (playMode === "online" && serverOnline && !room) onCreateOrEnsureRoom();
  }, [playMode, serverOnline, room, onCreateOrEnsureRoom]);

  const gState =
    playMode === "online" && room?.activeGame === "wavelength"
      ? (room.gameState as WavelengthState | null)
      : null;

  useEffect(() => {
    setHintInput("");
    setShowTarget(false);
    setHostGuess(50);
  }, [gState?.roundId]);

  const offlineCardBagRef = useRef<ShuffleBag<WavelengthContentItem> | null>(null);

  const startOfflineRound = (roundNum = 1) => {
    if (!offlineCardBagRef.current) {
      offlineCardBagRef.current = new ShuffleBag(pool, (it) => it.id);
    }
    const item = offlineCardBagRef.current.next();
    setOfflineCard(item);
    setOfflineRound(roundNum);
    setOfflineTarget(8 + cryptoRandomInt(85));
    setOfflineTargetVisible(false);
    setOfflineHint("");
    setOfflineGuess(50);
    setOfflinePoints(0);
    if (roundNum === 1) {
      const initScores: Record<string, number> = {};
      offlinePlayers.forEach((p) => {
        initScores[p] = 0;
      });
      setOfflineScores(initScores);
    }
    setOfflinePhase("clue");
  };

  useEffect(() => {
    if (playMode === "offline") {
      if (offlinePhase === "setup") {
        setStickyBottom(
          <TactileButton
            customBg="#14b8a6"
            customLip="#0f766e"
            customFg="#ffffff"
            className="w-full py-4 text-lg"
            disabled={offlinePlayers.length < 2}
            onClick={() => startOfflineRound(1)}
          >
            <Play className="w-5 h-5" /> Start Offline Wavelength →
          </TactileButton>
        );
      } else {
        setStickyBottom(null);
      }
      return () => setStickyBottom(null);
    }

    if (!gState && room) {
      const minPlayers = onlineMode === "1v1" ? 3 : 2;
      const ready = room.players.length >= minPlayers;
      setStickyBottom(
        <TactileButton
          customBg="#14b8a6"
          customLip="#0f766e"
          customFg="#ffffff"
          className="w-full py-4 text-lg"
          disabled={!serverOnline || !ready}
          onClick={() =>
            socket?.emit("select_game", {
              code: room.code,
              game: "wavelength",
              options: {
                mode: onlineMode,
                themes: selectedThemes,
                maxRounds,
                customPool: pool
              }
            })
          }
        >
          <Play className="w-5 h-5" />
          {!ready ? `Min. ${minPlayers} spelers nodig...` : "Start Wavelength →"}
        </TactileButton>
      );
    } else {
      setStickyBottom(null);
    }
    return () => setStickyBottom(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playMode, offlinePhase, offlinePlayers, gState, room, serverOnline, onlineMode, selectedThemes, maxRounds, pool, socket]);

  const handleCreateCustomTheme = (e: React.FormEvent) => {
    e.preventDefault();
    const tName = newThemeName.trim();
    const l = newLeft.trim();
    const r = newRight.trim();
    if (!tName || !l || !r) return;
    const next = addCustomItemToStore(store, "wavelength", {
      theme: tName,
      left: l,
      right: r
    });
    setStore(next);
    setSelectedThemes((prev) => (prev.includes(tName) ? prev : [...prev, tName]));
    setNewLeft("");
    setNewRight("");
    sfx.guessed();
    haptics.light();
  };

  const themeSelectorCard = (
    <div className="arcade-card p-4 space-y-3">
      <div className="flex items-center justify-between gap-2">
        <p className="text-xs font-bold" style={{ color: "var(--text-muted)" }}>
          Thema&apos;s ({pool.length} paren actief)
        </p>
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={() => setShowAddTheme((v) => !v)}
            className="inline-flex items-center gap-1 text-xs font-bold text-teal-400 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" /> Eigen thema
          </button>
          <button
            type="button"
            onClick={onOpenLists}
            className="inline-flex items-center gap-1 text-xs font-bold cursor-pointer"
            style={{ color: "var(--text-muted)" }}
          >
            <BookOpen className="w-3.5 h-3.5" /> Lijsten
          </button>
        </div>
      </div>

      <div className="flex flex-wrap gap-1.5">
        <button
          type="button"
          onClick={() => setSelectedThemes([])}
          className="px-3 py-1.5 rounded-full text-xs font-bold border cursor-pointer"
          style={
            selectedThemes.length === 0
              ? { backgroundColor: "#14b8a628", borderColor: "#14b8a6", color: "#2dd4bf" }
              : { backgroundColor: "transparent", borderColor: "var(--border-glass)", color: "var(--text-muted)" }
          }
        >
          Alles
        </button>
        {themeCategories.map((cat) => {
          const active = selectedThemes.includes(cat.name);
          return (
            <button
              key={cat.name}
              type="button"
              onClick={() => {
                sfx.tap();
                setSelectedThemes((prev) =>
                  prev.includes(cat.name)
                    ? prev.filter((t) => t !== cat.name)
                    : [...prev, cat.name]
                );
              }}
              className="px-3 py-1.5 rounded-full text-xs font-bold border cursor-pointer"
              style={
                active
                  ? { backgroundColor: "#14b8a628", borderColor: "#14b8a6", color: "#2dd4bf" }
                  : { backgroundColor: "transparent", borderColor: "var(--border-glass)", color: "var(--text-muted)" }
              }
            >
              {cat.name} ({cat.count})
            </button>
          );
        })}
      </div>

      {showAddTheme && (
        <form onSubmit={handleCreateCustomTheme} className="p-3 rounded-2xl border space-y-2" style={{ backgroundColor: "var(--bg-input)", borderColor: "var(--border-glass)" }}>
          <div className="text-xs font-bold text-teal-400">+ Eigen thema & uitersten-paar toevoegen</div>
          <input
            type="text"
            value={newThemeName}
            onChange={(e) => setNewThemeName(e.target.value)}
            placeholder="Themanaam (bijv. Voetbal)"
            className="w-full px-3 py-2 rounded-xl border text-xs font-bold outline-none"
            style={{ backgroundColor: "var(--bg-surface)", borderColor: "var(--border-glass)" }}
          />
          <div className="grid grid-cols-2 gap-2">
            <input
              type="text"
              value={newLeft}
              onChange={(e) => setNewLeft(e.target.value)}
              placeholder="Links (bijv. Bankzitter)"
              className="w-full px-3 py-2 rounded-xl border text-xs font-bold outline-none"
              style={{ backgroundColor: "var(--bg-surface)", borderColor: "var(--border-glass)" }}
            />
            <input
              type="text"
              value={newRight}
              onChange={(e) => setNewRight(e.target.value)}
              placeholder="Rechts (bijv. Wereldtop)"
              className="w-full px-3 py-2 rounded-xl border text-xs font-bold outline-none"
              style={{ backgroundColor: "var(--bg-surface)", borderColor: "var(--border-glass)" }}
            />
          </div>
          <TactileButton
            type="submit"
            customBg="#14b8a6"
            customLip="#0f766e"
            customFg="#ffffff"
            className="w-full"
          >
            <Plus className="w-4 h-4" /> Paar opslaan in thema
          </TactileButton>
        </form>
      )}
    </div>
  );

  // --- OFFLINE PASS & PLAY ---
  if (playMode === "offline") {
    if (offlinePhase === "setup") {
      return (
        <div className="space-y-4">
          <SegmentedControl
            accent="#14b8a6"
            value={playMode}
            onChange={setPlayMode}
            options={[
              { value: "online", label: "Online (TV + /play)" },
              { value: "offline", label: "Offline (1 telefoon)" }
            ]}
          />
          <div className="arcade-card p-4 space-y-3">
            <p className="text-xs font-bold" style={{ color: "var(--text-muted)" }}>Spelers</p>
            <PlayerChips players={offlinePlayers} onChange={setOfflinePlayers} accent="#14b8a6" />
          </div>
          {themeSelectorCard}
        </div>
      );
    }

    const psychicName = offlinePlayers[(offlineRound - 1) % offlinePlayers.length];

    if (offlinePhase === "clue" && offlineCard) {
      return (
        <div className="arcade-card p-5 space-y-4 text-center">
          <span className="text-xs font-extrabold uppercase px-3 py-1 rounded-full bg-teal-500/20 text-teal-400">
            Ronde {offlineRound} · Hintgever: {psychicName}
          </span>
          <WavelengthDial
            theme={offlineCard.theme}
            leftLabel={offlineCard.left}
            rightLabel={offlineCard.right}
            guessValue={50}
            revealedTarget={offlineTargetVisible ? offlineTarget : null}
            showGuessNeedle={false}
          />
          <TactileButton
            variant="neutral"
            className="w-full"
            onClick={() => setOfflineTargetVisible((v) => !v)}
          >
            {offlineTargetVisible ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
            {offlineTargetVisible ? "Verberg doelzone" : "Toon doelzone (alleen voor hintgever)"}
          </TactileButton>
          <input
            type="text"
            maxLength={60}
            value={offlineHint}
            onChange={(e) => setOfflineHint(e.target.value)}
            placeholder="Typ optioneel de hint (of noem hardop)..."
            className="w-full px-3.5 py-2.5 rounded-xl border text-sm font-bold outline-none"
            style={{ backgroundColor: "var(--bg-input)", borderColor: "var(--border-glass)" }}
          />
          <TactileButton
            customBg="#14b8a6"
            customLip="#0f766e"
            customFg="#ffffff"
            className="w-full py-4"
            onClick={() => {
              setOfflineTargetVisible(false);
              setOfflinePhase("guess");
            }}
          >
            <EyeOff className="w-4 h-4" /> Verberg & geef door →
          </TactileButton>
        </div>
      );
    }

    if (offlinePhase === "guess" && offlineCard) {
      return (
        <div className="arcade-card p-5 space-y-4 text-center">
          <span className="text-xs font-extrabold uppercase px-3 py-1 rounded-full bg-teal-500/20 text-teal-400">
            Ronde {offlineRound} · Groep raadt mee!
          </span>
          {offlineHint && (
            <div className="p-3 rounded-2xl border" style={{ backgroundColor: "var(--bg-input)", borderColor: "var(--border-glass)" }}>
              <div className="text-xs font-bold" style={{ color: "var(--text-muted)" }}>HINT VAN {psychicName.toUpperCase()}</div>
              <div className="font-display text-2xl font-bold text-teal-400">&quot;{offlineHint}&quot;</div>
            </div>
          )}
          <WavelengthDial
            theme={offlineCard.theme}
            leftLabel={offlineCard.left}
            rightLabel={offlineCard.right}
            guessValue={offlineGuess}
            revealedTarget={null}
          />
          <input
            type="range"
            min={0}
            max={100}
            value={offlineGuess}
            onChange={(e) => setOfflineGuess(Number(e.target.value))}
            className="w-full accent-teal-400"
          />
          <TactileButton
            customBg="#14b8a6"
            customLip="#0f766e"
            customFg="#ffffff"
            className="w-full py-4"
            onClick={() => {
              const diff = Math.abs(offlineTarget - offlineGuess);
              const pts = diff <= 4 ? 4 : diff <= 10 ? 3 : diff <= 18 ? 2 : 0;
              setOfflinePoints(pts);
              setOfflineScores((prev) => {
                const next = { ...prev };
                offlinePlayers.forEach((p) => {
                  next[p] = (next[p] ?? 0) + pts;
                });
                return next;
              });
              if (pts > 0) sfx.guessed();
              else sfx.wrong();
              setOfflinePhase("reveal");
            }}
          >
            <Eye className="w-5 h-5" /> Onthul doelzone!
          </TactileButton>
        </div>
      );
    }

    if (offlinePhase === "reveal" && offlineCard) {
      return (
        <div className="arcade-card p-5 space-y-4 text-center">
          <WavelengthDial
            theme={offlineCard.theme}
            leftLabel={offlineCard.left}
            rightLabel={offlineCard.right}
            guessValue={offlineGuess}
            revealedTarget={offlineTarget}
          />
          <p className="font-display text-3xl font-bold text-emerald-400">
            +{offlinePoints} punten!
          </p>
          <p className="text-xs" style={{ color: "var(--text-muted)" }}>
            Groepstotaal: {offlineScores[offlinePlayers[0]] ?? 0} pt
          </p>
          <div className="grid grid-cols-2 gap-2.5">
            <TactileButton
              customBg="#14b8a6"
              customLip="#0f766e"
              customFg="#ffffff"
              onClick={() => startOfflineRound(offlineRound + 1)}
            >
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

  // --- ONLINE ---
  if (!serverOnline) {
    return (
      <div className="space-y-4">
        <SegmentedControl
          accent="#14b8a6"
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
          accent="#14b8a6"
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
          accent="#14b8a6"
          onKickPlayer={onKickPlayer}
          hostName={hostName}
          onHostNameChange={onHostNameChange}
          onToggleHostPlaying={onToggleHostPlaying}
        />
        <div className="arcade-card p-4 space-y-4">
          <div>
            <p className="text-xs font-bold mb-2" style={{ color: "var(--text-muted)" }}>Speelmodus</p>
            <SegmentedControl
              accent="#14b8a6"
              value={onlineMode}
              onChange={setOnlineMode}
              options={[
                { value: "group", label: "Groepsmodus (Multi)" },
                { value: "1v1", label: "1v1 Duel" }
              ]}
            />
          </div>
          <div>
            <p className="text-xs font-bold mb-2" style={{ color: "var(--text-muted)" }}>Aantal rondes</p>
            <SegmentedControl
              accent="#14b8a6"
              value={maxRounds}
              onChange={setMaxRounds}
              options={[
                { value: 5, label: "5 rondes" },
                { value: 10, label: "10 rondes" },
                { value: 0, label: "∞" }
              ]}
            />
          </div>
        </div>
        {themeSelectorCard}
      </div>
    );
  }

  if (gState.finished) {
    const sorted = [...room.players].sort((a, b) => b.score - a.score);
    return (
      <div className="arcade-card p-6 text-center space-y-4">
        <Trophy className="w-16 h-16 mx-auto text-amber-400" />
        <h2 className="font-display text-3xl font-bold">Eindstand Wavelength</h2>
        <div className="space-y-2">
          {sorted.map((p, i) => (
            <div key={p.id} className="flex justify-between px-4 py-2.5 rounded-xl" style={{ backgroundColor: "var(--bg-input)" }}>
              <span className="font-bold">#{i + 1} {p.name}</span>
              <span className="font-display font-bold text-teal-400">{p.score} pt</span>
            </div>
          ))}
        </div>
        <TactileButton
          customBg="#14b8a6"
          customLip="#0f766e"
          customFg="#ffffff"
          className="w-full py-4"
          onClick={() => socket?.emit("select_game", { code: room.code, game: "lobby" })}
        >
          <RotateCcw className="w-5 h-5" /> Terug naar lobby
        </TactileButton>
      </div>
    );
  }

  const isHostPsychic = Boolean(hostPlayerId && gState.psychicPlayerId === hostPlayerId);
  const isHostActiveGuesser = Boolean(
    hostPlayerId && !isHostPsychic && gState.activeGuesserIds?.includes(hostPlayerId)
  );
  const hostLocked = Boolean(hostPlayerId && gState.lockedPlayerIds?.includes(hostPlayerId));
  const targetVal =
    hostSecret?.game === "wavelength" && typeof hostSecret.data === "number"
      ? hostSecret.data
      : null;

  const revealMarkers =
    gState.phase === "reveal" && gState.playerGuesses?.length > 0
      ? gState.playerGuesses.map((g, i) => ({
          id: g.playerId,
          name: g.playerName,
          value: g.value,
          color: PLAYER_MARKER_COLORS[i % PLAYER_MARKER_COLORS.length],
          points: g.points
        }))
      : [];

  return (
    <div className="space-y-4">
      <div className="arcade-card p-5 space-y-4 text-center">
        <span className="text-xs font-extrabold uppercase px-3 py-1 rounded-full bg-teal-500/20 text-teal-400">
          Ronde {gState.roundId}{gState.maxRounds ? ` / ${gState.maxRounds}` : ""} ·{" "}
          {gState.mode === "1v1" ? "1v1 Duel" : "Groepsmodus"} · Hintgever: {gState.psychicName}
        </span>

        {gState.mode === "1v1" && gState.activeGuesserNames?.length > 0 && (
          <p className="text-xs font-bold text-amber-400">
            Raders deze ronde: {gState.activeGuesserNames.join(" vs ")}
          </p>
        )}

        <WavelengthDial
          theme={gState.theme}
          leftLabel={gState.leftLabel}
          rightLabel={gState.rightLabel}
          guessValue={isHostActiveGuesser ? hostGuess : gState.guessValue}
          revealedTarget={
            gState.phase === "reveal"
              ? gState.revealedTarget
              : isHostPsychic && showTarget
              ? targetVal
              : null
          }
          markers={revealMarkers}
          showGuessNeedle={gState.phase !== "clue"}
        />

        {gState.phase === "clue" && (
          isHostPsychic && hostPlayerId ? (
            <div className="space-y-3 p-3.5 rounded-2xl border" style={{ backgroundColor: "var(--bg-input)", borderColor: "var(--border-glass)" }}>
              <div className="text-xs font-bold uppercase text-teal-400">Jij bent de Hintgever!</div>
              <TactileButton variant="neutral" className="w-full" onClick={() => setShowTarget((v) => !v)}>
                {showTarget ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                {showTarget ? "Verberg doelzone" : "Toon jouw geheime doelzone"}
              </TactileButton>
              <input
                type="text"
                maxLength={60}
                value={hintInput}
                onChange={(e) => setHintInput(e.target.value)}
                placeholder="Geef één hint..."
                className="w-full px-3.5 py-3 rounded-xl border text-sm font-bold outline-none"
                style={{ backgroundColor: "var(--bg-surface)", borderColor: "var(--border-glass)" }}
              />
              <TactileButton
                customBg="#14b8a6"
                customLip="#0f766e"
                customFg="#ffffff"
                className="w-full"
                onClick={() => {
                  socket?.emit("wl_hint", {
                    code: room.code,
                    playerId: hostPlayerId,
                    hint: hintInput
                  });
                  setHintInput("");
                }}
              >
                <Check className="w-4 h-4" /> Hint versturen
              </TactileButton>
            </div>
          ) : (
            <p className="text-sm font-bold" style={{ color: "var(--text-muted)" }}>
              Wacht op hint van <strong>{gState.psychicName}</strong>...
            </p>
          )
        )}

        {gState.phase === "guess" && (
          <div className="space-y-3">
            <div className="p-3 rounded-2xl border" style={{ backgroundColor: "var(--bg-input)", borderColor: "var(--border-glass)" }}>
              <div className="text-xs font-bold" style={{ color: "var(--text-muted)" }}>HINT</div>
              <div className="font-display text-2xl font-bold text-teal-400">&quot;{gState.hint}&quot;</div>
            </div>

            <p className="text-xs font-bold" style={{ color: "var(--text-muted)" }}>
              Vastgezet: {gState.lockedPlayerIds?.length ?? 0} / {Math.max(1, gState.activeGuesserIds?.length ?? 1)}
            </p>

            {isHostActiveGuesser && hostPlayerId && (
              <div className="p-3 rounded-2xl border space-y-2.5" style={{ backgroundColor: "var(--bg-input)", borderColor: "var(--border-glass)" }}>
                <div className="text-xs font-bold text-teal-400">
                  {hostLocked ? "Jouw gok staat vast!" : "Schuif de wijzer en zet vast:"}
                </div>
                <input
                  type="range"
                  min={0}
                  max={100}
                  disabled={hostLocked}
                  value={hostGuess}
                  onChange={(e) => setHostGuess(Number(e.target.value))}
                  className="w-full accent-teal-400"
                />
                {!hostLocked && (
                  <TactileButton
                    customBg="#14b8a6"
                    customLip="#0f766e"
                    customFg="#ffffff"
                    className="w-full"
                    onClick={() =>
                      socket?.emit("wl_lock_guess", {
                        code: room.code,
                        playerId: hostPlayerId,
                        value: hostGuess
                      })
                    }
                  >
                    <Check className="w-4 h-4" /> Vastzetten ({hostGuess})
                  </TactileButton>
                )}
              </div>
            )}

            <TactileButton
              customBg="#14b8a6"
              customLip="#0f766e"
              customFg="#ffffff"
              className="w-full py-4"
              onClick={() => socket?.emit("wl_reveal", { code: room.code })}
            >
              <Eye className="w-5 h-5" /> Onthul Doelwit!
            </TactileButton>
          </div>
        )}

        {gState.phase === "reveal" && (
          <div className="space-y-3">
            <p className="font-display text-2xl font-bold text-emerald-400">
              Beste score deze ronde: +{gState.pointsAwarded} pt!
            </p>
            <TactileButton
              customBg="#14b8a6"
              customLip="#0f766e"
              customFg="#ffffff"
              className="w-full py-4"
              onClick={() =>
                socket?.emit("wl_next", {
                  code: room.code,
                  mode: onlineMode,
                  themes: selectedThemes
                })
              }
            >
              <RotateCcw className="w-5 h-5" /> Volgende Schaal
            </TactileButton>
          </div>
        )}
      </div>

      <HostLiveControls
        room={room}
        accent="#14b8a6"
        onForceNext={() => socket?.emit("wl_force_next", { code: room.code })}
        onStopGame={() => socket?.emit("end_game", { code: room.code })}
        onKickPlayer={onKickPlayer}
      />
    </div>
  );
};
