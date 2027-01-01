import React, { useEffect, useRef, useState } from "react";
import { FastForward, ImagePlus, Play, RotateCcw, Sparkles, Trophy, WifiOff } from "lucide-react";
import type { Socket } from "socket.io-client";
import { DeadlineCountdown } from "../../components/DeadlineCountdown";
import { HostLiveControls } from "../../components/HostLiveControls";
import { MemeCard } from "../../components/MemeCard";
import { OnlineLobbyPanel } from "../../components/OnlineLobbyPanel";
import { SegmentedControl } from "../../components/SegmentedControl";
import { TactileButton } from "../../components/TactileButton";
import { sfx } from "../../lib/audio";
import { haptics } from "../../lib/haptics";
import { compressImageFile } from "../../lib/imageCompress";
import type { RoomSnapshot } from "../../lib/socket";

interface MemeMakerGameProps {
  socket: Socket | null;
  room: RoomSnapshot | null;
  serverUrl: string;
  serverOnline: boolean;
  onCreateOrEnsureRoom: () => void;
  onKickPlayer: (playerId: string) => void;
  hostPlayerId: string | null;
  hostName: string;
  onHostNameChange: (name: string) => void;
  onToggleHostPlaying: (playing: boolean, nameOverride?: string) => void;
  setStickyBottom: (node: React.ReactNode) => void;
}

const ACCENT = "#f43f5e";

