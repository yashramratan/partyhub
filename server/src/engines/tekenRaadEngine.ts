import crypto from "node:crypto";
import { CONTENT, pickRandom, type TekenRaadItem } from "../contentLoader.js";
import { cryptoShuffle } from "../shuffleBag.js";
import type { Room } from "../types.js";
import type { DrawStroke } from "../validation.js";

export type TekenRaadMode = "skribbl" | "fake_artist";
export type TekenRaadPhase = "draw" | "vote" | "reveal";

const FAKE_ARTIST_COLORS = [
  "#ef4444",
  "#3b82f6",
  "#22c55e",
  "#eab308",
  "#ec4899",
  "#06b6d4",
  "#f97316",
  "#a855f7",
  "#14b8a6",
  "#f43f5e",
  "#84cc16",
  "#6366f1"
];

export interface TekenRaadPublicState {
  roundId: number;
  maxRounds: number | null;
  finished: boolean;
  mode: TekenRaadMode;
  phase: TekenRaadPhase;
  category: string;
  drawerId: string | null;
  drawerName: string | null;
  currentTurnPlayerId: string | null;
  currentTurnPlayerName: string | null;
  turnIndex: number;
  totalTurns: number;
  turnColors: Record<string, string>;
  strokes: DrawStroke[];
  wordMask: string;
  guessedPlayerIds: string[];
  votedPlayerIds: string[];
  voteResults: Array<{ targetId: string; targetName: string; votes: number }>;
  revealedWord: string | null;
  revealedFakeArtistId: string | null;
  revealedFakeArtistName: string | null;
  fakeArtistCaught: boolean | null;
  roundSeconds: number;
  roundStartedAt: number;
  allowHints: boolean;
}

interface TekenRaadSecret {
  word: string;
  fakeArtistId: string | null;
  turnOrder: string[];
  votes: Map<string, string>;
}

const secrets = new Map<string, TekenRaadSecret>();
const usedIds = new Map<string, Set<string>>();

function maskWord(word: string, revealCount = 0): string {
  const chars = Array.from(word);
  const letterIndices = chars
    .map((c, idx) => (/[a-zA-ZÀ-ÿ0-9]/.test(c) ? idx : -1))
    .filter((idx) => idx >= 0);

  const revealed = new Set<number>();
  if (revealCount > 0 && letterIndices.length > 2) {
    // Deterministically reveal spread-out characters so hints don't flicker
    const step = Math.max(1, Math.floor(letterIndices.length / revealCount));
    for (let i = 0; i < letterIndices.length && revealed.size < revealCount; i += step) {
      revealed.add(letterIndices[i]);
    }
  }

  return chars
    .map((c, idx) => {
      if (c === " ") return "  ";
      if (!/[a-zA-ZÀ-ÿ0-9]/.test(c)) return c;
      return revealed.has(idx) ? c : "_";
    })
    .join(" ");
}

function normalizeGuess(str: string): string {
  return str
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");
}

export function levenshtein(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  if (m === 0) return n;
  if (n === 0) return m;
  let prev = Array.from({ length: n + 1 }, (_, i) => i);
  const curr = new Array<number>(n + 1);
  for (let i = 1; i <= m; i++) {
    curr[0] = i;
    for (let j = 1; j <= n; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      curr[j] = Math.min(prev[j] + 1, curr[j - 1] + 1, prev[j - 1] + cost);
    }
    prev = [...curr];
  }
  return prev[n];
}

export function isCloseGuess(guessRaw: string, wordRaw: string): boolean {
  const g = normalizeGuess(guessRaw);
  const w = normalizeGuess(wordRaw);
  if (!g || !w) return false;
  if (g === w) return true;
  const tolerance = w.length >= 9 ? 2 : w.length >= 5 ? 1 : 0;
  if (tolerance === 0) return false;
  return levenshtein(g, w) <= tolerance;
}

