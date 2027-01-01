export async function captureMicrophoneStream(): Promise<MediaStream> {
  if (!navigator.mediaDevices?.getUserMedia) {
    throw new Error('Microphone capture is not supported in this browser.');
  }
  return navigator.mediaDevices.getUserMedia({
    audio: {
      echoCancellation: true,
      noiseSuppression: true,
      autoGainControl: true,
    },
    video: false,
  });
}

/**
 * Monitors live RMS audio activity (0-100) for a MediaStream using Web Audio API.
 */
export class AudioLevelMonitor {
  private ctx: AudioContext | null = null;
  private source: MediaStreamAudioSourceNode | null = null;
  private analyser: AnalyserNode | null = null;
  private timer: ReturnType<typeof setInterval> | null = null;
  private data: Uint8Array<ArrayBuffer> | null = null;

  start(stream: MediaStream, onLevel: (level: number) => void, intervalMs = 120): void {
    this.stop();
    if (typeof AudioContext === 'undefined' || stream.getAudioTracks().length === 0) {
      return;
    }

    try {
      const ctx = new AudioContext();
      const source = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      source.connect(analyser);

      const data = new Uint8Array(new ArrayBuffer(analyser.frequencyBinCount));
      this.ctx = ctx;
      this.source = source;
      this.analyser = analyser;
      this.data = data;

      this.timer = setInterval(() => {
        if (!this.analyser || !this.data) return;
        const track = stream.getAudioTracks()[0];
        if (!track || !track.enabled || track.readyState !== 'live') {
          onLevel(0);
          return;
        }
        this.analyser.getByteTimeDomainData(this.data);
        let sum = 0;
        for (let i = 0; i < this.data.length; i++) {
          const centered = (this.data[i] - 128) / 128;
          sum += centered * centered;
        }
        const rms = Math.sqrt(sum / this.data.length);
        onLevel(Math.min(100, Math.round(rms * 280)));
      }, intervalMs);
    } catch {
      this.stop();
    }
  }

  stop(): void {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
    this.source?.disconnect();
    this.analyser?.disconnect();
    if (this.ctx && this.ctx.state !== 'closed') {
      void this.ctx.close().catch(() => {});
    }
    this.ctx = null;
    this.source = null;
    this.analyser = null;
    this.data = null;
  }
}

/**
 * Optional host-side Web Audio mixer that combines incoming viewer microphones
 * into a single MediaStream for viewer-to-viewer voice communication.
 */
export class ViewerVoiceMixer {
  private ctx: AudioContext | null = null;
  private dest: MediaStreamAudioDestinationNode | null = null;
  private inputs = new Map<string, MediaStreamAudioSourceNode>();

  getMixedStream(): MediaStream | null {
    this.ensureContext();
    return this.dest?.stream ?? null;
  }

  addViewerStream(viewerId: string, stream: MediaStream): void {
    if (stream.getAudioTracks().length === 0) return;
    this.ensureContext();
    this.removeViewerStream(viewerId);
    if (!this.ctx || !this.dest) return;

    const source = this.ctx.createMediaStreamSource(stream);
    source.connect(this.dest);
    this.inputs.set(viewerId, source);
  }

  removeViewerStream(viewerId: string): void {
    const existing = this.inputs.get(viewerId);
    if (existing) {
      existing.disconnect();
      this.inputs.delete(viewerId);
    }
  }

  close(): void {
    for (const source of this.inputs.values()) {
      source.disconnect();
    }
    this.inputs.clear();
    if (this.ctx && this.ctx.state !== 'closed') {
      void this.ctx.close().catch(() => {});
    }
    this.ctx = null;
    this.dest = null;
  }

  private ensureContext(): void {
    if (this.ctx || typeof AudioContext === 'undefined') return;
    this.ctx = new AudioContext();
    this.dest = this.ctx.createMediaStreamDestination();
  }
}
