import { DEFAULT_HOST_SETTINGS } from '../../shared/constants';
import { LocalServer, resolveViewerDistPath } from '../../server/localServer';
import { RelayClient } from '../../server/relayClient';
import { SessionService } from '../../server/sessionService';
import type {
  ConnectionMode,
  ConnectionState,
  HostSettings,
  QualityProfileId,
  SessionInfo,
  SignalingMessage,
  ViewerInfo,
  ViewerStreamStats,
} from '../../shared/types';
import type { NetworkManager } from './networkManager';

export interface SessionManagerEvents {
  onSignalingMessage: (msg: SignalingMessage) => void;
  onViewerJoined: (viewer: ViewerInfo) => void;
  onViewerLeft: (viewerId: string) => void;
  onSessionExpired: () => void;
}

export class SessionManager {
  private readonly sessionService = new SessionService();
  private readonly localServer = new LocalServer(this.sessionService);
  private relayClient: RelayClient | null = null;
  private settings: HostSettings = { ...DEFAULT_HOST_SETTINGS };
  private expirationTimer: NodeJS.Timeout | null = null;
  private activeQualityProfile: QualityProfileId = DEFAULT_HOST_SETTINGS.defaultQualityProfile;

  constructor(
    private readonly networkManager: NetworkManager,
    private readonly events: SessionManagerEvents,
    private readonly appPath?: string
  ) {}

  getSettings(): HostSettings {
    return { ...this.settings };
  }

  saveSettings(partial: Partial<HostSettings>): HostSettings {
    if (partial.port !== undefined) {
      const p = Number(partial.port);
      if (Number.isInteger(p) && p >= 1024 && p <= 65535) {
        this.settings.port = p;
      }
    }
    if (partial.maxViewers !== undefined) {
      const m = Number(partial.maxViewers);
      if (Number.isInteger(m) && m >= 1 && m <= 5) {
        this.settings.maxViewers = m;
      }
    }
    if (partial.defaultQualityProfile) {
      this.settings.defaultQualityProfile = partial.defaultQualityProfile;
      this.activeQualityProfile = partial.defaultQualityProfile;
    }
    if (typeof partial.autoAdaptiveQuality === 'boolean') {
      this.settings.autoAdaptiveQuality = partial.autoAdaptiveQuality;
    }
    if (typeof partial.requirePin === 'boolean') {
      this.settings.requirePin = partial.requirePin;
    }
    if (partial.sessionTimeoutMinutes !== undefined) {
      const t = Number(partial.sessionTimeoutMinutes);
      if (Number.isInteger(t) && t >= 5 && t <= 720) {
        this.settings.sessionTimeoutMinutes = t;
      }
    }
    if (typeof partial.relayUrl === 'string') {
      this.settings.relayUrl = partial.relayUrl.trim();
    }
    if (typeof partial.turnUrl === 'string') {
      this.settings.turnUrl = partial.turnUrl.trim();
    }
    if (typeof partial.turnUsername === 'string') {
      this.settings.turnUsername = partial.turnUsername.trim();
    }
    if (typeof partial.turnCredential === 'string') {
      this.settings.turnCredential = partial.turnCredential.trim();
    }
    return this.getSettings();
  }

  getDirectStreamIceServers(): RTCIceServer[] {
    const servers: RTCIceServer[] = [
      { urls: 'stun:stun.l.google.com:19302' },
      { urls: 'stun:stun.cloudflare.com:3478' },
    ];
    if (this.settings.turnUrl) {
      servers.push({
        urls: this.settings.turnUrl,
        ...(this.settings.turnUsername ? { username: this.settings.turnUsername } : {}),
        ...(this.settings.turnCredential ? { credential: this.settings.turnCredential } : {}),
      });
    }
    return servers;
  }

