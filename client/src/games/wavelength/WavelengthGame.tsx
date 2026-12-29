import React, { useEffect, useState } from "react";
import { Check, Eye, EyeOff, Play, RotateCcw, WifiOff } from "lucide-react";
import type { Socket } from "socket.io-client";
import { OnlineLobbyPanel } from "../../components/OnlineLobbyPanel";
import { TactileButton } from "../../components/TactileButton";
import { WavelengthDial } from "../../components/WavelengthDial";
import type { HostSecretPayload, RoomSnapshot } from "../../lib/socket";

interface WavelengthState {
  roundId: number;
  phase: "clue" | "guess" | "reveal";
  leftLabel: string;
  rightLabel: string;
  psychicPlayerId: string;
  psychicName: string;
  hint: string | null;
  guessValue: number;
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
  const [hintInput, setHintInput] = useState("");
  const [showTarget, setShowTarget] = useState(false);

  useEffect(() => {
    if (serverOnline && !room) onCreateOrEnsureRoom();
  }, [serverOnline, room, onCreateOrEnsureRoom]);

  const gState = room?.activeGame === "wavelength" ? (room.gameState as WavelengthState | null) : null;

  useEffect(() => {
    setHintInput("");
    setShowTarget(false);
  }, [gState?.roundId]);

  useEffect(() => {
    if (!gState && room) {
      const ready = room.players.length >= 2;
      setStickyBottom(
        <TactileButton
          customBg="#14b8a6"
          customLip="#0f766e"
          customFg="#ffffff"
          className="w-full py-4 text-lg"
          disabled={!serverOnline || !ready}
          onClick={() => socket?.emit("select_game", { code: room.code, game: "wavelength" })}
        >
          <Play className="w-5 h-5" />
          {!ready ? "Min. 2 spelers nodig..." : "Start Op Eén Lijn →"}
        </TactileButton>
      );
    } else {
      setStickyBottom(null);
    }
    return () => setStickyBottom(null);
  }, [gState, room, serverOnline, socket, setStickyBottom]);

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
      <OnlineLobbyPanel
        room={room}
        serverUrl={serverUrl}
        accent="#14b8a6"
        onKickPlayer={onKickPlayer}
        hostName={hostName}
        onHostNameChange={onHostNameChange}
        onToggleHostPlaying={onToggleHostPlaying}
      />
    );
  }

  const isHostPsychic = Boolean(hostPlayerId && gState.psychicPlayerId === hostPlayerId);
  const targetVal =
    hostSecret?.game === "wavelength" && typeof hostSecret.data === "number"
      ? hostSecret.data
      : null;

  return (
    <div className="arcade-card p-5 space-y-4 text-center">
      <span className="text-xs font-extrabold uppercase px-3 py-1 rounded-full bg-teal-500/20 text-teal-400">
        Ronde {gState.roundId} · Hint-gever: {gState.psychicName}
      </span>

      <WavelengthDial
        leftLabel={gState.leftLabel}
        rightLabel={gState.rightLabel}
        guessValue={gState.guessValue}
        revealedTarget={gState.revealedTarget}
      />

      {gState.phase === "clue" && (
        isHostPsychic && hostPlayerId ? (
          <div className="space-y-3 p-3.5 rounded-2xl border" style={{ backgroundColor: "var(--bg-input)", borderColor: "var(--border-glass)" }}>
            <div className="text-xs font-bold uppercase text-teal-400">Jij bent de Hint-gever!</div>
            <TactileButton variant="neutral" className="w-full" onClick={() => setShowTarget((v) => !v)}>
              {showTarget ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              {showTarget ? "Verberg doelwit" : "Toon jouw geheime doelwit"}
            </TactileButton>
            {showTarget && (
              <div className="p-3 rounded-xl bg-teal-500/15 border border-teal-500/40">
                <div className="text-xs font-bold text-teal-400">JOUW GEHEIME DOELWIT (0–100)</div>
                <div className="font-display text-4xl font-bold">{targetVal ?? "?"}</div>
              </div>
            )}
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
            Wachten op een hint van <strong>{gState.psychicName}</strong>...
          </p>
        )
      )}

      {gState.phase === "guess" && (
        <div className="space-y-3">
          <div className="p-3 rounded-2xl border" style={{ backgroundColor: "var(--bg-input)", borderColor: "var(--border-glass)" }}>
            <div className="text-xs font-bold" style={{ color: "var(--text-muted)" }}>HINT</div>
            <div className="font-display text-2xl font-bold text-teal-400">"{gState.hint}"</div>
          </div>

          {isHostPsychic ? (
            <p className="text-xs font-bold" style={{ color: "var(--text-muted)" }}>
              De andere spelers plaatsen nu de wijzer op /play!
            </p>
          ) : (
            <input
              type="range"
              min={0}
              max={100}
              value={gState.guessValue}
              onChange={(e) => socket?.emit("wl_guess", { code: room.code, value: Number(e.target.value) })}
              className="w-full accent-teal-400"
            />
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
            +{gState.pointsAwarded} punten verdiend!
          </p>
          <TactileButton
            customBg="#14b8a6"
            customLip="#0f766e"
            customFg="#ffffff"
            className="w-full py-4"
            onClick={() => socket?.emit("wl_next", { code: room.code })}
          >
            <RotateCcw className="w-5 h-5" /> Volgende Schaal
          </TactileButton>
        </div>
      )}
    </div>
  );
};
