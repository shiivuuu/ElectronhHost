import { INTERNET_RTC_CONFIG, OFFLINE_RTC_CONFIG } from '@shared/constants';
import { ManagedPeerConnection } from '@streaming/peerConnection';
import { ReconnectManager } from '@streaming/reconnectManager';
import type { ConnectionState, QualityProfileId, SignalingMessage } from '@shared/types';

function isLocalLanHost(hostname: string): boolean {
  if (hostname === 'localhost' || hostname === '127.0.0.1' || hostname.endsWith('.local')) {
    return true;
  }
  if (hostname.startsWith('192.168.') || hostname.startsWith('10.') || hostname.startsWith('169.254.')) {
    return true;
  }
  if (hostname.startsWith('172.')) {
    const second = Number(hostname.split('.')[1]);
    return second >= 16 && second <= 31;
  }
  return false;
}

export interface ViewerInboundStats {
  width: number;
  height: number;
  fps: number;
  bitrateKbps: number;
  packetsLost: number;
  jitterMs: number;
}

export interface ViewerClientCallbacks {
  onStateChange: (state: ConnectionState) => void;
  onStream: (stream: MediaStream) => void;
  onStats: (stats: ViewerInboundStats) => void;
  onQualityProfile: (profile: QualityProfileId) => void;
  onError: (message: string, fatal?: boolean) => void;
}

export class ViewerClient {
  private ws: WebSocket | null = null;
  private peer: ManagedPeerConnection | null = null;
  private reconnect = new ReconnectManager();
  private statsTimer: ReturnType<typeof setInterval> | null = null;
  private connectTimeoutTimer: ReturnType<typeof setTimeout> | null = null;
  private prevBytes = 0;
  private prevTs = 0;
  private viewerId: string | undefined;
  private sessionId = '';
  private pin = '';
  private qrToken = '';
  private manualDisconnect = false;

  constructor(private readonly callbacks: ViewerClientCallbacks) {}

  connect(sessionId: string, pin: string, qrToken = ''): void {
    this.sessionId = sessionId.trim();
    this.pin = pin.trim();
    this.qrToken = qrToken.trim();
    this.manualDisconnect = false;
    this.reconnect.resume();
    this.openSocket();
  }

  retryNow(): void {
    this.manualDisconnect = false;
    this.reconnect.resume();
    this.openSocket();
  }

  disconnect(): void {
    this.manualDisconnect = true;
    this.reconnect.stop();
    this.cleanupPeer();
    if (this.ws) {
      this.ws.close(1000, 'Viewer disconnected');
      this.ws = null;
    }
    this.callbacks.onStateChange('Disconnected');
  }

  private openSocket(): void {
    this.cleanupPeer();
    if (this.ws) {
      this.ws.onclose = null;
      this.ws.onerror = null;
      this.ws.onmessage = null;
      this.ws.close();
      this.ws = null;
    }

    this.callbacks.onStateChange('Connecting');
    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const wsUrl = `${protocol}//${window.location.host}/ws`;
    const ws = new WebSocket(wsUrl);
    this.ws = ws;

    ws.onopen = () => {
      this.send({
        type: 'auth',
        sessionId: this.sessionId,
        pin: this.pin,
        qrToken: this.qrToken || undefined,
        viewerId: this.viewerId,
        userAgent: navigator.userAgent,
      });
    };

    ws.onmessage = (event) => {
      let msg: SignalingMessage;
      try {
        msg = JSON.parse(String(event.data)) as SignalingMessage;
      } catch {
        return;
      }
      void this.handleMessage(msg);
    };

    ws.onclose = () => {
      if (this.manualDisconnect) return;
      this.scheduleReconnect('Signaling connection lost');
    };

    ws.onerror = () => {
      // onclose will handle reconnection
    };
  }

  private async handleMessage(msg: SignalingMessage): Promise<void> {
    switch (msg.type) {
      case 'auth-ok': {
        this.viewerId = msg.viewerId;
        this.reconnect.reset();
        this.callbacks.onQualityProfile(msg.qualityProfile);
        this.setupPeer();
        break;
      }
      case 'auth-error': {
        this.manualDisconnect = true;
        this.reconnect.stop();
        this.callbacks.onStateChange('Error');
        this.callbacks.onError(msg.message, true);
        break;
      }
      case 'offer': {
        try {
          if (!this.peer) this.setupPeer();
          const answer = await this.peer!.acceptOfferAndCreateAnswer(msg.sdp);
          this.send({
            type: 'answer',
            viewerId: msg.viewerId,
            sdp: answer,
          });
        } catch (err) {
          this.callbacks.onStateChange('Error');
          this.callbacks.onError(
            err instanceof Error
              ? `Video setup failed: ${err.message}`
              : 'Failed to negotiate video connection.',
            true
          );
        }
        break;
      }
      case 'ice-candidate': {
        await this.peer?.addIceCandidate(msg.candidate);
        break;
      }
      case 'quality-update': {
        this.callbacks.onQualityProfile(msg.profile);
        break;
      }
      case 'session-ended':
      case 'viewer-kicked': {
        this.manualDisconnect = true;
        this.reconnect.stop();
        this.cleanupPeer();
        this.callbacks.onStateChange('Session ended');
        this.callbacks.onError(msg.reason, true);
        break;
      }
      case 'error': {
        this.callbacks.onError(msg.message, false);
        break;
      }
    }
  }

