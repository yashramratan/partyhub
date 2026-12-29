export const DEFAULT_SERVER_URL = "https://party.yashr.nl";
export const DEFAULT_CAST_APP_ID = "47140D99";

export interface AppSettings {
  theme: "dark" | "light";
  soundEnabled: boolean;
  hapticsEnabled: boolean;
  serverUrl: string;
  hostName: string;
  castAppId: string;
}

const SETTINGS_KEY = "partyhub_settings_v1";
const CUSTOM_PREFIX = "partyhub_custom_";
const HIGHSCORES_KEY = "partyhub_highscores_v1";

export function loadSettings(): AppSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (!raw) {
      return {
        theme: "dark",
        soundEnabled: true,
        hapticsEnabled: true,
        serverUrl: DEFAULT_SERVER_URL,
        hostName: "Host",
        castAppId: DEFAULT_CAST_APP_ID
      };
    }
    const parsed = JSON.parse(raw);
    return {
      theme: parsed.theme === "light" ? "light" : "dark",
      soundEnabled: parsed.soundEnabled ?? true,
      hapticsEnabled: parsed.hapticsEnabled ?? true,
      serverUrl: typeof parsed.serverUrl === "string" && parsed.serverUrl.trim()
        ? parsed.serverUrl.trim().replace(/\/+$/, "")
        : DEFAULT_SERVER_URL,
      hostName: typeof parsed.hostName === "string" && parsed.hostName.trim()
        ? parsed.hostName.trim().slice(0, 20)
        : "Host",
      castAppId: typeof parsed.castAppId === "string" && parsed.castAppId.trim()
        ? parsed.castAppId.trim().toUpperCase()
        : DEFAULT_CAST_APP_ID
    };
  } catch {
    return {
      theme: "dark",
      soundEnabled: true,
      hapticsEnabled: true,
      serverUrl: DEFAULT_SERVER_URL,
      hostName: "Host",
      castAppId: DEFAULT_CAST_APP_ID
    };
  }
}

export function saveSettings(settings: AppSettings): void {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
    document.documentElement.setAttribute("data-theme", settings.theme);
  } catch {
    // Ignore storage quota errors
  }
}

export function loadCustomItems<T>(gameId: string): T[] {
  try {
    const raw = localStorage.getItem(CUSTOM_PREFIX + gameId);
    return raw ? (JSON.parse(raw) as T[]) : [];
  } catch {
    return [];
  }
}

export function saveCustomItems<T>(gameId: string, items: T[]): void {
  try {
    localStorage.setItem(CUSTOM_PREFIX + gameId, JSON.stringify(items));
  } catch {
    // Ignore
  }
}

export interface SoloHighscores {
  solo60: number;
  solo90: number;
}

export function loadHighscores(): SoloHighscores {
  try {
    const raw = localStorage.getItem(HIGHSCORES_KEY);
    if (!raw) return { solo60: 0, solo90: 0 };
    const p = JSON.parse(raw);
    return { solo60: Number(p.solo60) || 0, solo90: Number(p.solo90) || 0 };
  } catch {
    return { solo60: 0, solo90: 0 };
  }
}

export function updateSoloHighscore(durationSec: 60 | 90, score: number): boolean {
  const current = loadHighscores();
  const key = durationSec === 90 ? "solo90" : "solo60";
  if (score > current[key]) {
    current[key] = score;
    localStorage.setItem(HIGHSCORES_KEY, JSON.stringify(current));
    return true;
  }
  return false;
}
