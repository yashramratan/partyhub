export type GameId =
  | "woordrush"
  | "pimpampet"
  | "headsup"
  | "infiltrant"
  | "blufquiz"
  | "mostlikely"
  | "pubquiz"
  | "wavelength"
  | "tekenraad"
  | "schattingen"
  | "mememaker"
  | "galgje";

export interface GameMeta {
  id: GameId;
  title: string;
  subtitle: string;
  modeTag: "Offline · 1 telefoon" | "Online · Eigen telefoon + TV" | "Hybride · Offline & Online";
  filterGroup: "offline" | "online";
  playersLabel: string;
  accent: string;
  isOnlineCapable: boolean;
  isOfflineCapable: boolean;
}

export const GAMES_META: GameMeta[] = [
  {
    id: "woordrush",
    title: "30 Seconds",
    subtitle: "Raad zoveel mogelijk van de 5 begrippen in 30 seconden!",
    modeTag: "Offline · 1 telefoon",
    filterGroup: "offline",
    playersLabel: "4+ spelers",
    accent: "#3b82f6",
    isOnlineCapable: false,
    isOfflineCapable: true
  },
  {
    id: "pimpampet",
    title: "Pim Pam Pet",
    subtitle: "Draai de letter en roep of buzz als eerste het juiste antwoord!",
    modeTag: "Hybride · Offline & Online",
    filterGroup: "offline",
    playersLabel: "2–12 spelers",
    accent: "#f97316",
    isOnlineCapable: true,
    isOfflineCapable: true
  },
  {
    id: "headsup",
    title: "Guess Who",
    subtitle: "Houd de telefoon op je voorhoofd en swipe of tik!",
    modeTag: "Offline · 1 telefoon",
    filterGroup: "offline",
    playersLabel: "2+ spelers",
    accent: "#06b6d4",
    isOnlineCapable: false,
    isOfflineCapable: true
  },
  {
    id: "galgje",
    title: "Galgje",
    subtitle: "Raad het geheime woord letter voor letter voordat de galg compleet is.",
    modeTag: "Hybride · Offline & Online",
    filterGroup: "offline",
    playersLabel: "2+ spelers",
    accent: "#14b8a6",
    isOnlineCapable: true,
    isOfflineCapable: true
  },
  {
    id: "schattingen",
    title: "Schattingen",
    subtitle: "Hoe goed schat jij jaartallen, afstanden en records in?",
    modeTag: "Hybride · Offline & Online",
    filterGroup: "offline",
    playersLabel: "2+ spelers",
    accent: "#84cc16",
    isOnlineCapable: true,
    isOfflineCapable: true
  },
  {
    id: "tekenraad",
    title: "Teken & Raad",
    subtitle: "Teken live richting de TV in Skribbl of ontmasker de Nep-Kunstenaar!",
    modeTag: "Online · Eigen telefoon + TV",
    filterGroup: "online",
    playersLabel: "3+ spelers",
    accent: "#0ea5e9",
    isOnlineCapable: true,
    isOfflineCapable: false
  },
  {
    id: "mememaker",
    title: "Meme Maker",
    subtitle: "Bedenk de grappigste caption bij bekende templates of eigen foto's.",
    modeTag: "Online · Eigen telefoon + TV",
    filterGroup: "online",
    playersLabel: "3+ spelers",
    accent: "#f43f5e",
    isOnlineCapable: true,
    isOfflineCapable: false
  },
  {
    id: "infiltrant",
    title: "Imposter",
    subtitle: "Ontmasker de Imposter of speel Undercover met een verwant woord.",
    modeTag: "Hybride · Offline & Online",
    filterGroup: "online",
    playersLabel: "3+ spelers",
    accent: "#ef4444",
    isOnlineCapable: true,
    isOfflineCapable: true
  },
  {
    id: "blufquiz",
    title: "Bluf-Quiz",
    subtitle: "Verzin een geloofwaardige leugen en laat anderen erin trappen.",
    modeTag: "Online · Eigen telefoon + TV",
    filterGroup: "online",
    playersLabel: "3+ spelers",
    accent: "#f59e0b",
    isOnlineCapable: true,
    isOfflineCapable: false
  },
  {
    id: "mostlikely",
    title: "Wie zou het eerst...",
    subtitle: "Stem anoniem online of geef de tikkende tijdbom door in de kring!",
    modeTag: "Hybride · Offline & Online",
    filterGroup: "online",
    playersLabel: "3+ spelers",
    accent: "#d946ef",
    isOnlineCapable: true,
    isOfflineCapable: true
  },
  {
    id: "pubquiz",
    title: "Pubquiz",
    subtitle: "Snelle buzzer-rondes en meerkeuzevragen op de TV.",
    modeTag: "Online · Eigen telefoon + TV",
    filterGroup: "online",
    playersLabel: "2+ spelers",
    accent: "#eab308",
    isOnlineCapable: true,
    isOfflineCapable: false
  },
  {
    id: "wavelength",
    title: "Wavelength",
    subtitle: "Geef één hint tussen twee uitersten en mik op de kern!",
    modeTag: "Hybride · Offline & Online",
    filterGroup: "online",
    playersLabel: "2+ spelers",
    accent: "#10b981",
    isOnlineCapable: true,
    isOfflineCapable: true
  }
];
