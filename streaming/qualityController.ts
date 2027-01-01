import { QUALITY_PROFILES } from '../shared/constants';
import type { QualityProfileId, ViewerStreamStats } from '../shared/types';

const PROFILE_ORDER: QualityProfileId[] = [
  'low-bandwidth',
  'text-clarity',
  'balanced',
  'ultra-smooth',
];

export interface QualityDecision {
  changed: boolean;
  nextProfile: QualityProfileId;
  reason?: string;
}

/**
 * Adaptive quality controller with hysteresis and cooldowns to avoid
 * oscillation during minor Wi-Fi fluctuations. Prioritizes readable text
 * via `maintain-resolution` degradationPreference.
 */
export class AdaptiveQualityController {
  private currentProfile: QualityProfileId;
  private autoEnabled: boolean;
  private badSampleCount = 0;
  private goodSampleCount = 0;
  private lastSwitchAt = 0;
  private readonly cooldownMs: number;

  constructor(
    initialProfile: QualityProfileId = 'balanced',
    autoEnabled = true,
    cooldownMs = 12_000
  ) {
    this.currentProfile = initialProfile;
    this.autoEnabled = autoEnabled;
    this.cooldownMs = cooldownMs;
  }

  getProfile(): QualityProfileId {
    return this.currentProfile;
  }

  setAutoEnabled(enabled: boolean): void {
    this.autoEnabled = enabled;
    this.badSampleCount = 0;
    this.goodSampleCount = 0;
  }

  setManualProfile(profile: QualityProfileId): void {
    this.currentProfile = profile;
    this.badSampleCount = 0;
    this.goodSampleCount = 0;
    this.lastSwitchAt = Date.now();
  }

  async applyToSender(sender: RTCRtpSender, profileId: QualityProfileId = this.currentProfile): Promise<void> {
    const profile = QUALITY_PROFILES[profileId];
    const params = sender.getParameters();
    if (!params.encodings || params.encodings.length === 0) {
      params.encodings = [{}];
    }

    params.encodings[0].maxBitrate = profile.maxBitrateBps;
    params.encodings[0].maxFramerate = profile.maxFramerate;
    params.encodings[0].scaleResolutionDownBy = profile.scaleResolutionDownBy;
    params.encodings[0].priority = 'high';
    params.encodings[0].networkPriority = 'high';

    if (profileId === 'text-clarity') {
      params.degradationPreference = 'maintain-resolution';
    } else if (profileId === 'ultra-smooth') {
      params.degradationPreference = 'maintain-framerate';
    } else {
      params.degradationPreference = 'balanced';
    }

    await sender.setParameters(params);
  }

  evaluate(
    stats: ViewerStreamStats,
    availableOutgoingBitrateBps: number | null,
    now = Date.now()
  ): QualityDecision {
    if (!this.autoEnabled) {
      return { changed: false, nextProfile: this.currentProfile };
    }

    const profile = QUALITY_PROFILES[this.currentProfile];
    const isCongested =
      stats.packetLossPct >= 3.0 ||
      stats.rttMs >= 160 ||
      stats.framesDropped >= 6 ||
      stats.qualityLimitationReason === 'bandwidth' ||
      stats.qualityLimitationReason === 'cpu' ||
      (availableOutgoingBitrateBps !== null &&
        availableOutgoingBitrateBps > 0 &&
        availableOutgoingBitrateBps < profile.minBitrateBps);

    const isHealthy =
      stats.packetLossPct < 0.8 &&
      stats.rttMs < 80 &&
      stats.framesDropped <= 1 &&
      stats.qualityLimitationReason === 'none' &&
      (availableOutgoingBitrateBps === null ||
        availableOutgoingBitrateBps >= profile.maxBitrateBps * 1.25);

    if (isCongested) {
      this.badSampleCount += 1;
      this.goodSampleCount = 0;
    } else if (isHealthy) {
      this.goodSampleCount += 1;
      this.badSampleCount = 0;
    } else {
      // Neutral sample: decay counters gently
      this.badSampleCount = Math.max(0, this.badSampleCount - 1);
      this.goodSampleCount = Math.max(0, this.goodSampleCount - 1);
    }

    const inCooldown = now - this.lastSwitchAt < this.cooldownMs;
    if (inCooldown) {
      return { changed: false, nextProfile: this.currentProfile };
    }

    const idx = PROFILE_ORDER.indexOf(this.currentProfile);

    // Step down after 3 consecutive congested samples (~6s)
    if (this.badSampleCount >= 3 && idx > 0) {
      const nextProfile = PROFILE_ORDER[idx - 1];
      this.currentProfile = nextProfile;
      this.badSampleCount = 0;
      this.goodSampleCount = 0;
      this.lastSwitchAt = now;
      return {
        changed: true,
        nextProfile,
        reason: `Network congestion detected (loss ${stats.packetLossPct}%, RTT ${stats.rttMs}ms)`,
      };
    }

    // Step up after 6 consecutive healthy samples (~12s)
    if (this.goodSampleCount >= 6 && idx < PROFILE_ORDER.length - 1) {
      const nextProfile = PROFILE_ORDER[idx + 1];
      this.currentProfile = nextProfile;
      this.badSampleCount = 0;
      this.goodSampleCount = 0;
      this.lastSwitchAt = now;
      return {
        changed: true,
        nextProfile,
        reason: 'Network conditions improved',
      };
    }

    return { changed: false, nextProfile: this.currentProfile };
  }
}
