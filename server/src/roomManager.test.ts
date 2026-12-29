import assert from "node:assert/strict";
import test from "node:test";
import { initBlufQuiz, submitBlufLie, startBlufVoting, submitBlufVote } from "./engines/blufQuizEngine.js";
import { getInfiltrantSecretForPlayer, initInfiltrant, startInfiltrantVoting, submitInfiltrantVote } from "./engines/infiltrantEngine.js";
import { initMostLikely, submitMostLikelyVote } from "./engines/mostLikelyEngine.js";
import { completePimPamPetSpin, handlePimPamPetBuzz, initPimPamPet, startPimPamPetSpin } from "./engines/pimPamPetOnline.js";
import { initPubQuiz, submitPubQuizMcAnswer } from "./engines/pubquizEngine.js";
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

  // 4. Pubquiz (MC)
  const pqState = initPubQuiz(room, { mode: "mc", resetRound: true });
  const opt = pqState.question.options?.[0] ?? "A";
  const pqAfter = submitPubQuizMcAnswer(room, hostId, opt);
  assert.ok(pqAfter?.answeredPlayerIds.includes(hostId));

  // 5. Pim Pam Pet Online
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
