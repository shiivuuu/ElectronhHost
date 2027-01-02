import type http from 'node:http';
import { WebSocketServer, WebSocket } from 'ws';
import { WS_HEARTBEAT_INTERVAL_MS } from '../shared/constants';
import type { QualityProfileId, SignalingMessage, ViewerInfo } from '../shared/types';
import type { SessionService } from './sessionService';

export interface SignalingEvents {
  onViewerJoined: (viewer: ViewerInfo) => void;
  onViewerLeft: (viewerId: string) => void;
  onViewerMessage: (msg: SignalingMessage) => void;
}

interface ClientSocketMeta {
  viewerId: string | null;
  remoteAddress: string;
  userAgent: string;
  isAlive: boolean;
}

function buildIpv4FallbackCandidate(
  candidate: RTCIceCandidateInit,
  ipAddress: string | undefined
): RTCIceCandidateInit | null {
  if (!ipAddress || !candidate.candidate) return null;
  const cleanIp = ipAddress.replace(/^::ffff:/, '');
  if (!/^\d{1,3}(\.\d{1,3}){3}$/.test(cleanIp) || cleanIp === '0.0.0.0') {
    return null;
  }
  const mdnsMatch = candidate.candidate.match(/([a-z0-9-]+\.local)(\s+\d+\s+typ\s+host\b)/i);
  if (!mdnsMatch) return null;
  return {
    ...candidate,
    candidate: candidate.candidate.replace(mdnsMatch[1], cleanIp),
  };
}

export class SignalingServer {
  private wss: WebSocketServer | null = null;
  private viewerSockets = new Map<string, WebSocket>();
  private socketMeta = new Map<WebSocket, ClientSocketMeta>();
  private heartbeatTimer: NodeJS.Timeout | null = null;

  constructor(
    private readonly sessionService: SessionService,
    private readonly events: SignalingEvents,
    private readonly getAllowedOrigins: () => string[],
    private readonly getDefaultQualityProfile: () => QualityProfileId
  ) {}

  attach(httpServer: http.Server): void {
    this.wss = new WebSocketServer({
      noServer: true,
      maxPayload: 256 * 1024, // 256 KB max signaling payload
    });

    httpServer.on('upgrade', (request, socket, head) => {
      const urlPath = request.url?.split('?')[0];
      if (urlPath !== '/ws') {
        socket.write('HTTP/1.1 404 Not Found\r\n\r\n');
        socket.destroy();
        return;
      }

      const origin = request.headers.origin;
      if (origin && !this.isOriginAllowed(origin)) {
        socket.write('HTTP/1.1 403 Forbidden\r\n\r\n');
        socket.destroy();
        return;
      }

      this.wss!.handleUpgrade(request, socket, head, (ws) => {
        this.wss!.emit('connection', ws, request);
      });
    });

    this.wss.on('connection', (ws, req) => {
      const remoteAddress = req.socket.remoteAddress ?? 'unknown';
      const userAgent = String(req.headers['user-agent'] ?? 'Unknown browser');

      this.socketMeta.set(ws, {
        viewerId: null,
        remoteAddress,
        userAgent,
        isAlive: true,
      });

      ws.on('pong', () => {
        const meta = this.socketMeta.get(ws);
        if (meta) meta.isAlive = true;
      });

      ws.on('message', (raw) => {
        this.handleMessage(ws, raw.toString('utf8'));
      });

      ws.on('close', () => {
        this.handleDisconnect(ws);
      });

      ws.on('error', () => {
        this.handleDisconnect(ws);
      });
    });

    this.heartbeatTimer = setInterval(() => {
      if (!this.wss) return;
      for (const ws of this.wss.clients) {
        const meta = this.socketMeta.get(ws);
        if (!meta) continue;
        if (!meta.isAlive) {
          ws.terminate();
          continue;
        }
        meta.isAlive = false;
        ws.ping();
      }
    }, WS_HEARTBEAT_INTERVAL_MS);
  }

  private isOriginAllowed(origin: string): boolean {
    const normalized = origin.trim().toLowerCase();
    const allowed = this.getAllowedOrigins().map((o) => o.toLowerCase());
    return allowed.includes(normalized);
  }

