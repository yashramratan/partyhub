export interface BuzzResult {
  accepted: boolean;
  playerId?: string;
  timestampNs?: string;
}

/**
 * Thread/event-loop safe buzzer arbiter using monotonic hrtime.bigint().
 * Guarantees at most one player wins the buzz lock per open round.
 */
export class BuzzerEngine {
  private currentRoundId = -1;
  private isOpen = false;
  private lockedPlayerId: string | null = null;
  private lockedTimestampNs: bigint | null = null;

  openRound(roundId: number): void {
    this.currentRoundId = roundId;
    this.isOpen = true;
    this.lockedPlayerId = null;
    this.lockedTimestampNs = null;
  }

  reopen(): void {
    if (this.currentRoundId < 0) return;
    this.isOpen = true;
    this.lockedPlayerId = null;
    this.lockedTimestampNs = null;
  }

  close(): void {
    this.isOpen = false;
  }

  getLockedPlayerId(): string | null {
    return this.lockedPlayerId;
  }

  isRoundOpen(): boolean {
    return this.isOpen;
  }

  tryBuzz(
    playerId: string,
    roundId: number,
    lockedOutPlayerIds: Set<string> = new Set()
  ): BuzzResult {
    if (!this.isOpen) return { accepted: false };
    if (roundId !== this.currentRoundId) return { accepted: false };
    if (lockedOutPlayerIds.has(playerId)) return { accepted: false };
    if (this.lockedPlayerId !== null) return { accepted: false };

    const now = process.hrtime.bigint();
    this.isOpen = false;
    this.lockedPlayerId = playerId;
    this.lockedTimestampNs = now;

    return {
      accepted: true,
      playerId,
      timestampNs: now.toString()
    };
  }
}
