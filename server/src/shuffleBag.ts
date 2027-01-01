import crypto from "node:crypto";

export function cryptoRandomInt(max: number): number {
  if (max <= 1) return 0;
  return crypto.randomInt(max);
}

export function cryptoShuffle<T>(items: T[]): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = cryptoRandomInt(i + 1);
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

export class ShuffleBag<T> {
  private items: T[];
  private queue: T[] = [];
  private lastKey: string | null = null;
  private readonly keyFn: (item: T) => string;

  constructor(items: T[], keyFn: (item: T) => string = (item) => String(item)) {
    this.items = [...items];
    this.keyFn = keyFn;
  }

  setItems(items: T[]): void {
    this.items = [...items];
    this.queue = [];
  }

  get remaining(): number {
    return this.queue.length;
  }

  private refill(): void {
    if (this.items.length === 0) {
      this.queue = [];
      return;
    }
    const nextQueue = cryptoShuffle(this.items);
    if (
      nextQueue.length > 1 &&
      this.lastKey !== null &&
      this.keyFn(nextQueue[0]) === this.lastKey
    ) {
      const swapIdx = 1 + cryptoRandomInt(nextQueue.length - 1);
      [nextQueue[0], nextQueue[swapIdx]] = [nextQueue[swapIdx], nextQueue[0]];
    }
    this.queue = nextQueue;
  }

  next(): T {
    if (this.items.length === 0) {
      throw new Error("ShuffleBag is leeg.");
    }
    if (this.queue.length === 0) {
      this.refill();
    }
    const item = this.queue.shift()!;
    this.lastKey = this.keyFn(item);
    return item;
  }
}
