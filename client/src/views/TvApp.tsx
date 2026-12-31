import React, { useEffect, useRef, useState } from "react";
import { Monitor, Smartphone, Trophy, Zap } from "lucide-react";
import type { Socket } from "socket.io-client";
import { DrawingCanvas, type DrawStroke } from "../components/DrawingCanvas";
import { HangmanSvg } from "../components/HangmanSvg";
import { MemeCard } from "../components/MemeCard";
import { SpinnerWheel } from "../components/SpinnerWheel";
import { TactileButton } from "../components/TactileButton";
import { PLAYER_MARKER_COLORS, WavelengthDial } from "../components/WavelengthDial";
import { CAST_NAMESPACE } from "../lib/cast";
import { useKeepAwake } from "../lib/keepAwake";
import { generateQrDataUrl } from "../lib/qr";
import { createPartySocket, type RoomSnapshot } from "../lib/socket";

function isCastReceiverDevice(): boolean {
  const ua = navigator.userAgent || "";
  const params = new URLSearchParams(window.location.search);
  return (
    /CrKey|Chromecast|CastReceiver|AndroidTV|GoogleTV/i.test(ua) ||
    params.get("cast") === "1"
  );
}

export const TvApp: React.FC = () => {
  const params = new URLSearchParams(window.location.search);
  const initialRoom = (params.get("room") || "").toUpperCase();
  const [serverOrigin, setServerOrigin] = useState<string>(window.location.origin);
  const [roomCode, setRoomCode] = useState(initialRoom);
  const roomCodeRef = useRef(initialRoom);
  const castStartedRef = useRef(false);
  const [room, setRoom] = useState<RoomSnapshot | null>(null);
  const [socket, setSocket] = useState<Socket | null>(null);
  const [qrUrl, setQrUrl] = useState("");
  const [error, setError] = useState("");
  const [castReady, setCastReady] = useState(false);
  const [spinTrigger, setSpinTrigger] = useState<{ token: number; targetLetter: string } | null>(null);

  useKeepAwake(Boolean(room));

  useEffect(() => {
    roomCodeRef.current = roomCode;
  }, [roomCode]);

  // 1. Manage Socket.IO connection
  useEffect(() => {
    const s = createPartySocket(serverOrigin);
    setSocket(s);
    s.on("room_state", (snap: RoomSnapshot) => setRoom(snap));
    s.on("ppp_spin_started", (data: { targetLetter: string }) => {
      setSpinTrigger({ token: Date.now() + Math.random(), targetLetter: data.targetLetter });
    });
    s.on("connect", () => {
      const code = roomCodeRef.current.trim().toUpperCase();
      if (code.length === 4) {
        s.emit("join_tv", { code }, (res: { ok: boolean; room?: RoomSnapshot; reason?: string }) => {
          if (res?.ok && res.room) {
            setRoom(res.room);
            setError("");
          }
        });
      }
    });

    return () => {
      s.disconnect();
    };
  }, [serverOrigin]);

  // 2. Join room cleanly whenever socket or roomCode changes
  useEffect(() => {
    const code = roomCode.trim().toUpperCase();
    if (!socket || code.length !== 4) return;
    socket.emit("join_tv", { code }, (res: { ok: boolean; room?: RoomSnapshot; reason?: string }) => {
      if (res?.ok && res.room) {
        setRoom(res.room);
        setError("");
      } else {
        setError(res?.reason ?? "Kamer niet gevonden.");
      }
    });
  }, [socket, roomCode]);

  // 3. Official Google Cast Web Receiver SDK (initialized strictly once)
  useEffect(() => {
    if (!isCastReceiverDevice()) return;
    let cancelled = false;

    const startReceiver = () => {
      if (cancelled || castStartedRef.current) return;
      const w = window as unknown as {
        cast?: {
          framework?: {
            CastReceiverOptions?: new () => {
              disableIdleTimeout?: boolean;
              customNamespaces?: Record<string, string>;
            };
            system?: {
              MessageType?: { JSON?: string };
            };
            CastReceiverContext?: {
              getInstance: () => {
                addCustomMessageListener: (
                  ns: string,
                  cb: (ev: { data: unknown }) => void
                ) => void;
                start: (opts: unknown) => void;
              };
            };
          };
        };
      };
      const fw = w.cast?.framework;
      const ctx = fw?.CastReceiverContext?.getInstance();
      if (!ctx || !fw) return;

      castStartedRef.current = true;

      ctx.addCustomMessageListener(CAST_NAMESPACE, (event) => {
        try {
          const raw = typeof event.data === "string" ? JSON.parse(event.data) : event.data;
          const payload = raw as { roomCode?: string; serverUrl?: string };
          if (payload?.serverUrl && typeof payload.serverUrl === "string") {
            const clean = payload.serverUrl.trim().replace(/\/+$/, "");
            if (clean) setServerOrigin(clean);
          }
          if (payload?.roomCode && typeof payload.roomCode === "string") {
            setRoomCode(payload.roomCode.trim().toUpperCase());
          }
        } catch {
          // ignore malformed Cast messages
        }
      });

      const options = fw.CastReceiverOptions ? new fw.CastReceiverOptions() : {};
      options.disableIdleTimeout = true;
      const jsonType = fw.system?.MessageType?.JSON ?? "JSON";
      options.customNamespaces = { [CAST_NAMESPACE]: jsonType };

      ctx.start(options);
      setCastReady(true);
    };

    const existing = document.querySelector('script[data-cast-caf="1"]');
    if (existing) {
      startReceiver();
      return;
    }

    const script = document.createElement("script");
    script.src = "https://www.gstatic.com/cast/sdk/libs/caf_receiver/v3/cast_receiver_framework.js";
    script.async = true;
    script.dataset.castCaf = "1";
    script.onload = startReceiver;
    document.head.appendChild(script);

    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!room) return;
    const url = `${window.location.origin}/play?room=${room.code}`;
    generateQrDataUrl(url).then(setQrUrl).catch(() => {});
  }, [room?.code]);

  const connectRoom = (e: React.FormEvent) => {
    e.preventDefault();
    if (!socket) return;
    setError("");
    socket.emit("join_tv", { code: roomCode.trim().toUpperCase() }, (res: { ok: boolean; room?: RoomSnapshot; reason?: string }) => {
      if (res?.ok && res.room) setRoom(res.room);
      else setError(res?.reason ?? "Kamer niet gevonden.");
    });
  };

  if (!room) {
    return (
      <div className="tv-connect-page">
        <div />
        <form onSubmit={connectRoom} className="arcade-card tv-connect-card">
          <h1 className="font-display" style={{ fontSize: 38, fontWeight: 700, color: "#00d4ff", margin: "0 0 8px 0" }}>
            PartyHub TV
          </h1>
          <p style={{ fontSize: 14, color: "#94a3b8", margin: 0 }}>
            {castReady
              ? "Chromecast verbonden — wachten op kamercode van de host..."
              : "Voer de 4-letter kamercode van de host in"}
          </p>
          <input
            type="text"
            maxLength={4}
            value={roomCode}
            onChange={(e) => setRoomCode(e.target.value.toUpperCase())}
            placeholder="CODE"
            className="tv-connect-input"
          />
          {error && (
            <p style={{ fontSize: 14, fontWeight: 700, color: "#fb7185", margin: "0 0 12px 0" }}>
              {error}
            </p>
          )}
          <TactileButton type="submit" variant="cyan" className="w-full py-4 text-lg" style={{ width: "100%", padding: "14px 20px", fontSize: 18 }}>
            Verbind TV →
          </TactileButton>
        </form>

        <div className="tv-connect-footer">
          <span style={{ marginRight: 6 }}>Toch meespelen of hosten op dit scherm?</span>
          <a
            href="/?mode=hub"
            onClick={() => sessionStorage.setItem("ph_force_hub", "1")}
            className="tv-footer-link"
          >
            <Monitor size={14} style={{ marginRight: 6 }} /> Host-hub openen
          </a>
          <a href="/play" className="tv-footer-link">
            <Smartphone size={14} style={{ marginRight: 6 }} /> Meespelen (/play)
          </a>
        </div>
      </div>
    );
  }

  const sortedPlayers = [...room.players].sort((a, b) => b.score - a.score);
  const isFinished = Boolean((room.gameState as { finished?: boolean } | null)?.finished);

  return (
    <div className="tv-root">
      <header className="tv-header">
        <div className="tv-brand-row">
          <span className="tv-brand">PartyHub</span>
          <span className="tv-code-pill">CODE: {room.code}</span>
        </div>
        <div className="tv-join-url">
          Meedoen: <strong>{window.location.origin}/play?room={room.code}</strong>
        </div>
      </header>

      <div className="tv-body">
        {/* Main TV Stage */}
        <section className="arcade-card tv-stage">
          {room.activeGame === "lobby" && (
            <div style={{ display: "flex", flexDirection: "column", alignItems: "center" }}>
              <h2 className="tv-title">Scan om mee te doen!</h2>
              {qrUrl && (
                <div className="tv-qr-box">
                  <img src={qrUrl} alt="QR" />
                </div>
              )}
              <div className="tv-player-chips">
                {room.players.map((p) => (
                  <span key={p.id} className="tv-player-chip">
                    {p.name}
                  </span>
                ))}
              </div>
            </div>
          )}

          {isFinished && room.activeGame !== "lobby" && (
            <div style={{ display: "flex", flexDirection: "column", alignItems: "center" }}>
              <Trophy size={88} color="#fbbf24" style={{ marginBottom: 16 }} />
              <h2 className="tv-title" style={{ fontSize: 46 }}>
                Winnaar: {sortedPlayers[0]?.name ?? "-"}!
              </h2>
              <p className="tv-subtitle">
                Bekijk de volledige eindstand rechts op het scorebord.
              </p>
            </div>
          )}

          {!isFinished && room.activeGame === "pimpampet" && (() => {
            const st = room.gameState as {
              question: { text: string; category: string };
              currentLetter: string | null;
              isSpinning: boolean;
              letters: string[];
              activeBuzzerName: string | null;
              winnerName: string | null;
            };
            return (
              <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "space-between" }}>
                <div>
                  <span className="tv-badge" style={{ backgroundColor: "rgba(255,170,0,0.2)", color: "#fbbf24" }}>
                    {st.question.category}
                  </span>
                  <h2 className="tv-title">{st.question.text}</h2>
                </div>
                <SpinnerWheel
                  letters={st.letters}
                  currentLetter={st.isSpinning ? null : st.currentLetter}
                  spinTrigger={spinTrigger}
                  disabled
                  size={280}
                />
                {st.activeBuzzerName && (
                  <div className="tv-buzzer-banner">
                    <Zap size={30} style={{ marginRight: 10 }} /> {st.activeBuzzerName} HEEFT GEBUZZED!
                  </div>
                )}
                {st.winnerName && (
                  <div className="tv-winner-banner">
                    <Trophy size={30} style={{ marginRight: 10 }} /> WINNAAR: {st.winnerName}!
                  </div>
                )}
              </div>
            );
          })()}

          {!isFinished && room.activeGame === "infiltrant" && (() => {
            const st = room.gameState as {
              phase: string;
              category: string;
              revealedLocation: string | null;
              revealedInfiltrants: Array<{ name: string }>;
            };
            return (
              <div>
                <span className="tv-badge" style={{ backgroundColor: "rgba(255,61,110,0.2)", color: "#fb7185" }}>
                  Imposter · {st.category}
                </span>
                <h2 className="tv-title">
                  {st.phase === "roles"
                    ? "Bekijk je geheime rol op je telefoon!"
                    : st.phase === "voting"
                    ? "Stemmen maar!"
                    : `Locatie: ${st.revealedLocation} · Imposter: ${st.revealedInfiltrants.map((i) => i.name).join(", ")}`}
                </h2>
              </div>
            );
          })()}

          {!isFinished && room.activeGame === "blufquiz" && (() => {
            const st = room.gameState as {
              phase: string;
              prompt: string;
              options: Array<{ id: string; text: string; isReal?: boolean; voterNames?: string[] }>;
            };
            return (
              <div style={{ width: "100%", display: "flex", flexDirection: "column", alignItems: "center" }}>
                <h2 className="tv-title">{st.prompt}</h2>
                {st.phase === "submit_lies" && (
                  <p className="tv-subtitle" style={{ color: "#c084fc" }}>
                    Typ je bluf in op je telefoon!
                  </p>
                )}
                {st.phase !== "submit_lies" && (
                  <div className="tv-options-grid">
                    {st.options.map((o) => (
                      <div
                        key={o.id}
                        className={`tv-option-card ${st.phase === "reveal" && o.isReal ? "tv-option-card-real" : ""}`}
                      >
                        <div>{o.text}</div>
                        {st.phase === "reveal" && o.voterNames && o.voterNames.length > 0 && (
                          <div style={{ fontSize: 14, color: "#fbbf24", marginTop: 6 }}>
                            Gekozen door: {o.voterNames.join(", ")}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            );
          })()}

          {!isFinished && room.activeGame === "mostlikely" && (() => {
            const st = room.gameState as {
              phase: string;
              prompt: string;
              results: Array<{ playerId: string; playerName: string; votes: number; percentage: number }>;
            };
            return (
              <div style={{ width: "100%", display: "flex", flexDirection: "column", alignItems: "center" }}>
                <h2 className="tv-title">{st.prompt}</h2>
                {st.phase === "vote" ? (
                  <p className="tv-subtitle" style={{ color: "#f472b6" }}>
                    Stem anoniem via /play!
                  </p>
                ) : (
                  <div className="tv-bars-wrap">
                    {st.results.map((bar) => (
                      <div key={bar.playerId} className="tv-bar-item">
                        <div className="tv-bar-header">
                          <span>{bar.playerName}</span>
                          <span style={{ color: "#f472b6" }}>{bar.votes} ({bar.percentage}%)</span>
                        </div>
                        <div className="tv-bar-track">
                          <div className="tv-bar-fill" style={{ width: `${bar.percentage}%` }} />
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            );
          })()}

          {!isFinished && room.activeGame === "pubquiz" && (() => {
            const st = room.gameState as {
              question: { category: string; question: string; options?: string[] };
              activeBuzzerName: string | null;
              revealedAnswer: string | null;
            };
            return (
              <div style={{ width: "100%", display: "flex", flexDirection: "column", alignItems: "center" }}>
                <span className="tv-badge" style={{ backgroundColor: "rgba(59,130,246,0.22)", color: "#60a5fa" }}>
                  Pubquiz · {st.question.category}
                </span>
                <h2 className="tv-title">{st.question.question}</h2>
                {st.question.options && (
                  <div className="tv-options-grid">
                    {st.question.options.map((opt) => (
                      <div key={opt} className="tv-option-card">
                        {opt}
                      </div>
                    ))}
                  </div>
                )}
                {st.activeBuzzerName && (
                  <div className="tv-buzzer-banner">
                    <Zap size={30} style={{ marginRight: 10 }} /> {st.activeBuzzerName}
                  </div>
                )}
                {st.revealedAnswer && (
                  <div className="tv-answer-banner">
                    {st.revealedAnswer}
                  </div>
                )}
              </div>
            );
          })()}

          {!isFinished && room.activeGame === "wavelength" && (() => {
            const st = room.gameState as {
              mode: "group" | "1v1";
              phase: "clue" | "guess" | "reveal";
              theme: string;
              leftLabel: string;
              rightLabel: string;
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
              <div style={{ width: "100%", display: "flex", flexDirection: "column", alignItems: "center" }}>
                <div style={{ fontSize: 16, fontWeight: 700, color: "#2dd4bf", marginBottom: 8 }}>
                  {st.mode === "1v1" ? "1v1 Duel" : "Groepsmodus"} · Hintgever: {st.psychicName}
                  {st.mode === "1v1" && st.activeGuesserNames?.length > 0 && (
                    <span style={{ color: "#fbbf24" }}> · {st.activeGuesserNames.join(" vs ")}</span>
                  )}
                </div>

                {st.phase === "clue" && (
                  <p className="tv-subtitle">Wacht op hint van {st.psychicName}...</p>
                )}
                {st.hint && (
                  <h2 className="tv-title" style={{ marginBottom: 10 }}>&quot;{st.hint}&quot;</h2>
                )}
                {st.phase === "guess" && (
                  <p style={{ fontSize: 15, fontWeight: 700, color: "#94a3b8", marginBottom: 10 }}>
                    Vastgezet: {st.lockedPlayerIds?.length ?? 0} / {Math.max(1, st.activeGuesserIds?.length ?? 1)}
                  </p>
                )}

                <WavelengthDial
                  variant="tv"
                  theme={st.theme}
                  leftLabel={st.leftLabel}
                  rightLabel={st.rightLabel}
                  guessValue={st.guessValue}
                  revealedTarget={st.phase === "reveal" ? st.revealedTarget : null}
                  markers={markers}
                  showGuessNeedle={st.phase !== "clue"}
                  size={370}
                />

                {st.pointsAwarded !== null && (
                  <p style={{ fontFamily: "var(--font-display)", fontSize: 26, fontWeight: 700, color: "#00e676", marginTop: 10 }}>
                    Beste score: +{st.pointsAwarded} punten!
                  </p>
                )}
              </div>
            );
          })()}

          {room.activeGame === "tekenraad" && (() => {
            const st = room.gameState as any;
            return (
              <div style={{ width: "100%" }}>
                <span className="tv-badge" style={{ backgroundColor: "rgba(14,165,233,0.2)", color: "#38bdf8" }}>
                  {st.mode === "skribbl" ? "Skribbl" : "Nep-Kunstenaar"} · {st.category}
                </span>
                {st.mode === "skribbl" ? (
                  <p className="tv-subtitle" style={{ marginTop: 6 }}>
                    Tekenaar: {st.drawerName} — {st.revealedWord ?? st.wordMask}
                  </p>
                ) : (
                  <p className="tv-subtitle" style={{ marginTop: 6 }}>
                    {st.phase === "draw"
                      ? `Beurt ${st.turnIndex + 1}/${st.totalTurns}: ${st.currentTurnPlayerName}`
                      : st.phase === "vote"
                      ? `Stemmen: ${st.votedPlayerIds?.length ?? 0} / ${room.players.length}`
                      : st.fakeArtistCaught
                      ? `🎯 Ontmaskerd! ${st.revealedFakeArtistName} was de Nep-Kunstenaar (${st.revealedWord})`
                      : `😈 Ontsnapt! ${st.revealedFakeArtistName} was de Nep-Kunstenaar (${st.revealedWord})`}
                  </p>
                )}
                <DrawingCanvas strokes={(st.strokes as DrawStroke[]) ?? []} tvMode />
              </div>
            );
          })()}

          {room.activeGame === "schattingen" && (() => {
            const st = room.gameState as any;
            return (
              <div style={{ width: "100%" }}>
                <span className="tv-badge" style={{ backgroundColor: "rgba(132,204,22,0.2)", color: "#a3e635" }}>
                  Schattingen · {st.category}
                </span>
                <h2 className="tv-title" style={{ marginTop: 12 }}>{st.question}</h2>
                {st.phase === "guess" ? (
                  <p className="tv-subtitle">
                    Schattingen ingevuld: {st.submittedPlayerIds?.length ?? 0} / {room.players.length}
                  </p>
                ) : (
                  <div className="tv-schatting-list" style={{ marginLeft: "auto", marginRight: "auto" }}>
                    <div style={{ fontFamily: "var(--font-display)", fontSize: 34, fontWeight: 700, color: "#a3e635", marginBottom: 12 }}>
                      Antwoord: {st.correctAnswer} {st.unit}
                    </div>
                    {(st.guesses ?? []).slice(0, 6).map((g: any) => (
                      <div key={g.playerId} className={`tv-schatting-row ${g.isClosest ? "tv-schatting-row-win" : ""}`}>
                        <span>{g.playerName} {g.isExact ? "🎯" : g.isClosest ? "🏆" : ""}</span>
                        <span>{g.value} {st.unit} {g.points > 0 ? `(+${g.points})` : ""}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            );
          })()}

          {room.activeGame === "mememaker" && (() => {
            const st = room.gameState as any;
            return (
              <div style={{ width: "100%" }}>
                <span className="tv-badge" style={{ backgroundColor: "rgba(244,63,94,0.2)", color: "#fb7185" }}>
                  Meme Maker · Ronde {st.roundId}
                </span>
                <div style={{ maxWidth: 460, margin: "12px auto" }}>
                  <MemeCard
                    imageUrl={st.templateUrl}
                    topText={st.phase === "reveal" ? st.captions?.[0]?.topText : undefined}
                    bottomText={st.phase === "reveal" ? st.captions?.[0]?.bottomText : undefined}
                    tvMode
                  />
                </div>
                {st.phase === "caption" && (
                  <p className="tv-subtitle">
                    Captions binnen: {st.submittedPlayerIds?.length ?? 0} / {room.players.length}
                  </p>
                )}
                {st.phase === "vote" && (
                  <div className="tv-meme-grid" style={{ marginLeft: "auto", marginRight: "auto" }}>
                    {(st.captions ?? []).map((c: any) => (
                      <div key={c.id} className="tv-meme-item">
                        {[c.topText, c.bottomText].filter(Boolean).join(" / ")}
                      </div>
                    ))}
                  </div>
                )}
                {st.phase === "reveal" && (
                  <p style={{ fontFamily: "var(--font-display)", fontSize: 28, fontWeight: 700, color: "#fb7185" }}>
                    🏆 Winnaar: {(st.winnerNames ?? []).join(", ") || "Iedereen"}!
                  </p>
                )}
              </div>
            );
          })()}

          {room.activeGame === "galgje" && (() => {
            const st = room.gameState as any;
            return (
              <div style={{ width: "100%" }}>
                <span className="tv-badge" style={{ backgroundColor: "rgba(20,184,166,0.2)", color: "#2dd4bf" }}>
                  Galgje · {st.category}
                </span>
                {st.phase === "set_word" ? (
                  <h2 className="tv-title" style={{ marginTop: 20 }}>
                    {st.wordSetterName} bedenkt nu een geheim woord...
                  </h2>
                ) : (
                  <>
                    <div style={{ marginTop: 10 }}>
                      <HangmanSvg wrongCount={st.wrongLetters?.length ?? 0} maxMistakes={st.maxMistakes} size={210} />
                    </div>
                    <div className="tv-galgje-letters">
                      {(st.maskedWord ?? []).map((ch: string, idx: number) => (
                        <div key={idx} className="tv-galgje-tile">
                          {ch || (st.revealedWord ? st.revealedWord[idx] : "")}
                        </div>
                      ))}
                    </div>
                    <p className="tv-subtitle">
                      {st.phase === "play"
                        ? `Beurt: ${st.currentTurnPlayerName} · Fouten: ${st.wrongLetters?.length ?? 0}/${st.maxMistakes}`
                        : st.won
                        ? `🎉 ${st.winnerName} heeft "${st.revealedWord}" geraden!`
                        : `💀 Helaas! Het woord was "${st.revealedWord}"`}
                    </p>
                  </>
                )}
              </div>
            );
          })()}
        </section>

        {/* Live Scoreboard */}
        <aside className="arcade-card tv-sidebar">
          <h3 className="tv-sidebar-title">SCOREBORD</h3>
          {sortedPlayers.map((p, idx) => (
            <div key={p.id} className="tv-score-row">
              <span className="tv-score-name">#{idx + 1} {p.name}</span>
              <span className="tv-score-pts">{p.score} pt</span>
            </div>
          ))}
        </aside>
      </div>
    </div>
  );
};
