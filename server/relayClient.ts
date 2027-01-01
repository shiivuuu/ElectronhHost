import WebSocket from 'ws';
import type { QualityProfileId, SignalingMessage, ViewerInfo } from '../shared/types';
import type { SessionService } from './sessionService';

interface RelayClientEvents {
  onViewerJoined: (viewer: ViewerInfo) => void;
  onViewerLeft: (viewerId: string) => void;
  onViewerMessage: (msg: SignalingMessage) => void;
}

/**
 * Connects the Electron host to a stateless Direct Stream signaling relay
 * so viewers anywhere on the internet can authenticate and negotiate a direct
 * P2P WebRTC (UDP/TCP) stream.
 */
export class RelayClient {
  private ws: WebSocket | null = null;
  private keepaliveTimer: NodeJS.Timeout | null = null;
  private relayToSessionViewer = new Map<string, string>();
  private sessionToRelayViewer = new Map<string, string>();

  constructor(
    private readonly sessionService: SessionService,
    private readonly events: RelayClientEvents,
    private readonly getDefaultQualityProfile: () => QualityProfileId,
    private readonly getIceServers?: () => RTCIceServer[]
  ) {}

  async connect(relayHttpOrWsUrl: string, sessionId: string): Promise<void> {
    this.close();
    const wsUrl = this.toHostWsUrl(relayHttpOrWsUrl);

    await new Promise<void>((resolve, reject) => {
      const ws = new WebSocket(wsUrl);
      this.ws = ws;
      const timer = setTimeout(() => {
        ws.terminate();
        reject(new Error('Timed out connecting to Direct Stream relay server.'));
      }, 8000);

      ws.once('open', () => {
        clearTimeout(timer);
        ws.send(JSON.stringify({ type: 'host-register', sessionId }));
        this.keepaliveTimer = setInterval(() => {
          if (ws.readyState === WebSocket.OPEN) {
            ws.send(JSON.stringify({ type: 'ping', ts: Date.now() }));
          }
        }, 25_000);
        resolve();
      });

      ws.once('error', (err) => {
        clearTimeout(timer);
        reject(err);
      });

      ws.on('message', (raw) => {
        this.handleRelayEnvelope(raw.toString('utf8'));
      });
    });
  }

  private handleRelayEnvelope(raw: string): void {
    let envelope: {
      type: string;
      viewerId?: string;
      payload?: SignalingMessage;
    };
    try {
      envelope = JSON.parse(raw) as { type: string; viewerId?: string; payload?: SignalingMessage };
    } catch {
      return;
    }

    if (envelope.type === 'viewer-disconnected' && envelope.viewerId) {
      const realId = this.relayToSessionViewer.get(envelope.viewerId);
      if (realId) {
        this.relayToSessionViewer.delete(envelope.viewerId);
        this.sessionToRelayViewer.delete(realId);
        this.sessionService.removeViewer(realId);
        this.events.onViewerLeft(realId);
      }
      return;
    }

    if (envelope.type === 'relay-to-host' && envelope.viewerId && envelope.payload) {
      const relayViewerId = envelope.viewerId;
      const msg = envelope.payload;

      if (msg.type === 'auth') {
        const result = this.sessionService.authenticateViewer({
          sessionId: msg.sessionId ?? '',
          pin: msg.pin ?? '',
          qrToken: msg.qrToken,
          remoteAddress: 'Direct Stream (Internet)',
          userAgent: msg.userAgent ?? 'Remote Browser',
          existingViewerId: msg.viewerId,
          defaultProfile: this.getDefaultQualityProfile(),
        });

        if (!result.ok || !result.viewerId) {
          this.sendRaw(relayViewerId, {
            type: 'auth-error',
            code: result.code ?? 'INVALID_PIN',
            message: result.message ?? 'Authentication failed.',
            retryAfterSec: result.retryAfterSec,
          });
          return;
        }

        this.relayToSessionViewer.set(relayViewerId, result.viewerId);
        this.sessionToRelayViewer.set(result.viewerId, relayViewerId);

        const viewer = this.sessionService.getViewer(result.viewerId);
        const session = this.sessionService.getSession();
        if (!viewer || !session) return;

        const iceServers = this.getIceServers?.();
        this.sendRaw(relayViewerId, {
          type: 'auth-ok',
          viewerId: viewer.viewerId,
          sessionId: session.sessionId,
          qualityProfile: viewer.qualityProfile,
          ...(iceServers && iceServers.length > 0 ? { iceServers } : {}),
        });
        this.events.onViewerJoined(viewer);
        return;
      }

      const realId = this.relayToSessionViewer.get(relayViewerId);
      if (!realId) return;

      if (
        msg.type === 'offer' ||
        msg.type === 'answer' ||
        msg.type === 'ice-candidate' ||
        msg.type === 'audio-state'
      ) {
        this.events.onViewerMessage({ ...msg, viewerId: realId });
      }
    }
  }

  sendToViewer(viewerId: string, msg: SignalingMessage): void {
    const relayViewerId = this.sessionToRelayViewer.get(viewerId);
    if (relayViewerId) {
      this.sendRaw(relayViewerId, msg);
    }
  }

  kickViewer(viewerId: string, reason = 'Removed by host'): void {
    const relayViewerId = this.sessionToRelayViewer.get(viewerId);
    if (relayViewerId) {
      this.sendRaw(relayViewerId, { type: 'viewer-kicked', reason });
      this.relayToSessionViewer.delete(relayViewerId);
    }
    this.sessionToRelayViewer.delete(viewerId);
    this.sessionService.removeViewer(viewerId);
  }

  close(): void {
    if (this.keepaliveTimer) {
      clearInterval(this.keepaliveTimer);
      this.keepaliveTimer = null;
    }
    if (this.ws) {
      this.ws.close();
      this.ws = null;
    }
    this.relayToSessionViewer.clear();
    this.sessionToRelayViewer.clear();
  }

  private sendRaw(relayViewerId: string, payload: SignalingMessage): void {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(
        JSON.stringify({
          type: 'relay-to-viewer',
          viewerId: relayViewerId,
          payload,
        })
      );
    }
  }

  private toHostWsUrl(input: string): string {
    const trimmed = input.trim().replace(/\/+$/, '');
    const wsBase = trimmed.startsWith('https://')
      ? trimmed.replace('https://', 'wss://')
      : trimmed.startsWith('http://')
        ? trimmed.replace('http://', 'ws://')
        : trimmed.startsWith('ws://') || trimmed.startsWith('wss://')
          ? trimmed
          : `wss://${trimmed}`;
    return `${wsBase}/relay-host`;
  }
}