export function initTekenRaad(
  room: Room,
  opts: {
    mode?: TekenRaadMode;
    roundSeconds?: number;
    allowHints?: boolean;
    maxRounds?: number | null;
    resetRound?: boolean;
  } = {}
): TekenRaadPublicState {
  const prev = room.gameState as TekenRaadPublicState | null;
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

  const pool =
    (room.customPools.tekenraad as TekenRaadItem[] | undefined)?.length
      ? (room.customPools.tekenraad as TekenRaadItem[])
      : CONTENT.tekenraad;
  const item = pickRandom(pool, used);
  used.add(item.id);

  const mode: TekenRaadMode = opts.mode ?? prev?.mode ?? "skribbl";
  const roundId = opts.resetRound ? 1 : (prev?.roundId ?? 0) + 1;
  const playerIds = Array.from(room.players.keys());

  let drawerId: string | null = null;
  let drawerName: string | null = null;
  let fakeArtistId: string | null = null;
  const turnOrder: string[] = [];
  const turnColors: Record<string, string> = {};

  if (mode === "skribbl") {
    if (playerIds.length > 0) {
      drawerId = playerIds[(roundId - 1) % playerIds.length];
      drawerName = room.players.get(drawerId)?.name ?? null;
    }
  } else {
    const shuffled = cryptoShuffle(playerIds);
    fakeArtistId = shuffled[0] ?? null;
    // 2 turns per player in rotated order
    for (let pass = 0; pass < 2; pass++) {
      for (const pid of playerIds) {
        turnOrder.push(pid);
      }
    }
    playerIds.forEach((pid, idx) => {
      turnColors[pid] = FAKE_ARTIST_COLORS[idx % FAKE_ARTIST_COLORS.length];
    });
  }

  secrets.set(room.code, {
    word: item.word,
    fakeArtistId,
    turnOrder,
    votes: new Map()
  });

  const firstTurnId = mode === "fake_artist" ? turnOrder[0] ?? null : null;
  const firstTurnName = firstTurnId ? room.players.get(firstTurnId)?.name ?? null : null;

  const state: TekenRaadPublicState = {
    roundId,
    maxRounds,
    finished: false,
    mode,
    phase: "draw",
    category: item.category,
    drawerId,
    drawerName,
    currentTurnPlayerId: firstTurnId,
    currentTurnPlayerName: firstTurnName,
    turnIndex: 0,
    totalTurns: turnOrder.length,
    turnColors,
    strokes: [],
    wordMask: mode === "skribbl" ? maskWord(item.word, 0) : "",
    guessedPlayerIds: [],
    votedPlayerIds: [],
    voteResults: [],
    revealedWord: null,
    revealedFakeArtistId: null,
    revealedFakeArtistName: null,
    fakeArtistCaught: null,
    roundSeconds: opts.roundSeconds ?? prev?.roundSeconds ?? 75,
    roundStartedAt: Date.now(),
    allowHints: opts.allowHints ?? prev?.allowHints ?? true
  };

  room.gameState = state;
  return state;
}

export function addDrawStroke(
  room: Room,
  playerId: string,
  stroke: DrawStroke
): { ok: true; state: TekenRaadPublicState; phaseChanged: boolean } | { ok: false; reason: string } {
  const state = room.gameState as TekenRaadPublicState | null;
  const secret = secrets.get(room.code);
  if (!state || !secret || state.phase !== "draw") {
    return { ok: false, reason: "Tekenen is momenteel niet actief." };
  }

  if (state.mode === "skribbl") {
    if (state.drawerId !== playerId) {
      return { ok: false, reason: "Alleen de tekenaar mag nu tekenen." };
    }
    if (state.strokes.length >= 400) {
      return { ok: false, reason: "Canvas-limiet bereikt." };
    }
    state.strokes.push({
      ...stroke,
      id: crypto.randomUUID().slice(0, 8),
      playerId
    });
    return { ok: true, state, phaseChanged: false };
  }

  // Fake Artist: 1 stroke per turn
  if (state.currentTurnPlayerId !== playerId) {
    return { ok: false, reason: "Het is niet jouw tekentijd." };
  }
  const assignedColor = state.turnColors[playerId] ?? stroke.color;
  state.strokes.push({
    ...stroke,
    id: crypto.randomUUID().slice(0, 8),
    playerId,
    color: assignedColor,
    isEraser: false
  });

  state.turnIndex += 1;
  if (state.turnIndex >= state.totalTurns) {
    state.phase = "vote";
    state.currentTurnPlayerId = null;
    state.currentTurnPlayerName = null;
    return { ok: true, state, phaseChanged: true };
  }

  const nextId = secret.turnOrder[state.turnIndex] ?? null;
  state.currentTurnPlayerId = nextId;
  state.currentTurnPlayerName = nextId ? room.players.get(nextId)?.name ?? null : null;
  return { ok: true, state, phaseChanged: true };
}

