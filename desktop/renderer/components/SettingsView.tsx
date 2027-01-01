import { useState, type FormEvent } from 'react';
import { QUALITY_PROFILES } from '@shared/constants';
import type { HostSettings, QualityProfileId } from '@shared/types';

interface SettingsViewProps {
  settings: HostSettings;
  onSave: (next: Partial<HostSettings>) => Promise<void>;
}

export function SettingsView({ settings, onSave }: SettingsViewProps) {
  const [port, setPort] = useState(settings.port);
  const [maxViewers, setMaxViewers] = useState(settings.maxViewers);
  const [defaultProfile, setDefaultProfile] = useState<QualityProfileId>(
    settings.defaultQualityProfile
  );
  const [autoAdaptive, setAutoAdaptive] = useState(settings.autoAdaptiveQuality);
  const [requirePin, setRequirePin] = useState(settings.requirePin);
  const [timeoutMinutes, setTimeoutMinutes] = useState(settings.sessionTimeoutMinutes);
  const [relayUrl, setRelayUrl] = useState(settings.relayUrl);
  const [turnUrl, setTurnUrl] = useState(settings.turnUrl);
  const [turnUsername, setTurnUsername] = useState(settings.turnUsername);
  const [turnCredential, setTurnCredential] = useState(settings.turnCredential);
  const [saved, setSaved] = useState(false);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    await onSave({
      port,
      maxViewers,
      defaultQualityProfile: defaultProfile,
      autoAdaptiveQuality: autoAdaptive,
      requirePin,
      sessionTimeoutMinutes: timeoutMinutes,
      relayUrl,
      turnUrl,
      turnUsername,
      turnCredential,
    });
    setSaved(true);
    setTimeout(() => setSaved(false), 2000);
  };

  return (
    <div className="panel-animate">
      <div className="page-header">
        <div>
          <h1>Preferences</h1>
          <p className="muted-text">
            Customize connection, security, and default picture quality.
          </p>
        </div>
      </div>

      <form className="bento-card" style={{ maxWidth: 560 }} onSubmit={handleSubmit}>
        <div className="field-group">
          <label htmlFor="set-port">Connection Port (default 8080)</label>
          <input
            id="set-port"
            type="number"
            min={1024}
            max={65535}
            value={port}
            onChange={(e) => setPort(Number(e.target.value))}
          />
        </div>

        <div className="field-group">
          <label htmlFor="set-viewers">Maximum Connected Devices (1–5)</label>
          <input
            id="set-viewers"
            type="number"
            min={1}
            max={5}
            value={maxViewers}
            onChange={(e) => setMaxViewers(Number(e.target.value))}
          />
        </div>

        <div className="field-group">
          <label htmlFor="set-profile">Default Picture Quality</label>
          <select
            id="set-profile"
            value={defaultProfile}
            onChange={(e) => setDefaultProfile(e.target.value as QualityProfileId)}
          >
            {Object.values(QUALITY_PROFILES).map((p) => (
              <option key={p.id} value={p.id}>
                {p.label} — {p.description}
              </option>
            ))}
          </select>
        </div>

        <div className="field-group">
          <label htmlFor="set-timeout">Auto-stop Sharing After (minutes)</label>
          <input
            id="set-timeout"
            type="number"
            min={5}
            max={720}
            value={timeoutMinutes}
            onChange={(e) => setTimeoutMinutes(Number(e.target.value))}
          />
        </div>

        <div className="field-group">
          <label htmlFor="set-relay">Direct Stream Relay URL (for Internet Sharing)</label>
          <input
            id="set-relay"
            type="url"
            value={relayUrl}
            onChange={(e) => setRelayUrl(e.target.value)}
            placeholder="https://your-relay.example.com"
          />
        </div>

        <div className="field-group">
          <label htmlFor="set-turn-url">TURN Server URL (Optional — fixes mobile/CGNAT black screen)</label>
          <input
            id="set-turn-url"
            type="text"
            value={turnUrl}
            onChange={(e) => setTurnUrl(e.target.value)}
            placeholder="turn:turn.cloudflare.com:3478?transport=udp"
          />
        </div>

        <div className="grid-2">
          <div className="field-group">
            <label htmlFor="set-turn-user">TURN Username</label>
            <input
              id="set-turn-user"
              type="text"
              value={turnUsername}
              onChange={(e) => setTurnUsername(e.target.value)}
              placeholder="Optional"
            />
          </div>
          <div className="field-group">
            <label htmlFor="set-turn-cred">TURN Credential</label>
            <input
              id="set-turn-cred"
              type="password"
              value={turnCredential}
              onChange={(e) => setTurnCredential(e.target.value)}
              placeholder="Optional"
            />
          </div>
        </div>

        <div className="field-group">
          <label style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <input
              type="checkbox"
              style={{ width: 'auto' }}
              checked={autoAdaptive}
              onChange={(e) => setAutoAdaptive(e.target.checked)}
            />
            Auto-adjust quality on slow Wi-Fi
          </label>
        </div>

        <div className="field-group">
          <label style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <input
              type="checkbox"
              style={{ width: 'auto' }}
              checked={requirePin}
              onChange={(e) => setRequirePin(e.target.checked)}
            />
            Require 6-digit code to join (recommended)
          </label>
        </div>

        <button type="submit" className="btn btn-primary">
          {saved ? 'Saved!' : 'Save Preferences'}
        </button>
      </form>
    </div>
  );
}
