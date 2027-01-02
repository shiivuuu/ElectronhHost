import { OFFLINE_RTC_CONFIG } from '../shared/constants';
import type { ConnectionState } from '../shared/types';

export interface PeerCallbacks {
  onIceCandidate: (candidate: RTCIceCandidateInit) => void;
  onStateChange: (state: ConnectionState) => void;
  onTrack?: (stream: MediaStream, receiver?: RTCRtpReceiver) => void;
}

function preferScreenCodecs(transceiver: RTCRtpTransceiver): void {
  if (typeof transceiver.setCodecPreferences !== 'function') {
    return;
  }
  try {
    const capabilities =
      typeof RTCRtpSender !== 'undefined' && typeof RTCRtpSender.getCapabilities === 'function'
        ? RTCRtpSender.getCapabilities('video')
        : typeof RTCRtpReceiver !== 'undefined' &&
            typeof RTCRtpReceiver.getCapabilities === 'function'
          ? RTCRtpReceiver.getCapabilities('video')
          : null;
    if (!capabilities?.codecs?.length) return;

    const score = (mimeType: string): number => {
      const m = mimeType.toLowerCase();
      // Prioritize hardware-accelerated H.264 first for lowest encode/decode latency on Windows + Android
      if (m === 'video/h264') return 4;
      if (m === 'video/vp8') return 3;
      if (m === 'video/vp9') return 2;
      if (m === 'video/av1') return 1;
      return 0;
    };

    const sorted = [...capabilities.codecs].sort((a, b) => score(b.mimeType) - score(a.mimeType));
    transceiver.setCodecPreferences(sorted);
  } catch {
    // Ignore if browser restricts codec preferences
  }
}

function injectStartBitrateHint(sdp: string, startKbps: number, minKbps: number): string {
  const sections = sdp.split(/(?=m=)/);
  return sections
    .map((section) => {
      if (!section.startsWith('m=video')) return section;
      return section.replace(/a=fmtp:(\d+) (.+)\r\n/g, (line, pt, params) => {
        if (params.includes('apt=') || params.includes('x-google-start-bitrate')) return line;
        return `a=fmtp:${pt} ${params};x-google-start-bitrate=${startKbps};x-google-min-bitrate=${minKbps}\r\n`;
      });
    })
    .join('');
}

/**
 * Wraps RTCPeerConnection with ICE candidate queueing (so candidates arriving
 * before remoteDescription is set are never dropped) and clean resource teardown.
 */
export class ManagedPeerConnection {
  readonly pc: RTCPeerConnection;
  private pendingCandidates: RTCIceCandidateInit[] = [];
  private remoteDescriptionSet = false;
  private closed = false;
  private videoSender: RTCRtpSender | null = null;

  constructor(
    private readonly callbacks: PeerCallbacks,
    rtcConfig: RTCConfiguration = OFFLINE_RTC_CONFIG
  ) {
    this.pc = new RTCPeerConnection(rtcConfig);

    this.pc.onicecandidate = (event) => {
      if (event.candidate && !this.closed) {
        this.callbacks.onIceCandidate(event.candidate.toJSON());
      }
    };

    this.pc.onconnectionstatechange = () => {
      if (this.closed) return;
      this.emitStateFromPeer();
    };

    this.pc.oniceconnectionstatechange = () => {
      if (this.closed) return;
      this.emitStateFromPeer();
    };

    this.pc.ontrack = (event) => {
      if (this.closed) return;
      const stream = event.streams[0] ?? new MediaStream([event.track]);
      this.callbacks.onTrack?.(stream, event.receiver);
    };
  }

  private emitStateFromPeer(): void {
    const conn = this.pc.connectionState;
    const ice = this.pc.iceConnectionState;

    if (conn === 'connected' || ice === 'connected' || ice === 'completed') {
      this.callbacks.onStateChange('Connected');
    } else if (conn === 'failed' || ice === 'failed') {
      this.callbacks.onStateChange('Disconnected');
    } else if (conn === 'disconnected' || ice === 'disconnected') {
      this.callbacks.onStateChange('Reconnecting');
    } else if (conn === 'closed' || ice === 'closed') {
      this.callbacks.onStateChange('Session ended');
    } else if (conn === 'connecting' || ice === 'checking') {
      this.callbacks.onStateChange('Connecting');
    }
  }

  attachStream(
    stream: MediaStream,
    contentHint: 'detail' | 'motion' = 'detail'
  ): RTCRtpSender | null {
    const videoTrack = stream.getVideoTracks()[0];
    if (!videoTrack) return null;
    if ('contentHint' in videoTrack) {
      videoTrack.contentHint = contentHint;
    }
    this.videoSender = this.pc.addTrack(videoTrack, stream);
    const transceiver = this.pc
      .getTransceivers()
      .find((t) => t.sender === this.videoSender);
    if (transceiver) {
      preferScreenCodecs(transceiver);
    }
    return this.videoSender;
  }

  attachAudioTrack(track: MediaStreamTrack, stream: MediaStream): RTCRtpSender {
    return this.pc.addTrack(track, stream);
  }

  removeSender(sender: RTCRtpSender): void {
    try {
      this.pc.removeTrack(sender);
    } catch {
      // Ignore if already removed or closed
    }
  }

  getVideoSender(): RTCRtpSender | null {
    return this.videoSender;
  }

  async createOffer(
    startBitrateKbps = 3000,
    minBitrateKbps = 1000,
    receiveAudio = true
  ): Promise<RTCSessionDescriptionInit> {
    const offer = await this.pc.createOffer({
      offerToReceiveVideo: false,
      offerToReceiveAudio: receiveAudio,
    });
    const tunedSdp = offer.sdp
      ? injectStartBitrateHint(offer.sdp, startBitrateKbps, minBitrateKbps)
      : offer.sdp;
    await this.pc.setLocalDescription({ type: offer.type, sdp: tunedSdp });
    return this.pc.localDescription!.toJSON();
  }

  async acceptOfferAndCreateAnswer(
    offer: RTCSessionDescriptionInit
  ): Promise<RTCSessionDescriptionInit> {
    await this.pc.setRemoteDescription(new RTCSessionDescription(offer));
    this.remoteDescriptionSet = true;
    await this.flushCandidates();

    const answer = await this.pc.createAnswer();
    await this.pc.setLocalDescription(answer);
    return this.pc.localDescription!.toJSON();
  }

  async acceptAnswer(answer: RTCSessionDescriptionInit): Promise<void> {
    await this.pc.setRemoteDescription(new RTCSessionDescription(answer));
    this.remoteDescriptionSet = true;
    await this.flushCandidates();
  }

  async addIceCandidate(candidate: RTCIceCandidateInit): Promise<void> {
    if (this.closed) return;
    if (!this.remoteDescriptionSet) {
      this.pendingCandidates.push(candidate);
      return;
    }
    try {
      await this.pc.addIceCandidate(new RTCIceCandidate(candidate));
    } catch {
      // Ignore stale or duplicate ICE candidates during renegotiation
    }
  }

  private async flushCandidates(): Promise<void> {
    const queued = this.pendingCandidates.splice(0);
    for (const candidate of queued) {
      try {
        await this.pc.addIceCandidate(new RTCIceCandidate(candidate));
      } catch {
        // Ignore stale candidates
      }
    }
  }

  close(): void {
    if (this.closed) return;
    this.closed = true;
    this.pendingCandidates = [];
    this.pc.onicecandidate = null;
    this.pc.onconnectionstatechange = null;
    this.pc.oniceconnectionstatechange = null;
    this.pc.ontrack = null;
    this.pc.close();
  }
}
