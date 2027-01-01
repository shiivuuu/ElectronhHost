import crypto from 'node:crypto';
import os from 'node:os';
import QRCode from 'qrcode';
import {
  DEFAULT_MAX_VIEWERS,
  DEFAULT_SESSION_TIMEOUT_MINUTES,
  MAX_PIN_ATTEMPTS,
  PIN_LOCKOUT_MS,
} from '../shared/constants';
import type {
  ConnectionMode,
  ConnectionState,
  QualityProfileId,
  SessionInfo,
  ViewerInfo,
  ViewerStreamStats,
} from '../shared/types';

export interface AuthAttemptResult {
  ok: boolean;
  viewerId?: string;
  code?: 'INVALID_SESSION' | 'INVALID_PIN' | 'RATE_LIMITED' | 'SESSION_FULL' | 'SESSION_ENDED';
  message?: string;
  retryAfterSec?: number;
}

interface PinFailureRecord {
  attempts: number;
  lockedUntil: number;
}

export class SessionService {
  private currentSession: SessionInfo | null = null;
  private viewers = new Map<string, ViewerInfo>();
  private pinFailures = new Map<string, PinFailureRecord>();
  private requirePin = true;

  async createSession(options: {
    hostAddress: string;
    port: number;
    mode: ConnectionMode;
    maxViewers?: number;
    timeoutMinutes?: number;
    requirePin?: boolean;
    publicBaseUrl?: string;
  }): Promise<SessionInfo> {
    this.endSession();

    const sessionId = crypto.randomBytes(6).toString('base64url');
    const pin = crypto.randomInt(100000, 1000000).toString();
    const qrToken = crypto.randomBytes(12).toString('base64url');
    const baseUrl = options.publicBaseUrl
      ? options.publicBaseUrl.replace(/\/+$/, '')
      : `http://${options.hostAddress}:${options.port}`;
    const shortUrl = options.publicBaseUrl
      ? `${baseUrl}/?session=${encodeURIComponent(sessionId)}`
      : baseUrl;
    const localAliasUrl = `http://${os.hostname()}.local:${options.port}`;
    const qrUrl = `${baseUrl}/?session=${encodeURIComponent(sessionId)}&qt=${encodeURIComponent(qrToken)}`;
    const qrDataUrl = await QRCode.toDataURL(qrUrl, {
      errorCorrectionLevel: 'M',
      margin: 2,
      width: 256,
      color: {
        dark: '#0f172a',
        light: '#ffffff',
      },
    });

    const timeoutMs =
      (options.timeoutMinutes ?? DEFAULT_SESSION_TIMEOUT_MINUTES) * 60 * 1000;
    const now = Date.now();

    this.requirePin = options.requirePin ?? true;
    this.currentSession = {
      sessionId,
      pin,
      qrToken,
      viewerUrl: shortUrl,
      localAliasUrl,
      qrDataUrl,
      hostAddress: options.hostAddress,
      port: options.port,
      mode: options.mode,
      createdAt: now,
      expiresAt: now + timeoutMs,
      maxViewers: options.maxViewers ?? DEFAULT_MAX_VIEWERS,
    };

    return this.currentSession;
  }

  getSession(): SessionInfo | null {
    if (!this.currentSession) return null;
    if (Date.now() > this.currentSession.expiresAt) {
      this.endSession();
      return null;
    }
    return this.currentSession;
  }

  isExpired(): boolean {
    if (!this.currentSession) return true;
    return Date.now() > this.currentSession.expiresAt;
  }

