import { CONTENT, pickRandom } from "../contentLoader.js";
import type { Room } from "../types.js";

export type MostLikelyPhase = "vote" | "reveal";

export interface MostLikelyBar {
  playerId: string;
  playerName: string;
  votes: number;
  percentage: number;
}

export interface MostLikelyState {
  roundId: number;
  phase: MostLikelyPhase;
  category: string;
  prompt: string;
  votedPlayerIds: string[];
  results: MostLikelyBar[];
}

const votesMap = new Map<string, Map<string, string>>();
const usedIds = new Map<string, Set<string>>();

export function initMostLikely(room: Room, resetRound = true): MostLikelyState {
  const used = usedIds.get(room.code) ?? new Set<string>();
  usedIds.set(room.code, used);
  const item = pickRandom(CONTENT.mostlikely, used);
  used.add(item.id);

  votesMap.set(room.code, new Map());
  const prev = room.gameState as MostLikelyState | null;

  const state: MostLikelyState = {
    roundId: resetRound ? 1 : (prev?.roundId ?? 0) + 1,
    phase: "vote",
    category: item.category,
    prompt: item.prompt,
    votedPlayerIds: [],
    results: []
  };
  room.gameState = state;
  return state;
}

export function submitMostLikelyVote(
  room: Room,
  voterId: string,
  targetId: string
): MostLikelyState | null {
  const state = room.gameState as MostLikelyState | null;
  const votes = votesMap.get(room.code);
  if (!state || !votes || state.phase !== "vote") return null;
  if (!room.players.has(voterId) || !room.players.has(targetId)) return null;

  votes.set(voterId, targetId);
  state.votedPlayerIds = Array.from(votes.keys());
  return state;
}

export function revealMostLikely(room: Room): MostLikelyState | null {
  const state = room.gameState as MostLikelyState | null;
  const votes = votesMap.get(room.code);
  if (!state || !votes) return null;

  const tally = new Map<string, number>();
  for (const targetId of votes.values()) {
    tally.set(targetId, (tally.get(targetId) ?? 0) + 1);
  }

  const totalVotes = Math.max(1, votes.size);
  const bars: MostLikelyBar[] = Array.from(room.players.values())
    .map((p) => {
      const count = tally.get(p.id) ?? 0;
      return {
        playerId: p.id,
        playerName: p.name,
        votes: count,
        percentage: Math.round((count / totalVotes) * 100)
      };
    })
    .sort((a, b) => b.votes - a.votes);

  const maxVotes = bars[0]?.votes ?? 0;
  if (maxVotes > 0) {
    for (const bar of bars) {
      if (bar.votes === maxVotes) {
        const p = room.players.get(bar.playerId);
        if (p) p.score += 1;
      }
    }
  }

  state.phase = "reveal";
  state.results = bars;
  return state;
}