export function undoDrawStroke(room: Room, playerId: string): boolean {
  const state = room.gameState as TekenRaadPublicState | null;
  if (!state || state.phase !== "draw" || state.mode !== "skribbl") return false;
  if (state.drawerId !== playerId) return false;
  if (state.strokes.length === 0) return false;
  state.strokes.pop();
  return true;
}

export function clearDrawCanvas(room: Room, playerId: string): boolean {
  const state = room.gameState as TekenRaadPublicState | null;
  if (!state || state.phase !== "draw" || state.mode !== "skribbl") return false;
  if (state.drawerId !== playerId) return false;
  state.strokes = [];
  return true;
}

function awardSkribblGuess(
  room: Room,
  state: TekenRaadPublicState,
  secret: TekenRaadSecret,
  playerId: string
): { allGuessed: boolean } {
  state.guessedPlayerIds.push(playerId);
  const guesser = room.players.get(playerId);
  const elapsedSec = Math.max(0, (Date.now() - state.roundStartedAt) / 1000);
  const speedPoints = Math.max(3, Math.round(10 - (elapsedSec / Math.max(15, state.roundSeconds)) * 7));
  if (guesser) {
    guesser.score += speedPoints;
  }
  if (state.drawerId && state.guessedPlayerIds.length === 1) {
    const drawer = room.players.get(state.drawerId);
    if (drawer) drawer.score += 3;
  }

  const guessableCount = Array.from(room.players.values()).filter(
    (p) => p.connected && p.id !== state.drawerId
  ).length;
  const allGuessed = guessableCount > 0 && state.guessedPlayerIds.length >= guessableCount;
  if (allGuessed) {
    state.phase = "reveal";
    state.revealedWord = secret.word;
  }
  return { allGuessed };
}

export function submitSkribblGuess(
  room: Room,
  playerId: string,
  guessRaw: string
): {
  matched: boolean;
  alreadyGuessed?: boolean;
  allGuessed?: boolean;
} {
  const state = room.gameState as TekenRaadPublicState | null;
  const secret = secrets.get(room.code);
  if (!state || !secret || state.mode !== "skribbl" || state.phase !== "draw") {
    return { matched: false };
  }
  if (playerId === state.drawerId) return { matched: false };
  if (state.guessedPlayerIds.includes(playerId)) {
    return { matched: false, alreadyGuessed: true };
  }

  if (!isCloseGuess(guessRaw, secret.word)) {
    return { matched: false };
  }

  const { allGuessed } = awardSkribblGuess(room, state, secret, playerId);
  return { matched: true, allGuessed };
}

export function approveSkribblGuess(
  room: Room,
  playerId: string
): { ok: boolean; allGuessed?: boolean } {
  const state = room.gameState as TekenRaadPublicState | null;
  const secret = secrets.get(room.code);
  if (!state || !secret || state.mode !== "skribbl" || state.phase !== "draw") {
    return { ok: false };
  }
  if (!room.players.has(playerId) || playerId === state.drawerId) {
    return { ok: false };
  }
  if (state.guessedPlayerIds.includes(playerId)) {
    return { ok: false };
  }
  const { allGuessed } = awardSkribblGuess(room, state, secret, playerId);
  return { ok: true, allGuessed };
}

export function revealSkribblHint(room: Room): boolean {
  const state = room.gameState as TekenRaadPublicState | null;
  const secret = secrets.get(room.code);
  if (!state || !secret || state.mode !== "skribbl" || state.phase !== "draw" || !state.allowHints) {
    return false;
  }
  const currentRevealed = (state.wordMask.match(/[a-zA-ZÀ-ÿ0-9]/g) ?? []).length;
  const maxReveal = Math.max(1, Math.floor(secret.word.replace(/\s+/g, "").length / 2));
  if (currentRevealed >= maxReveal) return false;
  state.wordMask = maskWord(secret.word, currentRevealed + 1);
  return true;
}

