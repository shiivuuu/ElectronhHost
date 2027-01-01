import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import { ReconnectManager } from '../../streaming/reconnectManager';

describe('ReconnectManager', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('caps reconnection attempts to avoid infinite loops', () => {
    const rm = new ReconnectManager(3, 500, 2000);
    const cb = vi.fn();

    for (let i = 0; i < 3; i++) {
      const res = rm.schedule(cb);
      expect(res.scheduled).toBe(true);
      vi.advanceTimersByTime(res.delayMs);
    }
    expect(cb).toHaveBeenCalledTimes(3);

    const fourth = rm.schedule(cb);
    expect(fourth.scheduled).toBe(false);
  });
});