export const MemeMakerGame: React.FC<MemeMakerGameProps> = ({
  socket,
  room,
  serverUrl,
  serverOnline,
  onCreateOrEnsureRoom,
  onKickPlayer,
  hostPlayerId,
  hostName,
  onHostNameChange,
  onToggleHostPlaying,
  setStickyBottom
}) => {
  const [customPhotoMode, setCustomPhotoMode] = useState(false);
  const [maxRounds, setMaxRounds] = useState<number | null>(5);
  const [inputSeconds, setInputSeconds] = useState<number>(60);
  const [topText, setTopText] = useState("");
  const [bottomText, setBottomText] = useState("");
  const [uploadError, setUploadError] = useState("");
  const [selectError, setSelectError] = useState("");
  const fileRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (serverOnline && !room) onCreateOrEnsureRoom();
  }, [serverOnline, room, onCreateOrEnsureRoom]);

  const gs = room?.activeGame === "mememaker" && room.gameState ? (room.gameState as any) : null;

  useEffect(() => {
    setTopText("");
    setBottomText("");
    setUploadError("");
  }, [gs?.roundId, gs?.phase]);

  const startOnline = React.useCallback(() => {
    if (!socket || !room) return;
    setSelectError("");
    sfx.tap();
    haptics.medium();
    socket.emit(
      "select_game",
      {
        code: room.code,
        game: "mememaker",
        options: { customPhotoMode, maxRounds, inputSeconds }
      },
      (res: { ok?: boolean; reason?: string }) => {
        if (res && res.ok === false) {
          setSelectError(res.reason || "Kon spel niet starten.");
        }
      }
    );
  }, [socket, room, customPhotoMode, maxRounds, inputSeconds]);

  useEffect(() => {
    if (!gs) {
      setStickyBottom(
        <TactileButton
          customBg={ACCENT}
          customLip="#be123c"
          customFg="#ffffff"
          className="w-full py-3.5 text-base"
          disabled={!serverOnline || !room || room.players.length < 2}
          onClick={startOnline}
        >
          <Play className="w-5 h-5" /> Start Meme Maker ({room?.players.length ?? 0}/2+)
        </TactileButton>
      );
    } else if (gs.finished) {
      setStickyBottom(
        <TactileButton
          customBg={ACCENT}
          customLip="#be123c"
          customFg="#ffffff"
          className="w-full py-3.5 text-base"
          onClick={startOnline}
        >
          <RotateCcw className="w-5 h-5" /> Opnieuw spelen
        </TactileButton>
      );
    } else if (gs.phase === "reveal") {
      setStickyBottom(
        <TactileButton
          customBg={ACCENT}
          customLip="#be123c"
          customFg="#ffffff"
          className="w-full py-3.5 text-base"
          onClick={() => {
            sfx.tap();
            socket?.emit("meme_next", { code: room?.code, customPhotoMode });
          }}
        >
          Volgende ronde →
        </TactileButton>
      );
    } else {
      setStickyBottom(null);
    }
    return () => setStickyBottom(null);
  }, [gs, room, serverOnline, socket, startOnline, customPhotoMode, setStickyBottom]);

  const handlePhotoSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file || !socket || !room) return;
    setUploadError("");
    try {
      const dataUrl = await compressImageFile(file);
      socket.emit(
        "meme_set_image",
        { code: room.code, imageDataUrl: dataUrl, title: "Eigen foto" },
        (res: { ok?: boolean; reason?: string }) => {
          if (!res?.ok) setUploadError(res?.reason || "Upload mislukt.");
          else sfx.guessed();
        }
      );
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : "Kon foto niet verwerken.");
    }
  };

  if (!gs) {
    return (
      <div className="space-y-4">
        {!room ? (
          <div className="arcade-card p-5 text-center space-y-3">
            {serverOnline ? (
              <>
                <p className="text-sm font-semibold" style={{ color: "var(--text-muted)" }}>
                  Open een gedeelde online lobby voor alle spelers en de TV.
                </p>
                <TactileButton customBg={ACCENT} customLip="#be123c" customFg="#ffffff" onClick={onCreateOrEnsureRoom}>
                  Maak online kamer
                </TactileButton>
              </>
            ) : (
              <div className="flex flex-col items-center gap-2 text-rose-400">
                <WifiOff className="w-7 h-7" />
                <p className="text-sm font-bold">Server niet bereikbaar</p>
              </div>
            )}
          </div>
        ) : (
          <OnlineLobbyPanel
            room={room}
            serverUrl={serverUrl}
            accent={ACCENT}
            onKickPlayer={onKickPlayer}
            hostName={hostName}
            onHostNameChange={onHostNameChange}
            onToggleHostPlaying={onToggleHostPlaying}
          />
        )}

        <div className="arcade-card p-4 space-y-4">
          {selectError && (
            <p className="text-xs font-bold text-rose-400 text-center">{selectError}</p>
          )}
          <h3 className="font-display font-bold text-base">Spelinstellingen</h3>
          <div>
            <label className="text-xs font-bold block mb-1.5" style={{ color: "var(--text-muted)" }}>
              Afbeeldingen
            </label>
            <SegmentedControl
              accent={ACCENT}
              value={customPhotoMode ? "custom" : "templates"}
              onChange={(v) => setCustomPhotoMode(v === "custom")}
              options={[
                { label: "Meme Templates", value: "templates" },
                { label: "Eigen foto-modus", value: "custom" }
              ]}
            />
          </div>
          <div>
            <label className="text-xs font-bold block mb-1.5" style={{ color: "var(--text-muted)" }}>
              Aantal rondes
            </label>
            <SegmentedControl
              accent={ACCENT}
              value={maxRounds === null ? "inf" : String(maxRounds)}
              onChange={(v) => setMaxRounds(v === "inf" ? null : Number(v))}
              options={[
                { label: "3", value: "3" },
                { label: "5", value: "5" },
                { label: "8", value: "8" },
                { label: "∞", value: "inf" }
              ]}
            />
          </div>
          <div>
            <label className="text-xs font-bold block mb-1.5" style={{ color: "var(--text-muted)" }}>
              Invoertijd
            </label>
            <SegmentedControl
              accent={ACCENT}
              value={String(inputSeconds)}
              onChange={(v) => setInputSeconds(Number(v))}
              options={[
                { label: "45s", value: "45" },
                { label: "60s", value: "60" },
                { label: "90s", value: "90" },
                { label: "∞", value: "0" }
              ]}
            />
          </div>
        </div>
      </div>
    );
  }

  if (gs.finished) {
    const sorted = [...(room?.players ?? [])].sort((a, b) => b.score - a.score);
    return (
      <div className="arcade-card p-6 text-center space-y-4">
        <Trophy className="w-10 h-10 mx-auto text-rose-400" />
        <h2 className="font-display font-bold text-2xl">{sorted[0]?.name ?? "Winnaar"} wint!</h2>
        <div className="space-y-2 text-left">
          {sorted.map((p, idx) => (
            <div
              key={p.id}
              className="flex justify-between px-3 py-2 rounded-xl border"
              style={{ borderColor: "var(--border-glass)", backgroundColor: "var(--bg-glass)" }}
            >
              <span className="font-bold text-sm">#{idx + 1} {p.name}</span>
              <span className="font-display font-bold text-rose-400">{p.score} pt</span>
            </div>
          ))}
        </div>
      </div>
    );
  }

  const hostSubmitted =
    Boolean(hostPlayerId) && Array.isArray(gs.submittedPlayerIds) && gs.submittedPlayerIds.includes(hostPlayerId);
  const hostVoted =
    Boolean(hostPlayerId) && Array.isArray(gs.votedPlayerIds) && gs.votedPlayerIds.includes(hostPlayerId);

  return (
    <div className="space-y-4">
      <div className="arcade-card p-4 space-y-3">
        <div className="flex justify-between text-xs font-bold" style={{ color: "var(--text-muted)" }}>
          <span>Ronde {gs.roundId}{gs.maxRounds ? `/${gs.maxRounds}` : ""}</span>
          <span className="text-rose-400">{gs.templateName}</span>
        </div>

        <MemeCard imageUrl={gs.templateUrl} />

        {gs.phase === "choose_template" && (
          <div className="space-y-2">
            <input
              ref={fileRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={handlePhotoSelect}
            />
            <div className="grid grid-cols-2 gap-2">
              <TactileButton
                customBg={ACCENT}
                customLip="#be123c"
                customFg="#ffffff"
                onClick={() => fileRef.current?.click()}
              >
                <ImagePlus className="w-4 h-4" /> Upload foto
              </TactileButton>
              <TactileButton
                customBg="#334155"
                customLip="#1e293b"
                customFg="#ffffff"
                onClick={() => socket?.emit("meme_use_default", { code: room?.code })}
              >
                <Sparkles className="w-4 h-4" /> Template gebruiken
              </TactileButton>
            </div>
            {uploadError && <p className="text-xs font-bold text-rose-400 text-center">{uploadError}</p>}
          </div>
        )}

        {gs.phase === "caption" && (
          <div className="space-y-2 text-center">
            {gs.deadlineAt && (
              <div className="flex items-center justify-center gap-2">
                <DeadlineCountdown deadlineAt={gs.deadlineAt} serverNow={room?.serverNow} />
                <button
                  type="button"
                  onClick={() => socket?.emit("extend_timer", { code: room?.code })}
                  className="px-3 py-1 rounded-full text-xs font-bold border border-amber-500/50 bg-amber-500/15 text-amber-300 cursor-pointer active:scale-95 transition-transform"
                >
                  +15s
                </button>
              </div>
            )}
            <p className="text-xs font-bold" style={{ color: "var(--text-muted)" }}>
              Captions ingestuurd: {gs.submittedPlayerIds?.length ?? 0} / {room?.players.length ?? 0}
            </p>
            <button
              type="button"
              onClick={() => socket?.emit("meme_force_next", { code: room?.code })}
              className="w-full py-2 px-3 rounded-xl text-xs font-bold border border-rose-500/40 text-rose-400 bg-rose-500/10 inline-flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <FastForward className="w-3.5 h-3.5" /> Start stemmen
            </button>
          </div>
        )}

        {gs.phase === "vote" && (
          <div className="space-y-2 text-center">
            <p className="text-xs font-bold" style={{ color: "var(--text-muted)" }}>
              Gestemd: {gs.votedPlayerIds?.length ?? 0} / {room?.players.length ?? 0}
            </p>
            <button
              type="button"
              onClick={() => socket?.emit("meme_force_next", { code: room?.code })}
              className="w-full py-2 px-3 rounded-xl text-xs font-bold border border-rose-500/40 text-rose-400 bg-rose-500/10 inline-flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <FastForward className="w-3.5 h-3.5" /> Forceer uitslag
            </button>
          </div>
        )}

        {gs.phase === "reveal" && (
          <div className="space-y-2">
            {(gs.captions ?? []).map((c: any) => (
              <div
                key={c.id}
                className="p-3 rounded-xl border space-y-1"
                style={{ borderColor: "var(--border-glass)", backgroundColor: "var(--bg-glass)" }}
              >
                <div className="flex justify-between text-xs font-bold">
                  <span className="text-rose-400">{c.playerName}</span>
                  <span>{c.votes ?? 0} stem(men)</span>
                </div>
                <p className="text-sm font-bold">
                  {[c.topText, c.bottomText].filter(Boolean).join(" / ")}
                </p>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Host play-along */}
      {hostPlayerId && gs.phase === "caption" && (
        <div className="arcade-card p-4 space-y-2 border-rose-500/40">
          <p className="text-xs font-bold uppercase text-rose-400">Jouw meme-caption ({hostName})</p>
          {hostSubmitted ? (
            <p className="text-sm font-bold text-emerald-400 text-center">✓ Ingestuurd!</p>
          ) : (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!topText.trim() && !bottomText.trim()) return;
                sfx.tap();
                socket?.emit("meme_caption", {
                  code: room?.code,
                  playerId: hostPlayerId,
                  topText: topText.trim(),
                  bottomText: bottomText.trim()
                });
              }}
              className="space-y-2"
            >
              <input
                type="text"
                value={topText}
                onChange={(e) => setTopText(e.target.value)}
                placeholder="Boventekst (optioneel)"
                className="w-full px-3 py-2 rounded-xl border text-sm font-bold outline-none"
                style={{ backgroundColor: "var(--bg-input)", borderColor: "var(--border-glass)" }}
              />
              <input
                type="text"
                value={bottomText}
                onChange={(e) => setBottomText(e.target.value)}
                placeholder="Ondertekst"
                className="w-full px-3 py-2 rounded-xl border text-sm font-bold outline-none"
                style={{ backgroundColor: "var(--bg-input)", borderColor: "var(--border-glass)" }}
              />
              <TactileButton type="submit" customBg={ACCENT} customLip="#be123c" customFg="#fff" className="w-full">
                Verstuur caption
              </TactileButton>
            </form>
          )}
        </div>
      )}

      {hostPlayerId && gs.phase === "vote" && (
        <div className="arcade-card p-4 space-y-2 border-rose-500/40">
          <p className="text-xs font-bold uppercase text-rose-400">Stem op de leukste ({hostName})</p>
          {hostVoted ? (
            <p className="text-sm font-bold text-emerald-400 text-center">✓ Gestemd!</p>
          ) : (
            <div className="space-y-2">
              {(gs.captions ?? []).map((c: any) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => {
                    socket?.emit(
                      "meme_vote",
                      { code: room?.code, playerId: hostPlayerId, captionId: c.id },
                      (res: { ok?: boolean; reason?: string }) => {
                        if (!res?.ok && res?.reason) setUploadError(res.reason);
                        else sfx.tap();
                      }
                    );
                  }}
                  className="w-full text-left p-2.5 rounded-xl border text-sm font-bold cursor-pointer"
                  style={{ borderColor: "var(--border-glass)", backgroundColor: "var(--bg-glass)" }}
                >
                  {[c.topText, c.bottomText].filter(Boolean).join(" / ")}
                </button>
              ))}
              {uploadError && <p className="text-xs text-rose-400 font-bold">{uploadError}</p>}
            </div>
          )}
        </div>
      )}

      {room && (
        <HostLiveControls
          room={room}
          accent={ACCENT}
          onForceNext={
            gs.phase !== "reveal" ? () => socket?.emit("meme_force_next", { code: room.code }) : undefined
          }
          onStopGame={() => socket?.emit("end_game", { code: room.code })}
          onKickPlayer={onKickPlayer}
        />
      )}
    </div>
  );
};
