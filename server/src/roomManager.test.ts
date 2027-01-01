import assert from "node:assert/strict";
import test from "node:test";
import { initBlufQuiz, submitBlufLie, startBlufVoting, submitBlufVote } from "./engines/blufQuizEngine.js";
import { getInfiltrantSecretForPlayer, initInfiltrant, startInfiltrantVoting, submitInfiltrantVote } from "./engines/infiltrantEngine.js";
import { initMostLikely, submitMostLikelyVote } from "./engines/mostLikelyEngine.js";
import { completePimPamPetSpin, handlePimPamPetBuzz, initPimPamPet, startPimPamPetSpin } from "./engines/pimPamPetOnline.js";
import {
  forceAdvanceWavelength,
  getWavelengthTarget,
  initWavelength,
  revealWavelength,
  submitWavelengthHint,
  submitWavelengthPlayerGuess
} from "./engines/wavelengthEngine.js";
import { IpRateLimiter } from "./rateLimiter.js";
import { RoomManager } from "./roomManager.js";
import {
  sanitizeCustomPool,
  sanitizeImageDataUrl,
  sanitizeString,
  sanitizeStroke
} from "./validation.js";
import {
  addDrawStroke,
  approveSkribblGuess,
  getTekenRaadSecretForPlayer,
  initTekenRaad,
  isCloseGuess,
  submitFakeArtistVote,
  submitSkribblGuess
} from "./engines/tekenRaadEngine.js";
import { ShuffleBag } from "./shuffleBag.js";
import { extendDeadline } from "./timers.js";
import { initSchattingen, revealSchattingen, submitSchatting } from "./engines/schattingenEngine.js";
import {
  initMemeMaker,
  submitMemeCaption,
  voteMemeCaption
} from "./engines/memeMakerEngine.js";
import {
  guessGalgjeLetter,
  initGalgje,
  setCustomGalgjeWord
} from "./engines/galgjeEngine.js";

test("host can join, rename, and leave room.players without duplicating", () => {
  const manager = new RoomManager();
  const room = manager.createRoom("host-sock");
  assert.equal(manager.snapshot(room).hostPlayerId, null);

  const joinRes = manager.setHostPlayer(room, "Yash", "host-sock");
  assert.equal(joinRes.ok, true);
  if (!joinRes.ok) return;

  const hostId = joinRes.player.id;
  assert.equal(manager.snapshot(room).hostPlayerId, hostId);
  assert.equal(room.players.size, 1);

  const renameRes = manager.setHostPlayer(room, "HostYash", "host-sock");
  assert.equal(renameRes.ok, true);
  if (!renameRes.ok) return;
  assert.equal(renameRes.player.id, hostId);
  assert.equal(room.players.size, 1);
  assert.equal(room.players.get(hostId)?.name, "HostYash");

  const removed = manager.removeHostPlayer(room);
  assert.equal(removed, true);
  assert.equal(manager.snapshot(room).hostPlayerId, null);
  assert.equal(room.players.size, 0);
});

test("host player participates in all 6 online game engines", () => {
  const manager = new RoomManager();
  const room = manager.createRoom("host-sock");
  const hostRes = manager.setHostPlayer(room, "HostSpeler", "host-sock");
  const p2Res = manager.addOrReconnectPlayer(room, "Sanne", "sock-2");
  const p3Res = manager.addOrReconnectPlayer(room, "Bram", "sock-3");
  assert.ok(hostRes.ok && p2Res.ok && p3Res.ok);
  if (!hostRes.ok || !p2Res.ok || !p3Res.ok) return;

  const hostId = hostRes.player.id;
  const p2Id = p2Res.player.id;

  // 1. Imposter
  initInfiltrant(room);
  const infSecret = getInfiltrantSecretForPlayer(room, hostId);
  assert.ok(infSecret !== null);
  startInfiltrantVoting(room);
  const infVote = submitInfiltrantVote(room, hostId, p2Id);
  assert.ok(infVote?.votedPlayerIds.includes(hostId));

  // 2. Bluf-Quiz
  initBlufQuiz(room, true);
  const lieRes = submitBlufLie(room, hostId, "Een broodrooster");
  assert.equal(lieRes.ok, true);
  const voteState = startBlufVoting(room);
  assert.ok(voteState);
  const realOpt = voteState.options.find((o) => o.authorId !== hostId);
  assert.ok(realOpt);
  const blufVote = submitBlufVote(room, hostId, realOpt.id);
  assert.ok(blufVote?.votedPlayerIds.includes(hostId));

  // 3. Most Likely To
  initMostLikely(room, true);
  const mlState = submitMostLikelyVote(room, hostId, hostId);
  assert.ok(mlState?.votedPlayerIds.includes(hostId));

  // 4. Pim Pam Pet Online
  const pppInit = initPimPamPet(room);
  startPimPamPetSpin(room);
  completePimPamPetSpin(room);
  const pppBuzz = handlePimPamPetBuzz(room, hostId, pppInit.roundId);
  assert.equal(pppBuzz.accepted, true);
  assert.equal(pppBuzz.state?.activeBuzzerPlayerId, hostId);

  // 6. Wavelength
  const wlState = initWavelength(room, { mode: "group", resetRound: true });
  assert.equal(wlState.psychicPlayerId, hostId);
  const wlTarget = getWavelengthTarget(room, hostId);
  assert.equal(typeof wlTarget, "number");
});

