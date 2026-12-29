import { CONTENT, pickRandom, type PubQuizItem } from "../contentLoader.js";
import type { Room } from "../types.js";
import { BuzzerEngine } from "./buzzerEngine.js";

export type PubQuizMode = "buzzer" | "mc";
export type PubQuizPhase = "question" | "reveal";

export interface PubQuizState {
  roundId: number;
  maxRounds: number | null;
  finished: boolean;
  mode: PubQuizMode;
  phase: PubQuizPhase;
  categoryFilter: string;
  question: {
    id: string;
    category: string;
    question: string;
    options?: string[];
  };
  buzzersOpen: boolean;
  activeBuzzerPlayerId: string | null;
  activeBuzzerName: string | null;
  lockedOutPlayerIds: string[];
  answeredPlayerIds: string[];
  revealedAnswer: string | null;
}

const buzzers = new Map<string, BuzzerEngine>();
const usedIds = new Map<string, Set<string>>();
const mcAnswers = new Map<string, Map<string, { option: string; order: number }>>();
const realAnswers = new Map<string, string>();

function getBuzzer(code: string): BuzzerEngine {
  let b = buzzers.get(code);
  if (!b) {
    b = new BuzzerEngine();
    buzzers.set(code, b);
  }
  return b;
}

export function initPubQuiz(
  room: Room,
  opts: { mode?: PubQuizMode; categoryFilter?: string; maxRounds?: number | null; resetRound?: boolean } = {}
): PubQuizState {
  const prev = room.gameState as PubQuizState | null;
  const maxRounds =
    opts.maxRounds !== undefined
      ? opts.maxRounds === 0
        ? null
        : opts.maxRounds
      : prev?.maxRounds ?? null;

  if (!opts.resetRound && prev && maxRounds && prev.roundId >= maxRounds) {
    prev.finished = true;
    getBuzzer(room.code).close();
    return prev;
  }

  const used = usedIds.get(room.code) ?? new Set<string>();
  if (opts.resetRound) used.clear();
  usedIds.set(room.code, used);

  const mode = opts.mode ?? prev?.mode ?? "buzzer";
  const categoryFilter = opts.categoryFilter ?? prev?.categoryFilter ?? "Alle";

  const basePool =
    (room.customPools.pubquiz as PubQuizItem[] | undefined)?.length
      ? (room.customPools.pubquiz as PubQuizItem[])
      : CONTENT.pubquiz;
  const pool: PubQuizItem[] =
    categoryFilter === "Alle"
      ? basePool
      : basePool.filter((q) => q.category === categoryFilter);

  const item = pickRandom(pool.length > 0 ? pool : basePool, used);
  used.add(item.id);

  const roundId = opts.resetRound ? 1 : (prev?.roundId ?? 0) + 1;
  realAnswers.set(room.code, item.answer);
  mcAnswers.set(room.code, new Map());

  const buzzer = getBuzzer(room.code);
  if (mode === "buzzer") {
    buzzer.openRound(roundId);
  } else {
    buzzer.close();
  }

  const state: PubQuizState = {
    roundId,
    maxRounds,
    finished: false,
    mode,
    phase: "question",
    categoryFilter,
    question: {
      id: item.id,
      category: item.category,
      question: item.question,
      options: mode === "mc" ? item.options : undefined
    },
    buzzersOpen: mode === "buzzer",
    activeBuzzerPlayerId: null,
    activeBuzzerName: null,
    lockedOutPlayerIds: [],
    answeredPlayerIds: [],
    revealedAnswer: null
  };
  room.gameState = state;
  return state;
}

export function handlePubQuizBuzz(
  room: Room,
  playerId: string,
  roundId: number
): { accepted: boolean; state?: PubQuizState } {
  const state = room.gameState as PubQuizState | null;
  if (!state || state.mode !== "buzzer" || state.phase !== "question") return { accepted: false };
  const player = room.players.get(playerId);
  if (!player) return { accepted: false };

  const res = getBuzzer(room.code).tryBuzz(
    playerId,
    roundId,
    new Set(state.lockedOutPlayerIds)
  );
  if (!res.accepted) return { accepted: false };

  state.buzzersOpen = false;
  state.activeBuzzerPlayerId = player.id;
  state.activeBuzzerName = player.name;
  return { accepted: true, state };
}

export function judgePubQuizBuzzer(room: Room, correct: boolean): PubQuizState | null {
  const state = room.gameState as PubQuizState | null;
  if (!state || !state.activeBuzzerPlayerId) return null;

  const buzzer = getBuzzer(room.code);
  if (correct) {
    const player = room.players.get(state.activeBuzzerPlayerId);
    if (player) player.score += 2;
    state.phase = "reveal";
    state.revealedAnswer = realAnswers.get(room.code) ?? null;
    state.buzzersOpen = false;
    buzzer.close();
    return state;
  } else {
    state.lockedOutPlayerIds = [...state.lockedOutPlayerIds, state.activeBuzzerPlayerId];
    state.activeBuzzerPlayerId = null;
    state.activeBuzzerName = null;
    state.buzzersOpen = true;
    buzzer.reopen();
    return state;
  }
}

export function submitPubQuizMcAnswer(
  room: Room,
  playerId: string,
  option: string
): PubQuizState | null {
  const state = room.gameState as PubQuizState | null;
  const answers = mcAnswers.get(room.code);
  if (!state || !answers || state.mode !== "mc" || state.phase !== "question") return null;
  if (!room.players.has(playerId) || answers.has(playerId)) return null;

  answers.set(playerId, { option, order: answers.size });
  state.answeredPlayerIds = Array.from(answers.keys());
  return state;
}

export function revealPubQuiz(room: Room): PubQuizState | null {
  const state = room.gameState as PubQuizState | null;
  if (!state) return null;
  const correctAns = realAnswers.get(room.code) ?? "";
  getBuzzer(room.code).close();

  if (state.mode === "mc") {
    const answers = mcAnswers.get(room.code) ?? new Map();
    let speedBonusGiven = false;
    for (const [pid, entry] of answers.entries()) {
      if (entry.option === correctAns) {
        const p = room.players.get(pid);
        if (p) {
          p.score += speedBonusGiven ? 2 : 3;
          speedBonusGiven = true;
        }
      }
    }
  }

  state.phase = "reveal";
  state.buzzersOpen = false;
  state.revealedAnswer = correctAns;
  return state;
}
