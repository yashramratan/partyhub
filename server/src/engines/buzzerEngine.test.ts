import assert from "node:assert/strict";
import test from "node:test";
import { BuzzerEngine } from "./buzzerEngine.js";
import { RoomManager } from "../roomManager.js";
import { initBlufQuiz, revealBlufQuiz, startBlufVoting, submitBlufLie, submitBlufVote } from "./blufQuizEngine.js";
import { handlePimPamPetBuzz, initPimPamPet, judgePimPamPet, startPimPamPetSpin, completePimPamPetSpin } from "./pimPamPetOnline.js";

test("BuzzerEngine allows only first buzz per round and respects lockouts", () => {
  const buzzer = new BuzzerEngine();
  buzzer.openRound(1);

  const first = buzzer.tryBuzz("p1", 1);
  const second = buzzer.tryBuzz("p2", 1);
  assert.equal(first.accepted, true);
  assert.equal(second.accepted, false);
  assert.equal(buzzer.getLockedPlayerId(), "p1");

  // Reopen with p1 locked out
  buzzer.reopen();
  const lockedOutRetry = buzzer.tryBuzz("p1", 1, new Set(["p1"]));
  const p2Buzz = buzzer.tryBuzz("p2", 1, new Set(["p1"]));
  assert.equal(lockedOutRetry.accepted, false);
  assert.equal(p2Buzz.accepted, true);
  assert.equal(buzzer.getLockedPlayerId(), "p2");
});

test("RoomManager keeps players connected when switching games", () => {
  const manager = new RoomManager();
  const room = manager.createRoom("host_sock");
  const p1 = manager.addOrReconnectPlayer(room, "Sanne", "sock1");
  const p2 = manager.addOrReconnectPlayer(room, "Bram", "sock2");
  assert.equal(p1.ok, true);
  assert.equal(p2.ok, true);

  initPimPamPet(room, { targetScore: 2 });
  startPimPamPetSpin(room);
  completePimPamPetSpin(room);

  if (p1.ok) {
    const buzz = handlePimPamPetBuzz(room, p1.player.id, 1);
    assert.equal(buzz.accepted, true);
    judgePimPamPet(room, true);
    assert.equal(room.players.get(p1.player.id)?.score, 1);
  }

  // Switch to Bluf-Quiz -> same players remain in room
  manager.switchGame(room, "blufquiz");
  initBlufQuiz(room, true);
  assert.equal(room.players.size, 2);

  if (p1.ok && p2.ok) {
    const lie1 = submitBlufLie(room, p1.player.id, "een blauwe banaan");
    const lie2 = submitBlufLie(room, p2.player.id, "oude kaas");
    assert.equal(lie1.ok, true);
    assert.equal(lie2.ok, true);
    const voteState = startBlufVoting(room);
    assert.ok(voteState && voteState.options.length >= 2);
    submitBlufVote(room, p1.player.id, "real");
    const revealed = revealBlufQuiz(room);
    assert.ok(revealed?.realAnswer);
  }
});
