export function makeDeadline(seconds: number | null | undefined, now = Date.now()): number | null {
  if (!seconds || !Number.isFinite(seconds) || seconds <= 0) return null;
  return now + Math.round(seconds * 1000);
}

export function extendDeadline(
  state: { deadlineAt?: number | null } | null | undefined,
  ms = 15_000,
  now = Date.now()
): boolean {
  if (!state || typeof state.deadlineAt !== "number" || !Number.isFinite(state.deadlineAt)) {
    return false;
  }
  state.deadlineAt = Math.max(state.deadlineAt, now) + ms;
  return true;
}
