import { QUALITY_PROFILES } from '@shared/constants';
import type {
  CaptureSource,
  ConnectionMode,
  ConnectivityStatus,
  QualityProfileId,
} from '@shared/types';

interface StartSharingViewProps {
  sources: CaptureSource[];
  selectedSourceId: string;
  onSelectSource: (id: string) => void;
  onRefreshSources: () => void;
  connectivity: ConnectivityStatus | null;
  mode: ConnectionMode;
  onChangeMode: (mode: ConnectionMode) => void;
  selectedAddress: string;
  onSelectAddress: (addr: string) => void;
  onRefreshNetwork: () => void;
  onOpenHotspotSettings: () => void;
  firewallAllowed: boolean | null;
  onAllowFirewall: () => void;
  relayUrl: string;
  onChangeRelayUrl: (url: string) => void;
  qualityProfile: QualityProfileId;
  onChangeQuality: (profile: QualityProfileId) => void;
  onStart: () => void;
  isStarting: boolean;
}

export function StartSharingView({
  sources,
  selectedSourceId,
  onSelectSource,
  onRefreshSources,
  connectivity,
  mode,
  onChangeMode,
  selectedAddress,
  onSelectAddress,
  onRefreshNetwork,
  onOpenHotspotSettings,
  firewallAllowed,
  onAllowFirewall,
  relayUrl,
  onChangeRelayUrl,
  qualityProfile,
  onChangeQuality,
  onStart,
  isStarting,
}: StartSharingViewProps) {
  const screens = sources.filter((s) => s.type === 'screen');
  const windows = sources.filter((s) => s.type === 'window');
  const hasHotspotAdapter = Boolean(connectivity?.interfaces.some((i) => i.isHotspot));
  const isCampusOrSharedIp = selectedAddress.startsWith('10.');
  const canStart =
    Boolean(selectedSourceId) &&
    !isStarting &&
    (mode === 'direct-stream'
      ? relayUrl.trim().length > 0
      : mode === 'hotspot'
        ? hasHotspotAdapter && Boolean(selectedAddress)
        : Boolean(selectedAddress));

  return (
    <div className="panel-animate">
      <div className="page-header">
        <div>
          <h1>Share Your Screen</h1>
          <p className="muted-text">
            Pick what you want to share and how your phone or other laptop will connect.
          </p>
        </div>
        <button
          type="button"
          className="btn btn-primary"
          disabled={!canStart}
          onClick={onStart}
        >
          {isStarting ? 'Starting...' : 'Start Sharing'}
        </button>
      </div>

      <div className="grid-2" style={{ marginBottom: 16 }}>
        <div className="bento-card">
          <div className="row-between" style={{ marginBottom: 12 }}>
            <h2 className="card-heading">How to Connect</h2>
            <button type="button" className="btn btn-soft btn-sm" onClick={onRefreshNetwork}>
              Refresh
            </button>
          </div>

          <div className="field-group">
            <label htmlFor="conn-mode">Connection Type</label>
            <select
              id="conn-mode"
              value={mode}
              onChange={(e) => onChangeMode(e.target.value as ConnectionMode)}
            >
              <option value="wifi">Same Wi-Fi (Phone &amp; PC on the same Wi-Fi)</option>
              <option value="hotspot">
                This PC&apos;s Hotspot (Best if public Wi-Fi blocks devices)
              </option>
              <option value="ethernet">Network Cable (Ethernet)</option>
              <option value="direct-stream">
                Direct Stream (Internet / Anywhere via UDP/TCP P2P)
              </option>
              <option value="wifi-direct" disabled>
                Direct Wireless (Coming Soon)
              </option>
            </select>
          </div>

          {mode === 'direct-stream' ? (
            <>
              <div className="field-group" style={{ marginBottom: 12 }}>
                <label htmlFor="relay-url">Stateless Relay URL (Zero Data Stored)</label>
                <input
                  id="relay-url"
                  type="url"
                  value={relayUrl}
                  onChange={(e) => onChangeRelayUrl(e.target.value)}
                  placeholder="https://your-relay.example.com or http://localhost:8787"
                />
              </div>
              <div className="alert-soft">
                <strong>Direct Stream (UDP/TCP P2P):</strong> Video streams directly from your PC
                to viewers anywhere over encrypted WebRTC (UDP with TCP fallback). The relay only
                passes the initial handshake and stores zero data. Run{' '}
                <code>npm run start:relay</code> or deploy <code>relay/relayServer.ts</code>.
              </div>
            </>
          ) : (
            <div
              className="field-group"
              style={{ marginBottom: mode === 'hotspot' || isCampusOrSharedIp ? 12 : 0 }}
            >
              <label htmlFor="net-iface">Network Address</label>
              <select
                id="net-iface"
                value={selectedAddress}
                onChange={(e) => onSelectAddress(e.target.value)}
              >
                {connectivity?.interfaces.length ? (
                  connectivity.interfaces.map((iface) => (
                    <option key={iface.id} value={iface.address}>
                      {iface.name} ({iface.address})
                      {iface.isHotspot ? ' — Hotspot' : ''}
                      {iface.isVirtual ? ' — Virtual' : ''}
                    </option>
                  ))
                ) : (
                  <option value="">No Wi-Fi or local network found</option>
                )}
              </select>
            </div>
          )}

          {mode === 'hotspot' && (
            <div className="alert-soft">
              {hasHotspotAdapter ? (
                <>
                  <strong>Hotspot Ready ({selectedAddress}):</strong> Connect your phone to this
                  PC&apos;s Mobile Hotspot Wi-Fi, then click <strong>Start Sharing</strong>.
                </>
              ) : (
                <>
                  <strong>Turn on Windows Mobile Hotspot first:</strong> Open Hotspot Settings,
                  turn Mobile Hotspot <strong>On</strong>, connect your phone to it, and it will be
                  detected automatically.
                  <div style={{ marginTop: 10 }}>
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      onClick={onOpenHotspotSettings}
                    >
                      Open Hotspot Settings
                    </button>
                  </div>
                </>
              )}
            </div>
          )}

          {mode !== 'direct-stream' && firewallAllowed === false && (
            <div className="alert-soft" style={{ marginTop: 12 }}>
              <strong>Windows Firewall may block your phone:</strong> Allow Electron host through
              Windows Firewall so your phone can connect on Wi-Fi and Hotspot.
              <div style={{ marginTop: 10 }}>
                <button type="button" className="btn btn-primary btn-sm" onClick={onAllowFirewall}>
                  Allow in Windows Firewall
                </button>
              </div>
            </div>
          )}

          {mode !== 'hotspot' && mode !== 'direct-stream' && isCampusOrSharedIp && (
            <div className="alert-soft">
              <strong>Note for {selectedAddress}:</strong> Shared/campus <code>10.x</code> Wi-Fi
              networks often block direct phone-to-PC links (<code>ERR_ADDRESS_UNREACHABLE</code>).
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 10 }}>
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  onClick={() => onChangeMode('direct-stream')}
                >
                  Use Direct Stream (Same Wi-Fi)
                </button>
                <button
                  type="button"
                  className="btn btn-soft btn-sm"
                  onClick={() => onChangeMode('hotspot')}
                >
                  Use PC Hotspot (Offline)
                </button>
              </div>
            </div>
          )}
        </div>

        <div className="bento-card">
          <h2 className="card-heading" style={{ marginBottom: 12 }}>
            Picture Quality
          </h2>
          <div className="field-group">
            <label htmlFor="quality-select">Choose Quality</label>
            <select
              id="quality-select"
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
          <p className="muted-text">
            Quality adjusts automatically if your Wi-Fi slows down, keeping text sharp and easy
            to read.
          </p>
        </div>
      </div>

      <div className="bento-card" style={{ marginBottom: 16 }}>
        <div className="row-between" style={{ marginBottom: 12 }}>
          <h2 className="card-heading">Your Screens ({screens.length})</h2>
          <button type="button" className="btn btn-soft btn-sm" onClick={onRefreshSources}>
            Refresh
          </button>
        </div>
        <div className="source-grid">
          {screens.map((src) => (
            <button
              key={src.id}
              type="button"
              className={`source-tile ${selectedSourceId === src.id ? 'selected' : ''}`}
              onClick={() => onSelectSource(src.id)}
            >
              <img className="source-thumb" src={src.thumbnailDataUrl} alt={src.name} />
              <div className="source-name" title={src.name}>
                {src.name}
              </div>
            </button>
          ))}
        </div>
      </div>

      <div className="bento-card">
        <h2 className="card-heading" style={{ marginBottom: 12 }}>
          Open Apps ({windows.length})
        </h2>
        <div className="source-grid">
          {windows.map((src) => (
            <button
              key={src.id}
              type="button"
              className={`source-tile ${selectedSourceId === src.id ? 'selected' : ''}`}
              onClick={() => onSelectSource(src.id)}
            >
              <img className="source-thumb" src={src.thumbnailDataUrl} alt={src.name} />
              <div className="source-name" title={src.name}>
                {src.name}
              </div>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
