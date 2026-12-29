import React, { useEffect, useRef, useState } from "react";
import { Monitor, Smartphone, Trophy, Zap } from "lucide-react";
import type { Socket } from "socket.io-client";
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
  return /CrKey|Chromecast|CastReceiver/i.test(ua) || params.get("cast") === "1";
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
      <div className="min-h-screen flex flex-col items-center justify-between p-6">
        <div />
        <form onSubmit={connectRoom} className="arcade-card p-8 max-w-md w-full text-center space-y-4">
          <h1 className="font-display text-4xl font-bold text-cyan-400">PartyHub TV</h1>
          <p className="text-sm" style={{ color: "var(--text-muted)" }}>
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
            className="w-full px-4 py-4 rounded-2xl border text-center font-display text-3xl tracking-widest uppercase outline-none"
            style={{ backgroundColor: "var(--bg-input)", borderColor: "var(--border-glass)" }}
          />
          {error && <p className="text-sm font-bold text-rose-400">{error}</p>}
          <TactileButton type="submit" variant="cyan" className="w-full py-4 text-lg">
            Verbind TV →
          </TactileButton>
        </form>

        <div className="flex flex-wrap items-center justify-center gap-3 text-xs pt-4" style={{ color: "var(--text-muted)" }}>
          <span>Toch meespelen of hosten op dit scherm?</span>
          <a
            href="/?mode=hub"
            onClick={() => sessionStorage.setItem("ph_force_hub", "1")}
            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full border font-bold hover:text-cyan-400"
            style={{ borderColor: "var(--border-glass)" }}
          >
            <Monitor className="w-3.5 h-3.5" /> Host-hub openen
          </a>
          <a
            href="/play"
            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full border font-bold hover:text-cyan-400"
            style={{ borderColor: "var(--border-glass)" }}
          >
            <Smartphone className="w-3.5 h-3.5" /> Meespelen (/play)
          </a>
        </div>
      </div>
    );
  }

  const sortedPlayers = [...room.players].sort((a, b) => b.score - a.score);
  const isFinished = Boolean((room.gameState as { finished?: boolean } | null)?.finished);

  return (
    <div className="h-screen w-screen overflow-hidden p-6 flex flex-col gap-5">
      <header className="flex items-center justify-between">
        <div className="flex items-center gap-4">
          <span className="font-display text-3xl font-bold text-cyan-400">PartyHub</span>
          <span className="px-4 py-1.5 rounded-full font-display text-xl font-bold tracking-widest bg-white/10">
            CODE: {room.code}
          </span>
        </div>
        <div className="text-sm font-bold" style={{ color: "var(--text-muted)" }}>
          Meedoen: <span className="text-amber-400">{window.location.origin}/play?room={room.code}</span>
        </div>
      </header>

      <div className="flex-1 grid grid-cols-12 gap-6 min-h-0">
        {/* Main TV Stage */}
        <section className="col-span-8 arcade-card p-8 flex flex-col items-center justify-center relative overflow-hidden">
          {room.activeGame === "lobby" && (
            <div className="text-center space-y-5">
              <h2 className="font-display text-4xl font-bold">Scan om mee te doen!</h2>
              {qrUrl && (
                <div className="inline-block bg-white p-4 rounded-3xl">
                  <img src={qrUrl} alt="QR" className="w-52 h-52" />
                </div>
              )}
              <div className="flex flex-wrap justify-center gap-3 max-w-2xl">
                {room.players.map((p) => (
                  <span key={p.id} className="px-4 py-2 rounded-2xl font-display text-xl font-bold bg-white/10">
                    {p.name}
                  </span>
                ))}
              </div>
            </div>
          )}

          {isFinished && room.activeGame !== "lobby" && (
            <div className="text-center space-y-5">
              <Trophy className="w-24 h-24 mx-auto text-amber-400" />
              <h2 className="font-display text-5xl font-bold">
                Winnaar: {sortedPlayers[0]?.name ?? "-"}!
              </h2>
              <p className="text-xl" style={{ color: "var(--text-muted)" }}>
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
              <div className="w-full h-full flex flex-col items-center justify-between">
                <div className="text-center">
                  <span className="text-xs font-extrabold uppercase px-3 py-1 rounded-full bg-amber-500/20 text-amber-400">
                    {st.question.category}
                  </span>
                  <h2 className="font-display text-3xl font-bold mt-2">{st.question.text}</h2>
                </div>
                <SpinnerWheel
                  letters={st.letters}
                  currentLetter={st.isSpinning ? null : st.currentLetter}
                  spinTrigger={spinTrigger}
                  disabled
                  size={290}
                />
                {st.activeBuzzerName && (
                  <div className="px-8 py-4 rounded-2xl bg-emerald-500 text-slate-950 font-display text-3xl font-bold flex items-center gap-3 shadow-2xl">
                    <Zap className="w-8 h-8" /> {st.activeBuzzerName} HEEFT GEBUZZED!
                  </div>
                )}
                {st.winnerName && (
                  <div className="px-8 py-4 rounded-2xl bg-amber-400 text-slate-950 font-display text-3xl font-bold flex items-center gap-3">
                    <Trophy className="w-8 h-8" /> WINNAAR: {st.winnerName}!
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
              <div className="text-center space-y-4">
                <span className="text-sm font-bold uppercase px-4 py-1 rounded-full bg-rose-500/20 text-rose-400">
                  Imposter · {st.category}
                </span>
                <h2 className="font-display text-4xl font-bold">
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
              <div className="w-full space-y-6 text-center">
                <h2 className="font-display text-3xl font-bold">{st.prompt}</h2>
                {st.phase === "submit_lies" && (
                  <p className="text-xl text-purple-400 font-bold">Typ je bluf in op je telefoon!</p>
                )}
                {st.phase !== "submit_lies" && (
                  <div className="grid grid-cols-2 gap-4 text-left">
                    {st.options.map((o) => (
                      <div
                        key={o.id}
                        className="p-4 rounded-2xl border-2"
                        style={{
                          backgroundColor: st.phase === "reveal" && o.isReal ? "rgba(0,230,118,0.2)" : "var(--bg-input)",
                          borderColor: st.phase === "reveal" && o.isReal ? "#00e676" : "var(--border-glass)"
                        }}
                      >
                        <div className="font-display text-2xl font-bold">{o.text}</div>
                        {st.phase === "reveal" && o.voterNames && o.voterNames.length > 0 && (
                          <div className="text-sm text-amber-400 mt-1">Gekozen door: {o.voterNames.join(", ")}</div>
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
              <div className="w-full space-y-6 text-center">
                <h2 className="font-display text-3xl font-bold">{st.prompt}</h2>
                {st.phase === "vote" ? (
                  <p className="text-xl text-pink-400 font-bold">Stem anoniem via /play!</p>
                ) : (
                  <div className="space-y-3 text-left max-w-2xl mx-auto">
                    {st.results.map((bar) => (
                      <div key={bar.playerId} className="space-y-1">
                        <div className="flex justify-between font-bold text-lg">
                          <span>{bar.playerName}</span>
                          <span className="text-pink-400">{bar.votes} ({bar.percentage}%)</span>
                        </div>
                        <div className="h-6 rounded-full overflow-hidden bg-white/10">
                          <div
                            className="h-full rounded-full transition-all duration-700"
                            style={{ width: `${bar.percentage}%`, backgroundColor: "#ec4899" }}
                          />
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
              <div className="w-full text-center space-y-5">
                <span className="text-sm font-bold uppercase px-4 py-1 rounded-full bg-blue-500/20 text-blue-400">
                  Pubquiz · {st.question.category}
                </span>
                <h2 className="font-display text-3xl font-bold">{st.question.question}</h2>
                {st.question.options && (
                  <div className="grid grid-cols-2 gap-4 max-w-2xl mx-auto">
                    {st.question.options.map((opt) => (
                      <div key={opt} className="p-4 rounded-2xl bg-white/10 font-display text-xl font-bold">
                        {opt}
                      </div>
                    ))}
                  </div>
                )}
                {st.activeBuzzerName && (
                  <div className="inline-flex items-center gap-3 px-8 py-4 rounded-2xl bg-emerald-500 text-slate-950 font-display text-3xl font-bold">
                    <Zap className="w-8 h-8" /> {st.activeBuzzerName}
                  </div>
                )}
                {st.revealedAnswer && (
                  <div className="inline-block px-8 py-4 rounded-2xl bg-emerald-500/20 border-2 border-emerald-400 font-display text-3xl font-bold text-emerald-400">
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
              <div className="w-full text-center space-y-3">
                <div className="flex items-center justify-center gap-3 text-sm font-bold text-teal-400">
                  <span>{st.mode === "1v1" ? "1v1 Duel" : "Groepsmodus"}</span>
                  <span>·</span>
                  <span>Hintgever: {st.psychicName}</span>
                  {st.mode === "1v1" && st.activeGuesserNames?.length > 0 && (
                    <>
                      <span>·</span>
                      <span className="text-amber-400">{st.activeGuesserNames.join(" vs ")}</span>
                    </>
                  )}
                </div>

                {st.phase === "clue" && (
                  <p className="font-display text-2xl font-bold">Wacht op hint van {st.psychicName}...</p>
                )}
                {st.hint && (
                  <h2 className="font-display text-4xl font-bold">&quot;{st.hint}&quot;</h2>
                )}
                {st.phase === "guess" && (
                  <p className="text-sm font-bold" style={{ color: "var(--text-muted)" }}>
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
                  size={390}
                />

                {st.pointsAwarded !== null && (
                  <p className="font-display text-2xl font-bold text-emerald-400">
                    Beste score: +{st.pointsAwarded} punten!
                  </p>
                )}
              </div>
            );
          })()}
        </section>

        {/* Live Scoreboard */}
        <aside className="col-span-4 arcade-card p-6 flex flex-col gap-3 overflow-y-auto">
          <h3 className="font-display text-xl font-bold" style={{ color: "var(--text-muted)" }}>
            SCOREBORD
          </h3>
          {sortedPlayers.map((p, idx) => (
            <div
              key={p.id}
              className="flex items-center justify-between px-4 py-3 rounded-2xl"
              style={{ backgroundColor: "var(--bg-input)" }}
            >
              <span className="font-display text-lg font-bold">#{idx + 1} {p.name}</span>
              <span className="font-display text-xl font-bold text-cyan-400">{p.score} pt</span>
            </div>
          ))}
        </aside>
      </div>
    </div>
  );
};