export function submitFakeArtistVote(
  room: Room,
  voterId: string,
  targetId: string
): TekenRaadPublicState | null {
  const state = room.gameState as TekenRaadPublicState | null;
  const secret = secrets.get(room.code);
  if (!state || !secret || state.mode !== "fake_artist" || state.phase !== "vote") {
    return null;
  }
  if (!room.players.has(voterId) || !room.players.has(targetId)) return null;

  secret.votes.set(voterId, targetId);
  state.votedPlayerIds = Array.from(secret.votes.keys());

  const connectedCount = Array.from(room.players.values()).filter((p) => p.connected).length;
  if (state.votedPlayerIds.length >= connectedCount && connectedCount > 0) {
    return revealFakeArtist(room);
  }
  return state;
}

export function revealFakeArtist(room: Room): TekenRaadPublicState | null {
  const state = room.gameState as TekenRaadPublicState | null;
  const secret = secrets.get(room.code);
  if (!state || !secret) return null;

  const tally = new Map<string, number>();
  for (const targetId of secret.votes.values()) {
    tally.set(targetId, (tally.get(targetId) ?? 0) + 1);
  }
  state.voteResults = Array.from(tally.entries())
    .map(([targetId, votes]) => ({
      targetId,
      targetName: room.players.get(targetId)?.name ?? "Onbekend",
      votes
    }))
    .sort((a, b) => b.votes - a.votes);

  const topTarget = state.voteResults[0]?.targetId ?? null;
  const caught = Boolean(secret.fakeArtistId && topTarget === secret.fakeArtistId);

  if (caught) {
    for (const p of room.players.values()) {
      if (p.id !== secret.fakeArtistId) p.score += 2;
    }
  } else if (secret.fakeArtistId) {
    const fake = room.players.get(secret.fakeArtistId);
    if (fake) fake.score += 3;
  }

  state.phase = "reveal";
  state.revealedWord = secret.word;
  state.revealedFakeArtistId = secret.fakeArtistId;
  state.revealedFakeArtistName = secret.fakeArtistId
    ? room.players.get(secret.fakeArtistId)?.name ?? null
    : null;
  state.fakeArtistCaught = caught;
  return state;
}

export function forceNextTekenRaadStep(room: Room): TekenRaadPublicState | null {
  const state = room.gameState as TekenRaadPublicState | null;
  const secret = secrets.get(room.code);
  if (!state || !secret) return null;

  if (state.mode === "skribbl") {
    if (state.phase === "draw") {
      state.phase = "reveal";
      state.revealedWord = secret.word;
    }
    return state;
  }

  if (state.phase === "draw") {
    state.phase = "vote";
    state.currentTurnPlayerId = null;
    state.currentTurnPlayerName = null;
    return state;
  }
  if (state.phase === "vote") {
    return revealFakeArtist(room);
  }
  return state;
}

export function getTekenRaadSecretForPlayer(
  room: Room,
  playerId: string
): {
  mode: TekenRaadMode;
  category: string;
  word: string | null;
  isDrawer: boolean;
  isFakeArtist: boolean;
  myColor: string | null;
} | null {
  const state = room.gameState as TekenRaadPublicState | null;
  const secret = secrets.get(room.code);
  if (!state || !secret) return null;

  if (state.mode === "skribbl") {
    const isDrawer = state.drawerId === playerId;
    return {
      mode: "skribbl",
      category: state.category,
      word: isDrawer || state.phase === "reveal" ? secret.word : null,
      isDrawer,
      isFakeArtist: false,
      myColor: null
    };
  }

  const isFakeArtist = secret.fakeArtistId === playerId;
  return {
    mode: "fake_artist",
    category: state.category,
    word: !isFakeArtist || state.phase === "reveal" ? secret.word : null,
    isDrawer: state.currentTurnPlayerId === playerId,
    isFakeArtist,
    myColor: state.turnColors[playerId] ?? null
  };
}

export function cleanupTekenRaad(roomCode: string) {
  secrets.delete(roomCode);
  usedIds.delete(roomCode);
}
