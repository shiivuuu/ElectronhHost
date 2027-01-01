import { useCallback, useEffect, useState } from 'react';
import {
  Home,
  Monitor,
  Moon,
  Plus,
  Search,
  Settings,
  ShieldCheck,
  Sparkles,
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
  const [theme, setTheme] = useState<'light' | 'dark'>('light');
  const [searchQuery, setSearchQuery] = useState('');
  const [now, setNow] = useState(() => new Date());
  const [connectivity, setConnectivity] = useState<ConnectivityStatus | null>(null);
  const [internetAvailable, setInternetAvailable] = useState<boolean | null>(null);
  const [sources, setSources] = useState<CaptureSource[]>([]);
  const [selectedSourceId, setSelectedSourceId] = useState('');
  const [mode, setMode] = useState<ConnectionMode>('wifi');
  const [selectedAddress, setSelectedAddress] = useState('');
  const [settings, setSettings] = useState<HostSettings>(DEFAULT_HOST_SETTINGS);
  const [initialQuality, setInitialQuality] = useState<QualityProfileId>('text-clarity');

  const streamer = useHostStreamer();

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
  }, [theme]);

  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 15_000);
    return () => clearInterval(timer);
  }, []);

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

  const openHotspotTab = () => {
    setMode('hotspot');
    void refreshSources();
    setTab('share');
  };

  const filteredSources = searchQuery.trim()
    ? sources.filter((s) => s.name.toLowerCase().includes(searchQuery.toLowerCase()))
    : sources;

  const qualityPercent =
    initialQuality === 'balanced' ? 92 : initialQuality === 'text-clarity' ? 80 : 55;
  const ringCircumference = 2 * Math.PI * 42;
  const ringOffset = ringCircumference - (qualityPercent / 100) * ringCircumference;

  const timeString = now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  const dateString = now.toLocaleDateString([], {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });

  return (
    <div className="app-viewport">
      <div className="glass-shell">
        {/* Top Frosted Header */}
        <header className="shell-header">
          <div className="brand-pill">
            <BrandLogo size={36} />
            <div>
              <div className="brand-name">Electron host</div>
              <div className="brand-sub">Offline Screen Sharing</div>
            </div>
          </div>

          <div className="search-pill">
            <Search size={15} color="var(--muted)" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                if (e.target.value && tab === 'dashboard') {
                  setTab('share');
                }
              }}
              placeholder="Search screens or open apps..."
            />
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

            <div className="status-chip">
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
              className={`rail-btn ${tab === 'share' && mode !== 'hotspot' ? 'active' : ''}`}
              title="Share Screen"
              onClick={() => {
                void refreshSources();
                setTab('share');
              }}
            >
              <Monitor size={18} />
            </button>
            <button
              type="button"
              className={`rail-btn ${tab === 'share' && mode === 'hotspot' ? 'active' : ''}`}
              title="PC Hotspot Mode"
              onClick={openHotspotTab}
            >
              <Wifi size={18} />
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
                {/* Top Bento Row */}
                <div className="bento-grid-top">
                  <div className="bento-card">
                    <div className="muted-text" style={{ marginBottom: 10 }}>
                      {dateString}
                    </div>
                    <div className="row-between">
                      <div className="big-stat">{timeString}</div>
                      <div style={{ textAlign: 'right' }}>
                        <div style={{ fontWeight: 700, fontSize: 14 }}>
                          {selectedAddress || 'No Wi-Fi'}
                        </div>
                        <div className="muted-text">
                          {internetAvailable ? 'Internet Online' : 'Offline Mode Ready'}
                        </div>
                      </div>
                    </div>
                  </div>

                  <div className="bento-card">
                    <div className="card-title-row">
                      <div className="icon-badge blue">
                        <Wifi size={15} />
                      </div>
                      <h2 className="card-heading">Local Wi-Fi</h2>
                    </div>
                    <div className="row-between">
                      <svg width="56" height="56" viewBox="0 0 60 60">
                        <circle
                          cx="30"
                          cy="30"
                          r="22"
                          fill="none"
                          stroke="rgba(148,163,184,0.22)"
                          strokeWidth="6"
                        />
                        <circle
                          cx="30"
                          cy="30"
                          r="22"
                          fill="none"
                          stroke="#3b82f6"
                          strokeWidth="6"
                          strokeLinecap="round"
                          strokeDasharray={2 * Math.PI * 22}
                          strokeDashoffset={
                            connectivity?.localNetworkAvailable
                              ? 2 * Math.PI * 22 * 0.15
                              : 2 * Math.PI * 22 * 0.85
                          }
                          transform="rotate(-90 30 30)"
                          style={{ transition: 'stroke-dashoffset 0.6s var(--ease-apple)' }}
                        />
                      </svg>
                      <div className="big-stat" style={{ fontSize: 24 }}>
                        {connectivity?.localNetworkAvailable ? 'Ready' : 'Off'}
                      </div>
                    </div>
                  </div>

                  <div className="bento-card">
                    <div className="card-title-row">
                      <div className="icon-badge">
                        <Sparkles size={15} />
                      </div>
                      <h2 className="card-heading">Connected Devices</h2>
                    </div>
                    <div className="row-between">
                      <div style={{ display: 'flex', alignItems: 'flex-end', gap: 7, height: 42 }}>
                        {[18, 28, 22, 36, 26, 32].map((h, idx) => (
                          <div
                            key={idx}
                            style={{
                              width: 9,
                              height: h,
                              borderRadius: 999,
                              background:
                                idx === 3 && streamer.viewers.length > 0
                                  ? 'linear-gradient(180deg, #fbbf24, #f59e0b)'
                                  : 'rgba(148, 163, 184, 0.28)',
                              transition: 'all 0.35s var(--ease-apple)',
                            }}
                          />
                        ))}
                      </div>
                      <div className="big-stat">
                        {streamer.viewers.length}
                        <span style={{ fontSize: 15, fontWeight: 600, color: 'var(--muted)' }}>
                          /{settings.maxViewers}
                        </span>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Main Bento Row */}
                <div className="bento-grid-main">
                  <div className="grid-2" style={{ gap: 12 }}>
                    <button
                      type="button"
                      className="bento-card"
                      style={{ textAlign: 'left', cursor: 'pointer', border: '1px solid var(--card-border)' }}
                      onClick={() => {
                        setMode('wifi');
                        void refreshSources();
                        setTab('share');
                      }}
                    >
                      <div className="icon-badge blue" style={{ marginBottom: 14 }}>
                        <Wifi size={15} />
                      </div>
                      <div style={{ fontWeight: 700, fontSize: 14, marginBottom: 4 }}>
                        Same Wi-Fi
                      </div>
                      <div className="muted-text">Share to devices on your Wi-Fi</div>
                    </button>

                    <button
                      type="button"
                      className="bento-card"
                      style={{ textAlign: 'left', cursor: 'pointer', border: '1px solid var(--card-border)' }}
                      onClick={openHotspotTab}
                    >
                      <div className="icon-badge" style={{ marginBottom: 14 }}>
                        <Sparkles size={15} />
                      </div>
                      <div style={{ fontWeight: 700, fontSize: 14, marginBottom: 4 }}>
                        PC Hotspot
                      </div>
                      <div className="muted-text">Direct connection without router</div>
                    </button>

                    <div className="bento-card">
                      <div className="icon-badge" style={{ marginBottom: 14 }}>
                        <ShieldCheck size={15} />
                      </div>
                      <div style={{ fontWeight: 700, fontSize: 14, marginBottom: 4 }}>
                        PIN Lock
                      </div>
                      <div className="muted-text">
                        {settings.requirePin ? '6-digit code active' : 'PIN disabled'}
                      </div>
                    </div>

                    <div className="bento-card">
                      <div className="icon-badge blue" style={{ marginBottom: 14 }}>
                        <Monitor size={15} />
                      </div>
                      <div style={{ fontWeight: 700, fontSize: 14, marginBottom: 4 }}>
                        {sources.length} Sources
                      </div>
                      <div className="muted-text">Screens &amp; open apps ready</div>
                    </div>
                  </div>

                  {/* Picture Quality Ring Card */}
                  <div className="bento-card">
                    <div className="card-title-row">
                      <div className="icon-badge">
                        <Sun size={15} />
                      </div>
                      <h2 className="card-heading">Picture Quality</h2>
                    </div>

                    <div className="seg-pills">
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

                    <div style={{ display: 'grid', placeItems: 'center', margin: '10px 0' }}>
                      <svg width="116" height="116" viewBox="0 0 110 110">
                        <circle
                          cx="55"
                          cy="55"
                          r="42"
                          fill="none"
                          stroke="rgba(148,163,184,0.2)"
                          strokeWidth="10"
                        />
                        <circle
                          cx="55"
                          cy="55"
                          r="42"
                          fill="none"
                          stroke="#f59e0b"
                          strokeWidth="10"
                          strokeLinecap="round"
                          strokeDasharray={ringCircumference}
                          strokeDashoffset={ringOffset}
                          transform="rotate(-90 55 55)"
                          style={{ transition: 'stroke-dashoffset 0.5s var(--ease-apple)' }}
                        />
                        <text
                          x="55"
                          y="53"
                          textAnchor="middle"
                          fill="currentColor"
                          fontSize="20"
                          fontWeight="800"
                        >
                          {qualityPercent}%
                        </text>
                        <text
                          x="55"
                          y="70"
                          textAnchor="middle"
                          fill="var(--muted)"
                          fontSize="10"
                        >
                          Clarity
                        </text>
                      </svg>
                    </div>
                  </div>

                  {/* Quick Start Card */}
                  <div
                    className="bento-card"
                    style={{ display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }}
                  >
                    <div>
                      <div className="card-title-row">
                        <div className="icon-badge blue">
                          <Monitor size={15} />
                        </div>
                        <h2 className="card-heading">Quick Share</h2>
                      </div>
                      <p className="muted-text" style={{ marginBottom: 16 }}>
                        Start sharing your screen to any Android phone or laptop nearby using a QR
                        code or short link.
                      </p>
                    </div>

                    <div>
                      <div
                        className="bento-card"
                        style={{
                          padding: '12px 14px',
                          marginBottom: 14,
                          borderRadius: 16,
                        }}
                      >
                        <div style={{ fontWeight: 700, fontSize: 13 }}>
                          {streamer.session ? 'Session Active' : 'Ready to Share'}
                        </div>
                        <div className="muted-text">
                          {streamer.session
                            ? `Link: ${streamer.session.viewerUrl}`
                            : QUALITY_PROFILES[initialQuality].description}
                        </div>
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
                  sources={filteredSources}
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
          </main>
        </div>

        {/* Bottom Floating Pill Dock */}
        <div className="bottom-dock-wrap">
          <nav className="bottom-dock" aria-label="Quick navigation">
            <button
              type="button"
              className={`dock-pill ${tab === 'dashboard' ? 'active' : ''}`}
              onClick={() => setTab('dashboard')}
            >
              Home
            </button>
            <button
              type="button"
              className={`dock-pill ${tab === 'share' && mode !== 'hotspot' ? 'active' : ''}`}
              onClick={() => {
                setMode('wifi');
                void refreshSources();
                setTab('share');
              }}
            >
              {streamer.session ? 'Live Session' : 'Share Screen'}
            </button>
            <button
              type="button"
              className={`dock-pill ${tab === 'share' && mode === 'hotspot' ? 'active' : ''}`}
              onClick={openHotspotTab}
            >
              Hotspot
            </button>
            <button
              type="button"
              className={`dock-pill ${tab === 'settings' ? 'active' : ''}`}
              onClick={() => setTab('settings')}
            >
              Preferences
            </button>
          </nav>

          <button
            type="button"
            className="dock-plus"
            title="Start Sharing"
            onClick={() => {
              void refreshSources();
              setTab('share');
            }}
          >
            <Plus size={18} />
          </button>
        </div>
      </div>
    </div>
  );
}
