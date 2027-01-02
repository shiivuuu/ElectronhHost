import { useEffect, useRef, useState } from 'react';
import { Headphones, Mic, MicOff, Volume2, VolumeX } from 'lucide-react';
import { QUALITY_PROFILES } from '@shared/constants';
import type {
  AudioSourceStatus,
  ConnectionMode,
  QualityProfileId,
  SessionInfo,
  ViewerInfo,
} from '@shared/types';

interface ActiveSharingViewProps {
  session: SessionInfo;
  requestedMode: ConnectionMode;
  localStream: MediaStream | null;
  viewers: ViewerInfo[];
  qualityProfile: QualityProfileId;
  autoAdaptive: boolean;
  systemAudioStatus: AudioSourceStatus;
  hostMicStatus: AudioSourceStatus;
  viewerMicAllowed: boolean;
  viewerToViewer: boolean;
  systemAudioLevel: number;
  hostMicLevel: number;
  viewerAudioVolume: number;
  viewerAudioMuted: boolean;
  viewerMicActiveMap: Record<string, boolean>;
  onToggleSystemAudio: () => void;
  onToggleHostMic: () => void;
  onToggleViewerMicAllowed: () => void;
  onToggleViewerToViewer: () => void;
  onChangeViewerVolume: (volume: number) => void;
  onToggleViewerAudioMute: () => void;
  onChangeQuality: (profile: QualityProfileId) => void;
  onToggleAutoAdaptive: (enabled: boolean) => void;
  onKickViewer: (viewerId: string) => void;
  firewallAllowed: boolean | null;
  onAllowFirewall: () => void;
  onSwitchToWifi: () => void;
  onSwitchToHotspot: () => void;
  onSwitchToDirectStream: () => void;
  onStop: () => void;
}

function formatPin(pin: string): string {
  return pin.length === 6 ? `${pin.slice(0, 3)} ${pin.slice(3)}` : pin;
}