  private setupPeer(): void {
    this.cleanupPeer();
    this.connectTimeoutTimer = setTimeout(() => {
      if (this.peer && this.peer.pc.connectionState !== 'connected') {
        this.callbacks.onStateChange('Disconnected');
        this.callbacks.onError(
          'Connection timed out. Make sure both devices are on the same Wi-Fi, or ask the host to switch to "This PC\'s Hotspot".',
          true
        );
      }
    }, 12_000);

    const rtcConfig = isLocalLanHost(window.location.hostname)
      ? OFFLINE_RTC_CONFIG
      : INTERNET_RTC_CONFIG;

    this.peer = new ManagedPeerConnection(
      {
        onIceCandidate: (candidate) => {
          if (!this.viewerId) return;
          this.send({
            type: 'ice-candidate',
            viewerId: this.viewerId,
            candidate,
          });
        },
        onStateChange: (state) => {
          if (state === 'Connected' && this.connectTimeoutTimer) {
            clearTimeout(this.connectTimeoutTimer);
            this.connectTimeoutTimer = null;
          }
          this.callbacks.onStateChange(state);
          if (state === 'Disconnected' && !this.manualDisconnect) {
            this.scheduleReconnect('Video stream disconnected');
          }
        },
        onTrack: (stream, receiver) => {
          if (this.connectTimeoutTimer) {
            clearTimeout(this.connectTimeoutTimer);
            this.connectTimeoutTimer = null;
          }
          if (receiver) {
            const rx = receiver as RTCRtpReceiver & {
              playoutDelayHint?: number;
              jitterBufferTarget?: number;
            };
            try {
              if ('playoutDelayHint' in rx) rx.playoutDelayHint = 0.05;
              if ('jitterBufferTarget' in rx) rx.jitterBufferTarget = 50;
            } catch {
              // Ignore if browser does not support low-latency jitter buffer hints
            }
          }
          this.callbacks.onStream(stream);
          this.startStatsLoop();
        },
      },
      rtcConfig
    );
  }

  private startStatsLoop(): void {
    if (this.statsTimer) clearInterval(this.statsTimer);
    this.prevBytes = 0;
    this.prevTs = 0;

    this.statsTimer = setInterval(async () => {
      if (!this.peer) return;
      try {
        const report = await this.peer.pc.getStats();
        let width = 0;
        let height = 0;
        let fps = 0;
        let bytesReceived = 0;
        let packetsLost = 0;
        let jitterMs = 0;
        let ts = Date.now();

        report.forEach((stat) => {
          if (stat.type === 'inbound-rtp' && stat.kind === 'video') {
            width = Number(stat.frameWidth ?? 0);
            height = Number(stat.frameHeight ?? 0);
            fps = Math.round(Number(stat.framesPerSecond ?? 0));
            bytesReceived = Number(stat.bytesReceived ?? 0);
            packetsLost = Number(stat.packetsLost ?? 0);
            if (typeof stat.jitter === 'number') {
              jitterMs = Math.round(stat.jitter * 1000);
            }
            if (typeof stat.timestamp === 'number') {
              ts = stat.timestamp;
            }
          }
        });

        let bitrateKbps = 0;
        if (this.prevTs > 0 && ts > this.prevTs) {
          const dtSec = (ts - this.prevTs) / 1000;
          const deltaBytes = Math.max(0, bytesReceived - this.prevBytes);
          bitrateKbps = Math.round((deltaBytes * 8) / dtSec / 1000);
        }
        this.prevBytes = bytesReceived;
        this.prevTs = ts;

        this.callbacks.onStats({
          width,
          height,
          fps,
          bitrateKbps,
          packetsLost,
          jitterMs,
        });
      } catch {
        // Ignore transient stats errors during teardown
      }
    }, 2000);
  }

  private scheduleReconnect(reason: string): void {
    const res = this.reconnect.schedule(() => {
      this.openSocket();
    });
    if (res.scheduled) {
      this.callbacks.onStateChange('Reconnecting');
      this.callbacks.onError(
        `${reason}. Reconnecting (attempt ${res.attempt})...`,
        false
      );
    } else {
      this.callbacks.onStateChange('Disconnected');
      this.callbacks.onError(
        `${reason}. Automatic reconnection failed. Check Wi-Fi and tap Retry.`,
        true
      );
    }
  }

  private cleanupPeer(): void {
    if (this.connectTimeoutTimer) {
      clearTimeout(this.connectTimeoutTimer);
      this.connectTimeoutTimer = null;
    }
    if (this.statsTimer) {
      clearInterval(this.statsTimer);
      this.statsTimer = null;
    }
    if (this.peer) {
      this.peer.close();
      this.peer = null;
    }
  }

  private send(msg: SignalingMessage): void {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify(msg));
    }
  }
}
