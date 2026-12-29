import { CONTENT, pickRandom } from "../contentLoader.js";
import type { Room } from "../types.js";

export type WavelengthPhase = "clue" | "guess" | "reveal";

export interface WavelengthState {
  roundId: number;
  phase: WavelengthPhase;
  leftLabel: string;
  rightLabel: string;
  psychicPlayerId: string;
  psychicName: string;
  hint: string | null;
  guessValue: number;
  revealedTarget: number | null;
  pointsAwarded: number | null;
}

const targets = new Map<string, number>();
const usedIds = new Map<string, Set<string>>();

export function initWavelength(room: Room, resetRound = true): WavelengthState {
  const used = usedIds.get(room.code) ?? new Set<string>();
  if (resetRound) used.clear();
  usedIds.set(room.code, used);

  const item = pickRandom(CONTENT.wavelength, used);
  used.add(item.id);

  const players = Array.from(room.players.values());
  const prev = room.gameState as WavelengthState | null;
  const roundId = resetRound ? 1 : (prev?.roundId ?? 0) + 1;
  const psychic = players.length > 0 ? players[(roundId - 1) % players.length] : null;

  const target = 8 + Math.floor(Math.random() * 85); // 8..92
  targets.set(room.code, target);

  const state: WavelengthState = {
    roundId,
    phase: "clue",
    leftLabel: item.left,
    rightLabel: item.right,
    psychicPlayerId: psychic?.id ?? "",
    psychicName: psychic?.name ?? "Host",
    hint: null,
    guessValue: 50,
    revealedTarget: null,
    pointsAwarded: null
  };
  room.gameState = state;
  return state;
}

export function getWavelengthTarget(room: Room, playerId: string): number | null {
  const state = room.gameState as WavelengthState | null;
  if (!state || state.psychicPlayerId !== playerId) return null;
  return targets.get(room.code) ?? null;
}

export function submitWavelengthHint(
  room: Room,
  playerId: string,
  hint: string
): WavelengthState | null {
  const state = room.gameState as WavelengthState | null;
  if (!state || state.phase !== "clue") return null;
  if (state.psychicPlayerId && state.psychicPlayerId !== playerId) return null;

  const clean = hint.trim().slice(0, 60);
  if (!clean) return null;

  state.hint = clean;
  state.phase = "guess";
  return state;
}

export function updateWavelengthGuess(
  room: Room,
  value: number
): WavelengthState | null {
  const state = room.gameState as WavelengthState | null;
  if (!state || state.phase !== "guess") return null;
  state.guessValue = Math.max(0, Math.min(100, Math.round(value)));
  return state;
}

export function revealWavelength(room: Room): WavelengthState | null {
  const state = room.gameState as WavelengthState | null;
  if (!state) return null;
  const target = targets.get(room.code) ?? 50;
  const diff = Math.abs(target - state.guessValue);

  const points = diff <= 4 ? 4 : diff <= 10 ? 3 : diff <= 18 ? 2 : 0;

  if (points > 0) {
    for (const p of room.players.values()) {
      p.score += points;
    }
  }

  state.phase = "reveal";
  state.revealedTarget = target;
  state.pointsAwarded = points;
  return state;
}
