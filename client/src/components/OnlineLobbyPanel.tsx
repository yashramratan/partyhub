import React, { useEffect, useState } from "react";
import { Copy, Check, Crown, Monitor, Users, X } from "lucide-react";
import { generateQrDataUrl } from "../lib/qr";
import type { RoomSnapshot } from "../lib/socket";
import { sfx } from "../lib/audio";
import { haptics } from "../lib/haptics";
import { SegmentedControl } from "./SegmentedControl";

interface OnlineLobbyPanelProps {
  room: RoomSnapshot;
  serverUrl: string;
  accent?: string;
  onKickPlayer: (playerId: string) => void;
  hostName: string;
  onHostNameChange: (name: string) => void;
  onToggleHostPlaying: (playing: boolean, name?: string) => void;
}

export const OnlineLobbyPanel: React.FC<OnlineLobbyPanelProps> = ({
  room,
  serverUrl,
  accent = "#00d4ff",
  onKickPlayer,
  hostName,
  onHostNameChange,
  onToggleHostPlaying
}) => {
  const [qrUrl, setQrUrl] = useState<string>("");
  const [copied, setCopied] = useState(false);
  const [draftName, setDraftName] = useState(hostName);

  useEffect(() => {
    setDraftName(hostName);
  }, [hostName]);

  const cleanServer = serverUrl.trim().replace(/\/+$/, "");
  const playUrl = `${cleanServer}/play?room=${room.code}`;
  const tvUrl = `${cleanServer}/tv?room=${room.code}`;
  const hostIsPlaying = Boolean(
    room.hostPlayerId && room.players.some((p) => p.id === room.hostPlayerId)
  );

  useEffect(() => {
    generateQrDataUrl(playUrl)
      .then(setQrUrl)
      .catch(() => setQrUrl(""));
  }, [playUrl]);

  const copyLink = async (url: string) => {
    sfx.tap();
    haptics.light();
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // ignore
    }
  };

  const saveHostName = (e?: React.FormEvent) => {
    e?.preventDefault();
    const trimmed = draftName.trim().slice(0, 20) || "Host";
    setDraftName(trimmed);
    onHostNameChange(trimmed);
    if (hostIsPlaying) {
      onToggleHostPlaying(true, trimmed);
    }
  };

  return (
    <div className="arcade-card p-4 space-y-4">
      <div className="flex items-center justify-between gap-3">
        <div>
          <span className="text-xs font-bold uppercase tracking-wider" style={{ color: "var(--text-muted)" }}>
            Kamercode
          </span>
          <div className="font-display text-3xl font-bold tracking-widest" style={{ color: accent }}>
            {room.code}
          </div>
        </div>
        <button
          type="button"
          onClick={() => copyLink(playUrl)}
          className="px-3 py-2 rounded-xl text-xs font-bold border inline-flex items-center gap-1.5 cursor-pointer"
          style={{
            backgroundColor: "var(--bg-surface-raised)",
            borderColor: "var(--border-glass)"
          }}
        >
          {copied ? <Check className="w-4 h-4 text-emerald-400" /> : <Copy className="w-4 h-4" />}
          {copied ? "Gekopieerd" : "Kopieer /play"}
        </button>
      </div>

      <div className="flex flex-col sm:flex-row items-center gap-4">
        {qrUrl && (
          <div className="bg-white p-2.5 rounded-2xl shrink-0">
            <img src={qrUrl} alt="QR-code om mee te doen" className="w-32 h-32 block" />
          </div>
        )}
        <div className="space-y-2 text-xs min-w-0 w-full">
          <div className="p-2.5 rounded-xl border" style={{ backgroundColor: "var(--bg-input)", borderColor: "var(--border-glass)" }}>
            <div className="font-bold mb-0.5" style={{ color: "var(--text-muted)" }}>Spelers (browser):</div>
            <div className="font-semibold break-all" style={{ color: accent }}>{playUrl}</div>
          </div>
          <div className="p-2.5 rounded-xl border" style={{ backgroundColor: "var(--bg-input)", borderColor: "var(--border-glass)" }}>
            <div className="font-bold mb-0.5 inline-flex items-center gap-1" style={{ color: "var(--text-muted)" }}>
              <Monitor className="w-3.5 h-3.5" /> TV-scherm (browser):
            </div>
            <div className="font-semibold break-all">{tvUrl}</div>
          </div>
        </div>
      </div>

      {/* Host speelt ook mee toggle */}
      <div
        className="p-3 rounded-2xl border space-y-2.5"
        style={{ backgroundColor: "var(--bg-input)", borderColor: "var(--border-glass)" }}
      >
        <div className="flex items-center justify-between gap-2">
          <div>
            <div className="text-xs font-extrabold inline-flex items-center gap-1.5">
              <Crown className="w-3.5 h-3.5 text-amber-400" />
              Host speelt ook mee
            </div>
            <p className="text-[11px]" style={{ color: "var(--text-muted)" }}>
              Speel direct mee vanaf dit scherm
            </p>
          </div>
          <div className="w-44 shrink-0">
            <SegmentedControl
              accent={accent}
              value={hostIsPlaying ? "yes" : "no"}
              onChange={(val) => {
                const nextPlaying = val === "yes";
                const trimmed = draftName.trim().slice(0, 20) || "Host";
                onHostNameChange(trimmed);
                onToggleHostPlaying(nextPlaying, trimmed);
              }}
              options={[
                { value: "no", label: "Alleen host" },
                { value: "yes", label: "Speelt mee" }
              ]}
            />
          </div>
        </div>

        {hostIsPlaying && (
          <form onSubmit={saveHostName} className="flex items-center gap-2">
            <input
              type="text"
              maxLength={20}
              value={draftName}
              onChange={(e) => setDraftName(e.target.value)}
              onBlur={() => saveHostName()}
              placeholder="Jouw spelersnaam..."
              className="flex-1 px-3 py-2 rounded-xl border text-xs font-bold outline-none"
              style={{
                backgroundColor: "var(--bg-surface)",
                borderColor: "var(--border-glass)"
              }}
            />
            <button
              type="submit"
              className="px-3 py-2 rounded-xl text-xs font-bold cursor-pointer border"
              style={{
                backgroundColor: `${accent}25`,
                borderColor: `${accent}66`,
                color: accent
              }}
            >
              Opslaan
            </button>
          </form>
        )}
      </div>

      <div>
        <div className="flex items-center gap-1.5 text-xs font-bold mb-2" style={{ color: "var(--text-muted)" }}>
          <Users className="w-3.5 h-3.5" /> Verbonden spelers ({room.players.length}/24)
        </div>
        {room.players.length === 0 ? (
          <p className="text-xs" style={{ color: "var(--text-muted)" }}>
            Scan de QR-code of vul code <strong>{room.code}</strong> in op {cleanServer}/play
          </p>
        ) : (
          <div className="flex flex-wrap gap-2 max-h-64 overflow-y-auto pr-1">
            {room.players.map((p) => {
              const isHost = p.id === room.hostPlayerId;
              return (
                <span
                  key={p.id}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-bold border"
                  style={{
                    backgroundColor: "var(--bg-surface-raised)",
                    borderColor: p.connected ? `${accent}66` : "var(--border-glass)",
                    opacity: p.connected ? 1 : 0.55
                  }}
                >
                  <span
                    className="w-2 h-2 rounded-full"
                    style={{ backgroundColor: p.connected ? "#00e676" : "#ff3d6e" }}
                  />
                  {isHost && <Crown className="w-3.5 h-3.5 text-amber-400" />}
                  {p.name} ({p.score} pt)
                  {!isHost && (
                    <button
                      type="button"
                      onClick={() => onKickPlayer(p.id)}
                      aria-label={`Verwijder ${p.name}`}
                      className="ml-0.5 text-rose-400 hover:text-rose-300 cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </span>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
