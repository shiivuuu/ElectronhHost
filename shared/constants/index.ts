import type { HostSettings, QualityProfile, QualityProfileId } from '../types';

export const APP_NAME = 'Electron host';
export const DEFAULT_PORT = 8080;
export const FALLBACK_PORT = 47821;
export const DEFAULT_MAX_VIEWERS = 3;
export const MAX_PIN_ATTEMPTS = 5;
export const PIN_LOCKOUT_MS = 60_000; // 1 minute lockout after 5 failed PINs
export const DEFAULT_SESSION_TIMEOUT_MINUTES = 240; // 4 hours
export const ICE_GATHER_TIMEOUT_MS = 5_000;
export const WS_HEARTBEAT_INTERVAL_MS = 10_000;
export const WS_RECONNECT_MAX_ATTEMPTS = 8;

export const QUALITY_PROFILES: Record<QualityProfileId, QualityProfile> = {
  'text-clarity': {
    id: 'text-clarity',
    label: 'Reading & Slides',
    description: 'Best for text, documents, and presentations',
    targetWidth: 1920,
    targetHeight: 1080,
    maxFramerate: 10,
    maxBitrateBps: 1_500_000,
    minBitrateBps: 800_000,
    scaleResolutionDownBy: 1,
  },
  balanced: {
    id: 'balanced',
    label: 'Everyday Smooth',
    description: 'Good balance of sharp text and smooth motion',
    targetWidth: 1920,
    targetHeight: 1080,
    maxFramerate: 18,
    maxBitrateBps: 2_500_000,
    minBitrateBps: 1_200_000,
    scaleResolutionDownBy: 1,
  },
  'low-bandwidth': {
    id: 'low-bandwidth',
    label: 'Data Saver',
    description: 'Best for weak Wi-Fi or far-away devices',
    targetWidth: 1280,
    targetHeight: 720,
    maxFramerate: 10,
    maxBitrateBps: 750_000,
    minBitrateBps: 350_000,
    scaleResolutionDownBy: 1.5,
  },
};

export const DEFAULT_HOST_SETTINGS: HostSettings = {
  port: DEFAULT_PORT,
  maxViewers: DEFAULT_MAX_VIEWERS,
  defaultQualityProfile: 'text-clarity',
  autoAdaptiveQuality: true,
  requirePin: true,
  sessionTimeoutMinutes: DEFAULT_SESSION_TIMEOUT_MINUTES,
  relayUrl: '',
};

/**
 * Explicitly empty ICE servers for MVP offline same-network operation.
 * WebRTC will gather local host ICE candidates without contacting external STUN/TURN.
 */
export const OFFLINE_RTC_CONFIG: RTCConfiguration = {
  iceServers: [],
  iceCandidatePoolSize: 0,
};

/**
 * Public STUN configuration used ONLY in Direct Stream (Internet / Anywhere) mode
 * so peers behind different NATs can establish a direct UDP (or TCP fallback)
 * DTLS-SRTP connection without storing any media or data on servers.
 */
export const INTERNET_RTC_CONFIG: RTCConfiguration = {
  iceServers: [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun.cloudflare.com:3478' },
  ],
  iceCandidatePoolSize: 2,
};