export function ActiveSharingView({
  session,
  requestedMode,
  localStream,
  viewers,
  qualityProfile,
  autoAdaptive,
  systemAudioStatus,
  hostMicStatus,
  viewerMicAllowed,
  viewerToViewer,
  systemAudioLevel,
  hostMicLevel,
  viewerAudioVolume,
  viewerAudioMuted,
  viewerMicActiveMap,
  onToggleSystemAudio,
  onToggleHostMic,
  onToggleViewerMicAllowed,
  onToggleViewerToViewer,
  onChangeViewerVolume,
  onToggleViewerAudioMute,
  onChangeQuality,
  onToggleAutoAdaptive,
  onKickViewer,
  firewallAllowed,
  onAllowFirewall,
  onSwitchToWifi,
  onSwitchToHotspot,
  onSwitchToDirectStream,
  onStop,
}: ActiveSharingViewProps) {
  const previewRef = useRef<HTMLVideoElement | null>(null);
  const [copiedUrl, setCopiedUrl] = useState(false);
  const [copiedAlias, setCopiedAlias] = useState(false);
  const [stalledHint, setStalledHint] = useState(false);

  useEffect(() => {
    if (previewRef.current) {
      previewRef.current.srcObject = localStream;
    }
  }, [localStream]);

  const hasConnectingViewer = viewers.some((v) => v.state === 'Connecting');
  useEffect(() => {
    if (!hasConnectingViewer) {
      setStalledHint(false);
      return;
    }
    const timer = setTimeout(() => setStalledHint(true), 8000);
    return () => clearTimeout(timer);
  }, [hasConnectingViewer]);

  const primaryStats = viewers.find((v) => v.stats)?.stats ?? null;

  const copyText = async (text: string, which: 'url' | 'alias') => {
    try {
      await navigator.clipboard.writeText(text);
      if (which === 'url') {
        setCopiedUrl(true);
        setTimeout(() => setCopiedUrl(false), 2000);
      } else {
        setCopiedAlias(true);
        setTimeout(() => setCopiedAlias(false), 2000);
      }
    } catch {
      // Clipboard may be restricted
    }
  };

  return (
    <div className="panel-animate">
      <div className="page-header">
        <div>
          <h1>You&apos;re Sharing Your Screen</h1>
          <p className="muted-text">
            Scan the QR code with your phone, or open one of the short links below in any browser.
          </p>
        </div>
        <button type="button" className="btn btn-danger" onClick={onStop}>
          Stop Sharing
        </button>
      </div>

      {requestedMode !== session.mode && (
        <div className="alert-soft" style={{ marginBottom: 16 }}>
          <strong>
            This live session is still using{' '}
            {session.mode === 'hotspot'
              ? 'PC Hotspot'
              : session.mode === 'direct-stream'
                ? 'Direct Stream (Internet)'
                : 'Same Wi-Fi'}
            .
          </strong>{' '}
          Switch the active share to{' '}
          <strong>
            {requestedMode === 'hotspot'
              ? 'PC Hotspot'
              : requestedMode === 'direct-stream'
                ? 'Direct Stream (Internet)'
                : 'Same Wi-Fi'}
          </strong>
          ?
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 10 }}>
            <button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={
                requestedMode === 'direct-stream'
                  ? onSwitchToDirectStream
                  : requestedMode === 'hotspot'
                    ? onSwitchToHotspot
                    : onSwitchToWifi
              }
            >
              Switch Session Now
            </button>
          </div>
        </div>
      )}

      {session.mode !== 'direct-stream' && viewers.length === 0 && firewallAllowed === false && (
        <div className="alert-soft" style={{ marginBottom: 16 }}>
          <strong>Phone can&apos;t reach {session.hostAddress}?</strong> Windows Firewall does not
          have an allow rule for Electron host yet. Click below to allow it (prompts Windows UAC):
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 10 }}>
            <button type="button" className="btn btn-primary btn-sm" onClick={onAllowFirewall}>
              Allow in Windows Firewall
            </button>
          </div>
        </div>
      )}

      {session.mode !== 'direct-stream' &&
        session.mode !== 'hotspot' &&
        viewers.length === 0 &&
        session.hostAddress.startsWith('10.') && (
          <div className="alert-soft" style={{ marginBottom: 16 }}>
            <strong>Phone says &ldquo;Site can&apos;t be reached&rdquo; (ERR_ADDRESS_UNREACHABLE)?</strong>{' '}
            This Wi-Fi (<code>{session.hostAddress}</code>) blocks devices from connecting to each
            other directly. Use <strong>Direct Stream</strong> (works on this same Wi-Fi) or{' '}
            <strong>PC Hotspot</strong> (works offline):
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 10 }}>
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={onSwitchToDirectStream}
              >
                Switch to Direct Stream (Same Wi-Fi)
              </button>
              <button
                type="button"
                className="btn btn-soft btn-sm"
                onClick={onSwitchToHotspot}
              >
                Switch to PC Hotspot (Offline)
              </button>
            </div>
          </div>
        )}

      <div className="grid-3" style={{ marginBottom: 16 }}>
        <div className="bento-card">
          <div className="muted-text">Connected Devices</div>
          <div className="big-stat" style={{ margin: '6px 0' }}>
            {viewers.length} / {session.maxViewers}
          </div>
          <div className="muted-text">
            {session.mode === 'hotspot'
              ? 'PC Hotspot'
              : session.mode === 'direct-stream'
                ? 'Direct Stream (Internet)'
                : 'Local Wi-Fi'}
          </div>
        </div>
        <div className="bento-card">
          <div className="muted-text">Picture Size &amp; Smoothness</div>
          <div className="big-stat" style={{ margin: '6px 0' }}>
            {primaryStats && primaryStats.width > 0
              ? `${primaryStats.width}×${primaryStats.height}`
              : 'Ready'}
          </div>
          <div className="muted-text">
            {primaryStats ? `${primaryStats.fps} frames/sec` : 'Waiting for a device to join'}
          </div>
        </div>
        <div className="bento-card">
          <div className="muted-text">Connection Speed</div>
          <div className="big-stat" style={{ margin: '6px 0' }}>
            {primaryStats ? `${primaryStats.bitrateKbps} kbps` : '--'}
          </div>
          <div className="muted-text">
            {primaryStats
              ? `Loss ${primaryStats.packetLossPct}% • Delay ${primaryStats.rttMs} ms${
                  primaryStats.transportProtocol && primaryStats.transportProtocol !== 'unknown'
                    ? ` • ${primaryStats.transportProtocol.toUpperCase()}`
                    : ''
                }`
              : QUALITY_PROFILES[qualityProfile].label}
          </div>
        </div>
      </div>

      <div className="grid-2">
        <div className="bento-card">
          <h2 className="card-heading" style={{ marginBottom: 12 }}>
            How to Join on Your Phone or Laptop
          </h2>
          <div className="qr-surface" style={{ marginBottom: 14 }}>
            <img src={session.qrDataUrl} alt="Scan QR Code to Join" />
            <strong>1. Point your phone camera here</strong>
          </div>

          <div className="field-group">
            <label>Or type this short link (works on all phones)</label>
            <div className="link-pill">
              <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', fontWeight: 700 }}>
                {session.viewerUrl}
              </span>
              <button
                type="button"
                className="btn btn-soft btn-sm"
                onClick={() => void copyText(session.viewerUrl, 'url')}
              >
                {copiedUrl ? 'Copied!' : 'Copy'}
              </button>
            </div>
          </div>

          <div className="field-group">
            <label>Friendly PC name link (laptops &amp; newer phones)</label>
            <div className="link-pill">
              <span
                style={{ overflow: 'hidden', textOverflow: 'ellipsis', color: 'var(--muted)' }}
              >
                {session.localAliasUrl}
              </span>
              <button
                type="button"
                className="btn btn-soft btn-sm"
                onClick={() => void copyText(session.localAliasUrl, 'alias')}
              >
                {copiedAlias ? 'Copied!' : 'Copy'}
              </button>
            </div>
          </div>

          <div className="field-group" style={{ marginBottom: 0 }}>
            <label>2. Enter this 6-digit code</label>
            <div className="pin-pill">{formatPin(session.pin)}</div>
          </div>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <div className="bento-card">
            <h2 className="card-heading" style={{ marginBottom: 12 }}>
              Screen Preview
            </h2>
            <video ref={previewRef} className="preview-video" autoPlay playsInline muted />
          </div>

          <div className="bento-card">
            <h2 className="card-heading" style={{ marginBottom: 12 }}>
              Picture Quality
            </h2>
            <div className="field-group">
              <label htmlFor="active-quality">Current Quality</label>
              <select
                id="active-quality"
                value={qualityProfile}
                onChange={(e) => onChangeQuality(e.target.value as QualityProfileId)}
              >
                {Object.values(QUALITY_PROFILES).map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.label} — {p.description}
                  </option>
                ))}
              </select>
            </div>
            <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13 }}>
              <input
                type="checkbox"
                checked={autoAdaptive}
                onChange={(e) => onToggleAutoAdaptive(e.target.checked)}
              />
              Auto-adjust quality if Wi-Fi slows down
            </label>
          </div>
        </div>
      </div>

      <div className="bento-card" style={{ marginTop: 16 }}>
        <div className="row-between" style={{ marginBottom: 12 }}>
          <h2 className="card-heading">Audio &amp; Voice Controls</h2>
          <span className="muted-text">
            {systemAudioStatus === 'active' || hostMicStatus === 'active'
              ? 'Audio Live'
              : systemAudioStatus === 'unavailable' && hostMicStatus === 'unavailable'
                ? 'Audio Unavailable'
                : 'Audio Muted'}
          </span>
        </div>

        <div className="seg-pills" style={{ marginBottom: 12 }}>
          <button
            type="button"
            className={`seg-pill ${systemAudioStatus === 'active' ? 'active active-blue' : ''}`}
            disabled={systemAudioStatus === 'unavailable'}
            onClick={onToggleSystemAudio}
          >
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
              {systemAudioStatus === 'active' ? <Volume2 size={14} /> : <VolumeX size={14} />}
              System Audio:{' '}
              {systemAudioStatus === 'active'
                ? 'Active'
                : systemAudioStatus === 'unavailable'
                  ? 'Unavailable'
                  : 'Muted'}
              {systemAudioStatus === 'active' && systemAudioLevel > 6 && (
                <span className="dot ok" />
              )}
            </span>
          </button>

          <button
            type="button"
            className={`seg-pill ${hostMicStatus === 'active' ? 'active' : ''}`}
            onClick={onToggleHostMic}
          >
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
              {hostMicStatus === 'active' ? <Mic size={14} /> : <MicOff size={14} />}
              Host Mic:{' '}
              {hostMicStatus === 'active'
                ? 'Live'
                : hostMicStatus === 'unavailable'
                  ? 'Unavailable'
                  : 'Muted'}
              {hostMicStatus === 'active' && hostMicLevel > 6 && <span className="dot ok" />}
            </span>
          </button>

          <button
            type="button"
            className={`seg-pill ${viewerMicAllowed ? 'active active-blue' : ''}`}
            onClick={onToggleViewerMicAllowed}
          >
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
              <Headphones size={14} />
              Viewer Mic: {viewerMicAllowed ? 'Allowed' : 'Blocked'}
            </span>
          </button>

          <button
            type="button"
            className={`seg-pill ${viewerToViewer ? 'active active-blue' : ''}`}
            onClick={onToggleViewerToViewer}
          >
            Viewer-to-Viewer: {viewerToViewer ? 'On' : 'Off'}
          </button>
        </div>

        <div className="row-between" style={{ gap: 14 }}>
          <button
            type="button"
            className="btn btn-soft btn-sm"
            onClick={onToggleViewerAudioMute}
          >
            {viewerAudioMuted ? <VolumeX size={14} /> : <Volume2 size={14} />}
            {viewerAudioMuted ? 'Unmute Viewers' : 'Mute Viewers'}
          </button>

          <div style={{ display: 'flex', alignItems: 'center', gap: 10, flex: 1, maxWidth: 280 }}>
            <span className="muted-text">Viewer Volume</span>
            <input
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={viewerAudioMuted ? 0 : viewerAudioVolume}
              onChange={(e) => onChangeViewerVolume(Number(e.target.value))}
              style={{ flex: 1 }}
            />
          </div>
        </div>
      </div>

      <div className="bento-card" style={{ marginTop: 16 }}>
        <h2 className="card-heading" style={{ marginBottom: 12 }}>
          Connected Devices ({viewers.length})
        </h2>
        {stalledHint && (
          <div className="alert-soft" style={{ marginBottom: 14 }}>
            <strong>Device joined, but video is blocked:</strong> Your Wi-Fi network (especially{' '}
            <code>10.x.x.x</code> campus/public Wi-Fi) or Windows Firewall is blocking direct
            video. Stop sharing and switch to <strong>This PC&apos;s Hotspot</strong>, or allow
            this app in Windows Defender Firewall.
          </div>
        )}
        {viewers.length === 0 ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <p className="muted-text" style={{ margin: 0 }}>
              No devices connected yet. Scan the QR code or open{' '}
              <code>{session.viewerUrl}</code> on a device{' '}
              {session.mode === 'direct-stream' ? 'with internet access.' : 'on the same Wi-Fi.'}
            </p>
            {session.mode === 'wifi' && (
              <div className="alert-soft">
                <strong>Phone says &ldquo;This site can&apos;t be reached&rdquo;?</strong> Your
                phone may be on mobile data / a different Wi-Fi, or your router/Windows Firewall
                blocks local connections. Stop sharing and use{' '}
                <strong>Direct Stream (Internet)</strong> (globe icon) or{' '}
                <strong>PC Hotspot</strong>.
              </div>
            )}
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {viewers.map((v) => (
              <div key={v.viewerId} className="viewer-row">
                <div>
                  <div>
                    <strong>{v.remoteAddress.replace(/^::ffff:/, '')}</strong> — {v.state}
                    {viewerMicActiveMap[v.viewerId] ? ' • Mic Live' : ''}
                  </div>
                  <div className="muted-text">
                    {QUALITY_PROFILES[v.qualityProfile]?.label ?? v.qualityProfile}
                    {v.stats
                      ? ` • ${v.stats.width}×${v.stats.height} @ ${v.stats.fps}fps • ${v.stats.bitrateKbps} kbps`
                      : ''}
                  </div>
                </div>
                <button
                  type="button"
                  className="btn btn-soft btn-sm"
                  onClick={() => onKickViewer(v.viewerId)}
                >
                  Remove
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
