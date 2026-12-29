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
  handlePubQuizBuzz,
  initPubQuiz,
  judgePubQuizBuzzer,
  revealPubQuiz,
  submitPubQuizMcAnswer,
  type PubQuizMode
} from "./engines/pubquizEngine.js";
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

function broadcastRoom(room: Room): void {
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
    const room = rooms.createRoom(socket.id);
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
      const room = rooms.getRoom(payload?.code ?? "");
      if (!room) {
        ack?.({ ok: false, reason: "Kamercode niet gevonden." });
        return;
      }
      const res = rooms.addOrReconnectPlayer(
        room,
        payload?.name ?? "",
        socket.id,
        payload?.playerId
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
      const room = rooms.getRoom(payload?.code ?? "");
      if (!room || room.hostSocketId !== socket.id) {
        ack?.({ ok: false, reason: "Geen host-toegang." });
        return;
      }
      const res = rooms.setHostPlayer(room, payload?.name ?? "Host", socket.id);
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
    (payload: {
      code?: string;
      game?: OnlineGameId;
      options?: Record<string, unknown>;
    }) => {
      const room = rooms.getRoom(payload?.code ?? "");
      if (!room || room.hostSocketId !== socket.id || !payload?.game) return;
      const game = payload.game;
      const opts = payload.options ?? {};

      if (Array.isArray(opts.customPool) && opts.customPool.length > 0) {
        room.customPools[game] = opts.customPool.slice(0, 500);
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
          initBlufQuiz(room, true, maxRounds);
          break;
        case "mostlikely":
          rooms.switchGame(room, "mostlikely");
          initMostLikely(room, true, maxRounds);
          break;
        case "pubquiz":
          rooms.switchGame(room, "pubquiz");
          initPubQuiz(room, {
            mode: opts.mode as PubQuizMode | undefined,
            categoryFilter: opts.categoryFilter as string | undefined,
            maxRounds,
            resetRound: true
          });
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
      }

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
      const room = rooms.getRoom(payload?.code ?? "");
      if (!room || !payload?.playerId) return;
      const res = submitBlufLie(room, payload.playerId, payload.text ?? "");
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

  // --- Pubquiz Events ---
  socket.on("pq_buzz", (payload: { code?: string; playerId?: string; roundId?: number }) => {
    const room = rooms.getRoom(payload?.code ?? "");
    if (!room || !payload?.playerId || typeof payload.roundId !== "number") return;
    const res = handlePubQuizBuzz(room, payload.playerId, payload.roundId);
    if (res.accepted) broadcastRoom(room);
  });

  socket.on("pq_judge", (payload: { code?: string; correct?: boolean }) => {
    const room = rooms.getRoom(payload?.code ?? "");
    if (!room || room.hostSocketId !== socket.id) return;
    if (judgePubQuizBuzzer(room, Boolean(payload.correct))) broadcastRoom(room);
  });

  socket.on("pq_mc_answer", (payload: { code?: string; playerId?: string; option?: string }) => {
    const room = rooms.getRoom(payload?.code ?? "");
    if (!room || !payload?.playerId || !payload?.option) return;
    if (submitPubQuizMcAnswer(room, payload.playerId, payload.option)) broadcastRoom(room);
  });

  socket.on("pq_reveal", (payload: { code?: string }) => {
    const room = rooms.getRoom(payload?.code ?? "");
    if (!room || room.hostSocketId !== socket.id) return;
    if (revealPubQuiz(room)) broadcastRoom(room);
  });

  socket.on(
    "pq_next",
    (payload: { code?: string; mode?: PubQuizMode; categoryFilter?: string }) => {
      const room = rooms.getRoom(payload?.code ?? "");
      if (!room || room.hostSocketId !== socket.id) return;
      initPubQuiz(room, {
        mode: payload.mode,
        categoryFilter: payload.categoryFilter,
        resetRound: false
      });
      broadcastRoom(room);
    }
  );

  // --- Wavelength Events ---
  socket.on("wl_hint", (payload: { code?: string; playerId?: string; hint?: string }) => {
    const room = rooms.getRoom(payload?.code ?? "");
    if (!room || !payload?.playerId) return;
    if (submitWavelengthHint(room, payload.playerId, payload.hint ?? "")) broadcastRoom(room);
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
