import { WS_RECONNECT_MAX_ATTEMPTS } from '../shared/constants';

export class ReconnectManager {
  private attempt = 0;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private stopped = false;

  constructor(
    private readonly maxAttempts = WS_RECONNECT_MAX_ATTEMPTS,
    private readonly baseDelayMs = 1000,
    private readonly maxDelayMs = 15_000
  ) {}

  getAttempts(): number {
    return this.attempt;
  }

  canRetry(): boolean {
    return !this.stopped && this.attempt < this.maxAttempts;
  }

  schedule(fn: () => void): { scheduled: boolean; attempt: number; delayMs: number } {
    this.clearTimer();
    if (!this.canRetry()) {
      return { scheduled: false, attempt: this.attempt, delayMs: 0 };
    }

    this.attempt += 1;
    const exp = Math.min(this.maxDelayMs, this.baseDelayMs * Math.pow(1.7, this.attempt - 1));
    const jitter = Math.round(Math.random() * 400);
    const delayMs = Math.round(exp + jitter);

    this.timer = setTimeout(() => {
      this.timer = null;
      if (!this.stopped) {
        fn();
      }
    }, delayMs);

    return { scheduled: true, attempt: this.attempt, delayMs };
  }

  reset(): void {
    this.clearTimer();
    this.attempt = 0;
  }

  stop(): void {
    this.stopped = true;
    this.clearTimer();
  }

  resume(): void {
    this.stopped = false;
    this.reset();
  }

  private clearTimer(): void {
    if (this.timer !== null) {
      clearTimeout(this.timer);
      this.timer = null;
    }
  }
}
