import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

function loadJson<T>(filename: string): T {
  const candidates = [
    path.join(__dirname, "content", filename),
    path.join(__dirname, "..", "src", "content", filename)
  ];
  for (const file of candidates) {
    if (fs.existsSync(file)) {
      return JSON.parse(fs.readFileSync(file, "utf8")) as T;
    }
  }
  throw new Error(`Missing content file: ${filename}`);
}

export interface PimPamPetItem {
  id: string;
  text: string;
  category: string;
}

export interface InfiltrantItem {
  id: string;
  location: string;
  undercoverWord: string;
  category: string;
}

export interface BlufQuizItem {
  id: string;
  prompt: string;
  realAnswer: string;
  category: string;
}

export interface MostLikelyItem {
  id: string;
  prompt: string;
  category: string;
}

export interface PubQuizItem {
  id: string;
  category: string;
  question: string;
  answer: string;
  options?: string[];
}

export interface WavelengthItem {
  id: string;
  theme: string;
  left: string;
  right: string;
}

export interface TekenRaadItem {
  id: string;
  word: string;
  category: string;
}

export interface SchattingenItem {
  id: string;
  question: string;
  answer: number;
  unit?: string;
  category: string;
}

export interface GalgjeItem {
  id: string;
  word: string;
  category: string;
}

export const CONTENT = {
  pimpampet: loadJson<PimPamPetItem[]>("pimpampet.json"),
  infiltrant: loadJson<InfiltrantItem[]>("infiltrant.json"),
  blufquiz: loadJson<BlufQuizItem[]>("blufquiz.json"),
  mostlikely: loadJson<MostLikelyItem[]>("mostlikely.json"),
  pubquiz: loadJson<PubQuizItem[]>("pubquiz.json"),
  wavelength: loadJson<WavelengthItem[]>("wavelength.json"),
  tekenraad: loadJson<TekenRaadItem[]>("tekenraad.json"),
  schattingen: loadJson<SchattingenItem[]>("schattingen.json"),
  galgje: loadJson<GalgjeItem[]>("galgje.json")
};

export function pickRandom<T>(items: T[], excludeIds: Set<string> = new Set()): T {
  const pool = items.filter((item) => {
    const id = (item as { id?: string }).id;
    return !id || !excludeIds.has(id);
  });
  const source = pool.length > 0 ? pool : items;
  return source[Math.floor(Math.random() * source.length)];
}
