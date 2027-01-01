/// <reference types="@cloudflare/workers-types" />

interface Env {
  ASSETS: Fetcher;
  RELAY_ROOM: DurableObjectNamespace;
}

interface RoomState {
  hostSocket: WebSocket;
  viewers: Map<string, WebSocket>;
}

/**
 * Stateless, zero-storage Cloudflare Worker + Durable Object relay for Direct Stream.
 * Keeps only ephemeral WebSocket references in RAM during active sessions.
 */
export class RelayRoom implements DurableObject {
  private rooms = new Map<string, RoomState>();
  private viewerCounter = 0;

  constructor(_state: DurableObjectState, _env: Env) {}

  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);

    if (url.pathname === '/api/health') {
      return Response.json({
        ok: true,
        mode: 'cloudflare-stateless-relay',
        activeRooms: this.rooms.size,
        storedData: false,
      });
    }

    if (request.headers.get('Upgrade') !== 'websocket') {
      return new Response('Expected WebSocket upgrade', { status: 426 });
    }

    const pair = new WebSocketPair();
    const [client, server] = Object.values(pair) as [WebSocket, WebSocket];
    server.accept();

    if (url.pathname === '/relay-host') {
      this.handleHostSocket(server);
    } else {
      this.handleViewerSocket(server, url.searchParams.get('session') ?? '');
    }

    return new Response(null, { status: 101, webSocket: client });
  }

  private handleHostSocket(ws: WebSocket): void {
    let registeredSessionId: string | null = null;

    ws.addEventListener('message', (event) => {
      let msg: {
        type?: string;
        sessionId?: string;
        viewerId?: string;
        payload?: unknown;
      };
      try {
        msg = JSON.parse(String(event.data));
      } catch {
        return;
      }

      if (msg.type === 'host-register' && typeof msg.sessionId === 'string' && msg.sessionId) {
        registeredSessionId = msg.sessionId;
        this.rooms.set(registeredSessionId, {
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

    ws.addEventListener('close', cleanup);
    ws.addEventListener('error', cleanup);
  }

  private handleViewerSocket(ws: WebSocket, initialSessionId: string): void {
    let boundSessionId = initialSessionId;
    const tempViewerId = `cfv-${++this.viewerCounter}-${Date.now().toString(36)}`;

    if (boundSessionId) {
      this.rooms.get(boundSessionId)?.viewers.set(tempViewerId, ws);
    }

    ws.addEventListener('message', (event) => {
      let payload: { type?: string; sessionId?: string };
      try {
        payload = JSON.parse(String(event.data));
      } catch {
        return;
      }

      if (!boundSessionId && payload.sessionId) {
        boundSessionId = payload.sessionId;
      }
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

    ws.addEventListener('close', cleanup);
    ws.addEventListener('error', cleanup);
  }
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);

    if (
      url.pathname === '/api/health' ||
      url.pathname === '/ws' ||
      url.pathname === '/relay-host'
    ) {
      const id = env.RELAY_ROOM.idFromName('default');
      const stub = env.RELAY_ROOM.get(id);
      return stub.fetch(request);
    }

    return env.ASSETS.fetch(request);
  },
};
