import { useCallback, useEffect, useState } from 'react';
import { DEFAULT_HOST_SETTINGS } from '@shared/constants';
import type {
  CaptureSource,
  ConnectionMode,
  ConnectivityStatus,
  HostSettings,
  QualityProfileId,
} from '@shared/types';
import { useHostStreamer } from './hooks/useHostStreamer';
import { BrandLogo } from './components/BrandLogo';
import { StartSharingView } from './components/StartSharingView';
import { ActiveSharingView } from './components/ActiveSharingView';
import { SettingsView } from './components/SettingsView';

type NavTab = 'dashboard' | 'share' | 'settings';

export function App() {
  const [tab, setTab] = useState<NavTab>('dashboard');
  const [connectivity, setConnectivity] = useState<ConnectivityStatus | null>(null);
  const [internetAvailable, setInternetAvailable] = useState<boolean | null>(null);
  const [sources, setSources] = useState<CaptureSource[]>([]);
  const [selectedSourceId, setSelectedSourceId] = useState('');
  const [mode, setMode] = useState<ConnectionMode>('wifi');
  const [selectedAddress, setSelectedAddress] = useState('');
  const [settings, setSettings] = useState<HostSettings>(DEFAULT_HOST_SETTINGS);
  const [initialQuality, setInitialQuality] = useState<QualityProfileId>('text-clarity');

  const streamer = useHostStreamer();

  const refreshNetwork = useCallback(async () => {
    const status = await window.desktopApi.getInterfaces();
    setConnectivity(status);
    if (!selectedAddress && status.selectedInterface) {
      setSelectedAddress(status.selectedInterface.address);
      setMode(status.selectedInterface.mode);
    }
    const online = await window.desktopApi.checkInternet();
    setInternetAvailable(online);
  }, [selectedAddress]);

  const refreshSources = useCallback(async () => {
    const list = await window.desktopApi.getCaptureSources();
    setSources(list);
    if (!selectedSourceId && list.length > 0) {
      setSelectedSourceId(list[0].id);
    }
  }, [selectedSourceId]);

  useEffect(() => {
    void refreshNetwork();
    void refreshSources();
    void window.desktopApi.getSettings().then((s) => {
      setSettings(s);
      setInitialQuality(s.defaultQualityProfile);
    });

    const unsubNet = window.desktopApi.onNetworkChanged((status) => {
      setConnectivity(status);
    });
    return () => unsubNet();
  }, [refreshNetwork, refreshSources]);

  const handleStart = async () => {
    await streamer.startSharing({
      sourceId: selectedSourceId,
      interfaceAddress: selectedAddress,
      mode,
      qualityProfile: initialQuality,
      autoAdaptive: settings.autoAdaptiveQuality,
    });
    setTab('share');
  };

  const handleSaveSettings = async (partial: Partial<HostSettings>) => {
    const updated = await window.desktopApi.saveSettings(partial);
    setSettings(updated);
    setInitialQuality(updated.defaultQualityProfile);
  };

  return (
    <div className="app-shell">
      <header className="top-bar">
        <div className="brand-group">
          <BrandLogo size={32} />
          <span className="brand-title">Electron host</span>
        </div>

        <nav className="nav-pills" aria-label="Main navigation">
          <button
            type="button"
            className={`nav-pill ${tab === 'dashboard' ? 'active' : ''}`}
            onClick={() => setTab('dashboard')}
          >
            Home
          </button>
          <button
            type="button"
            className={`nav-pill ${tab === 'share' ? 'active' : ''}`}
            onClick={() => {
              void refreshSources();
              setTab('share');
            }}
          >
            {streamer.session ? 'Live Session' : 'Share Screen'}
          </button>
          <button
            type="button"
            className={`nav-pill ${tab === 'settings' ? 'active' : ''}`}
            onClick={() => setTab('settings')}
          >
            Preferences
          </button>
        </nav>

        <div className="status-cluster">
          <div className="pill-badge">
            <span
              className={`status-dot ${
                connectivity?.localNetworkAvailable ? 'ok' : 'warn'
              }`}
            />
            <span>{connectivity?.localNetworkAvailable ? 'Wi-Fi Ready' : 'No Network'}</span>
          </div>
          <div className="pill-badge">
            <span
              className={`status-dot ${
                internetAvailable === true
                  ? 'ok'
                  : internetAvailable === false
                    ? 'off'
                    : 'warn'
              }`}
            />
            <span>
              {internetAvailable === true
                ? 'Online'
                : internetAvailable === false
                  ? 'Offline (OK)'
                  : 'Checking'}
            </span>
          </div>
          <div className="pill-badge">
            <span>
              {streamer.viewers.length} / {settings.maxViewers} Devices
            </span>
          </div>
        </div>
      </header>

      <main className="main-canvas">
        <div className="content-wrap">
          {streamer.error && <div className="glass-alert-error">{streamer.error}</div>}

          {tab === 'dashboard' && (
            <div>
              <div className="page-header">
                <div>
                  <h1>Electron host</h1>
                  <p className="page-subtitle">
                    Mirror your screen to phones, tablets, and laptops nearby — no internet needed.
                  </p>
                </div>
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={() => {
                    void refreshSources();
                    setTab('share');
                  }}
                >
                  {streamer.session ? 'Open Live Session' : 'Share Screen'}
                </button>
              </div>

              <div className="grid-3">
                <div className="glass-card">
                  <div className="metric-label">Local Network</div>
                  <div className="metric-value">
                    {connectivity?.localNetworkAvailable ? 'Ready' : 'Not Connected'}
                  </div>
                  <div className="metric-sub">
                    {selectedAddress ? `Address: ${selectedAddress}` : 'Connect to Wi-Fi or Hotspot'}
                  </div>
                </div>
                <div className="glass-card">
                  <div className="metric-label">Internet</div>
                  <div className="metric-value">
                    {internetAvailable ? 'Online' : 'Offline'}
                  </div>
                  <div className="metric-sub">Not required for local screen sharing</div>
                </div>
                <div className="glass-card">
                  <div className="metric-label">Sharing Status</div>
                  <div className="metric-value">
                    {streamer.hostState === 'Idle' ? 'Standby' : streamer.hostState}
                  </div>
                  <div className="metric-sub">
                    {streamer.viewers.length} device(s) connected
                  </div>
                </div>
              </div>

              <div className="grid-2">
                <div className="glass-card">
                  <h2>Share This PC&apos;s Screen</h2>
                  <p className="page-subtitle" style={{ marginBottom: 18 }}>
                    Show your full screen or any open app on an Android phone or another laptop in
                    seconds.
                  </p>
                  <button
                    type="button"
                    className="btn btn-primary"
                    onClick={() => {
                      void refreshSources();
                      setTab('share');
                    }}
                  >
                    Choose Screen &amp; Start
                  </button>
                </div>

                <div className="glass-card">
                  <h2>Watch Another PC&apos;s Screen</h2>
                  <p className="page-subtitle" style={{ marginBottom: 18 }}>
                    To view another host on this laptop, open their short link (such as{' '}
                    <code>http://192.168.137.1:8080</code>) in Chrome or Edge.
                  </p>
                  <button
                    type="button"
                    className="btn btn-glass"
                    onClick={() => setTab('settings')}
                  >
                    Open Preferences
                  </button>
                </div>
              </div>
            </div>
          )}

          {tab === 'share' &&
            (streamer.session ? (
              <ActiveSharingView
                session={streamer.session}
                localStream={streamer.localStream}
                viewers={streamer.viewers}
                qualityProfile={streamer.qualityProfile}
                autoAdaptive={streamer.autoAdaptive}
                onChangeQuality={(p) => void streamer.changeQualityProfile(p)}
                onToggleAutoAdaptive={streamer.toggleAutoAdaptive}
                onKickViewer={(id) => void streamer.kickViewer(id)}
                onStop={() => void streamer.stopSharing()}
              />
            ) : (
              <StartSharingView
                sources={sources}
                selectedSourceId={selectedSourceId}
                onSelectSource={setSelectedSourceId}
                onRefreshSources={() => void refreshSources()}
                connectivity={connectivity}
                mode={mode}
                onChangeMode={setMode}
                selectedAddress={selectedAddress}
                onSelectAddress={setSelectedAddress}
                onRefreshNetwork={() => void refreshNetwork()}
                onOpenHotspotSettings={() => void window.desktopApi.openHotspotSettings()}
                qualityProfile={initialQuality}
                onChangeQuality={setInitialQuality}
                onStart={() => void handleStart()}
                isStarting={streamer.hostState === 'Creating session'}
              />
            ))}

          {tab === 'settings' && (
            <SettingsView settings={settings} onSave={handleSaveSettings} />
          )}
        </div>
      </main>
    </div>
  );
}
