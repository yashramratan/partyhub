import crypto from "node:crypto";
import { cryptoRandomInt, cryptoShuffle } from "../shuffleBag.js";
import { makeDeadline } from "../timers.js";
import type { Room } from "../types.js";

export type MemePhase = "choose_template" | "caption" | "vote" | "reveal";

export interface MemeTemplate {
  id: string;
  name: string;
  url: string;
}

export interface MemeCaptionOption {
  id: string;
  topText: string;
  bottomText: string;
  playerId?: string;
  playerName?: string;
  votes?: number;
}

export interface MemeMakerState {
  roundId: number;
  maxRounds: number | null;
  finished: boolean;
  phase: MemePhase;
  customPhotoMode: boolean;
  templateId: string;
  templateName: string;
  templateUrl: string;
  submittedPlayerIds: string[];
  votedPlayerIds: string[];
  captions: MemeCaptionOption[];
  winnerNames: string[];
  inputSeconds: number | null;
  deadlineAt: number | null;
}

interface MemeSecret {
  captions: Map<string, { id: string; topText: string; bottomText: string }>;
  shuffled: Array<{ id: string; playerId: string; topText: string; bottomText: string }>;
  votes: Map<string, string>;
}

const FALLBACK_TEMPLATES: MemeTemplate[] = [
  { id: "181913649", name: "Drake Hotline Bling", url: "https://i.imgflip.com/30b1gx.jpg" },
  { id: "112126428", name: "Distracted Boyfriend", url: "https://i.imgflip.com/1ur9b0.jpg" },
  { id: "87743020", name: "Two Buttons", url: "https://i.imgflip.com/1g8my4.jpg" },
  { id: "129242436", name: "Change My Mind", url: "https://i.imgflip.com/24y43o.jpg" },
  { id: "124822590", name: "Left Exit 12 Off Ramp", url: "https://i.imgflip.com/22bdq6.jpg" },
  { id: "217743513", name: "UNO Draw 25 Cards", url: "https://i.imgflip.com/3lmzyx.jpg" },
  { id: "131087935", name: "Running Away Balloon", url: "https://i.imgflip.com/261o3j.jpg" },
  { id: "222403160", name: "Bernie I Am Once Again Asking", url: "https://i.imgflip.com/3pdf2w.png" },
  { id: "438680", name: "Batman Slapping Robin", url: "https://i.imgflip.com/9ehk.jpg" },
  { id: "93895088", name: "Expanding Brain", url: "https://i.imgflip.com/1jwhww.jpg" },
  { id: "188390779", name: "Woman Yelling At A Cat", url: "https://i.imgflip.com/345v97.jpg" },
  { id: "4087833", name: "Waiting Skeleton", url: "https://i.imgflip.com/2fm6x.jpg" }
];

let cachedTemplates: MemeTemplate[] = FALLBACK_TEMPLATES;
let lastFetchAt = 0;
const CACHE_TTL_MS = 6 * 60 * 60 * 1000;

export async function getMemeTemplates(): Promise<MemeTemplate[]> {
  if (Date.now() - lastFetchAt < CACHE_TTL_MS && cachedTemplates.length > 0) {
    return cachedTemplates;
  }
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 4000);
    const res = await fetch("https://api.imgflip.com/get_memes", {
      signal: controller.signal
    });
    clearTimeout(timer);
    if (res.ok) {
      const json = (await res.json()) as {
        success?: boolean;
        data?: { memes?: Array<{ id: string; name: string; url: string; box_count?: number }> };
      };
      const memes = json?.data?.memes
        ?.filter((m) => m?.url && m?.name && (m.box_count ?? 2) <= 3)
        .slice(0, 60)
        .map((m) => ({ id: String(m.id), name: m.name, url: m.url }));
      if (memes && memes.length >= 10) {
        cachedTemplates = memes;
        lastFetchAt = Date.now();
      }
    }
  } catch {
    // Keep fallback templates silently when offline
  }
  return cachedTemplates;
}

