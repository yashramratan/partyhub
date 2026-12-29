import React, { useEffect, useState } from "react";
import { Eye, EyeOff, Play, RotateCcw, Vote, WifiOff } from "lucide-react";
import type { Socket } from "socket.io-client";
import { OnlineLobbyPanel } from "../../components/OnlineLobbyPanel";
import { SegmentedControl } from "../../components/SegmentedControl";
import { TactileButton } from "../../components/TactileButton";
import type { HostSecretPayload, RoomSnapshot } from "../../lib/socket";

interface InfiltrantState {
  roundId: number;
  variant: "spyfall" | "undercover";
  phase: "roles" | "voting" | "reveal";
  category: string;
  discussionSeconds: number;
  infiltrantCount: number;
  votedPlayerIds: string[];
  voteResults: Array<{ targetId: string; targetName: string; votes: number }>;
  revealedLocation: string | null;
  revealedUndercoverWord: string | null;
  revealedInfiltrants: Array<{ id: string; name: string }>;
  citizensWon: boolean | null;
}

export const InfiltrantGame: React.FC<{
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
  setStickyBottom
}) => {
  const [variant, setVariant] = useState<"spyfall" | "undercover">("spyfall");
  const [infiltrantCount, setInfiltrantCount] = useState<number>(1);
  const [discussionMinutes, setDiscussionMinutes] = useState<number>(4);
  const [timerSec, setTimerSec] = useState<number>(0);
  const [showRole, setShowRole] = useState(false);

  useEffect(() => {
    if (serverOnline && !room) onCreateOrEnsureRoom();
  }, [serverOnline, room, onCreateOrEnsureRoom]);

  const gState = room?.activeGame === "infiltrant" ? (room.gameState as InfiltrantState | null) : null;

  useEffect(() => {
    setShowRole(false);
  }, [gState?.roundId, gState?.phase]);

  useEffect(() => {
    if (!gState || gState.phase !== "roles") return;
    setTimerSec(gState.discussionSeconds);
    const id = setInterval(() => {
      setTimerSec((t) => Math.max(0, t - 1));
    }, 1000);
    return () => clearInterval(id);
  }, [gState?.roundId, gState?.phase, gState?.discussionSeconds]);

  useEffect(() => {
    if (!gState && room) {
      const ready = room.players.length >= 3;
      setStickyBottom(
        <TactileButton
          variant="coral"
          className="w-full py-4 text-lg"
          disabled={!serverOnline || !ready}
          onClick={() => {
            socket?.emit("select_game", {
              code: room.code,
              game: "infiltrant",
              options: { variant, infiltrantCount, discussionSeconds: discussionMinutes * 60 }
            });
          }}
        >
          <Play className="w-5 h-5" />
          {!ready ? "Min. 3 spelers nodig..." : "Deel geheime rollen uit →"}
        </TactileButton>
      );
    } else {
      setStickyBottom(null);
    }
    return () => setStickyBottom(null);
  }, [gState, room, serverOnline, variant, infiltrantCount, discussionMinutes, socket, setStickyBottom]);

  if (!serverOnline) {
    return (
      <div className="arcade-card p-6 text-center space-y-2">
        <WifiOff className="w-10 h-10 mx-auto text-rose-400" />
        <p className="font-bold">Server niet bereikbaar</p>
      </div>
    );
  }

  if (!room) return <div className="arcade-card p-5 text-center text-sm">Kamer aanmaken...</div>;

  if (!gState) {
    return (
      <div className="space-y-4">
        <OnlineLobbyPanel
          room={room}
          serverUrl={serverUrl}
          accent="#ff3d6e"
          onKickPlayer={onKickPlayer}
          hostName={hostName}
          onHostNameChange={onHostNameChange}
          onToggleHostPlaying={onToggleHostPlaying}
        />
        <div className="arcade-card p-4 space-y-4">
          <div>
            <p className="text-xs font-bold mb-2" style={{ color: "var(--text-muted)" }}>Spelvariant</p>
            <SegmentedControl
              accent="#ff3d6e"
              value={variant}
              onChange={setVariant}
              options={[
                { value: "spyfall", label: "Spyfall (geen woord)" },
                { value: "undercover", label: "Undercover (afwijkend)" }
              ]}
            />
          </div>
          <div>
            <p className="text-xs font-bold mb-2" style={{ color: "var(--text-muted)" }}>Aantal infiltranten</p>
            <SegmentedControl
              accent="#ff3d6e"
              value={infiltrantCount}
              onChange={setInfiltrantCount}
              options={[
                { value: 1, label: "1 Infiltrant" },
                { value: 2, label: "2 (vanaf 5 sp.)" }
              ]}
            />
          </div>
          <div>
            <p className="text-xs font-bold mb-2" style={{ color: "var(--text-muted)" }}>Discussietijd</p>
            <SegmentedControl
              accent="#ff3d6e"
              value={discussionMinutes}
              onChange={setDiscussionMinutes}
              options={[
                { value: 3, label: "3 min" },
                { value: 4, label: "4 min" },
                { value: 6, label: "6 min" }
              ]}
            />
          </div>
        </div>
      </div>
    );
  }

  const mm = String(Math.floor(timerSec / 60)).padStart(2, "0");
  const ss = String(timerSec % 60).padStart(2, "0");
  const sec = (hostSecret?.game === "infiltrant" ? hostSecret.data : null) as {
    isInfiltrant: boolean;
    word: string | null;
    category: string;
  } | null;
  const hostVoted = Boolean(hostPlayerId && gState.votedPlayerIds.includes(hostPlayerId));

  return (
    <div className="space-y-4">
      <div className="arcade-card p-5 text-center space-y-2">
        <span className="text-xs font-extrabold uppercase px-3 py-1 rounded-full bg-rose-500/20 text-rose-400">
          Ronde {gState.roundId} · {gState.category}
        </span>

        {gState.phase === "roles" && (
          <>
            <h2 className="font-display text-4xl font-bold text-rose-400">{mm}:{ss}</h2>
            <p className="text-sm" style={{ color: "var(--text-muted)" }}>
              Iedereen bekijkt zijn geheime rol op zijn eigen telefoon. Stel elkaar vragen!
            </p>
            {hostPlayerId && (
              <div className="p-3.5 rounded-2xl border space-y-2.5 text-center" style={{ backgroundColor: "var(--bg-input)", borderColor: "var(--border-glass)" }}>
                <div className="text-xs font-bold uppercase text-rose-400">Jouw Geheime Rol</div>
                <TactileButton variant="neutral" className="w-full" onClick={() => setShowRole((v) => !v)}>
                  {showRole ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  {showRole ? "Verberg rol" : "Tik om jouw rol te bekijken"}
                </TactileButton>
                {showRole && sec && (
                  <div className="p-3 rounded-xl border" style={{ backgroundColor: "var(--bg-surface)", borderColor: "var(--border-glass)" }}>
                    {sec.isInfiltrant ? (
                      <>
                        <div className="font-display text-xl font-bold text-rose-400">JIJ BENT DE INFILTRANT!</div>
                        <p className="text-xs mt-1" style={{ color: "var(--text-muted)" }}>
                          {sec.word ? `Jouw afwijkende woord: ${sec.word}` : "Je weet de geheime locatie niet. Doe alsof!"}
                        </p>
                      </>
                    ) : (
                      <>
                        <div className="text-xs font-bold text-emerald-400">GEHEIME LOCATIE</div>
                        <div className="font-display text-xl font-bold mt-1">{sec.word}</div>
                      </>
                    )}
                  </div>
                )}
              </div>
            )}
            <TactileButton
              variant="coral"
              className="w-full py-4 mt-2"
              onClick={() => socket?.emit("infiltrant_start_vote", { code: room.code })}
            >
              <Vote className="w-5 h-5" /> Start Anonieme Stemming
            </TactileButton>
          </>
        )}

        {gState.phase === "voting" && (
          <>
            <h2 className="font-display text-2xl font-bold">Stemmen op de Infiltrant!</h2>
            <p className="text-sm" style={{ color: "var(--text-muted)" }}>
              Gestemd: {gState.votedPlayerIds.length} / {room.players.length}
            </p>
            {hostPlayerId && (
              <div className="p-3.5 rounded-2xl border space-y-2 text-center" style={{ backgroundColor: "var(--bg-input)", borderColor: "var(--border-glass)" }}>
                <div className="text-xs font-bold uppercase text-rose-400">Jouw stem</div>
                {hostVoted ? (
                  <p className="text-xs font-bold text-emerald-400">Jouw stem is opgeslagen!</p>
                ) : (
                  <div className="space-y-2">
                    {room.players
                      .filter((p) => p.id !== hostPlayerId)
                      .map((p) => (
                        <TactileButton
                          key={p.id}
                          variant="neutral"
                          className="w-full"
                          onClick={() =>
                            socket?.emit("infiltrant_vote", {
                              code: room.code,
                              playerId: hostPlayerId,
                              targetId: p.id
                            })
                          }
                        >
                          Stem op {p.name}
                        </TactileButton>
                      ))}
                  </div>
                )}
              </div>
            )}
            <TactileButton
              variant="gold"
              className="w-full py-4 mt-2"
              onClick={() => socket?.emit("infiltrant_reveal", { code: room.code })}
            >
              <Eye className="w-5 h-5" /> Onthul Infiltrant & Locatie
            </TactileButton>
          </>
        )}

        {gState.phase === "reveal" && (
          <div className="space-y-3 text-left pt-2">
            <div className="p-3.5 rounded-2xl text-center" style={{ backgroundColor: "var(--bg-input)" }}>
              <div className="text-xs font-bold" style={{ color: "var(--text-muted)" }}>Geheime locatie</div>
              <div className="font-display text-2xl font-bold text-cyan-400">{gState.revealedLocation}</div>
              {gState.revealedUndercoverWord && (
                <div className="text-xs mt-1 text-amber-400">
                  Undercover woord: <strong>{gState.revealedUndercoverWord}</strong>
                </div>
              )}
            </div>

            <div className="p-3.5 rounded-2xl text-center" style={{ backgroundColor: "var(--bg-input)" }}>
              <div className="text-xs font-bold" style={{ color: "var(--text-muted)" }}>De Infiltrant(en)</div>
              <div className="font-display text-xl font-bold text-rose-400">
                {gState.revealedInfiltrants.map((i) => i.name).join(", ")}
              </div>
              <div className="text-xs font-bold mt-1" style={{ color: gState.citizensWon ? "#00e676" : "#ff3d6e" }}>
                {gState.citizensWon ? "Burgers winnen (+2 pt)!" : "Infiltrant ontsnapt (+3 pt)!"}
              </div>
            </div>

            <TactileButton
              variant="coral"
              className="w-full py-4"
              onClick={() =>
                socket?.emit("infiltrant_next", {
                  code: room.code,
                  options: { variant, infiltrantCount, discussionSeconds: discussionMinutes * 60 }
                })
              }
            >
              <RotateCcw className="w-5 h-5" /> Volgende Ronde
            </TactileButton>
          </div>
        )}
      </div>
    </div>
  );
};