test("wavelength supports custom themes, group multi-guess, 1v1 mode, and force advance", () => {
  const manager = new RoomManager();
  const room = manager.createRoom("host-sock");
  const p1 = manager.addOrReconnectPlayer(room, "A", "s1");
  const p2 = manager.addOrReconnectPlayer(room, "B", "s2");
  const p3 = manager.addOrReconnectPlayer(room, "C", "s3");
  const p4 = manager.addOrReconnectPlayer(room, "D", "s4");
  assert.ok(p1.ok && p2.ok && p3.ok && p4.ok);
  if (!p1.ok || !p2.ok || !p3.ok || !p4.ok) return;

  room.customPools.wavelength = [
    { id: "cw1", theme: "Eigen Thema", left: "Koud", right: "Heet" }
  ];

  const stGroup = initWavelength(room, {
    mode: "group",
    themes: ["Eigen Thema"],
    maxRounds: 2,
    resetRound: true
  });
  assert.equal(stGroup.theme, "Eigen Thema");
  assert.equal(stGroup.activeGuesserIds.length, 3);

  const target = getWavelengthTarget(room, p1.player.id)!;
  submitWavelengthHint(room, p1.player.id, "Hint");
  submitWavelengthPlayerGuess(room, p2.player.id, target, true);
  submitWavelengthPlayerGuess(room, p3.player.id, Math.max(0, target - 8), true);
  const revealed = revealWavelength(room)!;
  assert.equal(revealed.playerGuesses.length, 2);
  assert.equal(revealed.pointsAwarded, 4);
  assert.equal(p2.player.score, 4);
  assert.equal(p3.player.score, 3);

  // 1v1 mode picks at most 2 guessers and honors maxRounds
  const st1v1 = initWavelength(room, { mode: "1v1", resetRound: false });
  assert.equal(st1v1.roundId, 2);
  assert.equal(st1v1.activeGuesserIds.length, 2);

  // Force advance past round 2 marks finished = true
  const afterForce = forceAdvanceWavelength(room)!;
  assert.equal(afterForce.finished, true);
});

test("host_reconnect restores host and hostPlayerId, and cleanupStaleRooms enforces 2h TTL", () => {
  const manager = new RoomManager();
  const room = manager.createRoom("old-host-sock");
  const hostJoin = manager.setHostPlayer(room, "HostNaam", "old-host-sock");
  const p2 = manager.addOrReconnectPlayer(room, "Speler2", "sock-2");
  assert.ok(hostJoin.ok && p2.ok);
  if (!hostJoin.ok || !p2.ok) return;

  initMostLikely(room, true);
  p2.player.score = 5;

  // Wrong token fails
  const bad = manager.reconnectHost(room.code, "wrong-token", "new-host-sock");
  assert.equal(bad.ok, false);

  // Valid token restores host socket and host player
  const okRes = manager.reconnectHost(room.code, room.hostToken, "new-host-sock");
  assert.equal(okRes.ok, true);
  if (!okRes.ok) return;
  assert.equal(okRes.room.hostSocketId, "new-host-sock");
  assert.equal(okRes.room.players.get(hostJoin.player.id)?.socketId, "new-host-sock");
  assert.equal(okRes.room.players.get(p2.player.id)?.score, 5);

  // Room TTL cleanup (2h)
  const freshRoom = manager.createRoom("fresh-sock");
  const now = Date.now();
  room.lastActivityAt = now - 2 * 60 * 60 * 1000 - 1000;
  freshRoom.lastActivityAt = now - 60 * 1000;

  const removed = manager.cleanupStaleRooms(2 * 60 * 60 * 1000, now);
  assert.equal(removed, 1);
  assert.equal(manager.getRoom(room.code), undefined);
  assert.ok(manager.getRoom(freshRoom.code));
});

