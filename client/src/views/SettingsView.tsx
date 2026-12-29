import React, { useState } from "react";
import { RefreshCw, Wifi, WifiOff } from "lucide-react";
import { SegmentedControl } from "../components/SegmentedControl";
import { TactileButton } from "../components/TactileButton";
import { checkServerHealth } from "../lib/socket";
import { DEFAULT_CAST_APP_ID, DEFAULT_SERVER_URL, type AppSettings } from "../lib/storage";

export const SettingsView: React.FC<{
  settings: AppSettings;
  serverOnline: boolean;
  onUpdate: (next: AppSettings) => void;
  onServerStatusChange: (online: boolean) => void;
}> = ({ settings, serverOnline, onUpdate, onServerStatusChange }) => {
  const [urlInput, setUrlInput] = useState(settings.serverUrl);
  const [castIdInput, setCastIdInput] = useState(settings.castAppId);
  const [testing, setTesting] = useState(false);

  const testConnection = async () => {
    setTesting(true);
    const clean = urlInput.trim().replace(/\/+$/, "") || DEFAULT_SERVER_URL;
    onUpdate({ ...settings, serverUrl: clean });
    const ok = await checkServerHealth(clean);
    onServerStatusChange(ok);
    setTesting(false);
  };

  return (
    <div className="space-y-4">
      <div className="arcade-card p-4 space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="font-display font-bold text-base">Multiplayer Server-URL</h2>
          <span
            className="inline-flex items-center gap-1 text-xs font-bold"
            style={{ color: serverOnline ? "#00e676" : "#ff5a82" }}
          >
            {serverOnline ? <Wifi className="w-4 h-4" /> : <WifiOff className="w-4 h-4" />}
            {serverOnline ? "Bereikbaar" : "Niet bereikbaar"}
          </span>
        </div>

        <input
          type="url"
          value={urlInput}
          onChange={(e) => setUrlInput(e.target.value)}
          placeholder={DEFAULT_SERVER_URL}
          className="w-full px-3.5 py-2.5 rounded-xl border text-sm font-semibold outline-none"
          style={{
            backgroundColor: "var(--bg-input)",
            borderColor: "var(--border-glass)",
            color: "var(--text-primary)"
          }}
        />

        <div className="flex gap-2">
          <TactileButton variant="cyan" className="flex-1" onClick={testConnection} disabled={testing}>
            <RefreshCw className={`w-4 h-4 ${testing ? "animate-spin" : ""}`} />
            {testing ? "Testen..." : "Opslaan & Testen"}
          </TactileButton>
          <TactileButton
            variant="neutral"
            onClick={() => {
              setUrlInput(DEFAULT_SERVER_URL);
              onUpdate({ ...settings, serverUrl: DEFAULT_SERVER_URL });
            }}
          >
            Standaard
          </TactileButton>
        </div>
      </div>

      <div className="arcade-card p-4 space-y-4">
        <div>
          <p className="text-xs font-bold mb-2" style={{ color: "var(--text-muted)" }}>Thema</p>
          <SegmentedControl
            accent="#00d4ff"
            value={settings.theme}
            onChange={(theme) => onUpdate({ ...settings, theme })}
            options={[
              { value: "dark", label: "Arcade Dark" },
              { value: "light", label: "Light Mode" }
            ]}
          />
        </div>

        <div className="flex items-center justify-between">
          <span className="text-sm font-bold">Geluidseffecten</span>
          <SegmentedControl
            accent="#00d4ff"
            value={settings.soundEnabled ? "on" : "off"}
            onChange={(v) => onUpdate({ ...settings, soundEnabled: v === "on" })}
            options={[
              { value: "on", label: "Aan" },
              { value: "off", label: "Uit" }
            ]}
          />
        </div>

        <div className="flex items-center justify-between">
          <span className="text-sm font-bold">Trillingen (Haptics)</span>
          <SegmentedControl
            accent="#00d4ff"
            value={settings.hapticsEnabled ? "on" : "off"}
            onChange={(v) => onUpdate({ ...settings, hapticsEnabled: v === "on" })}
            options={[
              { value: "on", label: "Aan" },
              { value: "off", label: "Uit" }
            ]}
          />
        </div>
      </div>

      <div className="arcade-card p-4 space-y-2.5">
        <h2 className="font-display font-bold text-sm">Google Cast App ID</h2>
        <p className="text-[11px]" style={{ color: "var(--text-muted)" }}>
          Standaard: {DEFAULT_CAST_APP_ID} (wijzigingen gelden na herstart van de app)
        </p>
        <div className="flex gap-2">
          <input
            type="text"
            value={castIdInput}
            onChange={(e) => setCastIdInput(e.target.value.toUpperCase())}
            placeholder={DEFAULT_CAST_APP_ID}
            className="flex-1 px-3 py-2 rounded-xl border text-xs font-bold tracking-wider uppercase outline-none"
            style={{
              backgroundColor: "var(--bg-input)",
              borderColor: "var(--border-glass)",
              color: "var(--text-primary)"
            }}
          />
          <TactileButton
            variant="neutral"
            onClick={() => {
              const clean = castIdInput.trim().toUpperCase() || DEFAULT_CAST_APP_ID;
              setCastIdInput(clean);
              onUpdate({ ...settings, castAppId: clean });
            }}
          >
            Opslaan
          </TactileButton>
        </div>
      </div>
    </div>
  );
};
