import { useCallback, useEffect, useState } from 'react';
import {
  Globe,
  Home,
  Monitor,
  Moon,
  Settings,
  ShieldCheck,
  Sun,
  Wifi,
} from 'lucide-react';
import { DEFAULT_HOST_SETTINGS, QUALITY_PROFILES } from '@shared/constants';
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
  const [theme, setTheme] = useState<'light' | 'dark'>('dark');
  const [connectivity, setConnectivity] = useState<ConnectivityStatus | null>(null);
  const [internetAvailable, setInternetAvailable] = useState<boolean | null>(null);
  const [sources, setSources] = useState<CaptureSource[]>([]);
  const [selectedSourceId, setSelectedSourceId] = useState('');
  const [mode, setMode] = useState<ConnectionMode>('wifi');
  const [selectedAddress, setSelectedAddress] = useState('');
  const [firewallAllowed, setFirewallAllowed] = useState<boolean | null>(null);
  const [settings, setSettings] = useState<HostSettings>(DEFAULT_HOST_SETTINGS);
  const [initialQuality, setInitialQuality] = useState<QualityProfileId>('text-clarity');

  const streamer = useHostStreamer();

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    void window.desktopApi.setThemeIcon(theme);
  }, [theme]);

  const pickInterfaceForMode = useCallback(
    (status: ConnectivityStatus, targetMode: ConnectionMode, currentAddr: string): string => {
      if (targetMode === 'hotspot') {
        const hs = status.interfaces.find((i) => i.isHotspot);
        if (hs) return hs.address;
      } else if (targetMode === 'wifi') {
        const wifi = status.interfaces.find((i) => i.mode === 'wifi' && !i.isHotspot && !i.isVirtual);
        if (wifi) {
          const currentIsSameMode = status.interfaces.some(
            (i) => i.address === currentAddr && i.mode === 'wifi' && !i.isHotspot
          );
          if (currentIsSameMode) return currentAddr;
          return wifi.address;
        }
      } else if (targetMode === 'ethernet') {
        const eth = status.interfaces.find((i) => i.mode === 'ethernet' && !i.isVirtual);
        if (eth) {
          const currentIsSameMode = status.interfaces.some(
            (i) => i.address === currentAddr && i.mode === 'ethernet'
          );
          if (currentIsSameMode) return currentAddr;
          return eth.address;
        }
      }
      if (currentAddr && status.interfaces.some((i) => i.address === currentAddr)) {
        return currentAddr;
      }
      return status.selectedInterface?.address ?? '';
    },
    []
  );

  const syncSelectedInterface = useCallback(
    (status: ConnectivityStatus, targetMode: ConnectionMode) => {
      setSelectedAddress((prev) => pickInterfaceForMode(status, targetMode, prev));
    },
    [pickInterfaceForMode]
  );

  const handleModeChange = useCallback(
    (nextMode: ConnectionMode) => {
      setMode(nextMode);
      if (connectivity) {
        setSelectedAddress((prev) => pickInterfaceForMode(connectivity, nextMode, prev));
      }
    },
    [connectivity, pickInterfaceForMode]
  );

  const handleAllowFirewall = useCallback(async () => {
    const allowed = await window.desktopApi.allowFirewall();
    setFirewallAllowed(allowed);
  }, []);

  const refreshNetwork = useCallback(async () => {
    const status = await window.desktopApi.getInterfaces();
    setConnectivity(status);
    syncSelectedInterface(status, mode);
    const [online, fw] = await Promise.all([
      window.desktopApi.checkInternet(),
      window.desktopApi.checkFirewall(),
    ]);
    setInternetAvailable(online);
    setFirewallAllowed(fw);
  }, [mode, syncSelectedInterface]);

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
      syncSelectedInterface(status, mode);
    });
    return () => unsubNet();
  }, [mode, refreshNetwork, refreshSources, syncSelectedInterface]);

  const handleStart = async () => {
      await streamer.startSharing({
      sourceId: selectedSourceId,
      interfaceAddress: selectedAddress,
      mode,
      qualityProfile: initialQuality,
      autoAdaptive: settings.autoAdaptiveQuality,
      relayUrl: settings.relayUrl,
      turnConfig: settings.turnUrl
        ? {
            urls: settings.turnUrl,
            ...(settings.turnUsername ? { username: settings.turnUsername } : {}),
            ...(settings.turnCredential ? { credential: settings.turnCredential } : {}),
          }
        : undefined,
    });
    setTab('share');
  };

  const handleSaveSettings = async (partial: Partial<HostSettings>) => {
    const updated = await window.desktopApi.saveSettings(partial);
    setSettings(updated);
    setInitialQuality(updated.defaultQualityProfile);
  };

  const openHotspotTab = () => {
    handleModeChange('hotspot');
    void refreshNetwork();
    void refreshSources();
    setTab('share');
  };

  const handleSwitchToWifi = async () => {
    await streamer.stopSharing();
    handleModeChange('wifi');
    const nextAddr = connectivity
      ? pickInterfaceForMode(connectivity, 'wifi', selectedAddress)
      : selectedAddress;
    await streamer.startSharing({
      sourceId: selectedSourceId,
      interfaceAddress: nextAddr,
      mode: 'wifi',
      qualityProfile: initialQuality,
      autoAdaptive: settings.autoAdaptiveQuality,
      relayUrl: settings.relayUrl,
      turnConfig: settings.turnUrl
        ? {
            urls: settings.turnUrl,
            ...(settings.turnUsername ? { username: settings.turnUsername } : {}),
            ...(settings.turnCredential ? { credential: settings.turnCredential } : {}),
          }
        : undefined,
    });
    setTab('share');
  };

  const handleSwitchToHotspot = async () => {
    await streamer.stopSharing();
    handleModeChange('hotspot');
    await window.desktopApi.openHotspotSettings();
    setTab('share');
  };

  const handleSwitchToDirectStream = async () => {
    await streamer.stopSharing();
    setMode('direct-stream');
    await streamer.startSharing({
      sourceId: selectedSourceId,
      interfaceAddress: selectedAddress,
      mode: 'direct-stream',
      qualityProfile: initialQuality,
      autoAdaptive: settings.autoAdaptiveQuality,
      relayUrl: settings.relayUrl,
      turnConfig: settings.turnUrl
        ? {
            urls: settings.turnUrl,
            ...(settings.turnUsername ? { username: settings.turnUsername } : {}),
            ...(settings.turnCredential ? { credential: settings.turnCredential } : {}),
          }
        : undefined,
    });
    setTab('share');
  };

  return (
    <div className="app-viewport">
      <div className="glass-shell">
        {/* Top Frosted Header */}
        <header className="shell-header">
          <div className="brand-pill">
            <BrandLogo size={38} theme={theme} />
            <div>
              <div className="brand-name">
                Electron <span style={{ color: '#fb923c' }}>host</span>
              </div>
              <div className="brand-sub">Offline Screen Sharing</div>
            </div>
          </div>

          <div className="header-actions">
            <div className="theme-switch" role="group" aria-label="Theme">
              <button
                type="button"
                className={`theme-opt ${theme === 'light' ? 'active' : ''}`}
                onClick={() => setTheme('light')}
              >
                <Sun size={13} />
                Light
              </button>
              <button
                type="button"
                className={`theme-opt ${theme === 'dark' ? 'active' : ''}`}
                onClick={() => setTheme('dark')}
              >
                <Moon size={13} />
                Dark
              </button>
            </div>

            <div className={`status-chip ${connectivity?.localNetworkAvailable ? 'ready' : ''}`}>
              <span
                className={`dot ${connectivity?.localNetworkAvailable ? 'ok' : 'warn'}`}
              />
              <span>{connectivity?.localNetworkAvailable ? 'Wi-Fi Ready' : 'No Network'}</span>
            </div>
          </div>
        </header>

        {/* Body: Left Pill Rail + Inner Frosted Bento Canvas */}
        <div className="shell-body">
          <aside className="left-rail" aria-label="Sidebar navigation">
            <button
              type="button"
              className={`rail-btn ${tab === 'dashboard' ? 'active' : ''}`}
              title="Home"
              onClick={() => setTab('dashboard')}
            >
              <Home size={18} />
            </button>
            <button
              type="button"
              className={`rail-btn ${tab === 'share' && mode !== 'hotspot' && mode !== 'direct-stream' ? 'active' : ''}`}
              title="Share Screen (Wi-Fi)"
              onClick={() => {
                handleModeChange('wifi');
                void refreshSources();
                setTab('share');
              }}
            >
              <Monitor size={18} />
            </button>
            <button
              type="button"
              className={`rail-btn ${tab === 'share' && mode === 'hotspot' ? 'active' : ''}`}
              title="PC Hotspot"
              onClick={openHotspotTab}
            >
              <Wifi size={18} />
            </button>
            <button
              type="button"
              className={`rail-btn ${tab === 'share' && mode === 'direct-stream' ? 'active' : ''}`}
              title="Direct Stream (Internet)"
              onClick={() => {
                handleModeChange('direct-stream');
                void refreshSources();
                setTab('share');
              }}
            >
              <Globe size={18} />
            </button>
            <button
              type="button"
              className={`rail-btn ${tab === 'settings' ? 'active' : ''}`}
              title="Preferences"
              onClick={() => setTab('settings')}
            >
              <Settings size={18} />
            </button>
          </aside>

          <main className="inner-canvas">
            {streamer.error && <div className="alert-error">{streamer.error}</div>}

            {tab === 'dashboard' && (
              <div className="panel-animate">
                <div className="page-header">
                  <div>
                    <h1>Welcome to Electron host</h1>
                    <p className="muted-text">
                      Share your screen to any phone or computer nearby — no internet needed.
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

                {/* Real Status Row */}
                <div className="grid-3" style={{ marginBottom: 16 }}>
                  <div className="bento-card">
                    <div className="card-title-row">
                      <div className="icon-badge blue">
                        <Wifi size={15} />
                      </div>
                      <h2 className="card-heading">Local Network</h2>
                    </div>
                    <div className="big-stat" style={{ fontSize: 24, marginBottom: 4 }}>
                      {connectivity?.localNetworkAvailable ? 'Ready' : 'Not Connected'}
                    </div>
                    <div className="muted-text">
                      {selectedAddress
                        ? `Address: ${selectedAddress}`
                        : 'Connect to Wi-Fi or Hotspot'}
                    </div>
                  </div>

                  <div className="bento-card">
                    <div className="card-title-row">
                      <div className="icon-badge">
                        <ShieldCheck size={15} />
                      </div>
                      <h2 className="card-heading">Internet</h2>
                    </div>
                    <div className="big-stat" style={{ fontSize: 24, marginBottom: 4 }}>
                      {internetAvailable ? 'Online' : 'Offline'}
                    </div>
                    <div className="muted-text">Not required for local screen sharing</div>
                  </div>

                  <div className="bento-card">
                    <div className="card-title-row">
                      <div className="icon-badge blue">
                        <Monitor size={15} />
                      </div>
                      <h2 className="card-heading">Connected Devices</h2>
                    </div>
                    <div className="big-stat" style={{ fontSize: 24, marginBottom: 4 }}>
                      {streamer.viewers.length} / {settings.maxViewers}
                    </div>
                    <div className="muted-text">
                      {streamer.session ? 'Sharing Live' : 'Standby'}
                    </div>
                  </div>
                </div>

                {/* Action & Quality Row */}
                <div className="grid-2">
                  <div className="bento-card">
                    <h2 className="card-heading" style={{ marginBottom: 12 }}>
                      Quick Start
                    </h2>

                    <div className="muted-text" style={{ marginBottom: 10 }}>
                      Choose how devices will connect:
                    </div>
                    <div className="seg-pills" style={{ marginBottom: 16 }}>
                      <button
                        type="button"
                        className={`seg-pill ${mode === 'wifi' ? 'active active-blue' : ''}`}
                        onClick={() => handleModeChange('wifi')}
                      >
                        Same Wi-Fi
                      </button>
                      <button
                        type="button"
                        className={`seg-pill ${mode === 'hotspot' ? 'active' : ''}`}
                        onClick={() => handleModeChange('hotspot')}
                      >
                        PC Hotspot
                      </button>
                      <button
                        type="button"
                        className={`seg-pill ${mode === 'ethernet' ? 'active active-blue' : ''}`}
                        onClick={() => handleModeChange('ethernet')}
                      >
                        Network Cable
                      </button>
                      <button
                        type="button"
                        className={`seg-pill ${mode === 'direct-stream' ? 'active' : ''}`}
                        onClick={() => handleModeChange('direct-stream')}
                      >
                        Direct Stream (Internet)
                      </button>
                    </div>

                    <div className="muted-text" style={{ marginBottom: 10 }}>
                      Picture quality:
                    </div>
                    <div className="seg-pills" style={{ marginBottom: 18 }}>
                      {(Object.keys(QUALITY_PROFILES) as QualityProfileId[]).map((pid) => (
                        <button
                          key={pid}
                          type="button"
                          className={`seg-pill ${initialQuality === pid ? 'active' : ''}`}
                          onClick={() => setInitialQuality(pid)}
                        >
                          {QUALITY_PROFILES[pid].label}
                        </button>
                      ))}
                    </div>

                    <button
                      type="button"
                      className="btn btn-primary"
                      style={{ width: '100%' }}
                      onClick={() => {
                        void refreshSources();
                        setTab('share');
                      }}
                    >
                      {streamer.session ? 'Open Live Session' : 'Choose Screen & Share'}
                    </button>
                  </div>

                  <div
                    className="bento-card"
                    style={{
                      display: 'flex',
                      flexDirection: 'column',
                      justifyContent: 'space-between',
                    }}
                  >
                    <div>
                      <h2 className="card-heading" style={{ marginBottom: 12 }}>
                        How Other Devices Join
                      </h2>
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                        <div className="viewer-row">
                          <span>
                            <strong>1.</strong> Connect your phone or laptop to the same Wi-Fi (or
                            this PC&apos;s Hotspot).
                          </span>
                        </div>
                        <div className="viewer-row">
                          <span>
                            <strong>2.</strong> Scan the QR code or open the short link shown after
                            you start sharing.
                          </span>
                        </div>
                        <div className="viewer-row">
                          <span>
                            <strong>3.</strong> Enter the 6-digit code to start watching.
                          </span>
                        </div>
                      </div>
                    </div>

                    <div style={{ marginTop: 14 }}>
                      <button
                        type="button"
                        className="btn btn-soft"
                        style={{ width: '100%' }}
                        onClick={() => setTab('settings')}
                      >
                        Open Preferences
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            )}

            {tab === 'share' &&
              (streamer.session ? (
                <ActiveSharingView
                  session={streamer.session}
                  requestedMode={mode}
                  localStream={streamer.localStream}
                  viewers={streamer.viewers}
                  qualityProfile={streamer.qualityProfile}
                  autoAdaptive={streamer.autoAdaptive}
                  systemAudioStatus={streamer.systemAudioStatus}
                  hostMicStatus={streamer.hostMicStatus}
                  viewerMicAllowed={streamer.viewerMicAllowed}
                  viewerToViewer={streamer.viewerToViewer}
                  systemAudioLevel={streamer.systemAudioLevel}
                  hostMicLevel={streamer.hostMicLevel}
                  viewerAudioVolume={streamer.viewerAudioVolume}
                  viewerAudioMuted={streamer.viewerAudioMuted}
                  viewerMicActiveMap={streamer.viewerMicActiveMap}
                  onToggleSystemAudio={() => void streamer.toggleSystemAudio()}
                  onToggleHostMic={() => void streamer.toggleHostMic()}
                  onToggleViewerMicAllowed={streamer.toggleViewerMicAllowed}
                  onToggleViewerToViewer={() => void streamer.toggleViewerToViewer()}
                  onChangeViewerVolume={streamer.updateViewerAudioVolume}
                  onToggleViewerAudioMute={streamer.toggleViewerAudioMute}
                  onChangeQuality={(p) => void streamer.changeQualityProfile(p)}
                  onToggleAutoAdaptive={streamer.toggleAutoAdaptive}
                  onKickViewer={(id) => void streamer.kickViewer(id)}
                  firewallAllowed={firewallAllowed}
                  onAllowFirewall={() => void handleAllowFirewall()}
                  onSwitchToWifi={() => void handleSwitchToWifi()}
                  onSwitchToHotspot={() => void handleSwitchToHotspot()}
                  onSwitchToDirectStream={() => void handleSwitchToDirectStream()}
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
                  onChangeMode={handleModeChange}
                  selectedAddress={selectedAddress}
                  onSelectAddress={setSelectedAddress}
                  onRefreshNetwork={() => void refreshNetwork()}
                  onOpenHotspotSettings={() => void window.desktopApi.openHotspotSettings()}
                  firewallAllowed={firewallAllowed}
                  onAllowFirewall={() => void handleAllowFirewall()}
                  relayUrl={settings.relayUrl}
                  onChangeRelayUrl={(url) => void handleSaveSettings({ relayUrl: url })}
                  qualityProfile={initialQuality}
                  onChangeQuality={setInitialQuality}
                  onStart={() => void handleStart()}
                  isStarting={streamer.hostState === 'Creating session'}
                />
              ))}

            {tab === 'settings' && (
              <SettingsView settings={settings} onSave={handleSaveSettings} />
            )}
          </main>
        </div>
      </div>
    </div>
  );
}
