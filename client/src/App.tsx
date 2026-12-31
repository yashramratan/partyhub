import React, { useCallback, useEffect, useState } from "react";
import { App as CapApp } from "@capacitor/app";
import { Capacitor } from "@capacitor/core";
import { StatusBar, Style } from "@capacitor/status-bar";
import { AlertTriangle, Cast } from "lucide-react";
import type { Socket } from "socket.io-client";
import { ArcadeShell } from "./components/ArcadeShell";
import { TactileButton } from "./components/TactileButton";
import { BlufQuizGame } from "./games/blufquiz/BlufQuizGame";
import { HeadsUpGame } from "./games/headsup/HeadsUpGame";
import { InfiltrantGame } from "./games/infiltrant/InfiltrantGame";
import { MostLikelyGame } from "./games/mostlikely/MostLikelyGame";
import { PimPamPetGame } from "./games/pimpampet/PimPamPetGame";
import { PubQuizGame } from "./games/pubquiz/PubQuizGame";
import { WavelengthGame } from "./games/wavelength/WavelengthGame";
import { WoordRushGame } from "./games/woordrush/WoordRushGame";
import { TekenRaadGame } from "./games/tekenraad/TekenRaadGame";
import { SchattingenGame } from "./games/schattingen/SchattingenGame";
import { MemeMakerGame } from "./games/mememaker/MemeMakerGame";
import { GalgjeGame } from "./games/galgje/GalgjeGame";
import { sfx } from "./lib/audio";
import { usePartyCast } from "./lib/cast";
import { GAMES_META, type GameId } from "./lib/gamesMeta";
import { haptics } from "./lib/haptics";
import { useKeepAwake } from "./lib/keepAwake";
import {
  checkServerHealth,
  CLIENT_PROTOCOL_VERSION,
  createPartySocket,
  type HostSecretPayload,
  type RoomSnapshot,
  type ServerInfo
} from "./lib/socket";
import { loadSettings, saveSettings, type AppSettings } from "./lib/storage";
import { HubHome } from "./views/HubHome";
import { ListsManagerView } from "./views/ListsManagerView";
import { PlayApp } from "./views/PlayApp";
import { SettingsView } from "./views/SettingsView";
import { TvApp } from "./views/TvApp";

const LS_HOST_ROOM = "ph_host_room";
const LS_HOST_TOKEN = "ph_host_token";

function isTvOrDesktopBrowser(): boolean {
  if (Capacitor.isNativePlatform()) return false;
  const ua = navigator.userAgent || "";
  const isSmartTv = /SmartTV|Tizen|Web0S|WebOS|BRAVIA|AndroidTV|GoogleTV|AppleTV|Roku|Viera|CrKey/i.test(ua);
  if (isSmartTv) return true;
  const wideViewport = window.innerWidth >= 1024;
  const coarsePointer = window.matchMedia?.("(pointer: coarse)")?.matches ?? false;
  return wideViewport && !coarsePointer;
}

export function App() {
  const pathname = window.location.pathname.toLowerCase();
  if (pathname.startsWith("/play")) return <PlayApp />;
  if (pathname.startsWith("/tv")) return <TvApp />;

  const search = new URLSearchParams(window.location.search);
  if (search.get("mode") === "hub") {
    sessionStorage.setItem("ph_force_hub", "1");
  } else if (
    !Capacitor.isNativePlatform() &&
    sessionStorage.getItem("ph_force_hub") !== "1" &&
    isTvOrDesktopBrowser()
  ) {
    window.history.replaceState(null, "", "/tv" + window.location.search);
    return <TvApp />;
  }

  return <HostHubApp />;
}

