import { CONTENT, pickRandom, type SchattingenItem } from "../contentLoader.js";
import { makeDeadline } from "../timers.js";
import type { Room } from "../types.js";

export type SchattingenPhase = "guess" | "reveal";

export interface SchattingenGuessResult {
  playerId: string;
  playerName: string;
  value: number;
  diff: number;
  points: number;
  isClosest: boolean;
  isExact: boolean;
}

export interface SchattingenState {
  roundId: number;
  maxRounds: number | null;
  finished: boolean;
  phase: SchattingenPhase;
  category: string;
  question: string;
  unit: string;
  submittedPlayerIds: string[];
  guesses: SchattingenGuessResult[];
  correctAnswer: number | null;
  inputSeconds: number | null;
  deadlineAt: number | null;
}

interface SchattingenSecret {
  answer: number;
  guesses: Map<string, number>;
}

const secrets = new Map<string, SchattingenSecret>();
const usedIds = new Map<string, Set<string>>();

export function initSchattingen(
  room: Room,
  resetRound = true,
  maxRoundsOpt?: number | null,
  inputSecondsOpt?: number | null
): SchattingenState {
  const prev = room.gameState as SchattingenState | null;
  const maxRounds =
    maxRoundsOpt !== undefined
      ? maxRoundsOpt === 0
        ? null
        : maxRoundsOpt
      : prev?.maxRounds ?? null;
  const inputSeconds =
    inputSecondsOpt !== undefined
      ? inputSecondsOpt === 0
        ? null
        : inputSecondsOpt
      : prev?.inputSeconds !== undefined
        ? prev.inputSeconds
        : 60;

  if (!resetRound && prev && maxRounds && prev.roundId >= maxRounds) {
    prev.finished = true;
    return prev;
  }

  const used = usedIds.get(room.code) ?? new Set<string>();
  if (resetRound) used.clear();
  usedIds.set(room.code, used);

  const pool =
    (room.customPools.schattingen as SchattingenItem[] | undefined)?.length
      ? (room.customPools.schattingen as SchattingenItem[])
      : CONTENT.schattingen;
  const item = pickRandom(pool, used);
  used.add(item.id);

  secrets.set(room.code, {
    answer: item.answer,
    guesses: new Map()
  });

  const state: SchattingenState = {
    roundId: resetRound ? 1 : (prev?.roundId ?? 0) + 1,
    maxRounds,
    finished: false,
    phase: "guess",
    category: item.category,
    question: item.question,
    unit: item.unit ?? "",
    submittedPlayerIds: [],
    guesses: [],
    correctAnswer: null,
    inputSeconds,
    deadlineAt: makeDeadline(inputSeconds)
  };

  room.gameState = state;
  return state;
}

export function submitSchatting(
  room: Room,
  playerId: string,
  value: number
): SchattingenState | null {
  const state = room.gameState as SchattingenState | null;
  const secret = secrets.get(room.code);
  if (!state || !secret || state.phase !== "guess") return null;
  if (!room.players.has(playerId) || !Number.isFinite(value)) return null;

  secret.guesses.set(playerId, value);
  state.submittedPlayerIds = Array.from(secret.guesses.keys());

  const connectedCount = Array.from(room.players.values()).filter((p) => p.connected).length;
  if (state.submittedPlayerIds.length >= connectedCount && connectedCount > 0) {
    return revealSchattingen(room);
  }
  return state;
}

export function revealSchattingen(room: Room): SchattingenState | null {
  const state = room.gameState as SchattingenState | null;
  const secret = secrets.get(room.code);
  if (!state || !secret) return null;
  if (state.phase === "reveal") return state;

  const entries = Array.from(secret.guesses.entries()).map(([playerId, value]) => ({
    playerId,
    playerName: room.players.get(playerId)?.name ?? "Onbekend",
    value,
    diff: Math.abs(value - secret.answer)
  }));

  const minDiff = entries.length > 0 ? Math.min(...entries.map((e) => e.diff)) : Infinity;

  state.guesses = entries
    .map((e) => {
      const isClosest = e.diff === minDiff;
      const isExact = e.diff === 0;
      const points = isExact ? 3 : isClosest ? 2 : 0;
      if (points > 0) {
        const player = room.players.get(e.playerId);
        if (player) player.score += points;
      }
      return {
        ...e,
        points,
        isClosest,
        isExact
      };
    })
    .sort((a, b) => a.diff - b.diff);

  state.phase = "reveal";
  state.correctAnswer = secret.answer;
  state.deadlineAt = null;
  return state;
}

export function cleanupSchattingen(roomCode: string) {
  secrets.delete(roomCode);
  usedIds.delete(roomCode);
}
