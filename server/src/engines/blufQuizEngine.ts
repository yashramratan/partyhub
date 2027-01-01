import crypto from "node:crypto";
import { CONTENT, pickRandom, type BlufQuizItem } from "../contentLoader.js";
import { cryptoShuffle } from "../shuffleBag.js";
import { makeDeadline } from "../timers.js";
import type { Room } from "../types.js";

export type BlufPhase = "submit_lies" | "vote" | "reveal";

export interface BlufOption {
  id: string;
  text: string;
  authorId?: string;
  authorName?: string;
  isReal?: boolean;
  voterNames?: string[];
}

export interface BlufQuizState {
  roundId: number;
  maxRounds: number | null;
  finished: boolean;
  phase: BlufPhase;
  category: string;
  prompt: string;
  submittedPlayerIds: string[];
  votedPlayerIds: string[];
  options: BlufOption[];
  realAnswer: string | null;
  inputSeconds: number | null;
  deadlineAt: number | null;
}

interface BlufSecret {
  realAnswer: string;
  lies: Map<string, string>;
  shuffledOptions: Array<{ id: string; text: string; authorId: string | null; isReal: boolean }>;
  votes: Map<string, string>;
}

const secrets = new Map<string, BlufSecret>();
const usedIds = new Map<string, Set<string>>();

export function initBlufQuiz(
  room: Room,
  resetRound = true,
  maxRoundsOpt?: number | null,
  inputSecondsOpt?: number | null
): BlufQuizState {
  const prev = room.gameState as BlufQuizState | null;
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
    (room.customPools.blufquiz as BlufQuizItem[] | undefined)?.length
      ? (room.customPools.blufquiz as BlufQuizItem[])
      : CONTENT.blufquiz;
  const item = pickRandom(pool, used);
  used.add(item.id);

  secrets.set(room.code, {
    realAnswer: item.realAnswer,
    lies: new Map(),
    shuffledOptions: [],
    votes: new Map()
  });

  const state: BlufQuizState = {
    roundId: resetRound ? 1 : (prev?.roundId ?? 0) + 1,
    maxRounds,
    finished: false,
    phase: "submit_lies",
    category: item.category,
    prompt: item.prompt,
    submittedPlayerIds: [],
    votedPlayerIds: [],
    options: [],
    realAnswer: null,
    inputSeconds,
    deadlineAt: makeDeadline(inputSeconds)
  };
  room.gameState = state;
  return state;
}

export function submitBlufLie(
  room: Room,
  playerId: string,
  lieText: string
): { ok: boolean; reason?: string; state?: BlufQuizState } {
  const state = room.gameState as BlufQuizState | null;
  const sec = secrets.get(room.code);
  if (!state || !sec || state.phase !== "submit_lies") return { ok: false };
  if (!room.players.has(playerId)) return { ok: false };

  const clean = lieText.trim().slice(0, 60);
  if (!clean) return { ok: false, reason: "Vul een antwoord in." };
  if (clean.toLowerCase() === sec.realAnswer.trim().toLowerCase()) {
    return { ok: false, reason: "Dat is het echte antwoord! Verzin een bluf." };
  }

  sec.lies.set(playerId, clean);
  state.submittedPlayerIds = Array.from(sec.lies.keys());
  return { ok: true, state };
}

export function startBlufVoting(room: Room): BlufQuizState | null {
  const state = room.gameState as BlufQuizState | null;
  const sec = secrets.get(room.code);
  if (!state || !sec) return null;

  const combined: Array<{ id: string; text: string; authorId: string | null; isReal: boolean }> = [
    { id: "real", text: sec.realAnswer, authorId: null, isReal: true }
  ];

  const seenTexts = new Set<string>([sec.realAnswer.trim().toLowerCase()]);
  for (const [pid, text] of sec.lies.entries()) {
    const key = text.toLowerCase();
    if (!seenTexts.has(key)) {
      seenTexts.add(key);
      combined.push({ id: `lie_${pid}_${crypto.randomUUID().slice(0, 4)}`, text, authorId: pid, isReal: false });
    }
  }

  sec.shuffledOptions = cryptoShuffle(combined);
  sec.votes.clear();

  state.phase = "vote";
  state.deadlineAt = null;
  state.votedPlayerIds = [];
  state.options = sec.shuffledOptions.map((o) => ({
    id: o.id,
    text: o.text,
    authorId: o.authorId ?? undefined
  }));
  return state;
}

export function submitBlufVote(
  room: Room,
  playerId: string,
  optionId: string
): BlufQuizState | null {
  const state = room.gameState as BlufQuizState | null;
  const sec = secrets.get(room.code);
  if (!state || !sec || state.phase !== "vote") return null;
  const opt = sec.shuffledOptions.find((o) => o.id === optionId);
  if (!opt || opt.authorId === playerId) return null;

  sec.votes.set(playerId, optionId);
  state.votedPlayerIds = Array.from(sec.votes.keys());
  return state;
}

export function revealBlufQuiz(room: Room): BlufQuizState | null {
  const state = room.gameState as BlufQuizState | null;
  const sec = secrets.get(room.code);
  if (!state || !sec) return null;

  const votersByOption = new Map<string, string[]>();
  for (const [voterId, optionId] of sec.votes.entries()) {
    const voterName = room.players.get(voterId)?.name ?? "Speler";
    const list = votersByOption.get(optionId) ?? [];
    list.push(voterName);
    votersByOption.set(optionId, list);

    const opt = sec.shuffledOptions.find((o) => o.id === optionId);
    if (opt?.isReal) {
      const voter = room.players.get(voterId);
      if (voter) voter.score += 2;
    } else if (opt?.authorId) {
      const author = room.players.get(opt.authorId);
      if (author) author.score += 1;
    }
  }

  state.phase = "reveal";
  state.realAnswer = sec.realAnswer;
  state.options = sec.shuffledOptions.map((o) => ({
    id: o.id,
    text: o.text,
    isReal: o.isReal,
    authorId: o.authorId ?? undefined,
    authorName: o.authorId ? room.players.get(o.authorId)?.name : undefined,
    voterNames: votersByOption.get(o.id) ?? []
  }));
  return state;
}