const secrets = new Map<string, MemeSecret>();
const usedTemplateIds = new Map<string, Set<string>>();

function pickTemplate(roomCode: string, templates: MemeTemplate[]): MemeTemplate {
  const used = usedTemplateIds.get(roomCode) ?? new Set<string>();
  let available = templates.filter((t) => !used.has(t.id));
  if (available.length === 0) {
    used.clear();
    available = templates;
  }
  const chosen = available[cryptoRandomInt(available.length)] ?? FALLBACK_TEMPLATES[0];
  used.add(chosen.id);
  usedTemplateIds.set(roomCode, used);
  return chosen;
}

export async function initMemeMaker(
  room: Room,
  opts: {
    customPhotoMode?: boolean;
    maxRounds?: number | null;
    inputSeconds?: number | null;
    resetRound?: boolean;
  } = {}
): Promise<MemeMakerState> {
  const prev = room.gameState as MemeMakerState | null;
  const maxRounds =
    opts.maxRounds !== undefined
      ? opts.maxRounds === 0
        ? null
        : opts.maxRounds
      : prev?.maxRounds ?? null;
  const inputSeconds =
    opts.inputSeconds !== undefined
      ? opts.inputSeconds === 0
        ? null
        : opts.inputSeconds
      : prev?.inputSeconds !== undefined
        ? prev.inputSeconds
        : 60;

  if (!opts.resetRound && prev && maxRounds && prev.roundId >= maxRounds) {
    prev.finished = true;
    return prev;
  }

  if (opts.resetRound) {
    usedTemplateIds.get(room.code)?.clear();
  }

  const customPhotoMode = opts.customPhotoMode ?? prev?.customPhotoMode ?? false;
  const templates = await getMemeTemplates();
  const chosen = pickTemplate(room.code, templates);

  secrets.set(room.code, {
    captions: new Map(),
    shuffled: [],
    votes: new Map()
  });

  const state: MemeMakerState = {
    roundId: opts.resetRound ? 1 : (prev?.roundId ?? 0) + 1,
    maxRounds,
    finished: false,
    phase: customPhotoMode ? "choose_template" : "caption",
    customPhotoMode,
    templateId: chosen.id,
    templateName: chosen.name,
    templateUrl: chosen.url,
    submittedPlayerIds: [],
    votedPlayerIds: [],
    captions: [],
    winnerNames: [],
    inputSeconds,
    deadlineAt: customPhotoMode ? null : makeDeadline(inputSeconds)
  };

  room.gameState = state;
  return state;
}

export function setMemeCustomImage(
  room: Room,
  imageDataUrl: string,
  title?: string
): MemeMakerState | null {
  const state = room.gameState as MemeMakerState | null;
  if (!state || state.phase !== "choose_template") return null;
  state.templateId = "custom";
  state.templateName = title || "Eigen foto";
  state.templateUrl = imageDataUrl;
  state.phase = "caption";
  state.deadlineAt = makeDeadline(state.inputSeconds);
  return state;
}

export function useDefaultMemeTemplate(room: Room): MemeMakerState | null {
  const state = room.gameState as MemeMakerState | null;
  if (!state || state.phase !== "choose_template") return null;
  state.phase = "caption";
  state.deadlineAt = makeDeadline(state.inputSeconds);
  return state;
}

export function submitMemeCaption(
  room: Room,
  playerId: string,
  topText: string,
  bottomText: string
): MemeMakerState | null {
  const state = room.gameState as MemeMakerState | null;
  const secret = secrets.get(room.code);
  if (!state || !secret || state.phase !== "caption") return null;
  if (!room.players.has(playerId)) return null;
  if (!topText && !bottomText) return null;

  secret.captions.set(playerId, {
    id: crypto.randomUUID().slice(0, 8),
    topText,
    bottomText
  });
  state.submittedPlayerIds = Array.from(secret.captions.keys());

  const connectedCount = Array.from(room.players.values()).filter((p) => p.connected).length;
  if (state.submittedPlayerIds.length >= connectedCount && connectedCount > 0) {
    return startMemeVoting(room);
  }
  return state;
}

