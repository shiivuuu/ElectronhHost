import { OFFLINE_RTC_CONFIG } from '../shared/constants';
import type { ConnectionState } from '../shared/types';

export interface PeerCallbacks {
  onIceCandidate: (candidate: RTCIceCandidateInit) => void;
  onStateChange: (state: ConnectionState) => void;
  onTrack?: (stream: MediaStream) => void;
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
      this.callbacks.onTrack?.(stream);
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

  attachStream(stream: MediaStream): RTCRtpSender | null {
    const videoTrack = stream.getVideoTracks()[0];
    if (!videoTrack) return null;
    // Hint encoder to favor sharp text/detail over motion interpolation
    if ('contentHint' in videoTrack) {
      videoTrack.contentHint = 'detail';
    }
    this.videoSender = this.pc.addTrack(videoTrack, stream);
    return this.videoSender;
  }

  getVideoSender(): RTCRtpSender | null {
    return this.videoSender;
  }

  async createOffer(): Promise<RTCSessionDescriptionInit> {
    const offer = await this.pc.createOffer({
      offerToReceiveVideo: false,
      offerToReceiveAudio: false,
    });
    await this.pc.setLocalDescription(offer);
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
