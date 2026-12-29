import crypto from "node:crypto";
import type { OnlineGameId, Room, RoomPlayer, RoomSnapshot } from "./types.js";

const CODE_CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

export class RoomManager {
  private rooms = new Map<string, Room>();

  generateCode(): string {
    for (let attempt = 0; attempt < 25; attempt++) {
      let code = "";
      for (let i = 0; i < 4; i++) {
        code += CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)];
      }
      if (!this.rooms.has(code)) return code;
    }
    return crypto.randomBytes(2).toString("hex").toUpperCase();
  }

  createRoom(hostSocketId: string): Room {
    const code = this.generateCode();
    const now = Date.now();
    const room: Room = {
      code,
      hostSocketId,
      hostPlayerId: null,
      tvSocketIds: new Set(),
      players: new Map(),
      activeGame: "lobby",
      gameState: null,
      customPools: {},
      createdAt: now,
      lastActivityAt: now
    };
    this.rooms.set(code, room);
    return room;
  }

  getRoom(code: string): Room | undefined {
    const normalized = code.trim().toUpperCase();
    const room = this.rooms.get(normalized);
    if (room) room.lastActivityAt = Date.now();
    return room;
  }

  getRoomCount(): number {
    return this.rooms.size;
  }

  addOrReconnectPlayer(
    room: Room,
    name: string,
    socketId: string,
    existingPlayerId?: string
  ): { ok: true; player: RoomPlayer } | { ok: false; reason: string } {
    const cleanName = name.trim().slice(0, 20);
    if (!cleanName) {
      return { ok: false, reason: "Vul een geldige naam in." };
    }

    if (existingPlayerId && room.players.has(existingPlayerId)) {
      const existing = room.players.get(existingPlayerId)!;
      existing.name = cleanName;
      existing.connected = true;
      existing.socketId = socketId;
      room.lastActivityAt = Date.now();
      return { ok: true, player: existing };
    }

    if (room.players.size >= 12) {
      return { ok: false, reason: "Deze kamer is vol (max 12 spelers)." };
    }

    const id = crypto.randomUUID().slice(0, 8);
    const player: RoomPlayer = {
      id,
      name: cleanName,
      score: 0,
      connected: true,
      socketId
    };
    room.players.set(id, player);
    room.lastActivityAt = Date.now();
    return { ok: true, player };
  }

  setHostPlayer(
    room: Room,
    name: string,
    socketId: string
  ): { ok: true; player: RoomPlayer } | { ok: false; reason: string } {
    const res = this.addOrReconnectPlayer(
      room,
      name.trim() || "Host",
      socketId,
      room.hostPlayerId ?? undefined
    );
    if (res.ok) {
      room.hostPlayerId = res.player.id;
    }
    return res;
  }

  removeHostPlayer(room: Room): boolean {
    if (!room.hostPlayerId) return false;
    const deleted = room.players.delete(room.hostPlayerId);
    room.hostPlayerId = null;
    room.lastActivityAt = Date.now();
    return deleted;
  }

  kickPlayer(room: Room, playerId: string): boolean {
    const deleted = room.players.delete(playerId);
    if (room.hostPlayerId === playerId) {
      room.hostPlayerId = null;
    }
    room.lastActivityAt = Date.now();
    return deleted;
  }

  handleDisconnect(socketId: string): Array<{ room: Room; playerId?: string }> {
    const affected: Array<{ room: Room; playerId?: string }> = [];
    for (const room of this.rooms.values()) {
      let touched = false;
      let disconnectedPlayerId: string | undefined;

      if (room.hostSocketId === socketId) {
        room.hostSocketId = null;
        touched = true;
      }
      if (room.tvSocketIds.delete(socketId)) {
        touched = true;
      }
      for (const player of room.players.values()) {
        if (player.socketId === socketId) {
          player.connected = false;
          player.socketId = null;
          disconnectedPlayerId = player.id;
          touched = true;
        }
      }
      if (touched) {
        affected.push({ room, playerId: disconnectedPlayerId });
      }
    }
    return affected;
  }

  switchGame(room: Room, game: OnlineGameId, initialState: unknown = null): void {
    room.activeGame = game;
    room.gameState = initialState;
    room.lastActivityAt = Date.now();
  }

  resetScores(room: Room): void {
    for (const p of room.players.values()) {
      p.score = 0;
    }
  }

  snapshot(room: Room): RoomSnapshot {
    return {
      code: room.code,
      hostPlayerId: room.hostPlayerId,
      activeGame: room.activeGame,
      players: Array.from(room.players.values()).map((p) => ({
        id: p.id,
        name: p.name,
        score: p.score,
        connected: p.connected
      })),
      gameState: room.gameState
    };
  }

  cleanupStaleRooms(maxIdleMs = 4 * 60 * 60 * 1000): void {
    const cutoff = Date.now() - maxIdleMs;
    for (const [code, room] of this.rooms.entries()) {
      if (room.lastActivityAt < cutoff) {
        this.rooms.delete(code);
      }
    }
  }
}
