import path from 'node:path';
import WebSocket from 'ws';
import { afterEach, describe, expect, it } from 'vitest';
import { StatelessRelayServer } from '../../relay/relayServer';
import { RelayClient } from '../../server/relayClient';
import { SessionService } from '../../server/sessionService';
import type { SignalingMessage, ViewerInfo } from '../../shared/types';

function waitForWsMessage(ws: WebSocket): Promise<SignalingMessage> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('Relay WS timeout')), 4000);
    ws.once('message', (data) => {
      clearTimeout(timer);
      resolve(JSON.parse(data.toString('utf8')) as SignalingMessage);
    });
  });
}

describe('StatelessRelayServer + RelayClient integration', () => {
  let relay: StatelessRelayServer | null = null;
  let client: RelayClient | null = null;

  afterEach(async () => {
    client?.close();
    client = null;
    if (relay) {
      await relay.stop();
      relay = null;
    }
  });

  it('forwards auth & signaling in volatile RAM with zero stored data', async () => {
    relay = new StatelessRelayServer();
    const bound = await relay.start({
      host: '127.0.0.1',
      port: 0,
      viewerDistPath: path.resolve(process.cwd(), 'dist/viewer'),
    });

    const healthRes = await fetch(`http://127.0.0.1:${bound.port}/api/health`);
    const health = (await healthRes.json()) as { ok: boolean; storedData: boolean };
    expect(health.ok).toBe(true);
    expect(health.storedData).toBe(false);

    const sessionService = new SessionService();
    const session = await sessionService.createSession({
      hostAddress: '127.0.0.1',
      port: bound.port,
      mode: 'direct-stream',
      publicBaseUrl: `http://127.0.0.1:${bound.port}`,
    });

    const joined: ViewerInfo[] = [];
    const forwarded: SignalingMessage[] = [];

    client = new RelayClient(
      sessionService,
      {
        onViewerJoined: (v) => joined.push(v),
        onViewerLeft: () => {},
        onViewerMessage: (m) => forwarded.push(m),
      },
      () => 'text-clarity'
    );

    await client.connect(`http://127.0.0.1:${bound.port}`, session.sessionId);

    const viewerWs = new WebSocket(
      `ws://127.0.0.1:${bound.port}/ws?session=${encodeURIComponent(session.sessionId)}`
    );
    await new Promise<void>((resolve) => viewerWs.once('open', () => resolve()));

    // Authenticate via qrToken directly without PIN
    viewerWs.send(
      JSON.stringify({
        type: 'auth',
        sessionId: session.sessionId,
        pin: '',
        qrToken: session.qrToken,
      })
    );

    const authOk = await waitForWsMessage(viewerWs);
    expect(authOk.type).toBe('auth-ok');
    expect(joined).toHaveLength(1);

    // Relay offer host -> viewer
    client.sendToViewer(joined[0].viewerId, {
      type: 'offer',
      viewerId: joined[0].viewerId,
      sdp: { type: 'offer', sdp: 'v=0...' },
    });
    const offerMsg = await waitForWsMessage(viewerWs);
    expect(offerMsg.type).toBe('offer');

    // Relay answer viewer -> host
    viewerWs.send(
      JSON.stringify({
        type: 'answer',
        viewerId: joined[0].viewerId,
        sdp: { type: 'answer', sdp: 'v=0...' },
      })
    );
    await new Promise((r) => setTimeout(r, 50));
    expect(forwarded).toHaveLength(1);
    expect(forwarded[0].type).toBe('answer');

    viewerWs.close();
  });
});
