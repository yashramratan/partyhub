import { io, type Socket } from "socket.io-client";

export const CLIENT_PROTOCOL_VERSION = 2;

export interface ServerInfo {
  protocolVersion: number;
  minClientVersion: number;
  serverVersion: string;
}

export interface RoomPlayer {
  id: string;
  name: string;
  score: number;
  connected: boolean;
}

export type OnlineGameId =
  | "lobby"
  | "pimpampet"
  | "infiltrant"
  | "blufquiz"
  | "mostlikely"
  | "wavelength"
  | "tekenraad"
  | "schattingen"
  | "mememaker"
  | "galgje";

export interface RoomSnapshot {
  code: string;
  hostPlayerId: string | null;
  activeGame: OnlineGameId;
  serverNow?: number;
  players: RoomPlayer[];
  gameState: unknown;
}

export interface HostSecretPayload {
  game: string;
  data: unknown;
}

export async function checkServerHealth(serverUrl: string): Promise<boolean> {
  const clean = serverUrl.trim().replace(/\/+$/, "");
  if (!clean) return false;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 3500);
  try {
    const res = await fetch(`${clean}/api/health`, {
      signal: controller.signal,
      cache: "no-store"
    });
    return res.ok;
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}

export function createPartySocket(serverUrl: string): Socket {
  const clean = serverUrl.trim().replace(/\/+$/, "");
  return io(clean || window.location.origin, {
    transports: ["websocket", "polling"],
    auth: { protocolVersion: CLIENT_PROTOCOL_VERSION },
    reconnection: true,
    reconnectionAttempts: 10,
    reconnectionDelay: 1000
  });
}
