export type ConnectionMode = 'wifi' | 'hotspot' | 'ethernet' | 'wifi-direct' | 'direct-stream';

export type ConnectionState =
  | 'Idle'
  | 'Creating session'
  | 'Waiting for viewers'
  | 'Connecting'
  | 'Connected'
  | 'Reconnecting'
  | 'Disconnected'
  | 'Session ended'
  | 'Error';

export type QualityProfileId = 'text-clarity' | 'balanced' | 'ultra-smooth' | 'low-bandwidth';

export interface QualityProfile {
  id: QualityProfileId;
  label: string;
  description: string;
  targetWidth: number;
  targetHeight: number;
  maxFramerate: number;
  maxBitrateBps: number;
  minBitrateBps: number;
  scaleResolutionDownBy: number;
}

export interface NetworkInterfaceInfo {
  id: string;
  name: string;
  address: string;
  netmask: string;
  cidr: string | null;
  mac: string;
  mode: ConnectionMode;
  isHotspot: boolean;
  isVirtual: boolean;
  priority: number;
}

export interface ConnectivityStatus {
  localNetworkAvailable: boolean;
  internetAvailable: boolean | null; // null = not checked yet or unknown
  selectedInterface: NetworkInterfaceInfo | null;
  interfaces: NetworkInterfaceInfo[];
  lastCheckedAt: number;
}

export interface CaptureSource {
  id: string;
  name: string;
  type: 'screen' | 'window';
  thumbnailDataUrl: string;
  displayId?: string;
}

export interface SessionInfo {
  sessionId: string;
  pin: string;
  qrToken: string;
  viewerUrl: string;
  localAliasUrl: string;
  qrDataUrl: string;
  hostAddress: string;
  port: number;
  mode: ConnectionMode;
  createdAt: number;
  expiresAt: number;
  maxViewers: number;
}

export interface ViewerInfo {
  viewerId: string;
  userAgent: string;
  remoteAddress: string;
  joinedAt: number;
  state: ConnectionState;
  qualityProfile: QualityProfileId;
  stats: ViewerStreamStats | null;
}

export type AudioSourceStatus = 'active' | 'muted' | 'unavailable' | 'disconnected';

export interface AudioSessionState {
  systemAudio: AudioSourceStatus;
  hostMic: AudioSourceStatus;
  viewerMicAllowed: boolean;
  viewerToViewer: boolean;
  systemStreamId?: string;
  hostMicStreamId?: string;
  viewerMicActive?: boolean;
}

export interface ViewerStreamStats {
  bitrateKbps: number;
  fps: number;
  width: number;
  height: number;
  packetLossPct: number;
  rttMs: number;
  framesDropped: number;
  qualityLimitationReason: string;
  transportProtocol?: 'udp' | 'tcp' | 'unknown';
  timestamp: number;
}

export interface HostSettings {
  port: number;
  maxViewers: number;
  defaultQualityProfile: QualityProfileId;
  autoAdaptiveQuality: boolean;
  requirePin: boolean;
  sessionTimeoutMinutes: number;
  relayUrl: string;
  turnUrl: string;
  turnUsername: string;
  turnCredential: string;
}

// WebSocket Signaling Protocol
export type SignalingMessage =
  | {
      type: 'auth';
      sessionId: string;
      pin: string;
      qrToken?: string;
      viewerId?: string;
      userAgent?: string;
    }
  | {
      type: 'auth-ok';
      viewerId: string;
      sessionId: string;
      qualityProfile: QualityProfileId;
      iceServers?: RTCIceServer[];
    }
  | {
      type: 'auth-error';
      code: 'INVALID_SESSION' | 'INVALID_PIN' | 'RATE_LIMITED' | 'SESSION_FULL' | 'SESSION_ENDED';
      message: string;
      retryAfterSec?: number;
    }
  | {
      type: 'offer';
      viewerId: string;
      sdp: RTCSessionDescriptionInit;
    }
  | {
      type: 'answer';
      viewerId: string;
      sdp: RTCSessionDescriptionInit;
    }
  | {
      type: 'ice-candidate';
      viewerId: string;
      candidate: RTCIceCandidateInit;
    }
  | {
      type: 'quality-update';
      viewerId: string;
      profile: QualityProfileId;
      stats?: ViewerStreamStats;
    }
  | {
      type: 'audio-state';
      viewerId: string;
      systemAudio: AudioSourceStatus;
      hostMic: AudioSourceStatus;
      viewerMicAllowed: boolean;
      viewerToViewer: boolean;
      systemStreamId?: string;
      hostMicStreamId?: string;
      viewerMicActive?: boolean;
    }
  | {
      type: 'session-ended';
      reason: string;
    }
  | {
      type: 'viewer-kicked';
      reason: string;
    }
  | {
      type: 'ping';
      ts: number;
    }
  | {
      type: 'pong';
      ts: number;
    }
  | {
      type: 'error';
      message: string;
    };

export interface DesktopBridgeApi {
  getInterfaces: () => Promise<ConnectivityStatus>;
  checkInternet: () => Promise<boolean>;
  getCaptureSources: () => Promise<CaptureSource[]>;
  selectCaptureSource: (sourceId: string) => Promise<void>;
  startSession: (options: {
    interfaceAddress: string;
    mode: ConnectionMode;
    port?: number;
    maxViewers?: number;
    qualityProfile?: QualityProfileId;
    relayUrl?: string;
  }) => Promise<SessionInfo>;
  stopSession: () => Promise<void>;
  kickViewer: (viewerId: string) => Promise<void>;
  sendSignaling: (message: SignalingMessage) => Promise<void>;
  updateViewerStats: (viewerId: string, stats: ViewerStreamStats, profile: QualityProfileId) => Promise<void>;
  updateViewerState: (viewerId: string, state: ConnectionState) => Promise<void>;
  openHotspotSettings: () => Promise<void>;
  checkFirewall: () => Promise<boolean>;
  allowFirewall: () => Promise<boolean>;
  setThemeIcon: (theme: 'light' | 'dark') => Promise<void>;
  getSettings: () => Promise<HostSettings>;
  saveSettings: (settings: Partial<HostSettings>) => Promise<HostSettings>;
  onSignalingMessage: (callback: (msg: SignalingMessage) => void) => () => void;
  onViewerJoined: (callback: (viewer: ViewerInfo) => void) => () => void;
  onViewerLeft: (callback: (viewerId: string) => void) => () => void;
  onNetworkChanged: (callback: (status: ConnectivityStatus) => void) => () => void;
  onSessionExpired: (callback: () => void) => () => void;
}
