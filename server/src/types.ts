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

export interface RoomPlayer {
  id: string;
  name: string;
  score: number;
  connected: boolean;
  socketId: string | null;
}

export interface Room {
  code: string;
  hostToken: string;
  hostSocketId: string | null;
  hostPlayerId: string | null;
  tvSocketIds: Set<string>;
  players: Map<string, RoomPlayer>;
  activeGame: OnlineGameId;
  gameState: unknown;
  customPools: Partial<Record<OnlineGameId, unknown[]>>;
  createdAt: number;
  lastActivityAt: number;
}

export interface RoomSnapshot {
  code: string;
  hostPlayerId: string | null;
  activeGame: OnlineGameId;
  serverNow?: number;
  players: Array<{
    id: string;
    name: string;
    score: number;
    connected: boolean;
  }>;
  gameState: unknown;
}