  async startSession(options: {
    interfaceAddress: string;
    mode: ConnectionMode;
    port?: number;
    maxViewers?: number;
    qualityProfile?: QualityProfileId;
    relayUrl?: string;
  }): Promise<SessionInfo> {
    await this.stopSession();

    const port = options.port ?? this.settings.port;
    const maxViewers = options.maxViewers ?? this.settings.maxViewers;
    this.activeQualityProfile = options.qualityProfile ?? this.settings.defaultQualityProfile;

    if (options.mode === 'direct-stream') {
      const relayUrl = (options.relayUrl ?? this.settings.relayUrl).trim();
      if (!relayUrl) {
        throw new Error(
          'Enter a Direct Stream Relay URL in Preferences (or run "npm run start:relay") to share over the internet.'
        );
      }
      this.settings.relayUrl = relayUrl;

      const normalizedHttpBase = relayUrl
        .replace(/^wss:\/\//i, 'https://')
        .replace(/^ws:\/\//i, 'http://')
        .replace(/\/+$/, '');

      const session = await this.sessionService.createSession({
        hostAddress: options.interfaceAddress || '0.0.0.0',
        port,
        mode: 'direct-stream',
        maxViewers,
        timeoutMinutes: this.settings.sessionTimeoutMinutes,
        requirePin: this.settings.requirePin,
        publicBaseUrl: normalizedHttpBase,
      });

      const relay = new RelayClient(
        this.sessionService,
        {
          onViewerJoined: (viewer) => this.events.onViewerJoined(viewer),
          onViewerLeft: (viewerId) => this.events.onViewerLeft(viewerId),
          onViewerMessage: (msg) => this.events.onSignalingMessage(msg),
        },
        () => this.activeQualityProfile,
        () => this.getDirectStreamIceServers()
      );
      await relay.connect(relayUrl, session.sessionId);
      this.relayClient = relay;

      this.expirationTimer = setInterval(() => {
        if (this.sessionService.isExpired()) {
          void this.stopSession().then(() => {
            this.events.onSessionExpired();
          });
        }
      }, 15_000);

      return session;
    }

    this.networkManager.selectAddress(options.interfaceAddress);

    const bound = await this.localServer.start({
      hostAddress: options.interfaceAddress,
      port,
      viewerDistPath: resolveViewerDistPath(this.appPath),
      getDefaultQualityProfile: () => this.activeQualityProfile,
      onViewerJoined: (viewer) => this.events.onViewerJoined(viewer),
      onViewerLeft: (viewerId) => this.events.onViewerLeft(viewerId),
      onViewerMessage: (msg) => this.events.onSignalingMessage(msg),
    });

    const session = await this.sessionService.createSession({
      hostAddress: bound.address,
      port: bound.port,
      mode: options.mode,
      maxViewers,
      timeoutMinutes: this.settings.sessionTimeoutMinutes,
      requirePin: this.settings.requirePin,
    });

    this.expirationTimer = setInterval(() => {
      if (this.sessionService.isExpired()) {
        void this.stopSession().then(() => {
          this.events.onSessionExpired();
        });
      }
    }, 15_000);

    return session;
  }

  async stopSession(): Promise<void> {
    if (this.expirationTimer) {
      clearInterval(this.expirationTimer);
      this.expirationTimer = null;
    }
    if (this.relayClient) {
      this.relayClient.close();
      this.relayClient = null;
    }
    this.sessionService.endSession();
    await this.localServer.stop();
  }

  kickViewer(viewerId: string): void {
    this.relayClient?.kickViewer(viewerId, 'Removed by host');
    this.localServer.kickViewer(viewerId, 'Removed by host');
  }

  sendSignaling(message: SignalingMessage): void {
    if ('viewerId' in message && message.viewerId) {
      this.relayClient?.sendToViewer(message.viewerId, message);
      this.localServer.sendToViewer(message.viewerId, message);

      // Provide a direct IPv4 companion candidate if Electron obfuscated the host LAN IP with .local
      if (message.type === 'ice-candidate' && message.candidate.candidate) {
        const session = this.sessionService.getSession();
        const hostIp = session?.hostAddress;
        if (
          session &&
          session.mode !== 'direct-stream' &&
          hostIp &&
          /^\d{1,3}(\.\d{1,3}){3}$/.test(hostIp) &&
          hostIp !== '0.0.0.0'
        ) {
          const mdnsMatch = message.candidate.candidate.match(
            /([a-z0-9-]+\.local)(\s+\d+\s+typ\s+host\b)/i
          );
          if (mdnsMatch) {
            this.localServer.sendToViewer(message.viewerId, {
              type: 'ice-candidate',
              viewerId: message.viewerId,
              candidate: {
                ...message.candidate,
                candidate: message.candidate.candidate.replace(mdnsMatch[1], hostIp),
              },
            });
          }
        }
      }
    }
  }

  updateViewerState(viewerId: string, state: ConnectionState): void {
    this.sessionService.updateViewerState(viewerId, state);
  }

  updateViewerStats(
    viewerId: string,
    stats: ViewerStreamStats,
    profile: QualityProfileId
  ): void {
    this.sessionService.updateViewerStats(viewerId, stats, profile);
  }
}
