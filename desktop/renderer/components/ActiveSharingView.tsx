import { useEffect, useRef, useState } from 'react';
import { QUALITY_PROFILES } from '@shared/constants';
import type { QualityProfileId, SessionInfo, ViewerInfo } from '@shared/types';

interface ActiveSharingViewProps {
  session: SessionInfo;
  localStream: MediaStream | null;
  viewers: ViewerInfo[];
  qualityProfile: QualityProfileId;
  autoAdaptive: boolean;
  onChangeQuality: (profile: QualityProfileId) => void;
  onToggleAutoAdaptive: (enabled: boolean) => void;
  onKickViewer: (viewerId: string) => void;
  onStop: () => void;
}

function formatPin(pin: string): string {
  return pin.length === 6 ? `${pin.slice(0, 3)} ${pin.slice(3)}` : pin;
}

export function ActiveSharingView({
  session,
  localStream,
  viewers,
  qualityProfile,
  autoAdaptive,
  onChangeQuality,
  onToggleAutoAdaptive,
  onKickViewer,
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
    <div>
      <div className="page-header">
        <div>
          <h1>You&apos;re Sharing Your Screen</h1>
          <p className="page-subtitle">
            Scan the QR code with your phone, or open one of the short links below in any browser.
          </p>
        </div>
        <button type="button" className="btn btn-danger" onClick={onStop}>
          Stop Sharing
        </button>
      </div>

      <div className="grid-3">
        <div className="glass-card">
          <div className="metric-label">Connected Devices</div>
          <div className="metric-value">
            {viewers.length} / {session.maxViewers}
          </div>
          <div className="metric-sub">
            {session.mode === 'hotspot' ? 'PC Hotspot' : 'Local Wi-Fi'}
          </div>
        </div>
        <div className="glass-card">
          <div className="metric-label">Picture Size &amp; Smoothness</div>
          <div className="metric-value">
            {primaryStats && primaryStats.width > 0
              ? `${primaryStats.width}×${primaryStats.height}`
              : 'Ready'}
          </div>
          <div className="metric-sub">
            {primaryStats ? `${primaryStats.fps} frames/sec` : 'Waiting for a device to join'}
          </div>
        </div>
        <div className="glass-card">
          <div className="metric-label">Connection Speed</div>
          <div className="metric-value">
            {primaryStats ? `${primaryStats.bitrateKbps} kbps` : '--'}
          </div>
          <div className="metric-sub">
            {primaryStats
              ? `Loss ${primaryStats.packetLossPct}% • Delay ${primaryStats.rttMs} ms`
              : QUALITY_PROFILES[qualityProfile].label}
          </div>
        </div>
      </div>

      <div className="grid-2">
        <div className="glass-card">
          <h2>How to Join on Your Phone or Laptop</h2>
          <div className="qr-surface" style={{ marginBottom: 16 }}>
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
                className="btn btn-glass btn-sm"
                onClick={() => void copyText(session.viewerUrl, 'url')}
              >
                {copiedUrl ? 'Copied!' : 'Copy'}
              </button>
            </div>
          </div>

          <div className="field-group">
            <label>Friendly PC name link (laptops &amp; newer phones)</label>
            <div className="link-pill">
              <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', color: '#94a3b8' }}>
                {session.localAliasUrl}
              </span>
              <button
                type="button"
                className="btn btn-glass btn-sm"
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

        <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
          <div className="glass-card">
            <h2>Screen Preview</h2>
            <video ref={previewRef} className="preview-video" autoPlay playsInline muted />
          </div>

          <div className="glass-card">
            <h2>Picture Quality</h2>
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

      <div className="glass-card" style={{ marginTop: 20 }}>
        <h2>Connected Devices ({viewers.length})</h2>
        {stalledHint && (
          <div className="glass-alert-info" style={{ marginBottom: 14 }}>
            <strong>Device joined, but video is blocked:</strong> Your Wi-Fi network (especially{' '}
            <code>10.x.x.x</code> campus/public Wi-Fi) or Windows Firewall is blocking direct
            video. Stop sharing and switch to <strong>This PC&apos;s Hotspot</strong>, or allow
            this app in Windows Defender Firewall.
          </div>
        )}
        {viewers.length === 0 ? (
          <p className="page-subtitle">
            No devices connected yet. Scan the QR code or open{' '}
            <code>{session.viewerUrl}</code> on a device on the same Wi-Fi.
          </p>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {viewers.map((v) => (
              <div key={v.viewerId} className="viewer-row">
                <div>
                  <div>
                    <strong>{v.remoteAddress.replace(/^::ffff:/, '')}</strong> — {v.state}
                  </div>
                  <div className="metric-sub">
                    {QUALITY_PROFILES[v.qualityProfile]?.label ?? v.qualityProfile}
                    {v.stats
                      ? ` • ${v.stats.width}×${v.stats.height} @ ${v.stats.fps}fps • ${v.stats.bitrateKbps} kbps`
                      : ''}
                  </div>
                </div>
                <button
                  type="button"
                  className="btn btn-glass btn-sm"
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
