import { CONTENT, pickRandom, type InfiltrantItem } from "../contentLoader.js";
import { ShuffleBag } from "../shuffleBag.js";
import type { Room } from "../types.js";

export type InfiltrantVariant = "spyfall" | "undercover";
export type InfiltrantPhase = "roles" | "voting" | "reveal";

export interface InfiltrantPublicState {
  roundId: number;
  maxRounds: number | null;
  finished: boolean;
  variant: InfiltrantVariant;
  phase: InfiltrantPhase;
  category: string;
  discussionSeconds: number;
  infiltrantCount: number;
  votedPlayerIds: string[];
  voteResults: Array<{ targetId: string; targetName: string; votes: number }>;
  revealedLocation: string | null;
  revealedUndercoverWord: string | null;
  revealedInfiltrants: Array<{ id: string; name: string }>;
  citizensWon: boolean | null;
}

interface InfiltrantSecret {
  location: string;
  undercoverWord: string;
  infiltrantIds: Set<string>;
  votes: Map<string, string>;
}

const secrets = new Map<string, InfiltrantSecret>();
const usedIds = new Map<string, Set<string>>();
const roleBags = new Map<string, { key: string; bag: ShuffleBag<string> }>();

export function initInfiltrant(
  room: Room,
  opts: {
    variant?: InfiltrantVariant;
    infiltrantCount?: number;
    discussionSeconds?: number;
    maxRounds?: number | null;
    resetRound?: boolean;
  } = {}
): InfiltrantPublicState {
  const prev = room.gameState as InfiltrantPublicState | null;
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
    (room.customPools.infiltrant as InfiltrantItem[] | undefined)?.length
      ? (room.customPools.infiltrant as InfiltrantItem[])
      : CONTENT.infiltrant;
  const item = pickRandom(pool, used);
  used.add(item.id);

  const playerIds = Array.from(room.players.keys());
  const requestedCount = opts.infiltrantCount === 2 && playerIds.length >= 5 ? 2 : 1;
  const key = [...playerIds].sort().join(",");
  let entry = roleBags.get(room.code);
  if (!entry || entry.key !== key) {
    entry = { key, bag: new ShuffleBag(playerIds) };
    roleBags.set(room.code, entry);
  }
  const infiltrantIds = new Set<string>();
  const maxAttempts = playerIds.length * 4;
  for (let i = 0; i < maxAttempts && infiltrantIds.size < requestedCount; i++) {
    infiltrantIds.add(entry.bag.next());
  }

  secrets.set(room.code, {
    location: item.location,
    undercoverWord: item.undercoverWord,
    infiltrantIds,
    votes: new Map()
  });

  const state: InfiltrantPublicState = {
    roundId: opts.resetRound ? 1 : (prev?.roundId ?? 0) + 1,
    maxRounds,
    finished: false,
    variant: opts.variant ?? prev?.variant ?? "spyfall",
    phase: "roles",
    category: item.category,
    discussionSeconds: opts.discussionSeconds !== undefined ? opts.discussionSeconds : (prev?.discussionSeconds ?? 240),
    infiltrantCount: infiltrantIds.size,
    votedPlayerIds: [],
    voteResults: [],
    revealedLocation: null,
    revealedUndercoverWord: null,
    revealedInfiltrants: [],
    citizensWon: null
  };
  room.gameState = state;
  return state;
}

export function getInfiltrantSecretForPlayer(
  room: Room,
  playerId: string
): { isInfiltrant: boolean; word: string | null; category: string } | null {
  const state = room.gameState as InfiltrantPublicState | null;
  const sec = secrets.get(room.code);
  if (!state || !sec) return null;

  const isInfiltrant = sec.infiltrantIds.has(playerId);
  if (!isInfiltrant) {
    return { isInfiltrant: false, word: sec.location, category: state.category };
  }
  return {
    isInfiltrant: true,
    word: state.variant === "undercover" ? sec.undercoverWord : null,
    category: state.category
  };
}

export function startInfiltrantVoting(room: Room): InfiltrantPublicState | null {
  const state = room.gameState as InfiltrantPublicState | null;
  const sec = secrets.get(room.code);
  if (!state || !sec) return null;
  sec.votes.clear();
  state.phase = "voting";
  state.votedPlayerIds = [];
  return state;
}

export function submitInfiltrantVote(
  room: Room,
  voterId: string,
  targetId: string
): InfiltrantPublicState | null {
  const state = room.gameState as InfiltrantPublicState | null;
  const sec = secrets.get(room.code);
  if (!state || !sec || state.phase !== "voting") return null;
  if (!room.players.has(voterId) || !room.players.has(targetId)) return null;

  sec.votes.set(voterId, targetId);
  state.votedPlayerIds = Array.from(sec.votes.keys());
  return state;
}

export function revealInfiltrant(room: Room): InfiltrantPublicState | null {
  const state = room.gameState as InfiltrantPublicState | null;
  const sec = secrets.get(room.code);
  if (!state || !sec) return null;

  const tally = new Map<string, number>();
  for (const targetId of sec.votes.values()) {
    tally.set(targetId, (tally.get(targetId) ?? 0) + 1);
  }

  const results = Array.from(room.players.values())
    .map((p) => ({
      targetId: p.id,
      targetName: p.name,
      votes: tally.get(p.id) ?? 0
    }))
    .sort((a, b) => b.votes - a.votes);

  const topVotedId = results[0]?.votes ? results[0].targetId : null;
  const citizensWon = topVotedId !== null && sec.infiltrantIds.has(topVotedId);

  for (const p of room.players.values()) {
    if (citizensWon && !sec.infiltrantIds.has(p.id)) {
      p.score += 2;
    } else if (!citizensWon && sec.infiltrantIds.has(p.id)) {
      p.score += 3;
    }
  }

  state.phase = "reveal";
  state.voteResults = results;
  state.revealedLocation = sec.location;
  state.revealedUndercoverWord = state.variant === "undercover" ? sec.undercoverWord : null;
  state.revealedInfiltrants = Array.from(sec.infiltrantIds)
    .map((id) => ({ id, name: room.players.get(id)?.name ?? "Onbekend" }));
  state.citizensWon = citizensWon;
  return state;
}
