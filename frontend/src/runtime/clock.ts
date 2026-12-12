export type CancelTimer = () => void;

export interface Clock {
  /** Monotonic milliseconds, for measuring time within this page. */
  now(): number;
  /** Milliseconds since the epoch, for times kept across visits. */
  wallNow(): number;
  schedule(callback: () => void, delayMs: number): CancelTimer;
}

export const browserClock: Clock = {
  now: () => performance.now(),
  wallNow: () => Date.now(),
  schedule(callback, delayMs) {
    const handle = setTimeout(callback, delayMs);
    return () => {
      clearTimeout(handle);
    };
  },
};