export function startMemeVoting(room: Room): MemeMakerState | null {
  const state = room.gameState as MemeMakerState | null;
  const secret = secrets.get(room.code);
  if (!state || !secret) return null;
  if (state.phase !== "caption") return state;

  const entries = Array.from(secret.captions.entries()).map(([playerId, c]) => ({
    id: c.id,
    playerId,
    topText: c.topText,
    bottomText: c.bottomText
  }));

  if (entries.length === 0) {
    state.phase = "reveal";
    state.deadlineAt = null;
    return state;
  }

  secret.shuffled = cryptoShuffle(entries);
  state.phase = "vote";
  state.deadlineAt = null;
  state.captions = secret.shuffled.map((c) => ({
    id: c.id,
    topText: c.topText,
    bottomText: c.bottomText
  }));
  return state;
}

export function voteMemeCaption(
  room: Room,
  voterId: string,
  captionId: string
): { ok: true; state: MemeMakerState } | { ok: false; reason: string } {
  const state = room.gameState as MemeMakerState | null;
  const secret = secrets.get(room.code);
  if (!state || !secret || state.phase !== "vote") {
    return { ok: false, reason: "Stemmen is nu niet actief." };
  }
  const target = secret.shuffled.find((c) => c.id === captionId);
  if (!target) {
    return { ok: false, reason: "Caption niet gevonden." };
  }
  if (target.playerId === voterId && secret.shuffled.length > 1) {
    return { ok: false, reason: "Je kunt niet op je eigen meme stemmen." };
  }

  secret.votes.set(voterId, captionId);
  state.votedPlayerIds = Array.from(secret.votes.keys());

  const connectedCount = Array.from(room.players.values()).filter((p) => p.connected).length;
  if (state.votedPlayerIds.length >= connectedCount && connectedCount > 0) {
    revealMemeResults(room);
  }
  return { ok: true, state };
}

export function revealMemeResults(room: Room): MemeMakerState | null {
  const state = room.gameState as MemeMakerState | null;
  const secret = secrets.get(room.code);
  if (!state || !secret) return null;

  const tally = new Map<string, number>();
  for (const cid of secret.votes.values()) {
    tally.set(cid, (tally.get(cid) ?? 0) + 1);
  }

  const maxVotes = Math.max(0, ...Array.from(tally.values()));
  const winnerNames: string[] = [];

  state.captions = secret.shuffled
    .map((c) => {
      const votes = tally.get(c.id) ?? 0;
      const author = room.players.get(c.playerId);
      const isWinner = maxVotes > 0 && votes === maxVotes;
      if (author) {
        author.score += votes * 2 + (isWinner ? 2 : 0);
        if (isWinner) winnerNames.push(author.name);
      }
      return {
        id: c.id,
        topText: c.topText,
        bottomText: c.bottomText,
        playerId: c.playerId,
        playerName: author?.name ?? "Onbekend",
        votes
      };
    })
    .sort((a, b) => (b.votes ?? 0) - (a.votes ?? 0));

  state.winnerNames = winnerNames;
  state.phase = "reveal";
  return state;
}

export function forceNextMemePhase(room: Room): MemeMakerState | null {
  const state = room.gameState as MemeMakerState | null;
  if (!state) return null;
  if (state.phase === "choose_template") {
    return useDefaultMemeTemplate(room);
  }
  if (state.phase === "caption") {
    return startMemeVoting(room);
  }
  if (state.phase === "vote") {
    return revealMemeResults(room);
  }
  return state;
}

export function cleanupMemeMaker(roomCode: string) {
  secrets.delete(roomCode);
  usedTemplateIds.delete(roomCode);
}
