import { CONTENT, pickRandom, type GalgjeItem } from "../contentLoader.js";
import type { Room } from "../types.js";

export type GalgjePhase = "set_word" | "play" | "reveal";

export interface GalgjeState {
  roundId: number;
  maxRounds: number | null;
  finished: boolean;
  customWordMode: boolean;
  wordSetterId: string | null;
  wordSetterName: string | null;
  phase: GalgjePhase;
  category: string;
  maskedWord: string[];
  guessedLetters: string[];
  wrongLetters: string[];
  maxMistakes: number;
  currentTurnPlayerId: string | null;
  currentTurnPlayerName: string | null;
  revealedWord: string | null;
  won: boolean | null;
  winnerName: string | null;
}

interface GalgjeSecret {
  word: string;
  turnOrder: string[];
  turnIndex: number;
}

const secrets = new Map<string, GalgjeSecret>();
const usedIds = new Map<string, Set<string>>();

export function normalizeGalgjeWord(raw: string): string {
  return raw
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toUpperCase()
    .replace(/[^A-Z]/g, "")
    .slice(0, 24);
}

function buildMasked(word: string, guessed: Set<string>): string[] {
  return Array.from(word).map((ch) => (guessed.has(ch) ? ch : ""));
}

export function initGalgje(
  room: Room,
  opts: {
    customWordMode?: boolean;
    maxMistakes?: number;
    maxRounds?: number | null;
    resetRound?: boolean;
  } = {}
): GalgjeState {
  const prev = room.gameState as GalgjeState | null;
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

  const customWordMode = opts.customWordMode ?? prev?.customWordMode ?? false;
  const maxMistakes = opts.maxMistakes ?? prev?.maxMistakes ?? 8;
  const roundId = opts.resetRound ? 1 : (prev?.roundId ?? 0) + 1;
  const playerIds = Array.from(room.players.keys());

  let wordSetterId: string | null = null;
  let wordSetterName: string | null = null;
  let word = "";
  let category = "Eigen woord";

  if (customWordMode && playerIds.length >= 2) {
    wordSetterId = playerIds[(roundId - 1) % playerIds.length];
    wordSetterName = room.players.get(wordSetterId)?.name ?? null;
  } else {
    const used = usedIds.get(room.code) ?? new Set<string>();
    if (opts.resetRound) used.clear();
    usedIds.set(room.code, used);
    const pool =
      (room.customPools.galgje as GalgjeItem[] | undefined)?.length
        ? (room.customPools.galgje as GalgjeItem[])
        : CONTENT.galgje;
    const item = pickRandom(pool, used);
    used.add(item.id);
    word = normalizeGalgjeWord(item.word);
    category = item.category;
  }

  const turnOrder = playerIds.filter((id) => id !== wordSetterId);
  const firstTurnId = turnOrder[0] ?? playerIds[0] ?? null;

  secrets.set(room.code, {
    word,
    turnOrder: turnOrder.length > 0 ? turnOrder : playerIds,
    turnIndex: 0
  });

  const state: GalgjeState = {
    roundId,
    maxRounds,
    finished: false,
    customWordMode: Boolean(wordSetterId),
    wordSetterId,
    wordSetterName,
    phase: wordSetterId ? "set_word" : "play",
    category,
    maskedWord: word ? buildMasked(word, new Set()) : [],
    guessedLetters: [],
    wrongLetters: [],
    maxMistakes,
    currentTurnPlayerId: wordSetterId ? null : firstTurnId,
    currentTurnPlayerName: wordSetterId
      ? null
      : firstTurnId
        ? room.players.get(firstTurnId)?.name ?? null
        : null,
    revealedWord: null,
    won: null,
    winnerName: null
  };

  room.gameState = state;
  return state;
}

export function setCustomGalgjeWord(
  room: Room,
  playerId: string,
  wordRaw: string,
  categoryRaw: string
): { ok: true; state: GalgjeState } | { ok: false; reason: string } {
  const state = room.gameState as GalgjeState | null;
  const secret = secrets.get(room.code);
  if (!state || !secret || state.phase !== "set_word") {
    return { ok: false, reason: "Woord instellen is niet actief." };
  }
  if (state.wordSetterId && state.wordSetterId !== playerId) {
    return { ok: false, reason: "Alleen de gekozen speler mag het woord instellen." };
  }
  const cleanWord = normalizeGalgjeWord(wordRaw);
  if (cleanWord.length < 3) {
    return { ok: false, reason: "Kies een woord van minstens 3 letters (A-Z)." };
  }

  secret.word = cleanWord;
  state.category = categoryRaw || "Eigen woord";
  state.maskedWord = buildMasked(cleanWord, new Set());
  state.phase = "play";
  const firstId = secret.turnOrder[0] ?? null;
  state.currentTurnPlayerId = firstId;
  state.currentTurnPlayerName = firstId ? room.players.get(firstId)?.name ?? null : null;
  return { ok: true, state };
}

