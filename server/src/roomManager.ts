import crypto from "node:crypto";
import type { OnlineGameId, Room, RoomPlayer, RoomSnapshot } from "./types.js";

const CODE_CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

export class RoomManager {
  private rooms = new Map<string, Room>();
  readonly maxRooms: number;

  constructor(maxRooms = 50) {
    this.maxRooms = maxRooms;
  }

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

  tryCreateRoom(
    hostSocketId: string
  ): { ok: true; room: Room } | { ok: false; reason: string } {
    if (this.rooms.size >= this.maxRooms) {
      return {
        ok: false,
        reason: "Server zit vol (max actieve kamers bereikt). Probeer het zo opnieuw."
      };
    }
    return { ok: true, room: this.createRoom(hostSocketId) };
  }

  createRoom(hostSocketId: string): Room {
    const code = this.generateCode();
    const now = Date.now();
    const room: Room = {
      code,
      hostToken: crypto.randomUUID().replace(/-/g, ""),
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

  reconnectHost(
    code: string,
    hostToken: string,
    socketId: string
  ): { ok: true; room: Room } | { ok: false; reason: string } {
    const room = this.getRoom(code);
    if (!room) {
      return { ok: false, reason: "Kamer niet gevonden of verlopen." };
    }
    if (!hostToken || room.hostToken !== hostToken) {
      return { ok: false, reason: "Ongeldig host-token." };
    }
    room.hostSocketId = socketId;
    room.lastActivityAt = Date.now();
    if (room.hostPlayerId) {
      const hostPlayer = room.players.get(room.hostPlayerId);
      if (hostPlayer) {
        hostPlayer.socketId = socketId;
        hostPlayer.connected = true;
      }
    }
    return { ok: true, room };
  }

  getRoom(code: string): Room | undefined {
    if (typeof code !== "string") return undefined;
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
    const cleanName = (typeof name === "string" ? name : "").trim().slice(0, 20);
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

    if (room.players.size >= 24) {
      return { ok: false, reason: "Deze kamer is vol (max 24 spelers)." };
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
    const safeName = typeof name === "string" ? name.trim() : "";
    const res = this.addOrReconnectPlayer(
      room,
      safeName || "Host",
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
      serverNow: Date.now(),
      players: Array.from(room.players.values()).map((p) => ({
        id: p.id,
        name: p.name,
        score: p.score,
        connected: p.connected
      })),
      gameState: room.gameState
    };
  }

  cleanupStaleRooms(maxIdleMs = 2 * 60 * 60 * 1000, now = Date.now()): number {
    const cutoff = now - maxIdleMs;
    let removed = 0;
    for (const [code, room] of this.rooms.entries()) {
      if (room.lastActivityAt < cutoff) {
        this.rooms.delete(code);
        removed += 1;
      }
    }
    return removed;
  }
}
