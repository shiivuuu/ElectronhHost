import fs from 'node:fs';
import path from 'node:path';
import Fastify, { type FastifyInstance } from 'fastify';
import fastifyStatic from '@fastify/static';
import { WebSocketServer, WebSocket } from 'ws';

interface RelayRoom {
  sessionId: string;
  hostSocket: WebSocket;
  viewers: Map<string, WebSocket>;
}

interface RelayEnvelope {
  type: 'host-register' | 'relay-to-viewer' | 'relay-to-host' | 'viewer-disconnected';
  sessionId?: string;
  viewerId?: string;
  payload?: unknown;
}

/**
 * Stateless, zero-storage WebSocket + HTTP signaling relay for Direct Stream mode.
 * Holds only ephemeral room socket mappings in RAM for the duration of a session;
 * stores zero video, zero logs, and zero user data on disk.
 */
export class StatelessRelayServer {
  private app: FastifyInstance | null = null;
  private wss: WebSocketServer | null = null;
  private rooms = new Map<string, RelayRoom>();
  private viewerCounter = 0;

  async start(options: { host?: string; port: number; viewerDistPath?: string }): Promise<{
    address: string;
    port: number;
  }> {
    await this.stop();

    const app = Fastify({ logger: false });
    const viewerPath = options.viewerDistPath ?? path.resolve(__dirname, '..', 'viewer');

    app.get('/api/health', async () => ({
      ok: true,
      mode: 'stateless-relay',
      activeRooms: this.rooms.size,
      storedData: false,
    }));

    if (fs.existsSync(viewerPath)) {
      await app.register(fastifyStatic, { root: viewerPath, prefix: '/' });
      app.setNotFoundHandler(async (_req, reply) => reply.sendFile('index.html'));
    }

    const wss = new WebSocketServer({ noServer: true, maxPayload: 256 * 1024 });

    app.server.on('upgrade', (req, socket, head) => {
      const pathname = req.url?.split('?')[0];
      if (pathname !== '/ws' && pathname !== '/relay-host') {
        socket.write('HTTP/1.1 404 Not Found\r\n\r\n');
        socket.destroy();
        return;
      }
      wss.handleUpgrade(req, socket, head, (ws) => {
        wss.emit('connection', ws, req);
      });
    });

    wss.on('connection', (ws, req) => {
      const url = new URL(req.url ?? '/', 'http://localhost');
      if (url.pathname === '/relay-host') {
        this.handleHostSocket(ws);
      } else {
        this.handleViewerSocket(ws, url.searchParams.get('session') ?? '');
      }
    });

    await app.listen({ host: options.host ?? '0.0.0.0', port: options.port });
    const addr = app.server.address();
    const boundPort = typeof addr === 'object' && addr ? addr.port : options.port;

    this.app = app;
    this.wss = wss;
    return { address: options.host ?? '0.0.0.0', port: boundPort };
  }

  private handleHostSocket(ws: WebSocket): void {
    let registeredSessionId: string | null = null;

    ws.on('message', (raw) => {
      let msg: RelayEnvelope;
      try {
        msg = JSON.parse(raw.toString('utf8')) as RelayEnvelope;
      } catch {
        return;
      }

      if (msg.type === 'host-register' && typeof msg.sessionId === 'string' && msg.sessionId) {
        registeredSessionId = msg.sessionId;
        this.rooms.set(registeredSessionId, {
          sessionId: registeredSessionId,
          hostSocket: ws,
          viewers: new Map(),
        });
        ws.send(JSON.stringify({ type: 'host-registered', sessionId: registeredSessionId }));
        return;
      }

      if (msg.type === 'relay-to-viewer' && registeredSessionId && msg.viewerId) {
        const room = this.rooms.get(registeredSessionId);
        const target = room?.viewers.get(msg.viewerId);
        if (target && target.readyState === WebSocket.OPEN) {
          target.send(JSON.stringify(msg.payload));
        }
      }
    });

    const cleanup = () => {
      if (!registeredSessionId) return;
      const room = this.rooms.get(registeredSessionId);
      if (room && room.hostSocket === ws) {
        for (const viewerWs of room.viewers.values()) {
          if (viewerWs.readyState === WebSocket.OPEN) {
            viewerWs.send(JSON.stringify({ type: 'session-ended', reason: 'Host ended stream' }));
            viewerWs.close(1000, 'Host disconnected');
          }
        }
        this.rooms.delete(registeredSessionId);
      }
    };

    ws.on('close', cleanup);
    ws.on('error', cleanup);
  }

  private handleViewerSocket(ws: WebSocket, initialSessionId: string): void {
    let boundSessionId = initialSessionId;
    const tempViewerId = `rv-${++this.viewerCounter}-${Date.now().toString(36)}`;

    if (boundSessionId) {
      this.rooms.get(boundSessionId)?.viewers.set(tempViewerId, ws);
    }

    ws.on('message', (raw) => {
      let payload: { type?: string; sessionId?: string };
      try {
        payload = JSON.parse(raw.toString('utf8')) as { type?: string; sessionId?: string };
      } catch {
        return;
      }

      if (!boundSessionId && payload.sessionId) {
        boundSessionId = payload.sessionId;
      }

      // If viewer didn't pass ?session= in URL, look up single active room if only one exists
      if (!boundSessionId && this.rooms.size === 1) {
        boundSessionId = Array.from(this.rooms.keys())[0];
      }

      const room = boundSessionId ? this.rooms.get(boundSessionId) : undefined;
      if (!room || room.hostSocket.readyState !== WebSocket.OPEN) {
        ws.send(
          JSON.stringify({
            type: 'auth-error',
            code: 'SESSION_ENDED',
            message: 'No active Direct Stream session found on this relay.',
          })
        );
        return;
      }

      room.viewers.set(tempViewerId, ws);
      room.hostSocket.send(
        JSON.stringify({
          type: 'relay-to-host',
          viewerId: tempViewerId,
          payload,
        })
      );
    });

    const cleanup = () => {
      if (!boundSessionId) return;
      const room = this.rooms.get(boundSessionId);
      if (!room) return;
      room.viewers.delete(tempViewerId);
      if (room.hostSocket.readyState === WebSocket.OPEN) {
        room.hostSocket.send(
          JSON.stringify({
            type: 'viewer-disconnected',
            viewerId: tempViewerId,
          })
        );
      }
    };

    ws.on('close', cleanup);
    ws.on('error', cleanup);
  }

  async stop(): Promise<void> {
    if (this.wss) {
      this.wss.close();
      this.wss = null;
    }
    if (this.app) {
      await this.app.close();
      this.app = null;
    }
    this.rooms.clear();
  }
}

if (require.main === module) {
  const port = Number(process.env.PORT ?? 8787);
  const relay = new StatelessRelayServer();
  void relay.start({ port }).then((info) => {
    console.log(`Stateless Direct Stream relay listening on http://${info.address}:${info.port}`);
  });
}