const HostHubApp: React.FC = () => {
  const [settings, setSettings] = useState<AppSettings>(() => loadSettings());
  const [activeView, setActiveView] = useState<"home" | "settings" | "lists" | "join" | GameId>("home");
  const [listsInitialGame, setListsInitialGame] = useState<GameId>("woordrush");
  const [listsReturnGame, setListsReturnGame] = useState<GameId | null>(null);
  const [contentVersion, setContentVersion] = useState(0);
  const [serverOnline, setServerOnline] = useState<boolean>(false);
  const [socket, setSocket] = useState<Socket | null>(null);
  const [room, setRoom] = useState<RoomSnapshot | null>(null);
  const [hostSecret, setHostSecret] = useState<HostSecretPayload | null>(null);
  const [serverUpdateRequired, setServerUpdateRequired] = useState<string | null>(null);
  const [castBannerError, setCastBannerError] = useState<string | null>(null);
  const [confirmExitOpen, setConfirmExitOpen] = useState(false);
  const [stickyBottom, setStickyBottom] = useState<React.ReactNode>(null);

  useKeepAwake(activeView !== "home" && activeView !== "settings" && activeView !== "lists");
  const cast = usePartyCast(room?.code ?? null, settings.serverUrl, settings.castAppId);

  useEffect(() => {
    sfx.enabled = settings.soundEnabled;
    haptics.enabled = settings.hapticsEnabled;
    document.documentElement.setAttribute("data-theme", settings.theme);
    StatusBar.setStyle({ style: settings.theme === "dark" ? Style.Dark : Style.Light }).catch(() => {});
    StatusBar.setOverlaysWebView({ overlay: true }).catch(() => {});
  }, [settings]);

  useEffect(() => {
    let active = true;
    const check = async () => {
      const ok = await checkServerHealth(settings.serverUrl);
      if (active) setServerOnline(ok);
    };
    check();
    const id = setInterval(check, 20000);
    return () => {
      active = false;
      clearInterval(id);
    };
  }, [settings.serverUrl]);

  const attemptHostReconnect = useCallback((s: Socket) => {
    const code = localStorage.getItem(LS_HOST_ROOM);
    const hostToken = localStorage.getItem(LS_HOST_TOKEN);
    if (!code || !hostToken) return;
    s.emit(
      "host_reconnect",
      { code, hostToken },
      (res: { ok: boolean; room?: RoomSnapshot }) => {
        if (res?.ok && res.room) {
          setRoom(res.room);
        } else {
          localStorage.removeItem(LS_HOST_ROOM);
          localStorage.removeItem(LS_HOST_TOKEN);
        }
      }
    );
  }, []);

  useEffect(() => {
    if (!serverOnline) {
      socket?.disconnect();
      setSocket(null);
      setRoom(null);
      setHostSecret(null);
      return;
    }
    const s = createPartySocket(settings.serverUrl);
    setSocket(s);

    s.on("connect", () => {
      attemptHostReconnect(s);
    });
    s.on("server_info", (info: ServerInfo) => {
      if (info && info.minClientVersion > CLIENT_PROTOCOL_VERSION) {
        setServerUpdateRequired(info.serverVersion || "nieuwe versie");
      } else {
        setServerUpdateRequired(null);
      }
    });
    s.on("room_state", (snap: RoomSnapshot) => setRoom(snap));
    s.on("private_secret", (payload: { game: string; secret?: unknown; target?: number | null }) => {
      setHostSecret({ game: payload.game, data: payload.secret ?? payload.target ?? null });
    });

    const onVisibility = () => {
      if (document.visibilityState === "visible") {
        if (!s.connected) s.connect();
        else attemptHostReconnect(s);
      }
    };
    document.addEventListener("visibilitychange", onVisibility);

    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
      s.disconnect();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [serverOnline, settings.serverUrl]);

  const ensureRoom = useCallback(() => {
    if (!socket || room) return;
    const savedCode = localStorage.getItem(LS_HOST_ROOM);
    const savedToken = localStorage.getItem(LS_HOST_TOKEN);

    const createFresh = () => {
      socket.emit(
        "create_room",
        {},
        (res: { ok: boolean; hostToken?: string; room?: RoomSnapshot }) => {
          if (res?.ok && res.room) {
            if (res.hostToken) {
              localStorage.setItem(LS_HOST_ROOM, res.room.code);
              localStorage.setItem(LS_HOST_TOKEN, res.hostToken);
            }
            setRoom(res.room);
          }
        }
      );
    };

    if (savedCode && savedToken) {
      socket.emit(
        "host_reconnect",
        { code: savedCode, hostToken: savedToken },
        (res: { ok: boolean; room?: RoomSnapshot }) => {
          if (res?.ok && res.room) {
            setRoom(res.room);
          } else {
            localStorage.removeItem(LS_HOST_ROOM);
            localStorage.removeItem(LS_HOST_TOKEN);
            createFresh();
          }
        }
      );
    } else {
      createFresh();
    }
  }, [socket, room]);

  const kickPlayer = useCallback(
    (playerId: string) => {
      if (!socket || !room) return;
      socket.emit("kick_player", { code: room.code, playerId });
    },
    [socket, room]
  );

  const updateSettings = (next: AppSettings) => {
    setSettings(next);
    saveSettings(next);
  };

  const handleHostNameChange = useCallback(
    (name: string) => {
      const clean = name.trim().slice(0, 20) || "Host";
      setSettings((prev) => {
        const next = { ...prev, hostName: clean };
        saveSettings(next);
        return next;
      });
    },
    []
  );

  const handleToggleHostPlaying = useCallback(
    (playing: boolean, nameOverride?: string) => {
      if (!socket || !room) return;
      if (playing) {
        const clean = (nameOverride ?? settings.hostName).trim().slice(0, 20) || "Host";
        socket.emit(
          "host_join_player",
          { code: room.code, name: clean },
          (res: { ok: boolean; room?: RoomSnapshot }) => {
            if (res?.ok && res.room) setRoom(res.room);
          }
        );
      } else {
        setHostSecret(null);
        socket.emit(
          "host_leave_player",
          { code: room.code },
          (res: { ok: boolean; room?: RoomSnapshot }) => {
            if (res?.ok && res.room) setRoom(res.room);
          }
        );
      }
    },
    [socket, room, settings.hostName]
  );

  const hostPlayerId = room?.hostPlayerId && room.players.some((p) => p.id === room.hostPlayerId)
    ? room.hostPlayerId
    : null;

  const activeMeta = GAMES_META.find((g) => g.id === activeView);

  const shellTitle =
    activeView === "home"
      ? "PartyHub"
      : activeView === "settings"
      ? "Instellingen"
      : activeView === "lists"
      ? "Lijsten & Vragen"
      : activeMeta?.title ?? "PartyHub";

  const goBack = useCallback(() => {
    if (activeView === "lists" && listsReturnGame) {
      const target = listsReturnGame;
      setListsReturnGame(null);
      setActiveView(target);
      return;
    }
    if (room && socket && activeView !== "home" && activeView !== "settings" && activeView !== "lists") {
      socket.emit("select_game", { code: room.code, game: "lobby" });
    }
    setStickyBottom(null);
    setListsReturnGame(null);
    setActiveView("home");
  }, [activeView, listsReturnGame, room, socket]);

  // Android hardware / gesture back button handling
  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return;
    let cancelled = false;
    let handle: { remove: () => Promise<void> } | null = null;

    CapApp.addListener("backButton", () => {
      if (cancelled) return;
      if (confirmExitOpen) {
        setConfirmExitOpen(false);
        return;
      }
      if (activeView === "home") {
        CapApp.exitApp();
      } else if (activeView === "settings" || activeView === "lists" || activeView === "join") {
        goBack();
      } else {
        setConfirmExitOpen(true);
      }
    })
      .then((h) => {
        if (cancelled) h.remove();
        else handle = h;
      })
      .catch(() => {});

    return () => {
      cancelled = true;
      handle?.remove().catch(() => {});
    };
  }, [activeView, confirmExitOpen, goBack]);

  const castButton =
    cast.isNative && (activeMeta?.isOnlineCapable || Boolean(room)) ? (
      <button
        type="button"
        aria-label="Cast naar TV"
        title={cast.connected ? `Verbonden met ${cast.deviceName ?? "TV"}` : "Cast naar TV"}
        onClick={() => {
          sfx.tap();
          haptics.light();
          if (cast.available) {
            setCastBannerError(null);
            cast.openCastDialog();
          } else {
            setCastBannerError(
              cast.error || "Google Cast wordt geladen of is niet beschikbaar op dit toestel."
            );
          }
        }}
        className="w-10 h-10 rounded-xl flex items-center justify-center border cursor-pointer active:scale-95 transition-transform"
        style={{
          backgroundColor: cast.connected ? "rgba(0, 212, 255, 0.2)" : "var(--bg-card)",
          borderColor: cast.connected ? "#00d4ff" : "var(--border-glass)",
          color: cast.connected ? "#00d4ff" : "var(--text-primary)"
        }}
      >
        <Cast className="w-4 h-4" />
      </button>
    ) : null;

  const openListsFor = (gameId: GameId, returnToGame = true) => {
    setListsInitialGame(gameId);
    setListsReturnGame(returnToGame ? gameId : null);
    setStickyBottom(null);
    setActiveView("lists");
  };

  if (activeView === "join") {
    return (
      <PlayApp
        serverUrlOverride={settings.serverUrl}
        onBackToHub={() => setActiveView("home")}
      />
    );
  }

  return (
    <ArcadeShell
      title={shellTitle}
      subtitle={activeView === "home" ? "Jouw Arcade Partygame Hub" : activeMeta?.modeTag}
      accent={activeMeta?.accent}
      onBack={activeView !== "home" ? goBack : undefined}
      onOpenSettings={activeView === "home" ? () => setActiveView("settings") : undefined}
      wide={activeView === "home"}
      soundEnabled={settings.soundEnabled}
      onToggleSound={() => updateSettings({ ...settings, soundEnabled: !settings.soundEnabled })}
      theme={settings.theme}
      onToggleTheme={() =>
        updateSettings({ ...settings, theme: settings.theme === "dark" ? "light" : "dark" })
      }
      serverOnline={activeView === "home" || activeMeta?.isOnlineCapable ? serverOnline : undefined}
      rightSlot={castButton}
      stickyBottom={stickyBottom}
    >
      {serverUpdateRequired && (
        <div className="arcade-card p-3.5 mb-4 border-amber-500/50 bg-amber-500/15 flex items-center gap-3 text-xs">
          <AlertTriangle className="w-5 h-5 text-amber-400 shrink-0" />
          <div>
            <div className="font-bold text-amber-300">Nieuwe PartyHub-update beschikbaar (server v{serverUpdateRequired})</div>
            <div style={{ color: "var(--text-muted)" }}>
              Installeer de nieuwste APK voor volledige compatibiliteit.
            </div>
          </div>
        </div>
      )}

      {(castBannerError || cast.error) && (
        <div className="arcade-card p-3 mb-4 border-rose-500/40 bg-rose-500/10 flex items-center justify-between gap-3 text-xs">
          <span className="font-bold text-rose-300">{castBannerError || cast.error}</span>
          <button
            type="button"
            onClick={() => setCastBannerError(null)}
            className="font-bold text-rose-400 cursor-pointer shrink-0"
          >
            Sluit
          </button>
        </div>
      )}

      {confirmExitOpen && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="arcade-card p-5 max-w-sm w-full space-y-4 text-center">
            <h2 className="font-display text-xl font-bold">Spel verlaten?</h2>
            <p className="text-sm" style={{ color: "var(--text-muted)" }}>
              Weet je zeker dat je het spel wilt verlaten en terug wilt naar het menu?
            </p>
            <div className="grid grid-cols-2 gap-2.5">
              <TactileButton variant="neutral" onClick={() => setConfirmExitOpen(false)}>
                Annuleren
              </TactileButton>
              <TactileButton
                variant="coral"
                onClick={() => {
                  setConfirmExitOpen(false);
                  goBack();
                }}
              >
                Verlaten
              </TactileButton>
            </div>
          </div>
        </div>
      )}
      {activeView === "home" && (
        <HubHome
          serverOnline={serverOnline}
          onSelectGame={(id) => setActiveView(id)}
          onOpenLists={() => openListsFor("woordrush", false)}
          onJoinRoom={() => setActiveView("join")}
        />
      )}

      {activeView === "lists" && (
        <ListsManagerView
          initialGameId={listsInitialGame}
          onStoreChanged={() => setContentVersion((v) => v + 1)}
        />
      )}

      {activeView === "settings" && (
        <SettingsView
          settings={settings}
          serverOnline={serverOnline}
          onUpdate={updateSettings}
          onServerStatusChange={setServerOnline}
        />
      )}

      {activeView === "woordrush" && (
        <WoordRushGame
          contentVersion={contentVersion}
          onOpenLists={() => openListsFor("woordrush")}
          setStickyBottom={setStickyBottom}
        />
      )}

      {activeView === "pimpampet" && (
        <PimPamPetGame
          socket={socket}
          room={room}
          serverUrl={settings.serverUrl}
          serverOnline={serverOnline}
          onCreateOrEnsureRoom={ensureRoom}
          onKickPlayer={kickPlayer}
          hostPlayerId={hostPlayerId}
          hostName={settings.hostName}
          onHostNameChange={handleHostNameChange}
          onToggleHostPlaying={handleToggleHostPlaying}
          contentVersion={contentVersion}
          onOpenLists={() => openListsFor("pimpampet")}
          setStickyBottom={setStickyBottom}
        />
      )}

      {activeView === "headsup" && (
        <HeadsUpGame
          contentVersion={contentVersion}
          onOpenLists={() => openListsFor("headsup")}
          setStickyBottom={setStickyBottom}
        />
      )}

      {activeView === "infiltrant" && (
        <InfiltrantGame
          socket={socket}
          room={room}
          serverUrl={settings.serverUrl}
          serverOnline={serverOnline}
          onCreateOrEnsureRoom={ensureRoom}
          onKickPlayer={kickPlayer}
          hostPlayerId={hostPlayerId}
          hostSecret={hostSecret}
          hostName={settings.hostName}
          onHostNameChange={handleHostNameChange}
          onToggleHostPlaying={handleToggleHostPlaying}
          contentVersion={contentVersion}
          onOpenLists={() => openListsFor("infiltrant")}
          setStickyBottom={setStickyBottom}
        />
      )}

      {activeView === "blufquiz" && (
        <BlufQuizGame
          socket={socket}
          room={room}
          serverUrl={settings.serverUrl}
          serverOnline={serverOnline}
          onCreateOrEnsureRoom={ensureRoom}
          onKickPlayer={kickPlayer}
          hostPlayerId={hostPlayerId}
          hostName={settings.hostName}
          onHostNameChange={handleHostNameChange}
          onToggleHostPlaying={handleToggleHostPlaying}
          contentVersion={contentVersion}
          onOpenLists={() => openListsFor("blufquiz")}
          setStickyBottom={setStickyBottom}
        />
      )}

      {activeView === "mostlikely" && (
        <MostLikelyGame
          socket={socket}
          room={room}
          serverUrl={settings.serverUrl}
          serverOnline={serverOnline}
          onCreateOrEnsureRoom={ensureRoom}
          onKickPlayer={kickPlayer}
          hostPlayerId={hostPlayerId}
          hostName={settings.hostName}
          onHostNameChange={handleHostNameChange}
          onToggleHostPlaying={handleToggleHostPlaying}
          contentVersion={contentVersion}
          onOpenLists={() => openListsFor("mostlikely")}
          setStickyBottom={setStickyBottom}
        />
      )}

      {activeView === "pubquiz" && (
        <PubQuizGame
          socket={socket}
          room={room}
          serverUrl={settings.serverUrl}
          serverOnline={serverOnline}
          onCreateOrEnsureRoom={ensureRoom}
          onKickPlayer={kickPlayer}
          hostPlayerId={hostPlayerId}
          hostName={settings.hostName}
          onHostNameChange={handleHostNameChange}
          onToggleHostPlaying={handleToggleHostPlaying}
          contentVersion={contentVersion}
          onOpenLists={() => openListsFor("pubquiz")}
          setStickyBottom={setStickyBottom}
        />
      )}

      {activeView === "wavelength" && (
        <WavelengthGame
          socket={socket}
          room={room}
          serverUrl={settings.serverUrl}
          serverOnline={serverOnline}
          onCreateOrEnsureRoom={ensureRoom}
          onKickPlayer={kickPlayer}
          hostPlayerId={hostPlayerId}
          hostSecret={hostSecret}
          hostName={settings.hostName}
          onHostNameChange={handleHostNameChange}
          onToggleHostPlaying={handleToggleHostPlaying}
          contentVersion={contentVersion}
          onOpenLists={() => openListsFor("wavelength")}
          setStickyBottom={setStickyBottom}
        />
      )}

      {activeView === "tekenraad" && (
        <TekenRaadGame
          socket={socket}
          room={room}
          serverUrl={settings.serverUrl}
          serverOnline={serverOnline}
          onCreateOrEnsureRoom={ensureRoom}
          onKickPlayer={kickPlayer}
          hostPlayerId={hostPlayerId}
          hostSecret={hostSecret}
          hostName={settings.hostName}
          onHostNameChange={handleHostNameChange}
          onToggleHostPlaying={handleToggleHostPlaying}
          contentVersion={contentVersion}
          onOpenLists={() => openListsFor("tekenraad")}
          setStickyBottom={setStickyBottom}
        />
      )}

      {activeView === "schattingen" && (
        <SchattingenGame
          socket={socket}
          room={room}
          serverUrl={settings.serverUrl}
          serverOnline={serverOnline}
          onCreateOrEnsureRoom={ensureRoom}
          onKickPlayer={kickPlayer}
          hostPlayerId={hostPlayerId}
          hostName={settings.hostName}
          onHostNameChange={handleHostNameChange}
          onToggleHostPlaying={handleToggleHostPlaying}
          contentVersion={contentVersion}
          onOpenLists={() => openListsFor("schattingen")}
          setStickyBottom={setStickyBottom}
        />
      )}

      {activeView === "mememaker" && (
        <MemeMakerGame
          socket={socket}
          room={room}
          serverUrl={settings.serverUrl}
          serverOnline={serverOnline}
          onCreateOrEnsureRoom={ensureRoom}
          onKickPlayer={kickPlayer}
          hostPlayerId={hostPlayerId}
          hostName={settings.hostName}
          onHostNameChange={handleHostNameChange}
          onToggleHostPlaying={handleToggleHostPlaying}
          setStickyBottom={setStickyBottom}
        />
      )}

      {activeView === "galgje" && (
        <GalgjeGame
          socket={socket}
          room={room}
          serverUrl={settings.serverUrl}
          serverOnline={serverOnline}
          onCreateOrEnsureRoom={ensureRoom}
          onKickPlayer={kickPlayer}
          hostPlayerId={hostPlayerId}
          hostName={settings.hostName}
          onHostNameChange={handleHostNameChange}
          onToggleHostPlaying={handleToggleHostPlaying}
          contentVersion={contentVersion}
          onOpenLists={() => openListsFor("galgje")}
          setStickyBottom={setStickyBottom}
        />
      )}
    </ArcadeShell>
  );
};

export default App;
