import React, { useEffect, useState } from "react";
import { Check, Eye, EyeOff, Send, Zap } from "lucide-react";
import type { Socket } from "socket.io-client";
import { TactileButton } from "../components/TactileButton";
import { sfx } from "../lib/audio";
import { haptics } from "../lib/haptics";
import { createPartySocket, type RoomSnapshot } from "../lib/socket";

export const PlayApp: React.FC = () => {
  const params = new URLSearchParams(window.location.search);
  const initialRoom = (params.get("room") || sessionStorage.getItem("ph_room") || "").toUpperCase();
  const [roomCode, setRoomCode] = useState(initialRoom);
  const [name, setName] = useState(sessionStorage.getItem("ph_name") || "");
  const [playerId, setPlayerId] = useState<string | null>(sessionStorage.getItem("ph_pid"));
  const [joined, setJoined] = useState(false);
  const [error, setError] = useState("");
  const [room, setRoom] = useState<RoomSnapshot | null>(null);
  const [socket, setSocket] = useState<Socket | null>(null);

  // Per-game player inputs
  const [secret, setSecret] = useState<{ game: string; data: unknown } | null>(null);
  const [showRole, setShowRole] = useState(false);
  const [lieInput, setLieInput] = useState("");
  const [lieFeedback, setLieFeedback] = useState("");
  const [hintInput, setHintInput] = useState("");

  useEffect(() => {
    const s = createPartySocket(window.location.origin);
    setSocket(s);

    s.on("room_state", (snap: RoomSnapshot) => {
      setRoom(snap);
    });

    s.on("private_secret", (payload: { game: string; secret?: unknown; target?: number | null }) => {
      setSecret({ game: payload.game, data: payload.secret ?? payload.target ?? null });
      setShowRole(false);
    });

    s.on("kicked", (data: { reason?: string }) => {
      setJoined(false);
      setError(data?.reason ?? "Verwijderd uit kamer.");
    });

    return () => {
      s.disconnect();
    };
  }, []);

  // Auto-rejoin if sessionStorage has room & name
  useEffect(() => {
    if (!socket || joined) return;
    if (initialRoom && name && playerId) {
      socket.emit(
        "join_room",
        { code: initialRoom, name, playerId },
        (res: { ok: boolean; playerId?: string; room?: RoomSnapshot }) => {
          if (res?.ok && res.playerId && res.room) {
            setPlayerId(res.playerId);
            setRoom(res.room);
            setJoined(true);
          }
        }
      );
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [socket]);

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
    socket.emit(
      "join_room",
      { code, name: cleanName, playerId },
      (res: { ok: boolean; reason?: string; playerId?: string; playerName?: string; room?: RoomSnapshot }) => {
        if (!res?.ok) {
          setError(res?.reason ?? "Kan niet verbinden.");
          return;
        }
        if (res.playerId) {
          setPlayerId(res.playerId);
          sessionStorage.setItem("ph_pid", res.playerId);
        }
        sessionStorage.setItem("ph_room", code);
        sessionStorage.setItem("ph_name", cleanName);
        if (res.room) setRoom(res.room);
        setJoined(true);
        sfx.guessed();
      }
    );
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
      <header className="arcade-card px-4 py-3 flex items-center justify-between">
        <div>
          <span className="text-[11px] font-bold uppercase text-cyan-400">Kamer {room.code}</span>
          <div className="font-display font-bold">{me?.name ?? name}</div>
        </div>
        <span className="font-display text-lg font-bold text-amber-400">{me?.score ?? 0} pt</span>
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

        {/* De Infiltrant */}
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
                  <h2 className="font-display text-xl font-bold">Jouw Geheime Rol</h2>
                  <TactileButton variant="coral" className="w-full" onClick={() => setShowRole((v) => !v)}>
                    {showRole ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    {showRole ? "Verberg rol" : "Tik om rol te bekijken"}
                  </TactileButton>
                  {showRole && sec && (
                    <div className="p-4 rounded-2xl border" style={{ backgroundColor: "var(--bg-input)", borderColor: "var(--border-glass)" }}>
                      {sec.isInfiltrant ? (
                        <>
                          <div className="font-display text-2xl font-bold text-rose-400">JIJ BENT DE INFILTRANT!</div>
                          <p className="text-xs mt-1" style={{ color: "var(--text-muted)" }}>
                            {sec.word ? `Jouw afwijkende woord: ${sec.word}` : "Je weet de geheime locatie niet. Doe alsof!"}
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
                  <h2 className="font-display text-xl font-bold">Wie is de Infiltrant?</h2>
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

        {/* Buzzer Pubquiz */}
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

        {/* Op Eén Lijn (Wavelength) */}
        {room.activeGame === "wavelength" && (() => {
          const st = room.gameState as {
            phase: "clue" | "guess" | "reveal";
            leftLabel: string;
            rightLabel: string;
            psychicPlayerId: string;
            psychicName: string;
            hint: string | null;
            guessValue: number;
            pointsAwarded: number | null;
          };
          const isPsychic = st.psychicPlayerId === playerId;
          const targetVal = secret?.game === "wavelength" && typeof secret.data === "number" ? secret.data : null;

          return (
            <div className="arcade-card p-5 space-y-4 text-center">
              <div className="flex justify-between text-xs font-bold">
                <span className="text-cyan-400">◀ {st.leftLabel}</span>
                <span className="text-amber-400">{st.rightLabel} ▶</span>
              </div>

              {isPsychic && st.phase === "clue" ? (
                <div className="space-y-3">
                  <div className="p-3 rounded-xl bg-teal-500/15 border border-teal-500/40">
                    <div className="text-xs font-bold text-teal-400">JOUW GEHEIME DOELWIT (0–100)</div>
                    <div className="font-display text-4xl font-bold">{targetVal ?? "?"}</div>
                  </div>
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
              ) : st.phase === "guess" && !isPsychic ? (
                <div className="space-y-3">
                  <p className="font-display text-xl font-bold text-teal-400">Hint: "{st.hint}"</p>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    value={st.guessValue}
                    onChange={(e) => socket?.emit("wl_guess", { code: room.code, value: Number(e.target.value) })}
                    className="w-full accent-teal-400"
                  />
                  <p className="text-xs" style={{ color: "var(--text-muted)" }}>
                    Huidige wijzer: {st.guessValue}
                  </p>
                </div>
              ) : (
                <p className="text-sm font-bold" style={{ color: "var(--text-muted)" }}>
                  {st.phase === "reveal"
                    ? `Score deze ronde: +${st.pointsAwarded} pt!`
                    : `Wachten op ${st.psychicName}...`}
                </p>
              )}
            </div>
          );
        })()}
      </main>
    </div>
  );
};
