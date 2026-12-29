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
    title: "WoordRush",
    subtitle: "30 Seconds in teams! 5 begrippen per kaart, razendsnel raden.",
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
    title: "Voorhoofd-Raadspel",
    subtitle: "Houd de telefoon op je voorhoofd en kantel voor Goed of Pas!",
    accent: "#00e676",
    badge: "Offline · 1 telefoon",
    isOnline: false
  },
  {
    id: "infiltrant",
    title: "De Infiltrant",
    subtitle: "Spyfall & Undercover: ontmasker wie de geheime locatie niet kent.",
    accent: "#ff3d6e",
    badge: "Online · Eigen telefoon + TV",
    isOnline: true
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
    subtitle: "Stem anoniem op je vrienden en bekijk het live staafdiagram op TV.",
    accent: "#ec4899",
    badge: "Online · Eigen telefoon + TV",
    isOnline: true
  },
  {
    id: "pubquiz",
    title: "Buzzer Pubquiz",
    subtitle: "Meerkeuze of open vragen met live buzzer-lock en tussenstand.",
    accent: "#3b82f6",
    badge: "Online · Eigen telefoon + TV",
    isOnline: true
  },
  {
    id: "wavelength",
    title: "Op Eén Lijn",
    subtitle: "Geef één hint tussen twee uitersten en zet de wijzer op de schaal.",
    accent: "#14b8a6",
    badge: "Online · Eigen telefoon + TV",
    isOnline: true
  }
];
