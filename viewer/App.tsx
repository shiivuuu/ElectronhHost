import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import type {
  AudioSessionState,
  AudioSourceStatus,
  ConnectionState,
  QualityProfileId,
} from '@shared/types';
import { ViewerClient, type ViewerInboundStats } from './webrtc/viewerClient';
import { BrandLogo } from './components/BrandLogo';
import { VideoStage } from './components/VideoStage';

export function App() {
  const { initialSession, initialQrToken } = useMemo(() => {
    const params = new URLSearchParams(window.location.search);
    return {
      initialSession: params.get('session') ?? '',
      initialQrToken: params.get('qt') ?? '',
    };
  }, []);

  const [sessionId] = useState(initialSession);
  const [pin, setPin] = useState('');
  const [joined, setJoined] = useState(Boolean(initialQrToken));
  const [state, setState] = useState<ConnectionState>('Idle');
  const [stream, setStream] = useState<MediaStream | null>(null);
  const [stats, setStats] = useState<ViewerInboundStats | null>(null);
  const [qualityProfile, setQualityProfile] = useState<QualityProfileId>('balanced');
  const [audioState, setAudioState] = useState<AudioSessionState>({
    systemAudio: 'muted',
    hostMic: 'muted',
    viewerMicAllowed: true,
    viewerToViewer: false,
  });
  const [micStatus, setMicStatus] = useState<AudioSourceStatus>('muted');
  const [micLevel, setMicLevel] = useState(0);
  const [outputMuted, setOutputMuted] = useState(false);
  const [systemVolume, setSystemVolume] = useState(1);
  const [voiceVolume, setVoiceVolume] = useState(1);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const clientRef = useRef<ViewerClient | null>(null);

  useEffect(() => {
    const client = new ViewerClient({
      onStateChange: (next) => setState(next),
      onStream: (media) => {
        setStream(media);
        setErrorMsg(null);
      },
      onStats: (s) => setStats(s),
      onQualityProfile: (p) => setQualityProfile(p),
      onAudioState: (a) => setAudioState(a),
      onMicStatus: (s, lvl) => {
        setMicStatus(s);
        setMicLevel(lvl);
      },
      onError: (msg, fatal) => {
        setErrorMsg(msg);
        if (fatal && initialQrToken) {
          // If QR token failed/expired, fall back cleanly to PIN entry
          setJoined(false);
        }
      },
    });
    clientRef.current = client;

    if (initialQrToken) {
      client.connect(initialSession, '', initialQrToken);
    }

    return () => {
      client.disconnect();
    };
  }, [initialQrToken, initialSession]);

  const handleJoin = (e: FormEvent) => {
    e.preventDefault();
    const cleanedPin = pin.replace(/\s+/g, '');
    if (!cleanedPin) {
      setErrorMsg('Please enter the 6-digit code shown on the host PC.');
      return;
    }
    setErrorMsg(null);
    setJoined(true);
    clientRef.current?.connect(sessionId, cleanedPin);
  };

  const handleLeave = () => {
    clientRef.current?.disconnect();
    setStream(null);
    setStats(null);
    setJoined(false);
    setState('Idle');
  };

  const dotClass =
    state === 'Connected'
      ? 'connected'
      : state === 'Connecting' || state === 'Reconnecting'
        ? 'connecting'
        : state === 'Error' || state === 'Disconnected'
          ? 'error'
          : '';

  const showStage = joined && (stream !== null || state === 'Connected' || state === 'Reconnecting');

  return (
    <div className="viewer-shell">
      {!showStage && (
        <header className="viewer-header">
          <div className="brand">
            <BrandLogo size={30} />
            <span>
              Electron <span style={{ color: '#f59e0b' }}>host</span>
            </span>
          </div>
          <div className="status-pill">
            <span className={`dot ${dotClass}`} />
            <span>{state === 'Idle' ? 'Ready' : state}</span>
          </div>
        </header>
      )}

      {showStage ? (
        <VideoStage
          stream={stream}
          state={state}
          stats={stats}
          qualityProfile={qualityProfile}
          audioState={audioState}
          micStatus={micStatus}
          micLevel={micLevel}
          outputMuted={outputMuted}
          systemVolume={systemVolume}
          voiceVolume={voiceVolume}
          onToggleMic={() => void clientRef.current?.toggleMic()}
          onToggleOutputMute={() => {
            const next = !outputMuted;
            setOutputMuted(next);
            clientRef.current?.setOutputMuted(next);
          }}
          onChangeSystemVolume={(v) => {
            setSystemVolume(v);
            clientRef.current?.setSystemVolume(v);
          }}
          onChangeVoiceVolume={(v) => {
            setVoiceVolume(v);
            clientRef.current?.setVoiceVolume(v);
          }}
          onUnlockAudio={() => clientRef.current?.unlockAudioPlayback()}
          notice={errorMsg}
          onRetry={() => clientRef.current?.retryNow()}
          onLeave={handleLeave}
        />
      ) : (
        <main className="join-container">
          <form className="join-card" onSubmit={handleJoin}>
            <h1>View Shared Screen</h1>
            <p className="join-subtitle">
              Enter the 6-digit code shown on the host computer. No internet required.
            </p>

            <div className="field">
              <label htmlFor="session-pin">6-Digit Code</label>
              <input
                id="session-pin"
                type="text"
                inputMode="numeric"
                value={pin}
                onChange={(e) => setPin(e.target.value)}
                placeholder="482 910"
                autoComplete="off"
                autoFocus
              />
            </div>

            <button
              type="submit"
              className="btn btn-primary"
              disabled={state === 'Connecting'}
            >
              {state === 'Connecting' ? 'Connecting...' : 'Watch Screen'}
            </button>

            {errorMsg && <div className="error-box">{errorMsg}</div>}

            <div className="help-box">
              <strong>Can&apos;t connect?</strong> Make sure this device is on the same Wi-Fi (or
              the host&apos;s Hotspot). If you&apos;re on public/campus Wi-Fi, ask the host to
              switch to <strong>This PC&apos;s Hotspot</strong>.
            </div>
          </form>
        </main>
      )}
    </div>
  );
}
