import { INTERNET_RTC_CONFIG, OFFLINE_RTC_CONFIG } from '@shared/constants';
import { AudioLevelMonitor, captureMicrophoneStream } from '@streaming/audioController';
import { ManagedPeerConnection } from '@streaming/peerConnection';
import { ReconnectManager } from '@streaming/reconnectManager';
import type {
  AudioSessionState,
  AudioSourceStatus,
  ConnectionState,
  QualityProfileId,
  SignalingMessage,
} from '@shared/types';

function isLocalLanHost(hostname: string): boolean {
  const clean = hostname.replace(/^\[|\]$/g, '').toLowerCase();
  if (clean === 'localhost' || clean === '127.0.0.1' || clean === '::1' || clean.endsWith('.local')) {
    return true;
  }
  if (clean.startsWith('192.168.') || clean.startsWith('10.') || clean.startsWith('169.254.')) {
    return true;
  }
  if (clean.startsWith('172.')) {
    const second = Number(clean.split('.')[1]);
    return second >= 16 && second <= 31;
  }
  if (clean.startsWith('fe80:') || clean.startsWith('fc') || clean.startsWith('fd')) {
    return true;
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
  onAudioState: (audio: AudioSessionState) => void;
  onMicStatus: (status: AudioSourceStatus, level: number) => void;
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

  // Audio playback & viewer mic
  private audioElements = new Map<string, HTMLAudioElement>();
  private audioState: AudioSessionState = {
    systemAudio: 'muted',
    hostMic: 'muted',
    viewerMicAllowed: true,
    viewerToViewer: false,
  };
  private outputMuted = false;
  private systemVolume = 1;
  private voiceVolume = 1;
  private micStream: MediaStream | null = null;
  private micSender: RTCRtpSender | null = null;
  private micStatus: AudioSourceStatus = 'muted';
  private micMonitor = new AudioLevelMonitor();
  private remoteIceServers: RTCIceServer[] | null = null;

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
    this.stopMic();
    this.cleanupAudioElements();
    this.cleanupPeer();
    if (this.ws) {
      this.ws.close(1000, 'Viewer disconnected');
      this.ws = null;
    }
    this.callbacks.onStateChange('Disconnected');
  }

  setOutputMuted(muted: boolean): void {
    this.outputMuted = muted;
    this.applyAudioVolumes();
  }

  setSystemVolume(vol: number): void {
    this.systemVolume = Math.min(1, Math.max(0, vol));
    this.applyAudioVolumes();
  }

  setVoiceVolume(vol: number): void {
    this.voiceVolume = Math.min(1, Math.max(0, vol));
    this.applyAudioVolumes();
  }

  unlockAudioPlayback(): void {
    for (const audio of this.audioElements.values()) {
      void audio.play().catch(() => {});
    }
  }

  async toggleMic(): Promise<void> {
    if (!this.audioState.viewerMicAllowed) {
      this.callbacks.onError('Host has disabled viewer microphones.', false);
      return;
    }
    if (!this.peer || !this.viewerId) return;

    try {
      if (!this.micStream || this.micStream.getAudioTracks()[0]?.readyState !== 'live') {
        const stream = await captureMicrophoneStream();
        const track = stream.getAudioTracks()[0];
        if (!track) {
          this.micStatus = 'unavailable';
          this.callbacks.onMicStatus('unavailable', 0);
          return;
        }
        this.micStream = stream;
        this.micSender = this.peer.attachAudioTrack(track, stream);
        this.micStatus = 'active';
        this.micMonitor.start(stream, (lvl) => this.callbacks.onMicStatus('active', lvl));

        const offer = await this.peer.createOffer(3000, 1000, true);
        this.send({ type: 'offer', viewerId: this.viewerId, sdp: offer });
        this.sendViewerMicState(true);
        return;
      }

      const track = this.micStream.getAudioTracks()[0];
      const nextActive = this.micStatus !== 'active';
      track.enabled = nextActive;
      this.micStatus = nextActive ? 'active' : 'muted';
      if (nextActive) {
        this.micMonitor.start(this.micStream, (lvl) => this.callbacks.onMicStatus('active', lvl));
      } else {
        this.micMonitor.stop();
        this.callbacks.onMicStatus('muted', 0);
      }
      this.sendViewerMicState(nextActive);
    } catch (err) {
      this.micStatus = 'unavailable';
      this.callbacks.onMicStatus('unavailable', 0);
      this.callbacks.onError(
        err instanceof Error ? `Microphone error: ${err.message}` : 'Microphone permission denied.',
        false
      );
    }
  }

  private sendViewerMicState(active: boolean): void {
    if (!this.viewerId) return;
    this.send({
      type: 'audio-state',
      viewerId: this.viewerId,
      systemAudio: this.audioState.systemAudio,
      hostMic: this.audioState.hostMic,
      viewerMicAllowed: this.audioState.viewerMicAllowed,
      viewerToViewer: this.audioState.viewerToViewer,
      viewerMicActive: active,
    });
  }

  private applyAudioVolumes(): void {
    for (const [streamId, audio] of this.audioElements.entries()) {
      audio.muted = this.outputMuted;
      if (this.outputMuted) {
        audio.volume = 0;
      } else if (this.audioState.systemStreamId && streamId === this.audioState.systemStreamId) {
        audio.volume = this.systemVolume;
      } else {
        audio.volume = this.voiceVolume;
      }
      if (!this.outputMuted) {
        void audio.play().catch(() => {});
      }
    }
  }

  private stopMic(): void {
    this.micMonitor.stop();
    if (this.micSender && this.peer) {
      this.peer.removeSender(this.micSender);
      this.micSender = null;
    }
    if (this.micStream) {
      this.micStream.getTracks().forEach((t) => t.stop());
      this.micStream = null;
    }
    this.micStatus = 'muted';
    this.callbacks.onMicStatus('muted', 0);
  }

  private cleanupAudioElements(): void {
    for (const audio of this.audioElements.values()) {
      audio.pause();
      audio.srcObject = null;
    }
    this.audioElements.clear();
  }

  private openSocket(): void {
    this.cleanupAudioElements();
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
        this.remoteIceServers = msg.iceServers ?? null;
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
      case 'answer': {
        await this.peer?.acceptAnswer(msg.sdp);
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
      case 'audio-state': {
        this.audioState = {
          systemAudio: msg.systemAudio,
          hostMic: msg.hostMic,
          viewerMicAllowed: msg.viewerMicAllowed,
          viewerToViewer: msg.viewerToViewer,
          systemStreamId: msg.systemStreamId,
          hostMicStreamId: msg.hostMicStreamId,
        };
        if (!msg.viewerMicAllowed && this.micStatus === 'active') {
          const track = this.micStream?.getAudioTracks()[0];
          if (track) track.enabled = false;
          this.micMonitor.stop();
          this.micStatus = 'muted';
          this.callbacks.onMicStatus('muted', 0);
        }
        this.applyAudioVolumes();
        this.callbacks.onAudioState(this.audioState);
        break;
      }
      case 'session-ended':
      case 'viewer-kicked': {
        this.manualDisconnect = true;
        this.reconnect.stop();
        this.stopMic();
        this.cleanupAudioElements();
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
          isLocalLanHost(window.location.hostname)
            ? 'Connection timed out. Make sure both devices are on the same Wi-Fi, or ask the host to switch to "PC Hotspot".'
            : 'Direct P2P video was blocked by mobile/router NAT. Add a free TURN server in host Preferences for cross-network streaming.',
          true
        );
      }
    }, 12_000);

    const rtcConfig: RTCConfiguration = isLocalLanHost(window.location.hostname)
      ? OFFLINE_RTC_CONFIG
      : this.remoteIceServers && this.remoteIceServers.length > 0
        ? { ...INTERNET_RTC_CONFIG, iceServers: this.remoteIceServers }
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
          if (receiver) {
            const rx = receiver as RTCRtpReceiver & {
              playoutDelayHint?: number;
              jitterBufferTarget?: number;
            };
            try {
              // Minimize receiver jitter buffer delay for real-time screen mirroring
              if ('playoutDelayHint' in rx) rx.playoutDelayHint = 0;
              if ('jitterBufferTarget' in rx) rx.jitterBufferTarget = 0;
            } catch {
              // Ignore if browser does not support low-latency jitter buffer hints
            }
          }

          if (stream.getVideoTracks().length > 0) {
            this.callbacks.onStream(stream);
            this.startStatsLoop();
          }

          if (stream.getAudioTracks().length > 0) {
            let audio = this.audioElements.get(stream.id);
            if (!audio) {
              audio = new Audio();
              audio.autoplay = true;
              this.audioElements.set(stream.id, audio);
            }
            audio.srcObject = stream;
            this.applyAudioVolumes();
          }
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