  private handleMessage(ws: WebSocket, raw: string): void {
    let msg: SignalingMessage;
    try {
      msg = JSON.parse(raw) as SignalingMessage;
    } catch {
      this.send(ws, { type: 'error', message: 'Malformed signaling JSON.' });
      return;
    }

    if (!msg || typeof msg.type !== 'string') {
      this.send(ws, { type: 'error', message: 'Invalid signaling message.' });
      return;
    }

    if (msg.type === 'ping') {
      this.send(ws, { type: 'pong', ts: msg.ts });
      return;
    }

    const meta = this.socketMeta.get(ws);
    if (!meta) return;

    if (msg.type === 'auth') {
      const result = this.sessionService.authenticateViewer({
        sessionId: msg.sessionId ?? '',
        pin: msg.pin ?? '',
        qrToken: msg.qrToken,
        remoteAddress: meta.remoteAddress,
        userAgent: msg.userAgent ?? meta.userAgent,
        existingViewerId: msg.viewerId,
        defaultProfile: this.getDefaultQualityProfile(),
      });

      if (!result.ok || !result.viewerId) {
        this.send(ws, {
          type: 'auth-error',
          code: result.code ?? 'INVALID_PIN',
          message: result.message ?? 'Authentication failed.',
          retryAfterSec: result.retryAfterSec,
        });
        return;
      }

      // Close previous socket if this viewerId is reconnecting
      const prevSocket = this.viewerSockets.get(result.viewerId);
      if (prevSocket && prevSocket !== ws) {
        const prevMeta = this.socketMeta.get(prevSocket);
        if (prevMeta) prevMeta.viewerId = null;
        prevSocket.close(1000, 'Reconnected from new socket');
      }

      meta.viewerId = result.viewerId;
      this.viewerSockets.set(result.viewerId, ws);

      const viewer = this.sessionService.getViewer(result.viewerId);
      const session = this.sessionService.getSession();
      if (!viewer || !session) return;

      this.send(ws, {
        type: 'auth-ok',
        viewerId: viewer.viewerId,
        sessionId: session.sessionId,
        qualityProfile: viewer.qualityProfile,
      });

      this.events.onViewerJoined(viewer);
      return;
    }

    // All other messages require an authenticated viewer
    if (!meta.viewerId) {
      this.send(ws, {
        type: 'auth-error',
        code: 'INVALID_SESSION',
        message: 'Authenticate before sending signaling messages.',
      });
      return;
    }

    if (
      msg.type === 'offer' ||
      msg.type === 'answer' ||
      msg.type === 'ice-candidate' ||
      msg.type === 'audio-state'
    ) {
      // Enforce viewerId from authenticated socket metadata (prevent spoofing)
      this.events.onViewerMessage({
        ...msg,
        viewerId: meta.viewerId,
      });

      // If browser obfuscated its LAN IP with an mDNS .local candidate and router/firewall blocks mDNS,
      // also emit a direct IPv4 host candidate using the viewer's observed socket IP.
      if (msg.type === 'ice-candidate') {
        const fallback = buildIpv4FallbackCandidate(msg.candidate, meta.remoteAddress);
        if (fallback) {
          this.events.onViewerMessage({
            type: 'ice-candidate',
            viewerId: meta.viewerId,
            candidate: fallback,
          });
        }
      }
    }
  }

  private handleDisconnect(ws: WebSocket): void {
    const meta = this.socketMeta.get(ws);
    this.socketMeta.delete(ws);
    if (!meta?.viewerId) return;

    const current = this.viewerSockets.get(meta.viewerId);
    if (current === ws) {
      this.viewerSockets.delete(meta.viewerId);
      this.sessionService.removeViewer(meta.viewerId);
      this.events.onViewerLeft(meta.viewerId);
    }
  }

  sendToViewer(viewerId: string, msg: SignalingMessage): void {
    const ws = this.viewerSockets.get(viewerId);
    if (ws && ws.readyState === WebSocket.OPEN) {
      this.send(ws, msg);
    }
  }

  kickViewer(viewerId: string, reason = 'Removed by host'): void {
    const ws = this.viewerSockets.get(viewerId);
    if (ws) {
      this.send(ws, { type: 'viewer-kicked', reason });
      ws.close(4001, reason);
    }
    this.viewerSockets.delete(viewerId);
    this.sessionService.removeViewer(viewerId);
  }

  broadcastSessionEnded(reason = 'Host stopped sharing'): void {
    for (const [viewerId, ws] of this.viewerSockets.entries()) {
      this.send(ws, { type: 'session-ended', reason });
      ws.close(1000, reason);
      this.viewerSockets.delete(viewerId);
    }
  }

  close(): void {
    if (this.heartbeatTimer) {
      clearInterval(this.heartbeatTimer);
      this.heartbeatTimer = null;
    }
    this.broadcastSessionEnded('Server shutting down');
    if (this.wss) {
      this.wss.close();
      this.wss = null;
    }
    this.socketMeta.clear();
  }

  private send(ws: WebSocket, msg: SignalingMessage): void {
    if (ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(msg));
    }
  }
}
