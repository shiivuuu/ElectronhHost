import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import Fastify, { type FastifyInstance } from 'fastify';
import fastifyStatic from '@fastify/static';
import { FALLBACK_PORT } from '../shared/constants';
import type { QualityProfileId, SignalingMessage, ViewerInfo } from '../shared/types';
import { SessionService } from './sessionService';
import { SignalingServer } from './signalingServer';

function isPrivateOrLoopbackIp(ip: string | undefined): boolean {
  if (!ip) return false;
  const clean = ip.replace(/^::ffff:/, '').split('%')[0].toLowerCase();
  if (clean === '127.0.0.1' || clean === '::1') return true;
  if (clean.startsWith('10.') || clean.startsWith('192.168.') || clean.startsWith('169.254.')) {
    return true;
  }
  if (clean.startsWith('172.')) {
    const second = Number(clean.split('.')[1]);
    return second >= 16 && second <= 31;
  }
  // Allow IPv6 link-local (fe80::/10) and unique-local (fc00::/7) for .local mDNS connections
  if (clean.startsWith('fe80:') || clean.startsWith('fc') || clean.startsWith('fd')) {
    return true;
  }
  return false;
}

export interface LocalServerOptions {
  hostAddress: string;
  port: number;
  viewerDistPath: string;
  getDefaultQualityProfile: () => QualityProfileId;
  onViewerJoined: (viewer: ViewerInfo) => void;
  onViewerLeft: (viewerId: string) => void;
  onViewerMessage: (msg: SignalingMessage) => void;
}

export class LocalServer {
  private app: FastifyInstance | null = null;
  private signaling: SignalingServer | null = null;
  private boundAddress = '';
  private boundPort = 0;

  constructor(public readonly sessionService: SessionService) {}

  async start(options: LocalServerOptions): Promise<{ address: string; port: number }> {
    await this.stop();

    const app = Fastify({ logger: false });

    app.addHook('onRequest', async (req, reply) => {
      if (!isPrivateOrLoopbackIp(req.socket.remoteAddress)) {
        return reply.code(403).send({ error: 'Local network access only' });
      }
    });

    app.addHook('onSend', async (_req, reply) => {
      reply.header(
        'Content-Security-Policy',
        "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self' ws: wss:; media-src 'self' mediastream:;"
      );
      reply.header('X-Content-Type-Options', 'nosniff');
      reply.header('X-Frame-Options', 'DENY');
    });

    app.get('/api/health', async () => {
      const session = this.sessionService.getSession();
      return {
        ok: true,
        sessionActive: session !== null,
        mode: session?.mode ?? null,
        viewerCount: this.sessionService.getViewers().length,
        maxViewers: session?.maxViewers ?? 0,
      };
    });

    if (fs.existsSync(options.viewerDistPath)) {
      await app.register(fastifyStatic, {
        root: options.viewerDistPath,
        prefix: '/',
      });

      app.setNotFoundHandler(async (req, reply) => {
        if (req.url.startsWith('/api/')) {
          return reply.code(404).send({ error: 'Not found' });
        }
        return reply.sendFile('index.html');
      });
    } else {
      app.get('/', async (_req, reply) => {
        return reply
          .type('text/html')
          .send('<html><body><h1>Offline Screen Mirror</h1><p>Viewer bundle not built yet.</p></body></html>');
      });
    }

    const signaling = new SignalingServer(
      this.sessionService,
      {
        onViewerJoined: options.onViewerJoined,
        onViewerLeft: options.onViewerLeft,
        onViewerMessage: options.onViewerMessage,
      },
      () => {
        const host = os.hostname().toLowerCase();
        const origins = new Set<string>([
          `http://${this.boundAddress}:${this.boundPort}`,
          `http://localhost:${this.boundPort}`,
          `http://127.0.0.1:${this.boundPort}`,
          `http://${host}.local:${this.boundPort}`,
        ]);
        for (const entries of Object.values(os.networkInterfaces())) {
          if (!entries) continue;
          for (const entry of entries) {
            if (entry.family === 'IPv4' && !entry.internal) {
              origins.add(`http://${entry.address}:${this.boundPort}`);
            }
          }
        }
        return Array.from(origins);
      },
      options.getDefaultQualityProfile
    );

    signaling.attach(app.server);

    const bindHosts =
      options.hostAddress === '127.0.0.1' ? ['127.0.0.1'] : ['::', '0.0.0.0'];
    const portsToTry =
      options.port === 0
        ? [0]
        : Array.from(new Set([options.port, FALLBACK_PORT, 0]));

    let listened = false;
    let lastError: unknown;
    for (const candidatePort of portsToTry) {
      for (const bindHost of bindHosts) {
        try {
          await app.listen({ host: bindHost, port: candidatePort });
          listened = true;
          break;
        } catch (err) {
          lastError = err;
          const code = (err as { code?: string })?.code;
          if (code === 'EADDRINUSE') break;
          if (bindHost === '0.0.0.0' || options.hostAddress === '127.0.0.1') {
            throw err;
          }
        }
      }
      if (listened) break;
    }
    if (!listened) {
      throw lastError ?? new Error('Unable to bind local server port');
    }

    const addrInfo = app.server.address();
    this.boundAddress = options.hostAddress;
    this.boundPort =
      typeof addrInfo === 'object' && addrInfo ? addrInfo.port : options.port;
    this.app = app;
    this.signaling = signaling;

    return { address: this.boundAddress, port: this.boundPort };
  }

  sendToViewer(viewerId: string, msg: SignalingMessage): void {
    this.signaling?.sendToViewer(viewerId, msg);
  }

  kickViewer(viewerId: string, reason?: string): void {
    this.signaling?.kickViewer(viewerId, reason);
  }

  async stop(): Promise<void> {
    if (this.signaling) {
      this.signaling.close();
      this.signaling = null;
    }
    if (this.app) {
      await this.app.close();
      this.app = null;
    }
    this.boundAddress = '';
    this.boundPort = 0;
  }
}

export function resolveViewerDistPath(appPath?: string): string {
  const fromDist = path.resolve(__dirname, '..', 'viewer');
  if (fs.existsSync(fromDist)) return fromDist;
  const base = appPath ?? path.resolve(__dirname, '..', '..');
  return path.join(base, 'dist', 'viewer');
}
