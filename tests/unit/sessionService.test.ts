import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import { SessionService } from '../../server/sessionService';
import { MAX_PIN_ATTEMPTS } from '../../shared/constants';

describe('SessionService', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('creates a session with unpredictable ID, 6-digit PIN, and QR data URL', async () => {
    const svc = new SessionService();
    const s1 = await svc.createSession({
      hostAddress: '192.168.1.50',
      port: 47821,
      mode: 'wifi',
    });

    expect(s1.sessionId.length).toBeGreaterThanOrEqual(8);
    expect(s1.pin).toMatch(/^\d{6}$/);
    expect(s1.qrToken.length).toBeGreaterThanOrEqual(12);
    expect(s1.viewerUrl).toBe('http://192.168.1.50:47821');
    expect(s1.localAliasUrl).toMatch(/^http:\/\/.+\.local:47821$/);
    expect(s1.qrDataUrl.startsWith('data:image/png;base64,')).toBe(true);
  });

  it('authenticates directly with valid qrToken without requiring PIN', async () => {
    const svc = new SessionService();
    const session = await svc.createSession({
      hostAddress: '127.0.0.1',
      port: 8080,
      mode: 'wifi',
    });

    const okQr = svc.authenticateViewer({
      sessionId: session.sessionId,
      pin: '',
      qrToken: session.qrToken,
      remoteAddress: '192.168.1.40',
      userAgent: 'Android Chrome',
    });
    expect(okQr.ok).toBe(true);
    expect(okQr.viewerId).toBeTruthy();

    const badQr = svc.authenticateViewer({
      sessionId: session.sessionId,
      pin: '',
      qrToken: 'invalid-token',
      remoteAddress: '192.168.1.41',
      userAgent: 'Android Chrome',
    });
    expect(badQr.ok).toBe(false);
    expect(badQr.code).toBe('INVALID_PIN');
  });

  it('authenticates valid viewer and rejects invalid session ID or PIN', async () => {
    const svc = new SessionService();
    const session = await svc.createSession({
      hostAddress: '127.0.0.1',
      port: 47821,
      mode: 'wifi',
    });

    const badSession = svc.authenticateViewer({
      sessionId: 'wrong-id',
      pin: session.pin,
      remoteAddress: '192.168.1.10',
      userAgent: 'Chrome',
    });
    expect(badSession.ok).toBe(false);
    expect(badSession.code).toBe('INVALID_SESSION');

    const badPin = svc.authenticateViewer({
      sessionId: session.sessionId,
      pin: '000000',
      remoteAddress: '192.168.1.10',
      userAgent: 'Chrome',
    });
    expect(badPin.ok).toBe(false);
    expect(badPin.code).toBe('INVALID_PIN');

    const valid = svc.authenticateViewer({
      sessionId: session.sessionId,
      pin: session.pin,
      remoteAddress: '192.168.1.10',
      userAgent: 'Chrome',
    });
    expect(valid.ok).toBe(true);
    expect(valid.viewerId).toBeTruthy();
  });

  it('rate-limits repeated incorrect PIN attempts', async () => {
    const svc = new SessionService();
    const session = await svc.createSession({
      hostAddress: '127.0.0.1',
      port: 47821,
      mode: 'wifi',
    });

    for (let i = 0; i < MAX_PIN_ATTEMPTS - 1; i++) {
      const res = svc.authenticateViewer({
        sessionId: session.sessionId,
        pin: '999999',
        remoteAddress: '192.168.1.25',
        userAgent: 'Chrome',
      });
      expect(res.code).toBe('INVALID_PIN');
    }

    const locked = svc.authenticateViewer({
      sessionId: session.sessionId,
      pin: '999999',
      remoteAddress: '192.168.1.25',
      userAgent: 'Chrome',
    });
    expect(locked.ok).toBe(false);
    expect(locked.code).toBe('RATE_LIMITED');

    // Even correct PIN is blocked while locked out
    const blockedValid = svc.authenticateViewer({
      sessionId: session.sessionId,
      pin: session.pin,
      remoteAddress: '192.168.1.25',
      userAgent: 'Chrome',
    });
    expect(blockedValid.code).toBe('RATE_LIMITED');
  });

  it('enforces maxViewers capacity and expires sessions', async () => {
    const svc = new SessionService();
    const session = await svc.createSession({
      hostAddress: '127.0.0.1',
      port: 47821,
      mode: 'hotspot',
      maxViewers: 2,
      timeoutMinutes: 10,
    });

    const v1 = svc.authenticateViewer({
      sessionId: session.sessionId,
      pin: session.pin,
      remoteAddress: '192.168.137.2',
      userAgent: 'Android Chrome',
    });
    const v2 = svc.authenticateViewer({
      sessionId: session.sessionId,
      pin: session.pin,
      remoteAddress: '192.168.137.3',
      userAgent: 'Edge',
    });
    const v3 = svc.authenticateViewer({
      sessionId: session.sessionId,
      pin: session.pin,
      remoteAddress: '192.168.137.4',
      userAgent: 'Chrome',
    });

    expect(v1.ok).toBe(true);
    expect(v2.ok).toBe(true);
    expect(v3.ok).toBe(false);
    expect(v3.code).toBe('SESSION_FULL');

    // Advance past 10 minutes
    vi.advanceTimersByTime(10 * 60 * 1000 + 1);
    const expired = svc.authenticateViewer({
      sessionId: session.sessionId,
      pin: session.pin,
      remoteAddress: '192.168.137.5',
      userAgent: 'Chrome',
    });
    expect(expired.ok).toBe(false);
    expect(expired.code).toBe('SESSION_ENDED');
  });
});
