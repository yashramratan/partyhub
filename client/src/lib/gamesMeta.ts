export type GameId =
  | "woordrush"
  | "pimpampet"
  | "headsup"
  | "infiltrant"
  | "blufquiz"
  | "mostlikely"
  | "pubquiz"
  | "wavelength";

export interface GameMeta {
  id: GameId;
  title: string;
  subtitle: string;
  accent: string;
  badge: string;
  isOnline: boolean;
  isHybrid?: boolean;
}

export const GAMES_META: GameMeta[] = [
  {
    id: "woordrush",
    title: "30 Seconds",
    subtitle: "In teams racen tegen de klok! 5 begrippen per kaart, razendsnel raden.",
    accent: "#00d4ff",
    badge: "Offline · 1 telefoon",
    isOnline: false
  },
  {
    id: "pimpampet",
    title: "Pim Pam Pet",
    subtitle: "Draai de schijf! Klassiek, Tijdbom, Eliminatie, Solo & Online Party.",
    accent: "#ffaa00",
    badge: "Hybride · Lokaal + Online",
    isOnline: true,
    isHybrid: true
  },
  {
    id: "headsup",
    title: "Guess Who",
    subtitle: "Houd de telefoon horizontaal op je voorhoofd en kantel of swipe!",
    accent: "#00e676",
    badge: "Offline · 1 telefoon",
    isOnline: false
  },
  {
    id: "infiltrant",
    title: "Imposter",
    subtitle: "Spyfall & Undercover: ontmasker de Imposter — online of op 1 telefoon.",
    accent: "#ff3d6e",
    badge: "Hybride · Lokaal + Online",
    isOnline: true,
    isHybrid: true
  },
  {
    id: "blufquiz",
    title: "Bluf-Quiz",
    subtitle: "Verzin geloofwaardige nep-antwoorden en trap niet in die van anderen!",
    accent: "#a855f7",
    badge: "Online · Eigen telefoon + TV",
    isOnline: true
  },
  {
    id: "mostlikely",
    title: "Wie zou het eerst...",
    subtitle: "Stem anoniem via /play + TV óf speel de hilarische Offline Tijdbom!",
    accent: "#ec4899",
    badge: "Hybride · Lokaal + Online",
    isOnline: true,
    isHybrid: true
  },
  {
    id: "pubquiz",
    title: "Pubquiz",
    subtitle: "Meerkeuze of open vragen met live buzzer-lock en tussenstand.",
    accent: "#3b82f6",
    badge: "Online · Eigen telefoon + TV",
    isOnline: true
  },
  {
    id: "wavelength",
    title: "Wavelength",
    subtitle: "Thema's, Groepsmodus, 1v1-duels én Offline Pass & Play op één schaal.",
    accent: "#14b8a6",
    badge: "Hybride · Lokaal + Online",
    isOnline: true,
    isHybrid: true
  }
];
