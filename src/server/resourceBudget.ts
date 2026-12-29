// Single-process admission control. No request contents or user identifiers are stored here.
export function createResourceBudget(dailyLimit: number, concurrentLimit: number, now = () => Date.now()) {
  if (!Number.isSafeInteger(dailyLimit) || dailyLimit < 0 || !Number.isSafeInteger(concurrentLimit) || concurrentLimit < 1) throw new Error('Invalid resource budget');
  let day = -1;
  let used = 0;
  let active = 0;
  return {
    acquire(): { release: () => void } | null {
      const current = Math.floor(now() / 86_400_000);
      if (current > day) { day = current; used = 0; }
      if (used >= dailyLimit || active >= concurrentLimit) return null;
      used++;
      active++;
      let released = false;
      return { release() { if (!released) { released = true; active--; } } };
    },
    snapshot: () => ({ used, active, dailyLimit, concurrentLimit }),
  };
}
