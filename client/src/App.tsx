import React, { useCallback, useEffect, useState } from "react";
import { StatusBar, Style } from "@capacitor/status-bar";
import type { Socket } from "socket.io-client";
import { ArcadeShell } from "./components/ArcadeShell";
import { BlufQuizGame } from "./games/blufquiz/BlufQuizGame";
import { HeadsUpGame } from "./games/headsup/HeadsUpGame";
import { InfiltrantGame } from "./games/infiltrant/InfiltrantGame";
import { MostLikelyGame } from "./games/mostlikely/MostLikelyGame";
import { PimPamPetGame } from "./games/pimpampet/PimPamPetGame";
import { PubQuizGame } from "./games/pubquiz/PubQuizGame";
import { WavelengthGame } from "./games/wavelength/WavelengthGame";
import { WoordRushGame } from "./games/woordrush/WoordRushGame";
import { sfx } from "./lib/audio";
import { GAMES_META, type GameId } from "./lib/gamesMeta";
import { haptics } from "./lib/haptics";
import { useKeepAwake } from "./lib/keepAwake";
import { checkServerHealth, createPartySocket, type HostSecretPayload, type RoomSnapshot } from "./lib/socket";
import { loadSettings, saveSettings, type AppSettings } from "./lib/storage";
import { HubHome } from "./views/HubHome";
import { ListsManagerView } from "./views/ListsManagerView";
import { PlayApp } from "./views/PlayApp";
import { SettingsView } from "./views/SettingsView";
import { TvApp } from "./views/TvApp";

export function App() {
  // Route /play and /tv directly for browser players and Smart TVs
  const pathname = window.location.pathname.toLowerCase();
  if (pathname.startsWith("/play")) return <PlayApp />;
  if (pathname.startsWith("/tv")) return <TvApp />;

  return <HostHubApp />;
}

const HostHubApp: React.FC = () => {
  const [settings, setSettings] = useState<AppSettings>(() => loadSettings());
  const [activeView, setActiveView] = useState<"home" | "settings" | "lists" | GameId>("home");
  const [listsInitialGame, setListsInitialGame] = useState<GameId>("woordrush");
  const [listsReturnGame, setListsReturnGame] = useState<GameId | null>(null);
  const [contentVersion, setContentVersion] = useState(0);
  const [serverOnline, setServerOnline] = useState<boolean>(false);
  const [socket, setSocket] = useState<Socket | null>(null);
  const [room, setRoom] = useState<RoomSnapshot | null>(null);
  const [hostSecret, setHostSecret] = useState<HostSecretPayload | null>(null);
  const [stickyBottom, setStickyBottom] = useState<React.ReactNode>(null);

  useKeepAwake(activeView !== "home" && activeView !== "settings" && activeView !== "lists");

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
    s.on("room_state", (snap: RoomSnapshot) => setRoom(snap));
    s.on("private_secret", (payload: { game: string; secret?: unknown; target?: number | null }) => {
      setHostSecret({ game: payload.game, data: payload.secret ?? payload.target ?? null });
    });
    return () => {
      s.disconnect();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [serverOnline, settings.serverUrl]);

  const ensureRoom = useCallback(() => {
    if (!socket || room) return;
    socket.emit("create_room", {}, (res: { ok: boolean; room?: RoomSnapshot }) => {
      if (res?.ok && res.room) setRoom(res.room);
    });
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

  const goBack = () => {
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
  };

  const openListsFor = (gameId: GameId, returnToGame = true) => {
    setListsInitialGame(gameId);
    setListsReturnGame(returnToGame ? gameId : null);
    setStickyBottom(null);
    setActiveView("lists");
  };

  return (
    <ArcadeShell
      title={shellTitle}
      subtitle={activeView === "home" ? "Jouw Arcade Partygame Hub" : activeMeta?.badge}
      accent={activeMeta?.accent}
      onBack={activeView !== "home" ? goBack : undefined}
      soundEnabled={settings.soundEnabled}
      onToggleSound={() => updateSettings({ ...settings, soundEnabled: !settings.soundEnabled })}
      theme={settings.theme}
      onToggleTheme={() =>
        updateSettings({ ...settings, theme: settings.theme === "dark" ? "light" : "dark" })
      }
      serverOnline={activeView === "home" || activeMeta?.isOnline ? serverOnline : undefined}
      stickyBottom={stickyBottom}
    >
      {activeView === "home" && (
        <HubHome
          serverOnline={serverOnline}
          onSelectGame={(id) => setActiveView(id)}
          onOpenSettings={() => setActiveView("settings")}
          onOpenLists={() => openListsFor("woordrush", false)}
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
    </ArcadeShell>
  );
};

export default App;
