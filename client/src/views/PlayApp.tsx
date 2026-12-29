import React, { useCallback, useEffect, useState } from "react";
import { Check, Eye, EyeOff, LogOut, Send, WifiOff, Zap } from "lucide-react";
import type { Socket } from "socket.io-client";
import { TactileButton } from "../components/TactileButton";
import { PLAYER_MARKER_COLORS, WavelengthDial } from "../components/WavelengthDial";
import { sfx } from "../lib/audio";
import { haptics } from "../lib/haptics";
import { useKeepAwake } from "../lib/keepAwake";
import { createPartySocket, type RoomSnapshot } from "../lib/socket";

const LS_ROOM = "ph_room";
const LS_NAME = "ph_name";
const LS_PID = "ph_pid";

export const PlayApp: React.FC = () => {
  const params = new URLSearchParams(window.location.search);
  const initialRoom = (params.get("room") || localStorage.getItem(LS_ROOM) || "").toUpperCase();
  const [roomCode, setRoomCode] = useState(initialRoom);
  const [name, setName] = useState(localStorage.getItem(LS_NAME) || "");
  const [playerId, setPlayerId] = useState<string | null>(localStorage.getItem(LS_PID));
  const [joined, setJoined] = useState(false);
  const [connected, setConnected] = useState(false);
  const [error, setError] = useState("");
  const [room, setRoom] = useState<RoomSnapshot | null>(null);
  const [socket, setSocket] = useState<Socket | null>(null);

  // Per-game player inputs
  const [secret, setSecret] = useState<{ game: string; data: unknown } | null>(null);
  const [showRole, setShowRole] = useState(false);
  const [lieInput, setLieInput] = useState("");
  const [lieFeedback, setLieFeedback] = useState("");
  const [hintInput, setHintInput] = useState("");
  const [myWlGuess, setMyWlGuess] = useState(50);

  useKeepAwake(joined && Boolean(room));

  const attemptRejoin = useCallback(
    (s: Socket, codeOverride?: string, nameOverride?: string, pidOverride?: string | null) => {
      const c = (codeOverride ?? localStorage.getItem(LS_ROOM) ?? "").trim().toUpperCase();
      const n = (nameOverride ?? localStorage.getItem(LS_NAME) ?? "").trim();
      const pid = pidOverride !== undefined ? pidOverride : localStorage.getItem(LS_PID);
      if (c.length !== 4 || !n) return;

      s.emit(
        "join_room",
        { code: c, name: n, playerId: pid ?? undefined },
        (res: { ok: boolean; playerId?: string; room?: RoomSnapshot }) => {
          if (res?.ok && res.playerId && res.room) {
            setPlayerId(res.playerId);
            localStorage.setItem(LS_PID, res.playerId);
            localStorage.setItem(LS_ROOM, c);
            localStorage.setItem(LS_NAME, n);
            setRoom(res.room);
            setJoined(true);
            setError("");
          }
        }
      );
    },
    []
  );

  useEffect(() => {
    const s = createPartySocket(window.location.origin);
    setSocket(s);

    s.on("connect", () => {
      setConnected(true);
      attemptRejoin(s);
    });

    s.on("disconnect", () => {
      setConnected(false);
    });

    s.on("room_state", (snap: RoomSnapshot) => {
      setRoom(snap);
    });

    s.on("private_secret", (payload: { game: string; secret?: unknown; target?: number | null }) => {
      setSecret({ game: payload.game, data: payload.secret ?? payload.target ?? null });
      setShowRole(false);
    });

    s.on("kicked", (data: { reason?: string }) => {
      localStorage.removeItem(LS_ROOM);
      localStorage.removeItem(LS_PID);
      setJoined(false);
      setRoom(null);
      setError(data?.reason ?? "Verwijderd uit kamer.");
    });

    const onVisibility = () => {
      if (document.visibilityState === "visible") {
        if (!s.connected) s.connect();
        else attemptRejoin(s);
      }
    };
    document.addEventListener("visibilitychange", onVisibility);

    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
      s.disconnect();
    };
  }, [attemptRejoin]);

  const handleJoin = (e: React.FormEvent) => {
    e.preventDefault();
    if (!socket) return;
    setError("");
    const code = roomCode.trim().toUpperCase();
    const cleanName = name.trim();
    if (code.length !== 4 || !cleanName) {
      setError("Vul een 4-letter kamercode en je naam in.");
      return;
    }
    const storedRoom = localStorage.getItem(LS_ROOM);
    const pidToUse = storedRoom === code ? playerId : null;
    socket.emit(
      "join_room",
      { code, name: cleanName, playerId: pidToUse ?? undefined },
      (res: { ok: boolean; reason?: string; playerId?: string; playerName?: string; room?: RoomSnapshot }) => {
        if (!res?.ok) {
          setError(res?.reason ?? "Kan niet verbinden.");
          return;
        }
        if (res.playerId) {
          setPlayerId(res.playerId);
          localStorage.setItem(LS_PID, res.playerId);
        }
        localStorage.setItem(LS_ROOM, code);
        localStorage.setItem(LS_NAME, cleanName);
        if (res.room) setRoom(res.room);
        setJoined(true);
        sfx.guessed();
      }
    );
  };

  const leaveRoom = () => {
    localStorage.removeItem(LS_ROOM);
    localStorage.removeItem(LS_PID);
    setJoined(false);
    setRoom(null);
  };

  if (!joined || !room) {
    return (
      <div className="min-h-dvh flex items-center justify-center p-4 safe-top safe-bottom">
        <form onSubmit={handleJoin} className="arcade-card w-full max-w-sm p-6 space-y-4">
          <div className="text-center">
            <h1 className="font-display text-3xl font-bold text-cyan-400">PartyHub</h1>
            <p className="text-xs mt-1" style={{ color: "var(--text-muted)" }}>
              Vul de 4-letter kamercode en je naam in
            </p>
          </div>

          <input
            type="text"
            maxLength={4}
            value={roomCode}
            onChange={(e) => setRoomCode(e.target.value.toUpperCase())}
            placeholder="CODE (bijv. ABCD)"
            className="w-full px-4 py-3.5 rounded-xl border text-center font-display text-2xl tracking-widest uppercase outline-none"
            style={{ backgroundColor: "var(--bg-input)", borderColor: "var(--border-glass)" }}
          />

          <input
            type="text"
            maxLength={20}
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Jouw naam..."
            className="w-full px-4 py-3.5 rounded-xl border text-base font-bold outline-none"
            style={{ backgroundColor: "var(--bg-input)", borderColor: "var(--border-glass)" }}
          />

          {error && <p className="text-xs font-bold text-rose-400 text-center">{error}</p>}

          <TactileButton type="submit" variant="cyan" className="w-full py-4 text-lg">
            Meedoen →
          </TactileButton>
        </form>
      </div>
    );
  }

  const me = room.players.find((p) => p.id === playerId);

  return (
    <div className="min-h-dvh flex flex-col p-4 max-w-md mx-auto safe-top safe-bottom space-y-4">
      <header className="arcade-card px-4 py-3 flex items-center justify-between gap-2">
        <div>
          <span className="text-[11px] font-bold uppercase text-cyan-400">Kamer {room.code}</span>
          <div className="font-display font-bold">{me?.name ?? name}</div>
        </div>
        <div className="flex items-center gap-2.5">
          {!connected && (
            <span className="inline-flex items-center gap-1 text-[11px] font-bold text-amber-400">
              <WifiOff className="w-3.5 h-3.5" /> Herverbinden...
            </span>
          )}
          <span className="font-display text-lg font-bold text-amber-400">{me?.score ?? 0} pt</span>
          <button
            type="button"
            onClick={leaveRoom}
            aria-label="Verlaat kamer"
            className="p-1.5 rounded-lg text-rose-400 hover:bg-rose-500/15 cursor-pointer"
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      </header>

      <main className="flex-1 flex flex-col justify-center space-y-4">
        {room.activeGame === "lobby" && (
          <div className="arcade-card p-6 text-center space-y-3">
            <h2 className="font-display text-2xl font-bold">Je zit erin! 🎉</h2>
            <p className="text-sm" style={{ color: "var(--text-muted)" }}>
              Wachten tot de host een spel kiest...
            </p>
            <div className="flex flex-wrap justify-center gap-2 pt-2">
              {room.players.map((p) => (
                <span
                  key={p.id}
                  className="px-3 py-1 rounded-full text-xs font-bold border"
                  style={{
                    backgroundColor: "var(--bg-surface-raised)",
                    borderColor: p.id === playerId ? "#00d4ff" : "var(--border-glass)"
                  }}
                >
                  {p.name}
                </span>
              ))}
            </div>
          </div>
        )}

        {/* Pim Pam Pet Online Buzzer */}
        {room.activeGame === "pimpampet" && (() => {
          const st = room.gameState as {
            roundId: number;
            question: { text: string; category: string };
            currentLetter: string | null;
            isSpinning: boolean;
            buzzersOpen: boolean;
            activeBuzzerPlayerId: string | null;
            activeBuzzerName: string | null;
            lockedOutPlayerIds: string[];
            winnerName: string | null;
          };
          const lockedOut = playerId ? st.lockedOutPlayerIds.includes(playerId) : false;
          const iWonBuzz = st.activeBuzzerPlayerId === playerId;
          const canBuzz = st.buzzersOpen && !lockedOut && !st.winnerName;

          return (
            <div className="space-y-5 text-center">
              <div className="arcade-card p-4 space-y-2">
                <span className="text-xs font-bold uppercase text-amber-400">{st.question.category}</span>
                <p className="font-display text-lg font-bold">{st.question.text}</p>
                <div className="mx-auto w-20 h-20 rounded-2xl bg-amber-500 text-slate-950 font-display text-5xl font-bold flex items-center justify-center">
                  {st.isSpinning ? "🎲" : st.currentLetter ?? "?"}
                </div>
              </div>

              <button
                type="button"
                disabled={!canBuzz}
                onClick={() => {
                  if (!canBuzz || !playerId) return;
                  sfx.buzzer();
                  haptics.medium();
                  socket?.emit("ppp_buzz", { code: room.code, playerId, roundId: st.roundId });
                }}
                className="mx-auto w-56 h-56 rounded-full font-display text-3xl font-bold text-white shadow-2xl border-8 transition-transform active:translate-y-2 cursor-pointer disabled:opacity-50"
                style={{
                  background: iWonBuzz
                    ? "radial-gradient(circle, #4ade80, #16a34a)"
                    : "radial-gradient(circle, #ff668c, #ff3d6e)",
                  borderColor: "rgba(255,255,255,0.22)"
                }}
              >
                {iWonBuzz ? "JIJ!" : "BUZZ!"}
              </button>

              <p className="font-bold text-sm">
                {st.winnerName
                  ? `🏆 Winnaar: ${st.winnerName}`
                  : iWonBuzz
                  ? "JIJ HEBT GEBUZZED! Geef je antwoord!"
                  : st.activeBuzzerName
                  ? `${st.activeBuzzerName} was sneller!`
                  : lockedOut
                  ? "Fout antwoord — wacht op volgende ronde"
                  : st.buzzersOpen
                  ? "Druk zo snel mogelijk!"
                  : "Wachten op de host..."}
              </p>
            </div>
          );
        })()}

        {/* Imposter */}
        {room.activeGame === "infiltrant" && (() => {
          const st = room.gameState as {
            phase: "roles" | "voting" | "reveal";
            votedPlayerIds: string[];
            revealedLocation: string | null;
          };
          const sec = (secret?.game === "infiltrant" ? secret.data : null) as {
            isInfiltrant: boolean;
            word: string | null;
            category: string;
          } | null;

          return (
            <div className="arcade-card p-5 space-y-4 text-center">
              {st.phase === "roles" && (
                <>
                  <h2 className="font-display text-xl font-bold">Jouw Geheime Rol (Imposter)</h2>
                  <TactileButton variant="coral" className="w-full" onClick={() => setShowRole((v) => !v)}>
                    {showRole ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    {showRole ? "Verberg rol" : "Tik om rol te bekijken"}
                  </TactileButton>
                  {showRole && sec && (
                    <div className="p-4 rounded-2xl border" style={{ backgroundColor: "var(--bg-input)", borderColor: "var(--border-glass)" }}>
                      {sec.isInfiltrant ? (
                        <>
                          <div className="font-display text-2xl font-bold text-rose-400">JIJ BENT DE IMPOSTER!</div>
                          <p className="text-xs mt-1" style={{ color: "var(--text-muted)" }}>
                            {sec.word ? `Jouw verwante woord: ${sec.word}` : "Je weet de geheime locatie niet. Doe alsof!"}
                          </p>
                        </>
                      ) : (
                        <>
                          <div className="text-xs font-bold text-emerald-400">GEHEIME LOCATIE</div>
                          <div className="font-display text-2xl font-bold mt-1">{sec.word}</div>
                        </>
                      )}
                    </div>
                  )}
                </>
              )}

              {st.phase === "voting" && (
                <div className="space-y-2.5">
                  <h2 className="font-display text-xl font-bold">Wie is de Imposter?</h2>
                  {room.players
                    .filter((p) => p.id !== playerId)
                    .map((p) => (
                      <TactileButton
                        key={p.id}
                        variant="neutral"
                        className="w-full"
                        onClick={() => socket?.emit("infiltrant_vote", { code: room.code, playerId, targetId: p.id })}
                      >
                        Stem op {p.name}
                      </TactileButton>
                    ))}
                  {playerId && st.votedPlayerIds.includes(playerId) && (
                    <p className="text-xs font-bold text-emerald-400">Stem opgeslagen!</p>
                  )}
                </div>
              )}

              {st.phase === "reveal" && (
                <p className="font-display text-lg font-bold">
                  Locatie was: <span className="text-cyan-400">{st.revealedLocation}</span>
                </p>
              )}
            </div>
          );
        })()}

        {/* Bluf-Quiz */}
        {room.activeGame === "blufquiz" && (() => {
          const st = room.gameState as {
            phase: "submit_lies" | "vote" | "reveal";
            prompt: string;
            submittedPlayerIds: string[];
            votedPlayerIds: string[];
            options: Array<{ id: string; text: string; authorId?: string }>;
            realAnswer: string | null;
          };
          const submitted = playerId ? st.submittedPlayerIds.includes(playerId) : false;
          const voted = playerId ? st.votedPlayerIds.includes(playerId) : false;

          return (
            <div className="arcade-card p-5 space-y-4 text-center">
              <p className="font-display text-lg font-bold">{st.prompt}</p>
              {st.phase === "submit_lies" && (
                submitted ? (
                  <p className="text-sm font-bold text-emerald-400">Bluf verstuurd! Wachten op de rest...</p>
                ) : (
                  <div className="space-y-2.5">
                    <input
                      type="text"
                      maxLength={60}
                      value={lieInput}
                      onChange={(e) => setLieInput(e.target.value)}
                      placeholder="Verzin een geloofwaardig nep-antwoord..."
                      className="w-full px-3.5 py-3 rounded-xl border text-sm font-bold outline-none"
                      style={{ backgroundColor: "var(--bg-input)", borderColor: "var(--border-glass)" }}
                    />
                    {lieFeedback && <p className="text-xs text-rose-400 font-bold">{lieFeedback}</p>}
                    <TactileButton
                      variant="purple"
                      className="w-full"
                      onClick={() => {
                        socket?.emit(
                          "bluf_submit_lie",
                          { code: room.code, playerId, text: lieInput },
                          (res: { ok: boolean; reason?: string }) => {
                            if (res?.ok) {
                              setLieInput("");
                              setLieFeedback("");
                            } else {
                              setLieFeedback(res?.reason ?? "Probeer opnieuw.");
                            }
                          }
                        );
                      }}
                    >
                      <Send className="w-4 h-4" /> Verstuur Bluf
                    </TactileButton>
                  </div>
                )
              )}

              {st.phase === "vote" && (
                voted ? (
                  <p className="text-sm font-bold text-emerald-400">Gestemd! Kijk op het TV-scherm.</p>
                ) : (
                  <div className="space-y-2">
                    {st.options
                      .filter((o) => o.authorId !== playerId)
                      .map((o) => (
                        <TactileButton
                          key={o.id}
                          variant="neutral"
                          className="w-full"
                          onClick={() => socket?.emit("bluf_vote", { code: room.code, playerId, optionId: o.id })}
                        >
                          {o.text}
                        </TactileButton>
                      ))}
                  </div>
                )
              )}

              {st.phase === "reveal" && (
                <p className="font-display text-lg font-bold text-emerald-400">
                  Echte antwoord: {st.realAnswer}
                </p>
              )}
            </div>
          );
        })()}

        {/* Wie zou het eerst... */}
        {room.activeGame === "mostlikely" && (() => {
          const st = room.gameState as {
            phase: "vote" | "reveal";
            prompt: string;
            votedPlayerIds: string[];
          };
          const voted = playerId ? st.votedPlayerIds.includes(playerId) : false;

          return (
            <div className="arcade-card p-5 space-y-3 text-center">
              <p className="font-display text-lg font-bold">{st.prompt}</p>
              {st.phase === "vote" ? (
                voted ? (
                  <p className="text-sm font-bold text-emerald-400">Stem ontvangen! Kijk naar de TV.</p>
                ) : (
                  <div className="space-y-2">
                    {room.players.map((p) => (
                      <TactileButton
                        key={p.id}
                        variant="neutral"
                        className="w-full"
                        onClick={() => socket?.emit("ml_vote", { code: room.code, playerId, targetId: p.id })}
                      >
                        {p.name}
                      </TactileButton>
                    ))}
                  </div>
                )
              ) : (
                <p className="text-sm font-bold text-pink-400">Bekijk het staafdiagram op TV!</p>
              )}
            </div>
          );
        })()}

        {/* Pubquiz */}
        {room.activeGame === "pubquiz" && (() => {
          const st = room.gameState as {
            roundId: number;
            mode: "buzzer" | "mc";
            phase: "question" | "reveal";
            question: { question: string; options?: string[] };
            buzzersOpen: boolean;
            activeBuzzerPlayerId: string | null;
            activeBuzzerName: string | null;
            lockedOutPlayerIds: string[];
            answeredPlayerIds: string[];
            revealedAnswer: string | null;
          };
          const answered = playerId ? st.answeredPlayerIds.includes(playerId) : false;

          return (
            <div className="arcade-card p-5 space-y-4 text-center">
              <p className="font-display text-lg font-bold">{st.question.question}</p>
              {st.phase === "question" ? (
                st.mode === "buzzer" ? (
                  <TactileButton
                    variant="coral"
                    className="w-full py-6 text-2xl"
                    disabled={!st.buzzersOpen || (playerId ? st.lockedOutPlayerIds.includes(playerId) : false)}
                    onClick={() => {
                      sfx.buzzer();
                      haptics.medium();
                      socket?.emit("pq_buzz", { code: room.code, playerId, roundId: st.roundId });
                    }}
                  >
                    <Zap className="w-6 h-6" />
                    {st.activeBuzzerPlayerId === playerId
                      ? "JIJ HEBT GEBUZZED!"
                      : st.activeBuzzerName
                      ? `${st.activeBuzzerName} was sneller`
                      : "BUZZ!"}
                  </TactileButton>
                ) : answered ? (
                  <p className="text-sm font-bold text-emerald-400">Antwoord verstuurd!</p>
                ) : (
                  <div className="space-y-2">
                    {(st.question.options ?? []).map((opt) => (
                      <TactileButton
                        key={opt}
                        variant="neutral"
                        className="w-full"
                        onClick={() => socket?.emit("pq_mc_answer", { code: room.code, playerId, option: opt })}
                      >
                        {opt}
                      </TactileButton>
                    ))}
                  </div>
                )
              ) : (
                <p className="font-display text-xl font-bold text-emerald-400">
                  Antwoord: {st.revealedAnswer}
                </p>
              )}
            </div>
          );
        })()}

        {/* Wavelength */}
        {room.activeGame === "wavelength" && (() => {
          const st = room.gameState as {
            mode: "group" | "1v1";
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
            playerGuesses: Array<{ playerId: string; playerName: string; value: number; points?: number }>;
            revealedTarget: number | null;
            pointsAwarded: number | null;
          };
          const isPsychic = st.psychicPlayerId === playerId;
          const isGuesser = Boolean(
            playerId && !isPsychic && (!st.activeGuesserIds?.length || st.activeGuesserIds.includes(playerId))
          );
          const isLocked = Boolean(playerId && st.lockedPlayerIds?.includes(playerId));
          const targetVal = secret?.game === "wavelength" && typeof secret.data === "number" ? secret.data : null;

          const markers =
            st.phase === "reveal" && st.playerGuesses?.length > 0
              ? st.playerGuesses.map((g, i) => ({
                  id: g.playerId,
                  name: g.playerName,
                  value: g.value,
                  color: PLAYER_MARKER_COLORS[i % PLAYER_MARKER_COLORS.length],
                  points: g.points
                }))
              : [];

          return (
            <div className="arcade-card p-5 space-y-4 text-center">
              <WavelengthDial
                theme={st.theme}
                leftLabel={st.leftLabel}
                rightLabel={st.rightLabel}
                guessValue={isGuesser ? myWlGuess : st.guessValue}
                revealedTarget={st.phase === "reveal" ? st.revealedTarget : isPsychic ? targetVal : null}
                markers={markers}
                showGuessNeedle={st.phase !== "clue"}
                size={260}
              />

              {isPsychic && st.phase === "clue" ? (
                <div className="space-y-3">
                  <p className="text-xs font-bold text-teal-400">Jij bent Hintgever! Bedenk een hint voor de groene doelzone.</p>
                  <input
                    type="text"
                    maxLength={60}
                    value={hintInput}
                    onChange={(e) => setHintInput(e.target.value)}
                    placeholder="Geef één hint..."
                    className="w-full px-3.5 py-3 rounded-xl border text-sm font-bold outline-none"
                    style={{ backgroundColor: "var(--bg-input)", borderColor: "var(--border-glass)" }}
                  />
                  <TactileButton
                    customBg="#14b8a6"
                    customLip="#0f766e"
                    customFg="#ffffff"
                    className="w-full"
                    onClick={() => {
                      socket?.emit("wl_hint", { code: room.code, playerId, hint: hintInput });
                      setHintInput("");
                    }}
                  >
                    <Check className="w-4 h-4" /> Hint versturen
                  </TactileButton>
                </div>
              ) : st.phase === "guess" ? (
                <div className="space-y-3">
                  <p className="font-display text-xl font-bold text-teal-400">Hint: &quot;{st.hint}&quot;</p>
                  {isGuesser && playerId ? (
                    <>
                      <p className="text-xs font-bold" style={{ color: "var(--text-muted)" }}>
                        {isLocked ? "Jouw gok staat vast! Wacht op de onthulling..." : "Schuif de wijzer en tik op Vastzetten"}
                      </p>
                      <input
                        type="range"
                        min={0}
                        max={100}
                        disabled={isLocked}
                        value={myWlGuess}
                        onChange={(e) => setMyWlGuess(Number(e.target.value))}
                        className="w-full accent-teal-400"
                      />
                      {!isLocked && (
                        <TactileButton
                          customBg="#14b8a6"
                          customLip="#0f766e"
                          customFg="#ffffff"
                          className="w-full"
                          onClick={() => {
                            sfx.guessed();
                            socket?.emit("wl_lock_guess", { code: room.code, playerId, value: myWlGuess });
                          }}
                        >
                          <Check className="w-4 h-4" /> Vastzetten ({myWlGuess})
                        </TactileButton>
                      )}
                    </>
                  ) : (
                    <p className="text-xs font-bold" style={{ color: "var(--text-muted)" }}>
                      {st.mode === "1v1"
                        ? `1v1 Duel: ${st.activeGuesserNames.join(" vs ")} — kijk op TV!`
                        : "Spelers zetten hun wijzer vast..."}
                    </p>
                  )}
                </div>
              ) : (
                <p className="text-sm font-bold" style={{ color: "var(--text-muted)" }}>
                  {st.phase === "reveal"
                    ? `Beste score deze ronde: +${st.pointsAwarded} pt!`
                    : `Wacht op hint van ${st.psychicName}...`}
                </p>
              )}
            </div>
          );
        })()}
      </main>
    </div>
  );
};