function advanceTurn(room: Room, state: GalgjeState, secret: GalgjeSecret) {
  if (secret.turnOrder.length === 0) return;
  secret.turnIndex = (secret.turnIndex + 1) % secret.turnOrder.length;
  const nextId = secret.turnOrder[secret.turnIndex];
  state.currentTurnPlayerId = nextId;
  state.currentTurnPlayerName = room.players.get(nextId)?.name ?? null;
}

export function guessGalgjeLetter(
  room: Room,
  playerId: string,
  letterRaw: string,
  bypassTurn = false
): { ok: true; state: GalgjeState; hit: boolean } | { ok: false; reason: string } {
  const state = room.gameState as GalgjeState | null;
  const secret = secrets.get(room.code);
  if (!state || !secret || state.phase !== "play" || !secret.word) {
    return { ok: false, reason: "Galgje is niet in speelfase." };
  }
  if (!bypassTurn && state.currentTurnPlayerId && state.currentTurnPlayerId !== playerId) {
    return { ok: false, reason: "Het is niet jouw beurt." };
  }

  const letter = normalizeGalgjeWord(letterRaw).slice(0, 1);
  if (!letter) {
    return { ok: false, reason: "Ongeldige letter." };
  }
  if (state.guessedLetters.includes(letter)) {
    return { ok: false, reason: "Deze letter is al geprobeerd." };
  }

  state.guessedLetters.push(letter);
  const guessedSet = new Set(state.guessedLetters);
  const occurrences = Array.from(secret.word).filter((c) => c === letter).length;
  const player = room.players.get(playerId);

  if (occurrences > 0) {
    state.maskedWord = buildMasked(secret.word, guessedSet);
    if (player) player.score += occurrences;

    const solved = state.maskedWord.every((c) => c !== "");
    if (solved) {
      if (player) player.score += 3;
      state.phase = "reveal";
      state.revealedWord = secret.word;
      state.won = true;
      state.winnerName = player?.name ?? null;
      state.currentTurnPlayerId = null;
      state.currentTurnPlayerName = null;
    }
    return { ok: true, state, hit: true };
  }

  state.wrongLetters.push(letter);
  if (state.wrongLetters.length >= state.maxMistakes) {
    if (state.wordSetterId) {
      const setter = room.players.get(state.wordSetterId);
      if (setter) setter.score += 3;
    }
    state.phase = "reveal";
    state.revealedWord = secret.word;
    state.won = false;
    state.currentTurnPlayerId = null;
    state.currentTurnPlayerName = null;
  } else {
    advanceTurn(room, state, secret);
  }
  return { ok: true, state, hit: false };
}

export function guessGalgjeWholeWord(
  room: Room,
  playerId: string,
  guessRaw: string
): { ok: true; state: GalgjeState; hit: boolean } | { ok: false; reason: string } {
  const state = room.gameState as GalgjeState | null;
  const secret = secrets.get(room.code);
  if (!state || !secret || state.phase !== "play" || !secret.word) {
    return { ok: false, reason: "Galgje is niet in speelfase." };
  }
  if (state.currentTurnPlayerId && state.currentTurnPlayerId !== playerId) {
    return { ok: false, reason: "Het is niet jouw beurt." };
  }

  const cleanGuess = normalizeGalgjeWord(guessRaw);
  if (!cleanGuess) {
    return { ok: false, reason: "Vul een geldig woord in." };
  }

  const player = room.players.get(playerId);
  if (cleanGuess === secret.word) {
    state.maskedWord = Array.from(secret.word);
    if (player) player.score += 4;
    state.phase = "reveal";
    state.revealedWord = secret.word;
    state.won = true;
    state.winnerName = player?.name ?? null;
    state.currentTurnPlayerId = null;
    state.currentTurnPlayerName = null;
    return { ok: true, state, hit: true };
  }

  state.wrongLetters.push(`✗${cleanGuess.slice(0, 6)}`);
  if (state.wrongLetters.length >= state.maxMistakes) {
    if (state.wordSetterId) {
      const setter = room.players.get(state.wordSetterId);
      if (setter) setter.score += 3;
    }
    state.phase = "reveal";
    state.revealedWord = secret.word;
    state.won = false;
    state.currentTurnPlayerId = null;
    state.currentTurnPlayerName = null;
  } else {
    advanceTurn(room, state, secret);
  }
  return { ok: true, state, hit: false };
}

export function forceRevealGalgje(room: Room): GalgjeState | null {
  const state = room.gameState as GalgjeState | null;
  const secret = secrets.get(room.code);
  if (!state || !secret) return null;
  state.phase = "reveal";
  state.revealedWord = secret.word || "(geen woord ingesteld)";
  state.won = false;
  state.currentTurnPlayerId = null;
  state.currentTurnPlayerName = null;
  return state;
}

export function cleanupGalgje(roomCode: string) {
  secrets.delete(roomCode);
  usedIds.delete(roomCode);
}
