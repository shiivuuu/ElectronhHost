import path from 'node:path';
import WebSocket from 'ws';
import { afterEach, describe, expect, it } from 'vitest';
import { LocalServer } from '../../server/localServer';
import { SessionService } from '../../server/sessionService';
import type { SignalingMessage, ViewerInfo } from '../../shared/types';

function waitForMessage(ws: WebSocket): Promise<SignalingMessage> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('WS message timeout')), 4000);
    ws.once('message', (data) => {
      clearTimeout(timer);
      resolve(JSON.parse(data.toString('utf8')) as SignalingMessage);
    });
  });
}

describe('LocalServer + SignalingServer integration', () => {
  let server: LocalServer | null = null;

  afterEach(async () => {
    if (server) {
      await server.stop();
      server = null;
    }
  });

  it('serves health endpoint, authenticates viewer over WebSocket, and relays signaling', async () => {
    const sessionService = new SessionService();
    const joined: ViewerInfo[] = [];
    const left: string[] = [];
    const forwarded: SignalingMessage[] = [];

    server = new LocalServer(sessionService);
    const bound = await server.start({
      hostAddress: '127.0.0.1',
      port: 0,
      viewerDistPath: path.resolve(process.cwd(), 'dist/viewer'),
      getDefaultQualityProfile: () => 'text-clarity',
      onViewerJoined: (v) => joined.push(v),
      onViewerLeft: (id) => left.push(id),
      onViewerMessage: (m) => forwarded.push(m),
    });

    const session = await sessionService.createSession({
      hostAddress: bound.address,
      port: bound.port,
      mode: 'wifi',
    });

    const healthRes = await fetch(`http://127.0.0.1:${bound.port}/api/health`);
    expect(healthRes.status).toBe(200);
    const health = (await healthRes.json()) as { ok: boolean; sessionActive: boolean };
    expect(health.ok).toBe(true);
    expect(health.sessionActive).toBe(true);

    // Connect with disallowed origin -> rejected
    await expect(
      new Promise<void>((resolve, reject) => {
        const badWs = new WebSocket(`ws://127.0.0.1:${bound.port}/ws`, {
          origin: 'http://evil.example.com',
        });
        badWs.on('open', () => reject(new Error('Should have rejected')));
        badWs.on('error', () => resolve());
      })
    ).resolves.toBeUndefined();

    // Connect with valid origin
    const ws = new WebSocket(`ws://127.0.0.1:${bound.port}/ws`, {
      origin: `http://127.0.0.1:${bound.port}`,
    });
    await new Promise<void>((resolve) => ws.once('open', () => resolve()));

    // Wrong PIN -> auth-error
    ws.send(
      JSON.stringify({
        type: 'auth',
        sessionId: session.sessionId,
        pin: '000000',
      })
    );
    const errMsg = await waitForMessage(ws);
    expect(errMsg.type).toBe('auth-error');

    // Correct PIN -> auth-ok
    ws.send(
      JSON.stringify({
        type: 'auth',
        sessionId: session.sessionId,
        pin: session.pin,
      })
    );
    const okMsg = await waitForMessage(ws);
    expect(okMsg.type).toBe('auth-ok');
    expect(joined).toHaveLength(1);

    // Relay answer from viewer -> host
    ws.send(
      JSON.stringify({
        type: 'answer',
        viewerId: 'spoofed-id',
        sdp: { type: 'answer', sdp: 'v=0...' },
      })
    );
    await new Promise((r) => setTimeout(r, 50));
    expect(forwarded).toHaveLength(1);
    // Server must overwrite spoofed viewerId with authenticated viewerId
    expect((forwarded[0] as { viewerId: string }).viewerId).toBe(joined[0].viewerId);

    // Relay viewer -> host renegotiation offer and audio-state
    ws.send(
      JSON.stringify({
        type: 'offer',
        viewerId: 'spoofed-id',
        sdp: { type: 'offer', sdp: 'v=0...' },
      })
    );
    ws.send(
      JSON.stringify({
        type: 'audio-state',
        viewerId: 'spoofed-id',
        systemAudio: 'muted',
        hostMic: 'active',
        viewerMicAllowed: true,
        viewerToViewer: false,
        viewerMicActive: true,
      })
    );
    await new Promise((r) => setTimeout(r, 50));
    expect(forwarded).toHaveLength(3);
    expect(forwarded[1].type).toBe('offer');
    expect(forwarded[2].type).toBe('audio-state');
    expect((forwarded[2] as { viewerId: string }).viewerId).toBe(joined[0].viewerId);

    // Relay mDNS .local ICE candidate -> emits both original and IPv4 fallback candidate
    ws.send(
      JSON.stringify({
        type: 'ice-candidate',
        viewerId: joined[0].viewerId,
        candidate: {
          candidate:
            'candidate:12345 1 udp 2122260223 11112222-3333-4444-5555-666677778888.local 54321 typ host generation 0',
          sdpMid: '0',
          sdpMLineIndex: 0,
        },
      })
    );
    await new Promise((r) => setTimeout(r, 50));
    expect(forwarded).toHaveLength(5);
    expect(forwarded[3].type).toBe('ice-candidate');
    expect(forwarded[4].type).toBe('ice-candidate');
    expect((forwarded[4] as { candidate: RTCIceCandidateInit }).candidate.candidate).toContain(
      '127.0.0.1 54321 typ host'
    );

    ws.close();
    await new Promise((r) => setTimeout(r, 50));
    expect(left).toEqual([joined[0].viewerId]);
  });
});
