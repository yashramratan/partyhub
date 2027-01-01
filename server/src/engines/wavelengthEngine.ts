import { CONTENT, pickRandom, type WavelengthItem } from "../contentLoader.js";
import { cryptoRandomInt, cryptoShuffle } from "../shuffleBag.js";
import type { Room } from "../types.js";

export type WavelengthPhase = "clue" | "guess" | "reveal";
export type WavelengthMode = "group" | "1v1";

export interface WavelengthPlayerGuess {
  playerId: string;
  playerName: string;
  value: number;
  locked: boolean;
  points?: number;
}

export interface WavelengthState {
  roundId: number;
  maxRounds: number | null;
  finished: boolean;
  mode: WavelengthMode;
  themes: string[];
  phase: WavelengthPhase;
  theme: string;
  leftLabel: string;
  rightLabel: string;
  psychicPlayerId: string;
  psychicName: string;
  activeGuesserIds: string[];
  activeGuesserNames: string[];
  hint: string | null;
  guessValue: number;
  lockedPlayerIds: string[];
  playerGuesses: WavelengthPlayerGuess[];
  revealedTarget: number | null;
  pointsAwarded: number | null;
}

const targets = new Map<string, number>();
const usedIds = new Map<string, Set<string>>();
const guessesMap = new Map<string, Map<string, { value: number; locked: boolean }>>();

function scoreDiff(diff: number): number {
  if (diff <= 4) return 4;
  if (diff <= 10) return 3;
  if (diff <= 18) return 2;
  return 0;
}

export function initWavelength(
  room: Room,
  opts: {
    mode?: WavelengthMode;
    themes?: string[];
    maxRounds?: number | null;
    resetRound?: boolean;
  } = {}
): WavelengthState {
  const prev = room.gameState as WavelengthState | null;
  const maxRounds =
    opts.maxRounds !== undefined
      ? opts.maxRounds === 0
        ? null
        : opts.maxRounds
      : prev?.maxRounds ?? null;

  if (!opts.resetRound && prev && maxRounds && prev.roundId >= maxRounds) {
    prev.finished = true;
    return prev;
  }

  const used = usedIds.get(room.code) ?? new Set<string>();
  if (opts.resetRound) used.clear();
  usedIds.set(room.code, used);

  const mode: WavelengthMode = opts.mode ?? prev?.mode ?? "group";
  const themes: string[] = opts.themes ?? prev?.themes ?? [];

  const basePool =
    (room.customPools.wavelength as WavelengthItem[] | undefined)?.length
      ? (room.customPools.wavelength as WavelengthItem[])
      : CONTENT.wavelength;

  const themeSet = new Set(themes);
  const filteredPool =
    themeSet.size > 0
      ? basePool.filter((i) => themeSet.has(i.theme || "Algemeen"))
      : basePool;
  const item = pickRandom(filteredPool.length > 0 ? filteredPool : basePool, used);
  used.add(item.id);

  const players = Array.from(room.players.values());
  const roundId = opts.resetRound ? 1 : (prev?.roundId ?? 0) + 1;
  const psychic = players.length > 0 ? players[(roundId - 1) % players.length] : null;

  const others = players.filter((p) => p.id !== psychic?.id);
  let activeGuessers = others;
  if (mode === "1v1" && others.length > 2) {
    activeGuessers = cryptoShuffle(others).slice(0, 2);
  }

  const target = 8 + cryptoRandomInt(85); // 8..92
  targets.set(room.code, target);
  guessesMap.set(room.code, new Map());

  const state: WavelengthState = {
    roundId,
    maxRounds,
    finished: false,
    mode,
    themes,
    phase: "clue",
    theme: item.theme || "Algemeen",
    leftLabel: item.left,
    rightLabel: item.right,
    psychicPlayerId: psychic?.id ?? "",
    psychicName: psychic?.name ?? "Host",
    activeGuesserIds: activeGuessers.map((p) => p.id),
    activeGuesserNames: activeGuessers.map((p) => p.name),
    hint: null,
    guessValue: 50,
    lockedPlayerIds: [],
    playerGuesses: [],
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

export function submitWavelengthPlayerGuess(
  room: Room,
  playerId: string,
  value: number,
  lock = true
): WavelengthState | null {
  const state = room.gameState as WavelengthState | null;
  const gMap = guessesMap.get(room.code);
  if (!state || !gMap || state.phase !== "guess") return null;
  if (playerId === state.psychicPlayerId) return null;
  if (state.activeGuesserIds.length > 0 && !state.activeGuesserIds.includes(playerId)) {
    return null;
  }

  const clamped = Math.max(0, Math.min(100, Math.round(value)));
  gMap.set(playerId, { value: clamped, locked: lock });
  state.guessValue = clamped;
  state.lockedPlayerIds = Array.from(gMap.entries())
    .filter(([, entry]) => entry.locked)
    .map(([pid]) => pid);
  return state;
}

export function revealWavelength(room: Room): WavelengthState | null {
  const state = room.gameState as WavelengthState | null;
  if (!state) return null;
  const target = targets.get(room.code) ?? 50;
  const gMap = guessesMap.get(room.code) ?? new Map<string, { value: number; locked: boolean }>();

  const playerGuesses: WavelengthPlayerGuess[] = [];
  let bestPoints = 0;

  if (gMap.size > 0) {
    for (const [pid, entry] of gMap.entries()) {
      const player = room.players.get(pid);
      if (!player) continue;
      const pts = scoreDiff(Math.abs(target - entry.value));
      player.score += pts;
      if (pts > bestPoints) bestPoints = pts;
      playerGuesses.push({
        playerId: pid,
        playerName: player.name,
        value: entry.value,
        locked: entry.locked,
        points: pts
      });
    }
    const psychic = room.players.get(state.psychicPlayerId);
    if (psychic && bestPoints > 0) {
      psychic.score += bestPoints;
    }
  } else {
    // Fallback if host dragged shared slider without individual locks
    bestPoints = scoreDiff(Math.abs(target - state.guessValue));
    if (bestPoints > 0) {
      for (const p of room.players.values()) {
        p.score += bestPoints;
      }
    }
  }

  state.phase = "reveal";
  state.revealedTarget = target;
  state.playerGuesses = playerGuesses;
  state.pointsAwarded = bestPoints;
  return state;
}

export function forceAdvanceWavelength(room: Room): WavelengthState | null {
  const state = room.gameState as WavelengthState | null;
  if (!state) return null;
  if (state.phase === "clue") {
    return initWavelength(room, { resetRound: false });
  }
  if (state.phase === "guess") {
    return revealWavelength(room);
  }
  return initWavelength(room, { resetRound: false });
}
