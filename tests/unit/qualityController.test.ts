import { describe, expect, it } from 'vitest';
import { AdaptiveQualityController } from '../../streaming/qualityController';
import type { ViewerStreamStats } from '../../shared/types';

function makeStats(overrides: Partial<ViewerStreamStats> = {}): ViewerStreamStats {
  return {
    bitrateKbps: 1500,
    fps: 10,
    width: 1920,
    height: 1080,
    packetLossPct: 0.1,
    rttMs: 15,
    framesDropped: 0,
    qualityLimitationReason: 'none',
    timestamp: Date.now(),
    ...overrides,
  };
}

describe('AdaptiveQualityController', () => {
  it('does not oscillate on a single bad sample', () => {
    const qc = new AdaptiveQualityController('balanced', true, 15_000);
    const d1 = qc.evaluate(makeStats({ packetLossPct: 5.0 }), null, 10_000);
    expect(d1.changed).toBe(false);
    expect(qc.getProfile()).toBe('balanced');
  });

  it('steps down after 3 consecutive congested samples and recovers after cooldown + 6 healthy samples', () => {
    const qc = new AdaptiveQualityController('balanced', true, 15_000);

    // 3 congested samples
    qc.evaluate(makeStats({ packetLossPct: 4.5 }), null, 20_000);
    qc.evaluate(makeStats({ packetLossPct: 4.5 }), null, 22_000);
    const down = qc.evaluate(makeStats({ packetLossPct: 4.5 }), null, 24_000);

    expect(down.changed).toBe(true);
    expect(down.nextProfile).toBe('text-clarity');

    // Within cooldown (at 30_000), should not switch even if healthy
    for (let i = 0; i < 6; i++) {
      const res = qc.evaluate(makeStats(), 5_000_000, 30_000 + i * 500);
      expect(res.changed).toBe(false);
    }

    // After cooldown (at 45_000+), 6 healthy samples should step back up
    let upgraded = false;
    for (let i = 0; i < 6; i++) {
      const res = qc.evaluate(makeStats(), 5_000_000, 45_000 + i * 2000);
      if (res.changed) {
        upgraded = true;
        expect(res.nextProfile).toBe('balanced');
      }
    }
    expect(upgraded).toBe(true);

    // After another cooldown, 6 healthy samples with high outgoing bitrate step up to ultra-smooth (60 FPS)
    let upgradedUltra = false;
    for (let i = 0; i < 6; i++) {
      const res = qc.evaluate(makeStats(), 12_000_000, 70_000 + i * 2000);
      if (res.changed) {
        upgradedUltra = true;
        expect(res.nextProfile).toBe('ultra-smooth');
      }
    }
    expect(upgradedUltra).toBe(true);
  });
});
