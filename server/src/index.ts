import cors from "cors";
import express from "express";
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { Server } from "socket.io";
import {
  initBlufQuiz,
  revealBlufQuiz,
  startBlufVoting,
  submitBlufLie,
  submitBlufVote
} from "./engines/blufQuizEngine.js";
import {
  getInfiltrantSecretForPlayer,
  initInfiltrant,
  revealInfiltrant,
  startInfiltrantVoting,
  submitInfiltrantVote,
  type InfiltrantVariant
} from "./engines/infiltrantEngine.js";
import {
  initMostLikely,
  revealMostLikely,
  submitMostLikelyVote
} from "./engines/mostLikelyEngine.js";
import {
  completePimPamPetSpin,
  handlePimPamPetBuzz,
  initPimPamPet,
  judgePimPamPet,
  nextPimPamPetRound,
  startPimPamPetSpin
} from "./engines/pimPamPetOnline.js";
import {
  forceAdvanceWavelength,
  getWavelengthTarget,
  initWavelength,
  revealWavelength,
  submitWavelengthHint,
  submitWavelengthPlayerGuess,
  updateWavelengthGuess,
  type WavelengthMode
} from "./engines/wavelengthEngine.js";
import {
  addDrawStroke,
  approveSkribblGuess,
  clearDrawCanvas,
  forceNextTekenRaadStep,
  getTekenRaadSecretForPlayer,
  initTekenRaad,
  revealSkribblHint,
  submitFakeArtistVote,
  submitSkribblGuess,
  undoDrawStroke,
  type TekenRaadMode
} from "./engines/tekenRaadEngine.js";
import {
  initSchattingen,
  revealSchattingen,
  submitSchatting
} from "./engines/schattingenEngine.js";
import {
  forceNextMemePhase,
  initMemeMaker,
  setMemeCustomImage,
  submitMemeCaption,
  useDefaultMemeTemplate,
  voteMemeCaption
} from "./engines/memeMakerEngine.js";
import {
  forceRevealGalgje,
  guessGalgjeLetter,
  guessGalgjeWholeWord,
  initGalgje,
  setCustomGalgjeWord
} from "./engines/galgjeEngine.js";
import {
  sanitizeCustomPool,
  sanitizeFiniteNumber,
  sanitizeImageDataUrl,
  sanitizeOptionalInt,
  sanitizeString,
  sanitizeStroke
} from "./validation.js";
import { extendDeadline } from "./timers.js";
import { RoomManager } from "./roomManager.js";
import { IpRateLimiter } from "./rateLimiter.js";
import type { OnlineGameId, Room } from "./types.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT || 3050);
const SERVER_PROTOCOL_VERSION = 2;
const MIN_CLIENT_PROTOCOL_VERSION = 2;
const SERVER_VERSION = "2.0.0";
const ROOM_TTL_MS = 2 * 60 * 60 * 1000;

const app = express();
app.use(cors());
app.use(express.json());

const httpServer = http.createServer(app);
const io = new Server(httpServer, {
  maxHttpBufferSize: 5e5,
  cors: {
    origin: "*",
    methods: ["GET", "POST"]
  }
});

const rooms = new RoomManager();
const rateLimiter = new IpRateLimiter(20, 60_000);

function getClientIp(socket: { handshake: { headers: Record<string, unknown>; address: string } }): string {
  const cfIp = socket.handshake.headers["cf-connecting-ip"];
  if (typeof cfIp === "string" && cfIp.trim()) return cfIp.trim();
  const fwd = socket.handshake.headers["x-forwarded-for"];
  if (typeof fwd === "string" && fwd.trim()) return fwd.split(",")[0].trim();
  return socket.handshake.address || "unknown";
}

setInterval(() => {
  rooms.cleanupStaleRooms(ROOM_TTL_MS);
}, 10 * 60 * 1000).unref();

app.get("/api/health", (_req, res) => {
  res.json({
    status: "ok",
    uptime: Math.round(process.uptime()),
    activeRooms: rooms.getRoomCount(),
    protocolVersion: SERVER_PROTOCOL_VERSION,
    minClientVersion: MIN_CLIENT_PROTOCOL_VERSION,
    serverVersion: SERVER_VERSION
  });
});

// Resolve static client dist directory
const clientDistCandidates = [
  process.env.CLIENT_DIST,
  path.resolve(__dirname, "../../client/dist"),
  path.resolve(__dirname, "../../../client/dist")
].filter((p): p is string => Boolean(p));

const clientDist = clientDistCandidates.find((dir) =>
  fs.existsSync(path.join(dir, "index.html"))
);