test("IpRateLimiter allows 20 attempts per minute and blocks 21st", () => {
  const limiter = new IpRateLimiter(20, 60_000);
  const t0 = 1_000_000;
  for (let i = 0; i < 20; i++) {
    assert.equal(limiter.allow("1.2.3.4", t0 + i * 10), true);
  }
  assert.equal(limiter.allow("1.2.3.4", t0 + 500), false);
  // Different IP still allowed
  assert.equal(limiter.allow("5.6.7.8", t0 + 500), true);
  // After 60s window expires, 1.2.3.4 is allowed again
  assert.equal(limiter.allow("1.2.3.4", t0 + 61_000), true);
});

test("validation enforces 120-char limit, 300-item customPool cap, and rejects bad types", () => {
  const longStr = "a".repeat(200);
  assert.equal(sanitizeString(longStr).length, 120);
  assert.equal(sanitizeString(12345 as unknown), "");

  // Reject non-array
  assert.equal(sanitizeCustomPool("not-an-array").ok, false);
  // Reject invalid nested element types
  assert.equal(sanitizeCustomPool([{ word: 123, nested: { bad: true } }]).ok, false);
  assert.equal(sanitizeCustomPool([null]).ok, false);

  // Cap at 300 items and truncate strings to 120
  const bigPool = Array.from({ length: 350 }, (_, i) => ({
    id: `c${i}`,
    word: "x".repeat(150),
    category: "Test"
  }));
  const valid = sanitizeCustomPool(bigPool);
  assert.equal(valid.ok, true);
  if (valid.ok) {
    assert.equal(valid.items.length, 300);
    assert.equal(valid.items[0].word.length, 120);
  }

  // Stroke & image validation
  assert.equal(sanitizeStroke({ points: "bad" }), null);
  assert.ok(sanitizeStroke({ points: [{ x: 0.1, y: 0.2 }], color: "#ff0000", width: 4 }));
  assert.equal(sanitizeImageDataUrl("http://evil.com/x.png"), null);
  assert.ok(sanitizeImageDataUrl("data:image/webp;base64,UklGRh4="));
});

test("RoomManager enforces maxRooms limit of 50", () => {
  const manager = new RoomManager(50);
  for (let i = 0; i < 50; i++) {
    const res = manager.tryCreateRoom(`sock-${i}`);
    assert.equal(res.ok, true);
  }
  const overflow = manager.tryCreateRoom("sock-51");
  assert.equal(overflow.ok, false);
});

test("tekenRaadEngine supports Skribbl guessing and Fake Artist turn+vote", () => {
  const manager = new RoomManager();
  const room = manager.createRoom("host");
  const p1 = manager.addOrReconnectPlayer(room, "A", "s1");
  const p2 = manager.addOrReconnectPlayer(room, "B", "s2");
  const p3 = manager.addOrReconnectPlayer(room, "C", "s3");
  assert.ok(p1.ok && p2.ok && p3.ok);
  if (!p1.ok || !p2.ok || !p3.ok) return;

  room.customPools.tekenraad = [{ id: "t1", word: "Appel", category: "Fruit" }];
  const skribbl = initTekenRaad(room, { mode: "skribbl", resetRound: true });
  assert.equal(skribbl.drawerId, p1.player.id);

  // Drawer cannot guess, guessers can
  const wrong = submitSkribblGuess(room, p2.player.id, "Peer");
  assert.equal(wrong.matched, false);
  const right1 = submitSkribblGuess(room, p2.player.id, "appel");
  assert.equal(right1.matched, true);
  const right2 = submitSkribblGuess(room, p3.player.id, "APPEL");
  assert.equal(right2.matched, true);
  assert.equal(right2.allGuessed, true);

  // Fake artist: 3 players * 2 rounds = 6 turns
  const fa = initTekenRaad(room, { mode: "fake_artist", resetRound: true });
  assert.equal(fa.totalTurns, 6);
  for (let t = 0; t < 6; t++) {
    const curr = (room.gameState as any).currentTurnPlayerId;
    const strokeRes = addDrawStroke(room, curr, {
      points: [{ x: 0.2, y: 0.2 }, { x: 0.8, y: 0.8 }],
      color: "#000000",
      width: 4
    });
    assert.equal(strokeRes.ok, true);
  }
  assert.equal((room.gameState as any).phase, "vote");
  const faSecret1 = getTekenRaadSecretForPlayer(room, p1.player.id);
  const faSecret2 = getTekenRaadSecretForPlayer(room, p2.player.id);
  const faSecret3 = getTekenRaadSecretForPlayer(room, p3.player.id);
  const fakeCount = [faSecret1, faSecret2, faSecret3].filter((s) => s?.isFakeArtist).length;
  assert.equal(fakeCount, 1);
  submitFakeArtistVote(room, p1.player.id, p2.player.id);
  submitFakeArtistVote(room, p2.player.id, p3.player.id);
  const revealed = submitFakeArtistVote(room, p3.player.id, p2.player.id);
  assert.equal(revealed?.phase, "reveal");
});

