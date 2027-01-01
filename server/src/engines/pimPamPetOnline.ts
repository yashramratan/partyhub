import { CONTENT, pickRandom, type PimPamPetItem } from "../contentLoader.js";
import { ShuffleBag } from "../shuffleBag.js";
import type { Room } from "../types.js";
import { BuzzerEngine } from "./buzzerEngine.js";

const FULL_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ".split("");
const EASY_ALPHABET = FULL_ALPHABET.filter((l) => l !== "Q" && l !== "X" && l !== "Y");

export interface PimPamPetState {
  roundId: number;
  question: PimPamPetItem;
  currentLetter: string | null;
  isSpinning: boolean;
  buzzersOpen: boolean;
  activeBuzzerPlayerId: string | null;
  activeBuzzerName: string | null;
  lockedOutPlayerIds: string[];
  letters: string[];
  targetScore: number | null;
  winnerName: string | null;
  lastScorerName: string | null;
}

const buzzers = new Map<string, BuzzerEngine>();
const usedQuestions = new Map<string, Set<string>>();
const letterBags = new Map<string, ShuffleBag<string>>();

function getBuzzer(code: string): BuzzerEngine {
  let b = buzzers.get(code);
  if (!b) {
    b = new BuzzerEngine();
    buzzers.set(code, b);
  }
  return b;
}

function getUsed(code: string): Set<string> {
  let s = usedQuestions.get(code);
  if (!s) {
    s = new Set();
    usedQuestions.set(code, s);
  }
  return s;
}

export function initPimPamPet(
  room: Room,
  opts: { excludeDifficult?: boolean; targetScore?: number | null } = {}
): PimPamPetState {
  const used = getUsed(room.code);
  used.clear();
  const pool =
    (room.customPools.pimpampet as PimPamPetItem[] | undefined)?.length
      ? (room.customPools.pimpampet as PimPamPetItem[])
      : CONTENT.pimpampet;
  const q = pickRandom(pool, used);
  used.add(q.id);

  const letters = opts.excludeDifficult !== false ? EASY_ALPHABET : FULL_ALPHABET;
  letterBags.set(room.code, new ShuffleBag(letters));
  const buzzer = getBuzzer(room.code);
  buzzer.close();
  const normalizedTarget =
    opts.targetScore === undefined ? 10 : opts.targetScore === 0 ? null : opts.targetScore;

  const state: PimPamPetState = {
    roundId: 1,
    question: q,
    currentLetter: null,
    isSpinning: false,
    buzzersOpen: false,
    activeBuzzerPlayerId: null,
    activeBuzzerName: null,
    lockedOutPlayerIds: [],
    letters,
    targetScore: normalizedTarget,
    winnerName: null,
    lastScorerName: null
  };
  room.gameState = state;
  return state;
}

export function startPimPamPetSpin(room: Room): { state: PimPamPetState; targetLetter: string } | null {
  const state = room.gameState as PimPamPetState | null;
  if (!state || state.winnerName) return null;

  let bag = letterBags.get(room.code);
  if (!bag) {
    bag = new ShuffleBag(state.letters);
    letterBags.set(room.code, bag);
  }
  const targetLetter = bag.next();
  getBuzzer(room.code).close();

  state.isSpinning = true;
  state.buzzersOpen = false;
  state.activeBuzzerPlayerId = null;
  state.activeBuzzerName = null;
  state.lockedOutPlayerIds = [];
  state.lastScorerName = null;
  state.currentLetter = targetLetter;

  return { state, targetLetter };
}

export function completePimPamPetSpin(room: Room): PimPamPetState | null {
  const state = room.gameState as PimPamPetState | null;
  if (!state || state.winnerName) return null;
  state.isSpinning = false;
  state.buzzersOpen = true;
  getBuzzer(room.code).openRound(state.roundId);
  return state;
}

export function handlePimPamPetBuzz(
  room: Room,
  playerId: string,
  roundId: number
): { accepted: boolean; state?: PimPamPetState } {
  const state = room.gameState as PimPamPetState | null;
  if (!state || state.winnerName) return { accepted: false };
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

export function judgePimPamPet(room: Room, correct: boolean): PimPamPetState | null {
  const state = room.gameState as PimPamPetState | null;
  if (!state || !state.activeBuzzerPlayerId) return null;

  const buzzer = getBuzzer(room.code);
  if (correct) {
    const player = room.players.get(state.activeBuzzerPlayerId);
    if (player) {
      player.score += 1;
      state.lastScorerName = player.name;
      if (state.targetScore && player.score >= state.targetScore) {
        state.winnerName = player.name;
        state.buzzersOpen = false;
        state.activeBuzzerPlayerId = null;
        state.activeBuzzerName = null;
        buzzer.close();
        return state;
      }
    }
    return nextPimPamPetRound(room);
  } else {
    state.lockedOutPlayerIds = [...state.lockedOutPlayerIds, state.activeBuzzerPlayerId];
    state.activeBuzzerPlayerId = null;
    state.activeBuzzerName = null;
    state.buzzersOpen = true;
    buzzer.reopen();
    return state;
  }
}

export function nextPimPamPetRound(room: Room): PimPamPetState | null {
  const state = room.gameState as PimPamPetState | null;
  if (!state) return null;
  const used = getUsed(room.code);
  const pool =
    (room.customPools.pimpampet as PimPamPetItem[] | undefined)?.length
      ? (room.customPools.pimpampet as PimPamPetItem[])
      : CONTENT.pimpampet;
  const q = pickRandom(pool, used);
  used.add(q.id);

  getBuzzer(room.code).close();
  state.roundId += 1;
  state.question = q;
  state.currentLetter = null;
  state.isSpinning = false;
  state.buzzersOpen = false;
  state.activeBuzzerPlayerId = null;
  state.activeBuzzerName = null;
  state.lockedOutPlayerIds = [];
  return state;
}