if (clientDist) {
  app.use(express.static(clientDist));
  app.get(["/", "/play", "/tv", "*"], (req, res, next) => {
    if (req.path.startsWith("/api/") || req.path.startsWith("/socket.io")) {
      return next();
    }
    return res.sendFile(path.join(clientDist, "index.html"));
  });
} else {
  app.get(["/", "/play", "/tv"], (_req, res) => {
    res.status(200).send("PartyHub server actief. Client build niet gevonden.");
  });
}

const deadlineTimers = new Map<string, NodeJS.Timeout>();

function armDeadline(room: Room): void {
  const existing = deadlineTimers.get(room.code);
  if (existing) {
    clearTimeout(existing);
    deadlineTimers.delete(room.code);
  }
  const gs = room.gameState as { deadlineAt?: number | null; finished?: boolean } | null;
  if (!gs || gs.finished || typeof gs.deadlineAt !== "number") return;
  const delay = Math.max(50, gs.deadlineAt - Date.now());
  const timer = setTimeout(() => {
    deadlineTimers.delete(room.code);
    const live = rooms.getRoom(room.code);
    if (!live) return;
    const state = live.gameState as { deadlineAt?: number | null; finished?: boolean } | null;
    if (!state || state.finished || typeof state.deadlineAt !== "number") return;
    if (Date.now() < state.deadlineAt - 50) {
      armDeadline(live);
      return;
    }
    if (live.activeGame === "blufquiz") {
      startBlufVoting(live);
    } else if (live.activeGame === "schattingen") {
      revealSchattingen(live);
    } else if (live.activeGame === "mememaker") {
      forceNextMemePhase(live);
    }
    broadcastRoom(live);
  }, delay);
  timer.unref?.();
  deadlineTimers.set(room.code, timer);
}

function broadcastRoom(room: Room): void {
  armDeadline(room);
  io.to(room.code).emit("room_state", rooms.snapshot(room));
}

function sendPrivateSecrets(room: Room): void {
  if (room.activeGame === "infiltrant") {
    for (const player of room.players.values()) {
      if (player.socketId) {
        const secret = getInfiltrantSecretForPlayer(room, player.id);
        io.to(player.socketId).emit("private_secret", {
          game: "infiltrant",
          secret
        });
      }
    }
  } else if (room.activeGame === "wavelength") {
    for (const player of room.players.values()) {
      if (player.socketId) {
        const target = getWavelengthTarget(room, player.id);
        io.to(player.socketId).emit("private_secret", {
          game: "wavelength",
          target
        });
      }
    }
  } else if (room.activeGame === "tekenraad") {
    for (const player of room.players.values()) {
      if (player.socketId) {
        const secret = getTekenRaadSecretForPlayer(room, player.id);
        io.to(player.socketId).emit("private_secret", {
          game: "tekenraad",
          secret
        });
      }
    }
  }
}