test("schattingenEngine, memeMakerEngine, and galgjeEngine run end-to-end", async () => {
  const manager = new RoomManager();
  const room = manager.createRoom("host");
  const p1 = manager.addOrReconnectPlayer(room, "A", "s1");
  const p2 = manager.addOrReconnectPlayer(room, "B", "s2");
  assert.ok(p1.ok && p2.ok);
  if (!p1.ok || !p2.ok) return;

  // Schattingen
  room.customPools.schattingen = [{ id: "s1", question: "Jaar?", answer: 2000, category: "Test" }];
  initSchattingen(room, true);
  submitSchatting(room, p1.player.id, 2000);
  const schRes = submitSchatting(room, p2.player.id, 1990);
  assert.equal(schRes?.phase, "reveal");
  assert.equal(p1.player.score, 3); // exact bonus

  // Meme Maker
  const meme = await initMemeMaker(room, { customPhotoMode: false, resetRound: true });
  assert.equal(meme.phase, "caption");
  submitMemeCaption(room, p1.player.id, "Boven", "Onder");
  const voteReady = submitMemeCaption(room, p2.player.id, "Top2", "Bot2")!;
  assert.equal(voteReady.phase, "vote");
  const p1Cap = voteReady.captions.find((c) => c.topText === "Boven")!;
  // Self vote blocked
  const selfVote = voteMemeCaption(room, p1.player.id, p1Cap.id);
  assert.equal(selfVote.ok, false);

  // Galgje custom word mode
  const gal = initGalgje(room, { customWordMode: true, maxMistakes: 6, resetRound: true });
  assert.equal(gal.phase, "set_word");
  const setRes = setCustomGalgjeWord(room, p1.player.id, "KAAS", "Eten");
  assert.equal(setRes.ok, true);
  const hit = guessGalgjeLetter(room, p2.player.id, "A");
  assert.equal(hit.ok, true);
  if (hit.ok) assert.equal(hit.hit, true);
});

test("ShuffleBag draws all unique items and avoids consecutive duplicate across refills", () => {
  const letters = "ABCDEFGHIJKLMNOPQRSTUVWXYZ".split("");
  const bag = new ShuffleBag(letters);
  let last: string | null = null;
  for (let refill = 0; refill < 200; refill++) {
    const drawn = new Set<string>();
    for (let i = 0; i < letters.length; i++) {
      const next = bag.next();
      if (i === 0 && last !== null) {
        assert.notEqual(next, last, "first draw of new bag must differ from last draw");
      }
      drawn.add(next);
      last = next;
    }
    assert.equal(drawn.size, 26);
  }
});

test("Skribbl typo tolerance and host approveSkribblGuess work properly", () => {
  assert.equal(isCloseGuess("apel", "Appel"), true);
  assert.equal(isCloseGuess("Kat", "Kas"), false);
  assert.equal(isCloseGuess("brandwerwagn", "Brandweerwagen"), true);
  assert.equal(isCloseGuess("ijs-berg ", "Ijsberg"), true);

  const manager = new RoomManager();
  const room = manager.createRoom("host");
  const p1 = manager.addOrReconnectPlayer(room, "Drawer", "s1");
  const p2 = manager.addOrReconnectPlayer(room, "Guesser", "s2");
  assert.ok(p1.ok && p2.ok);
  if (!p1.ok || !p2.ok) return;

  room.customPools.tekenraad = [{ id: "t1", word: "Fiets", category: "Vervoer" }];
  initTekenRaad(room, { mode: "skribbl", resetRound: true });
  const miss = submitSkribblGuess(room, p2.player.id, "tweewieler");
  assert.equal(miss.matched, false);
  const approved = approveSkribblGuess(room, p2.player.id);
  assert.equal(approved.ok, true);
  assert.equal(approved.allGuessed, true);
  assert.ok(p2.player.score >= 3);
});

test("extendDeadline adds 15s and Bluf-Quiz sets input deadlineAt", () => {
  const now = 1_000_000;
  const st: { deadlineAt: number | null } = { deadlineAt: now + 10_000 };
  assert.equal(extendDeadline(st, 15_000, now), true);
  assert.equal(st.deadlineAt, now + 25_000);
  const empty: { deadlineAt: number | null } = { deadlineAt: null };
  assert.equal(extendDeadline(empty, 15_000, now), false);

  const manager = new RoomManager();
  const room = manager.createRoom("host");
  manager.addOrReconnectPlayer(room, "A", "s1");
  const b1 = initBlufQuiz(room, true, 5, 60);
  assert.ok(typeof b1.deadlineAt === "number");
  const before = b1.deadlineAt!;
  assert.equal(extendDeadline(b1, 15_000), true);
  assert.equal(b1.deadlineAt, before + 15_000);
});