  authenticateViewer(params: {
    sessionId: string;
    pin: string;
    qrToken?: string;
    remoteAddress: string;
    userAgent: string;
    existingViewerId?: string;
    defaultProfile?: QualityProfileId;
  }): AuthAttemptResult {
    if (!this.currentSession) {
      return {
        ok: false,
        code: 'SESSION_ENDED',
        message: 'No active sharing session. Ask the host to start sharing.',
      };
    }

    if (Date.now() > this.currentSession.expiresAt) {
      this.endSession();
      return {
        ok: false,
        code: 'SESSION_ENDED',
        message: 'This sharing session has expired.',
      };
    }

    // Rate-limit check per remote IP
    const rateKey = params.remoteAddress || 'unknown';
    const failure = this.pinFailures.get(rateKey);
    if (failure && failure.lockedUntil > Date.now()) {
      const retryAfterSec = Math.ceil((failure.lockedUntil - Date.now()) / 1000);
      return {
        ok: false,
        code: 'RATE_LIMITED',
        message: `Too many incorrect PIN attempts. Try again in ${retryAfterSec}s.`,
        retryAfterSec,
      };
    }

    // Constant-time sessionId check when provided (empty = joined via short root URL)
    const providedSessionId = params.sessionId.trim();
    if (
      providedSessionId.length > 0 &&
      !this.safeEqual(providedSessionId, this.currentSession.sessionId)
    ) {
      return {
        ok: false,
        code: 'INVALID_SESSION',
        message: 'This share link is no longer valid. Please scan the QR code again.',
      };
    }

    // Allow direct QR auto-connect when a valid qrToken is presented; otherwise verify PIN
    const providedQrToken = (params.qrToken ?? '').trim();
    const qrAuthorized =
      providedQrToken.length > 0 &&
      this.safeEqual(providedQrToken, this.currentSession.qrToken);

    if (!qrAuthorized && this.requirePin && !this.safeEqual(params.pin.trim(), this.currentSession.pin)) {
      const nextAttempts = (failure?.attempts ?? 0) + 1;
      const lockedUntil =
        nextAttempts >= MAX_PIN_ATTEMPTS ? Date.now() + PIN_LOCKOUT_MS : 0;
      this.pinFailures.set(rateKey, {
        attempts: nextAttempts >= MAX_PIN_ATTEMPTS ? 0 : nextAttempts,
        lockedUntil,
      });

      if (lockedUntil > 0) {
        const retryAfterSec = Math.ceil(PIN_LOCKOUT_MS / 1000);
        return {
          ok: false,
          code: 'RATE_LIMITED',
          message: `Too many incorrect PIN attempts. Locked for ${retryAfterSec}s.`,
          retryAfterSec,
        };
      }

      const remaining = MAX_PIN_ATTEMPTS - nextAttempts;
      return {
        ok: false,
        code: 'INVALID_PIN',
        message: `Incorrect PIN. ${remaining} attempt${remaining === 1 ? '' : 's'} remaining.`,
      };
    }

    // Reset rate limit on success
    this.pinFailures.delete(rateKey);

    // Check if reconnecting an existing viewer
    if (params.existingViewerId && this.viewers.has(params.existingViewerId)) {
      const existing = this.viewers.get(params.existingViewerId)!;
      existing.state = 'Connecting';
      return { ok: true, viewerId: existing.viewerId };
    }

    // Check capacity
    if (this.viewers.size >= this.currentSession.maxViewers) {
      return {
        ok: false,
        code: 'SESSION_FULL',
        message: `Session is full (maximum ${this.currentSession.maxViewers} viewers).`,
      };
    }

    const viewerId = crypto.randomBytes(8).toString('hex');
    const viewer: ViewerInfo = {
      viewerId,
      userAgent: params.userAgent,
      remoteAddress: params.remoteAddress,
      joinedAt: Date.now(),
      state: 'Connecting',
      qualityProfile: params.defaultProfile ?? 'text-clarity',
      stats: null,
    };
    this.viewers.set(viewerId, viewer);

    return { ok: true, viewerId };
  }

  getViewer(viewerId: string): ViewerInfo | undefined {
    return this.viewers.get(viewerId);
  }

  getViewers(): ViewerInfo[] {
    return Array.from(this.viewers.values());
  }

  updateViewerState(viewerId: string, state: ConnectionState): void {
    const viewer = this.viewers.get(viewerId);
    if (viewer) {
      viewer.state = state;
    }
  }

  updateViewerStats(
    viewerId: string,
    stats: ViewerStreamStats,
    profile: QualityProfileId
  ): void {
    const viewer = this.viewers.get(viewerId);
    if (viewer) {
      viewer.stats = stats;
      viewer.qualityProfile = profile;
    }
  }

  removeViewer(viewerId: string): boolean {
    return this.viewers.delete(viewerId);
  }

  endSession(): void {
    this.currentSession = null;
    this.viewers.clear();
    this.pinFailures.clear();
  }

  private safeEqual(a: string, b: string): boolean {
    const bufA = Buffer.from(a, 'utf8');
    const bufB = Buffer.from(b, 'utf8');
    if (bufA.length !== bufB.length) return false;
    return crypto.timingSafeEqual(bufA, bufB);
  }
}