io.on("connection", (socket) => {
  socket.emit("server_info", {
    protocolVersion: SERVER_PROTOCOL_VERSION,
    minClientVersion: MIN_CLIENT_PROTOCOL_VERSION,
    serverVersion: SERVER_VERSION
  });

  socket.on("create_room", (_payload, ack?: (res: unknown) => void) => {
    const ip = getClientIp(socket);
    if (!rateLimiter.allow(ip)) {
      ack?.({ ok: false, reason: "Te veel pogingen. Probeer het over een minuut opnieuw." });
      return;
    }
    const created = rooms.tryCreateRoom(socket.id);
    if (!created.ok) {
      ack?.({ ok: false, reason: created.reason });
      return;
    }
    const room = created.room;
    socket.join(room.code);
    const snap = rooms.snapshot(room);
    ack?.({ ok: true, hostToken: room.hostToken, room: snap });
    broadcastRoom(room);
  });

  socket.on(
    "host_reconnect",
    (payload: { code?: string; hostToken?: string }, ack?: (res: unknown) => void) => {
      const res = rooms.reconnectHost(
        payload?.code ?? "",
        payload?.hostToken ?? "",
        socket.id
      );
      if (!res.ok) {
        ack?.({ ok: false, reason: res.reason });
        return;
      }
      socket.join(res.room.code);
      ack?.({ ok: true, room: rooms.snapshot(res.room) });
      sendPrivateSecrets(res.room);
      broadcastRoom(res.room);
    }
  );

  socket.on(
    "reclaim_host",
    (payload: { code?: string }, ack?: (res: unknown) => void) => {
      const room = rooms.getRoom(payload?.code ?? "");
      if (!room) {
        ack?.({ ok: false, reason: "Kamer niet gevonden." });
        return;
      }
      room.hostSocketId = socket.id;
      if (room.hostPlayerId) {
        const hostPlayer = room.players.get(room.hostPlayerId);
        if (hostPlayer) {
          hostPlayer.socketId = socket.id;
          hostPlayer.connected = true;
        }
      }
      socket.join(room.code);
      ack?.({ ok: true, room: rooms.snapshot(room) });
      sendPrivateSecrets(room);
    }
  );

  socket.on(
    "join_tv",
    (payload: { code?: string }, ack?: (res: unknown) => void) => {
      const room = rooms.getRoom(payload?.code ?? "");
      if (!room) {
        ack?.({ ok: false, reason: "Kamercode niet gevonden." });
        return;
      }
      room.tvSocketIds.add(socket.id);
      socket.join(room.code);
      ack?.({ ok: true, room: rooms.snapshot(room) });
    }
  );

  socket.on(
    "join_room",
    (
      payload: { code?: string; name?: string; playerId?: string },
      ack?: (res: unknown) => void
    ) => {
      const ip = getClientIp(socket);
      if (!rateLimiter.allow(ip)) {
        ack?.({ ok: false, reason: "Te veel pogingen. Probeer het over een minuut opnieuw." });
        return;
      }
      const room = rooms.getRoom(sanitizeString(payload?.code, 12));
      if (!room) {
        ack?.({ ok: false, reason: "Kamercode niet gevonden." });
        return;
      }
      const res = rooms.addOrReconnectPlayer(
        room,
        sanitizeString(payload?.name, 20),
        socket.id,
        typeof payload?.playerId === "string" ? payload.playerId : undefined
      );
      if (!res.ok) {
        ack?.({ ok: false, reason: res.reason });
        return;
      }
      socket.join(room.code);
      ack?.({
        ok: true,
        playerId: res.player.id,
        playerName: res.player.name,
        room: rooms.snapshot(room)
      });
      sendPrivateSecrets(room);
      broadcastRoom(room);
    }
  );

  socket.on(
    "host_join_player",
    (payload: { code?: string; name?: string }, ack?: (res: unknown) => void) => {
      const room = rooms.getRoom(sanitizeString(payload?.code, 12));
      if (!room || room.hostSocketId !== socket.id) {
        ack?.({ ok: false, reason: "Geen host-toegang." });
        return;
      }
      const res = rooms.setHostPlayer(room, sanitizeString(payload?.name, 20) || "Host", socket.id);
      if (!res.ok) {
        ack?.({ ok: false, reason: res.reason });
        return;
      }
      ack?.({ ok: true, playerId: res.player.id, room: rooms.snapshot(room) });
      sendPrivateSecrets(room);
      broadcastRoom(room);
    }
  );

  socket.on(
    "host_leave_player",
    (payload: { code?: string }, ack?: (res: unknown) => void) => {
      const room = rooms.getRoom(payload?.code ?? "");
      if (!room || room.hostSocketId !== socket.id) {
        ack?.({ ok: false, reason: "Geen host-toegang." });
        return;
      }
      rooms.removeHostPlayer(room);
      ack?.({ ok: true, room: rooms.snapshot(room) });
      broadcastRoom(room);
    }
  );

  socket.on(
    "kick_player",
    (payload: { code?: string; playerId?: string }) => {
      const room = rooms.getRoom(payload?.code ?? "");
      if (!room || room.hostSocketId !== socket.id || !payload?.playerId) return;
      const target = room.players.get(payload.playerId);
      if (target?.socketId && payload.playerId !== room.hostPlayerId) {
        io.to(target.socketId).emit("kicked", { reason: "Je bent verwijderd door de host." });
      }
      rooms.kickPlayer(room, payload.playerId);
      broadcastRoom(room);
    }
  );

  socket.on(
    "select_game",
    async (payload: {
      code?: string;
      game?: OnlineGameId;
      options?: Record<string, unknown>;
    }, ack?: (res: unknown) => void) => {
      const room = rooms.getRoom(sanitizeString(payload?.code, 12));
      if (!room || room.hostSocketId !== socket.id || !payload?.game) return;
      const game = payload.game;
      const opts = payload.options && typeof payload.options === "object" ? payload.options : {};

      if (opts.customPool !== undefined) {
        const validated = sanitizeCustomPool(opts.customPool);
        if (!validated.ok) {
          ack?.({ ok: false, reason: validated.reason });
          return;
        }
        if (validated.items.length > 0) {
          room.customPools[game] = validated.items;
        } else {
          delete room.customPools[game];
        }
      } else {
        delete room.customPools[game];
      }

      const maxRounds =
        typeof opts.maxRounds === "number"
          ? opts.maxRounds === 0
            ? null
            : opts.maxRounds
          : opts.maxRounds === null
          ? null
          : undefined;

      const inputSeconds =
        opts.inputSeconds !== undefined
          ? sanitizeOptionalInt(opts.inputSeconds as number, 0, 300, 60)
          : undefined;

      switch (game) {
        case "lobby":
          rooms.switchGame(room, "lobby", null);
          break;
        case "pimpampet":
          rooms.switchGame(room, "pimpampet");
          initPimPamPet(room, {
            excludeDifficult: opts.excludeDifficult as boolean | undefined,
            targetScore: (opts.targetScore as number | null | undefined) ?? 10
          });
          break;
        case "infiltrant":
          rooms.switchGame(room, "infiltrant");
          initInfiltrant(room, {
            variant: opts.variant as InfiltrantVariant | undefined,
            infiltrantCount: opts.infiltrantCount as number | undefined,
            discussionSeconds: opts.discussionSeconds as number | undefined,
            maxRounds,
            resetRound: true
          });
          break;
        case "blufquiz":
          rooms.switchGame(room, "blufquiz");
          initBlufQuiz(room, true, maxRounds, inputSeconds);
          break;
        case "mostlikely":
          rooms.switchGame(room, "mostlikely");
          initMostLikely(room, true, maxRounds);
          break;
        case "wavelength":
          rooms.switchGame(room, "wavelength");
          initWavelength(room, {
            mode: opts.mode as WavelengthMode | undefined,
            themes: Array.isArray(opts.themes) ? (opts.themes as string[]) : undefined,
            maxRounds,
            resetRound: true
          });
          break;
        case "tekenraad":
          rooms.switchGame(room, "tekenraad");
          initTekenRaad(room, {
            mode: opts.mode === "fake_artist" ? "fake_artist" : "skribbl",
            roundSeconds: sanitizeOptionalInt(opts.roundSeconds, 20, 180, 75),
            allowHints: opts.allowHints !== false,
            maxRounds,
            resetRound: true
          });
          break;
        case "schattingen":
          rooms.switchGame(room, "schattingen");
          initSchattingen(room, true, maxRounds, inputSeconds);
          break;
        case "mememaker":
          rooms.switchGame(room, "mememaker");
          await initMemeMaker(room, {
            customPhotoMode: Boolean(opts.customPhotoMode),
            maxRounds,
            inputSeconds,
            resetRound: true
          });
          break;
        case "galgje":
          rooms.switchGame(room, "galgje");
          initGalgje(room, {
            customWordMode: Boolean(opts.customWordMode),
            maxMistakes: sanitizeOptionalInt(opts.maxMistakes, 6, 10, 8),
            maxRounds,
            resetRound: true
          });
          break;
      }

      ack?.({ ok: true });
      broadcastRoom(room);
      sendPrivateSecrets(room);
    }
  );

  // --- Pim Pam Pet Online Events ---
  socket.on("ppp_spin", (payload: { code?: string }) => {
    const room = rooms.getRoom(payload?.code ?? "");
    if (!room || room.hostSocketId !== socket.id) return;
    const res = startPimPamPetSpin(room);
    if (!res) return;
    io.to(room.code).emit("ppp_spin_started", {
      roundId: res.state.roundId,
      targetLetter: res.targetLetter,
      question: res.state.question
    });
    broadcastRoom(room);
  });

  socket.on("ppp_spin_done", (payload: { code?: string }) => {
    const room = rooms.getRoom(payload?.code ?? "");
    if (!room || room.hostSocketId !== socket.id) return;
    if (completePimPamPetSpin(room)) broadcastRoom(room);
  });

  socket.on("ppp_buzz", (payload: { code?: string; playerId?: string; roundId?: number }) => {
    const room = rooms.getRoom(payload?.code ?? "");
    if (!room || !payload?.playerId || typeof payload.roundId !== "number") return;
    const res = handlePimPamPetBuzz(room, payload.playerId, payload.roundId);
    if (res.accepted) broadcastRoom(room);
  });

  socket.on("ppp_judge", (payload: { code?: string; correct?: boolean }) => {
    const room = rooms.getRoom(payload?.code ?? "");
    if (!room || room.hostSocketId !== socket.id) return;
    if (judgePimPamPet(room, Boolean(payload.correct))) broadcastRoom(room);
  });

  socket.on("ppp_skip", (payload: { code?: string }) => {
    const room = rooms.getRoom(payload?.code ?? "");
    if (!room || room.hostSocketId !== socket.id) return;
    if (nextPimPamPetRound(room)) broadcastRoom(room);
  });

  // --- De Infiltrant Events ---
  socket.on("infiltrant_start_vote", (payload: { code?: string }) => {
    const room = rooms.getRoom(payload?.code ?? "");
    if (!room || room.hostSocketId !== socket.id) return;
    if (startInfiltrantVoting(room)) broadcastRoom(room);
  });

  socket.on("infiltrant_vote", (payload: { code?: string; playerId?: string; targetId?: string }) => {
    const room = rooms.getRoom(payload?.code ?? "");
    if (!room || !payload?.playerId || !payload?.targetId) return;
    if (submitInfiltrantVote(room, payload.playerId, payload.targetId)) broadcastRoom(room);
  });

  socket.on("infiltrant_reveal", (payload: { code?: string }) => {
    const room = rooms.getRoom(payload?.code ?? "");
    if (!room || room.hostSocketId !== socket.id) return;
    if (revealInfiltrant(room)) broadcastRoom(room);
  });

  socket.on(
    "infiltrant_next",
    (payload: { code?: string; options?: Record<string, unknown> }) => {
      const room = rooms.getRoom(payload?.code ?? "");
      if (!room || room.hostSocketId !== socket.id) return;
      const opts = payload.options ?? {};
      initInfiltrant(room, {
        variant: opts.variant as InfiltrantVariant | undefined,
        infiltrantCount: opts.infiltrantCount as number | undefined,
        discussionSeconds: opts.discussionSeconds as number | undefined
      });
      broadcastRoom(room);
      sendPrivateSecrets(room);
    }
  );

  // --- Bluf-Quiz Events ---
  socket.on(
    "bluf_submit_lie",
    (payload: { code?: string; playerId?: string; text?: string }, ack?: (res: unknown) => void) => {
      const room = rooms.getRoom(sanitizeString(payload?.code, 12));
      if (!room || !payload?.playerId) return;
      const res = submitBlufLie(room, sanitizeString(payload.playerId, 32), sanitizeString(payload?.text));
      ack?.(res);
      if (res.ok) broadcastRoom(room);
    }
  );

  socket.on("bluf_start_vote", (payload: { code?: string }) => {
    const room = rooms.getRoom(payload?.code ?? "");
    if (!room || room.hostSocketId !== socket.id) return;
    if (startBlufVoting(room)) broadcastRoom(room);
  });

  socket.on("bluf_vote", (payload: { code?: string; playerId?: string; optionId?: string }) => {
    const room = rooms.getRoom(payload?.code ?? "");
    if (!room || !payload?.playerId || !payload?.optionId) return;
    if (submitBlufVote(room, payload.playerId, payload.optionId)) broadcastRoom(room);
  });

  socket.on("bluf_reveal", (payload: { code?: string }) => {
    const room = rooms.getRoom(payload?.code ?? "");
    if (!room || room.hostSocketId !== socket.id) return;
    if (revealBlufQuiz(room)) broadcastRoom(room);
  });

  socket.on("bluf_next", (payload: { code?: string }) => {
    const room = rooms.getRoom(payload?.code ?? "");
    if (!room || room.hostSocketId !== socket.id) return;
    initBlufQuiz(room, false);
    broadcastRoom(room);
  });

  // --- Most Likely To Events ---
  socket.on("ml_vote", (payload: { code?: string; playerId?: string; targetId?: string }) => {
    const room = rooms.getRoom(payload?.code ?? "");
    if (!room || !payload?.playerId || !payload?.targetId) return;
    if (submitMostLikelyVote(room, payload.playerId, payload.targetId)) broadcastRoom(room);
  });

  socket.on("ml_reveal", (payload: { code?: string }) => {
    const room = rooms.getRoom(payload?.code ?? "");
    if (!room || room.hostSocketId !== socket.id) return;
    if (revealMostLikely(room)) broadcastRoom(room);
  });

  socket.on("ml_next", (payload: { code?: string }) => {
    const room = rooms.getRoom(payload?.code ?? "");
    if (!room || room.hostSocketId !== socket.id) return;
    initMostLikely(room, false);
    broadcastRoom(room);
  });

  // --- Wavelength Events ---
  socket.on("wl_hint", (payload: { code?: string; playerId?: string; hint?: string }) => {
    const room = rooms.getRoom(sanitizeString(payload?.code, 12));
    if (!room || !payload?.playerId) return;
    if (submitWavelengthHint(room, sanitizeString(payload.playerId, 32), sanitizeString(payload?.hint))) broadcastRoom(room);
  });

  socket.on("wl_guess", (payload: { code?: string; value?: number }) => {
    const room = rooms.getRoom(payload?.code ?? "");
    if (!room || typeof payload?.value !== "number") return;
    if (updateWavelengthGuess(room, payload.value)) broadcastRoom(room);
  });

  socket.on("wl_lock_guess", (payload: { code?: string; playerId?: string; value?: number }) => {
    const room = rooms.getRoom(payload?.code ?? "");
    if (!room || !payload?.playerId || typeof payload.value !== "number") return;
    if (submitWavelengthPlayerGuess(room, payload.playerId, payload.value, true)) {
      broadcastRoom(room);
    }
  });

  socket.on("wl_reveal", (payload: { code?: string }) => {
    const room = rooms.getRoom(payload?.code ?? "");
    if (!room || room.hostSocketId !== socket.id) return;
    if (revealWavelength(room)) broadcastRoom(room);
  });

  socket.on(
    "wl_next",
    (payload: { code?: string; mode?: WavelengthMode; themes?: string[] }) => {
      const room = rooms.getRoom(payload?.code ?? "");
      if (!room || room.hostSocketId !== socket.id) return;
      initWavelength(room, {
        mode: payload.mode,
        themes: payload.themes,
        resetRound: false
      });
      broadcastRoom(room);
      sendPrivateSecrets(room);
    }
  );

  socket.on("wl_force_next", (payload: { code?: string }) => {
    const room = rooms.getRoom(payload?.code ?? "");
    if (!room || room.hostSocketId !== socket.id) return;
    if (forceAdvanceWavelength(room)) {
      broadcastRoom(room);
      sendPrivateSecrets(room);
    }
  });

  // --- Teken & Raad Events ---
  socket.on(
    "tr_stroke",
    (payload: { code?: string; playerId?: string; stroke?: unknown }) => {
      const room = rooms.getRoom(sanitizeString(payload?.code, 12));
      const playerId = sanitizeString(payload?.playerId, 32);
      if (!room || !playerId) return;
      const stroke = sanitizeStroke(payload?.stroke);
      if (!stroke) return;
      const res = addDrawStroke(room, playerId, stroke);
      if (res.ok) broadcastRoom(room);
    }
  );

  socket.on("tr_undo", (payload: { code?: string; playerId?: string }) => {
    const room = rooms.getRoom(sanitizeString(payload?.code, 12));
    const playerId = sanitizeString(payload?.playerId, 32);
    if (!room || !playerId) return;
    if (undoDrawStroke(room, playerId)) broadcastRoom(room);
  });

  socket.on("tr_clear", (payload: { code?: string; playerId?: string }) => {
    const room = rooms.getRoom(sanitizeString(payload?.code, 12));
    const playerId = sanitizeString(payload?.playerId, 32);
    if (!room || !playerId) return;
    if (clearDrawCanvas(room, playerId)) broadcastRoom(room);
  });

  socket.on(
    "tr_guess",
    (
      payload: { code?: string; playerId?: string; guess?: unknown },
      ack?: (res: unknown) => void
    ) => {
      const room = rooms.getRoom(sanitizeString(payload?.code, 12));
      const playerId = sanitizeString(payload?.playerId, 32);
      const guess = sanitizeString(payload?.guess);
      if (!room || !playerId || !guess) {
        ack?.({ matched: false });
        return;
      }
      const res = submitSkribblGuess(room, playerId, guess);
      ack?.(res);
      if (res.matched) {
        broadcastRoom(room);
      } else if (!res.alreadyGuessed && room.hostSocketId && playerId !== room.hostPlayerId) {
        const player = room.players.get(playerId);
        io.to(room.hostSocketId).emit("tr_guess_attempt", {
          playerId,
          playerName: player?.name ?? "Speler",
          guess,
          at: Date.now()
        });
      }
    }
  );

  socket.on(
    "tr_approve_guess",
    (payload: { code?: string; playerId?: string }) => {
      const room = rooms.getRoom(sanitizeString(payload?.code, 12));
      const playerId = sanitizeString(payload?.playerId, 32);
      if (!room || room.hostSocketId !== socket.id || !playerId) return;
      const res = approveSkribblGuess(room, playerId);
      if (res.ok) broadcastRoom(room);
    }
  );

  socket.on("extend_timer", (payload: { code?: string }) => {
    const room = rooms.getRoom(sanitizeString(payload?.code, 12));
    if (!room || room.hostSocketId !== socket.id) return;
    if (extendDeadline(room.gameState as { deadlineAt?: number | null } | null, 15_000)) {
      broadcastRoom(room);
    }
  });

  socket.on("tr_hint", (payload: { code?: string }) => {
    const room = rooms.getRoom(sanitizeString(payload?.code, 12));
    if (!room || room.hostSocketId !== socket.id) return;
    if (revealSkribblHint(room)) broadcastRoom(room);
  });

  socket.on(
    "tr_vote",
    (payload: { code?: string; playerId?: string; targetId?: string }) => {
      const room = rooms.getRoom(sanitizeString(payload?.code, 12));
      const playerId = sanitizeString(payload?.playerId, 32);
      const targetId = sanitizeString(payload?.targetId, 32);
      if (!room || !playerId || !targetId) return;
      if (submitFakeArtistVote(room, playerId, targetId)) broadcastRoom(room);
    }
  );

  socket.on("tr_force_next", (payload: { code?: string }) => {
    const room = rooms.getRoom(sanitizeString(payload?.code, 12));
    if (!room || room.hostSocketId !== socket.id) return;
    if (forceNextTekenRaadStep(room)) broadcastRoom(room);
  });

  socket.on(
    "tr_next",
    (payload: {
      code?: string;
      mode?: TekenRaadMode;
      roundSeconds?: number;
      allowHints?: boolean;
    }) => {
      const room = rooms.getRoom(sanitizeString(payload?.code, 12));
      if (!room || room.hostSocketId !== socket.id) return;
      initTekenRaad(room, {
        mode: payload.mode,
        roundSeconds:
          typeof payload.roundSeconds === "number"
            ? sanitizeOptionalInt(payload.roundSeconds, 20, 180, 75)
            : undefined,
        allowHints: payload.allowHints,
        resetRound: false
      });
      broadcastRoom(room);
      sendPrivateSecrets(room);
    }
  );

  // --- Schattingen Events ---
  socket.on(
    "sch_submit",
    (payload: { code?: string; playerId?: string; value?: unknown }) => {
      const room = rooms.getRoom(sanitizeString(payload?.code, 12));
      const playerId = sanitizeString(payload?.playerId, 32);
      const num = sanitizeFiniteNumber(payload?.value);
      if (!room || !playerId || num === null) return;
      if (submitSchatting(room, playerId, num)) broadcastRoom(room);
    }
  );

  socket.on("sch_reveal", (payload: { code?: string }) => {
    const room = rooms.getRoom(sanitizeString(payload?.code, 12));
    if (!room || room.hostSocketId !== socket.id) return;
    if (revealSchattingen(room)) broadcastRoom(room);
  });

  socket.on("sch_next", (payload: { code?: string }) => {
    const room = rooms.getRoom(sanitizeString(payload?.code, 12));
    if (!room || room.hostSocketId !== socket.id) return;
    initSchattingen(room, false);
    broadcastRoom(room);
  });

  // --- Meme Maker Events ---
  socket.on(
    "meme_set_image",
    (
      payload: { code?: string; imageDataUrl?: unknown; title?: unknown },
      ack?: (res: unknown) => void
    ) => {
      const room = rooms.getRoom(sanitizeString(payload?.code, 12));
      if (!room) {
        ack?.({ ok: false, reason: "Kamer niet gevonden." });
        return;
      }
      const img = sanitizeImageDataUrl(payload?.imageDataUrl);
      if (!img) {
        ack?.({ ok: false, reason: "Ongeldige of te grote afbeelding (max ~150 KB)." });
        return;
      }
      const title = sanitizeString(payload?.title, 60) || "Eigen foto";
      if (setMemeCustomImage(room, img, title)) {
        ack?.({ ok: true });
        broadcastRoom(room);
      } else {
        ack?.({ ok: false, reason: "Foto instellen is nu niet mogelijk." });
      }
    }
  );

  socket.on("meme_use_default", (payload: { code?: string }) => {
    const room = rooms.getRoom(sanitizeString(payload?.code, 12));
    if (!room || room.hostSocketId !== socket.id) return;
    if (useDefaultMemeTemplate(room)) broadcastRoom(room);
  });

  socket.on(
    "meme_caption",
    (payload: { code?: string; playerId?: string; topText?: unknown; bottomText?: unknown }) => {
      const room = rooms.getRoom(sanitizeString(payload?.code, 12));
      const playerId = sanitizeString(payload?.playerId, 32);
      if (!room || !playerId) return;
      const topText = sanitizeString(payload?.topText);
      const bottomText = sanitizeString(payload?.bottomText);
      if (submitMemeCaption(room, playerId, topText, bottomText)) broadcastRoom(room);
    }
  );

  socket.on(
    "meme_vote",
    (
      payload: { code?: string; playerId?: string; captionId?: string },
      ack?: (res: unknown) => void
    ) => {
      const room = rooms.getRoom(sanitizeString(payload?.code, 12));
      const playerId = sanitizeString(payload?.playerId, 32);
      const captionId = sanitizeString(payload?.captionId, 32);
      if (!room || !playerId || !captionId) return;
      const res = voteMemeCaption(room, playerId, captionId);
      ack?.(res);
      if (res.ok) broadcastRoom(room);
    }
  );

  socket.on("meme_force_next", (payload: { code?: string }) => {
    const room = rooms.getRoom(sanitizeString(payload?.code, 12));
    if (!room || room.hostSocketId !== socket.id) return;
    if (forceNextMemePhase(room)) broadcastRoom(room);
  });

  socket.on(
    "meme_next",
    async (payload: { code?: string; customPhotoMode?: boolean }) => {
      const room = rooms.getRoom(sanitizeString(payload?.code, 12));
      if (!room || room.hostSocketId !== socket.id) return;
      await initMemeMaker(room, {
        customPhotoMode: payload.customPhotoMode,
        resetRound: false
      });
      broadcastRoom(room);
    }
  );

  // --- Galgje Events ---
  socket.on(
    "gal_set_word",
    (
      payload: { code?: string; playerId?: string; word?: unknown; category?: unknown },
      ack?: (res: unknown) => void
    ) => {
      const room = rooms.getRoom(sanitizeString(payload?.code, 12));
      const playerId = sanitizeString(payload?.playerId, 32);
      const word = sanitizeString(payload?.word, 40);
      const category = sanitizeString(payload?.category, 40) || "Eigen woord";
      if (!room || !playerId) return;
      const res = setCustomGalgjeWord(room, playerId, word, category);
      ack?.(res);
      if (res.ok) broadcastRoom(room);
    }
  );

  socket.on(
    "gal_guess_letter",
    (
      payload: { code?: string; playerId?: string; letter?: unknown },
      ack?: (res: unknown) => void
    ) => {
      const room = rooms.getRoom(sanitizeString(payload?.code, 12));
      const playerId = sanitizeString(payload?.playerId, 32);
      const letter = sanitizeString(payload?.letter, 4);
      if (!room || !playerId || !letter) return;
      const res = guessGalgjeLetter(room, playerId, letter);
      ack?.(res);
      if (res.ok) broadcastRoom(room);
    }
  );

  socket.on(
    "gal_guess_word",
    (
      payload: { code?: string; playerId?: string; word?: unknown },
      ack?: (res: unknown) => void
    ) => {
      const room = rooms.getRoom(sanitizeString(payload?.code, 12));
      const playerId = sanitizeString(payload?.playerId, 32);
      const word = sanitizeString(payload?.word, 40);
      if (!room || !playerId || !word) return;
      const res = guessGalgjeWholeWord(room, playerId, word);
      ack?.(res);
      if (res.ok) broadcastRoom(room);
    }
  );

  socket.on("gal_reveal", (payload: { code?: string }) => {
    const room = rooms.getRoom(sanitizeString(payload?.code, 12));
    if (!room || room.hostSocketId !== socket.id) return;
    if (forceRevealGalgje(room)) broadcastRoom(room);
  });

  socket.on(
    "gal_next",
    (payload: { code?: string; customWordMode?: boolean; maxMistakes?: number }) => {
      const room = rooms.getRoom(sanitizeString(payload?.code, 12));
      if (!room || room.hostSocketId !== socket.id) return;
      initGalgje(room, {
        customWordMode: payload.customWordMode,
        maxMistakes:
          typeof payload.maxMistakes === "number"
            ? sanitizeOptionalInt(payload.maxMistakes, 6, 10, 8)
            : undefined,
        resetRound: false
      });
      broadcastRoom(room);
    }
  );

  socket.on("end_game", (payload: { code?: string; returnToLobby?: boolean }) => {
    const room = rooms.getRoom(payload?.code ?? "");
    if (!room || room.hostSocketId !== socket.id) return;
    if (payload.returnToLobby) {
      rooms.switchGame(room, "lobby", null);
    } else if (room.gameState && typeof room.gameState === "object") {
      (room.gameState as { finished?: boolean }).finished = true;
    }
    broadcastRoom(room);
  });

  socket.on("reset_scores", (payload: { code?: string }) => {
    const room = rooms.getRoom(payload?.code ?? "");
    if (!room || room.hostSocketId !== socket.id) return;
    rooms.resetScores(room);
    broadcastRoom(room);
  });

  socket.on("disconnect", () => {
    const affected = rooms.handleDisconnect(socket.id);
    for (const { room } of affected) {
      broadcastRoom(room);
    }
  });
});

httpServer.listen(PORT, "0.0.0.0", () => {
  console.log(`PartyHub server listening on http://0.0.0.0:${PORT}`);
});
