import blufquizBuiltIn from "../content/blufquiz.json";
import headsupBuiltIn from "../content/headsup.json";
import infiltrantBuiltIn from "../content/infiltrant.json";
import mostlikelyBuiltIn from "../content/mostlikely.json";
import pimpampetBuiltIn from "../content/pimpampet.json";
import wavelengthBuiltIn from "../content/wavelength.json";
import woordrushBuiltIn from "../content/woordrush.json";
import packsBuiltIn from "../content/packs.json";
import tekenraadBuiltIn from "../content/tekenraad.json";
import schattingenBuiltIn from "../content/schattingen.json";
import galgjeBuiltIn from "../content/galgje.json";
import type { GameId } from "./gamesMeta";
import { loadCustomItems } from "./storage";

export interface WoordRushItem {
  id: string;
  word: string;
  category: string;
  isCustom?: boolean;
}

export interface PimPamPetContentItem {
  id: string;
  text: string;
  category: string;
  isCustom?: boolean;
}

export interface HeadsUpContentItem {
  id: string;
  word: string;
  category: string;
  isCustom?: boolean;
}

export interface InfiltrantContentItem {
  id: string;
  location: string;
  undercoverWord: string;
  category: string;
  isCustom?: boolean;
}

export interface BlufQuizContentItem {
  id: string;
  prompt: string;
  realAnswer: string;
  category: string;
  isCustom?: boolean;
}

export interface MostLikelyContentItem {
  id: string;
  prompt: string;
  category: string;
  isCustom?: boolean;
}

export interface WavelengthContentItem {
  id: string;
  theme: string;
  left: string;
  right: string;
  isCustom?: boolean;
}

export interface TekenRaadContentItem {
  id: string;
  word: string;
  category: string;
  isCustom?: boolean;
}

export interface SchattingenContentItem {
  id: string;
  question: string;
  answer: number;
  unit?: string;
  category: string;
  isCustom?: boolean;
}

export interface GalgjeContentItem {
  id: string;
  word: string;
  category: string;
  isCustom?: boolean;
}

export interface CustomItemsMap {
  woordrush: WoordRushItem[];
  pimpampet: PimPamPetContentItem[];
  headsup: HeadsUpContentItem[];
  infiltrant: InfiltrantContentItem[];
  blufquiz: BlufQuizContentItem[];
  mostlikely: MostLikelyContentItem[];
  wavelength: WavelengthContentItem[];
  tekenraad: TekenRaadContentItem[];
  schattingen: SchattingenContentItem[];
  galgje: GalgjeContentItem[];
  mememaker: never[];
}

export interface ContentStoreData {
  version: 2;
  disabledCategories: Partial<Record<GameId, string[]>>;
  deletedBuiltInIds?: Partial<Record<GameId, string[]>>;
  customItems: CustomItemsMap;
}

const STORE_KEY = "partyhub_content_store_v2";

function emptyCustomItems(): CustomItemsMap {
  return {
    woordrush: [],
    pimpampet: [],
    headsup: [],
    infiltrant: [],
    blufquiz: [],
    mostlikely: [],
    wavelength: [],
    tekenraad: [],
    schattingen: [],
    galgje: [],
    mememaker: []
  };
}

export function loadContentStore(): ContentStoreData {
  try {
    const raw = localStorage.getItem(STORE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<ContentStoreData>;
      return {
        version: 2,
        disabledCategories: parsed.disabledCategories ?? {},
        deletedBuiltInIds: parsed.deletedBuiltInIds ?? {},
        customItems: {
          ...emptyCustomItems(),
          ...(parsed.customItems ?? {})
        }
      };
    }

    // Migrate legacy custom items if present
    const migrated = emptyCustomItems();
    const oldWr = loadCustomItems<string>("woordrush");
    migrated.woordrush = oldWr.map((word, idx) => ({
      id: `c_wr_${Date.now()}_${idx}`,
      word,
      category: "Eigen woorden",
      isCustom: true
    }));
    const oldPpp = loadCustomItems<string>("pimpampet");
    migrated.pimpampet = oldPpp.map((text, idx) => ({
      id: `c_ppp_${Date.now()}_${idx}`,
      text,
      category: "Eigen vraag",
      isCustom: true
    }));
    const oldHu = loadCustomItems<string>("headsup");
    migrated.headsup = oldHu.map((word, idx) => ({
      id: `c_hu_${Date.now()}_${idx}`,
      word,
      category: "Eigen woorden",
      isCustom: true
    }));

    const initial: ContentStoreData = {
      version: 2,
      disabledCategories: {},
      deletedBuiltInIds: {},
      customItems: migrated
    };
    saveContentStore(initial);
    return initial;
  } catch {
    return {
      version: 2,
      disabledCategories: {},
      deletedBuiltInIds: {},
      customItems: emptyCustomItems()
    };
  }
}

export function saveContentStore(data: ContentStoreData): void {
  try {
    localStorage.setItem(STORE_KEY, JSON.stringify(data));
  } catch {
    // Ignore storage quota errors
  }
}

function sharedPackItems(): Array<{ id: string; word: string; category: string }> {
  return packsBuiltIn.packs.flatMap((pack) =>
    pack.words.map((word, idx) => ({
      id: `pk_${pack.id}_${idx}`,
      word,
      category: pack.label
    }))
  );
}

export function getBuiltInItems(gameId: "woordrush"): WoordRushItem[];
export function getBuiltInItems(gameId: "pimpampet"): PimPamPetContentItem[];
export function getBuiltInItems(gameId: "headsup"): HeadsUpContentItem[];
export function getBuiltInItems(gameId: "infiltrant"): InfiltrantContentItem[];
export function getBuiltInItems(gameId: "blufquiz"): BlufQuizContentItem[];
export function getBuiltInItems(gameId: "mostlikely"): MostLikelyContentItem[];
export function getBuiltInItems(gameId: "wavelength"): WavelengthContentItem[];
export function getBuiltInItems(gameId: "tekenraad"): TekenRaadContentItem[];
export function getBuiltInItems(gameId: "schattingen"): SchattingenContentItem[];
export function getBuiltInItems(gameId: "galgje"): GalgjeContentItem[];
export function getBuiltInItems(gameId: GameId): unknown[];
export function getBuiltInItems(gameId: GameId): unknown[] {
  switch (gameId) {
    case "woordrush":
      return [
        ...woordrushBuiltIn.categories.flatMap((cat) =>
          cat.words.map((word, idx) => ({
            id: `wr_${cat.id}_${idx}`,
            word,
            category: cat.label
          }))
        ),
        ...sharedPackItems()
      ];
    case "pimpampet":
      return pimpampetBuiltIn;
    case "headsup":
      return [...headsupBuiltIn, ...sharedPackItems()];
    case "infiltrant":
      return infiltrantBuiltIn;
    case "blufquiz":
      return blufquizBuiltIn;
    case "mostlikely":
      return mostlikelyBuiltIn;
    case "wavelength":
      return wavelengthBuiltIn;
    case "tekenraad":
      return [...tekenraadBuiltIn, ...sharedPackItems()];
    case "schattingen":
      return schattingenBuiltIn;
    case "galgje":
      return [...galgjeBuiltIn, ...sharedPackItems()];
    case "mememaker":
      return [];
  }
}

export function getItemCategory(gameId: GameId, item: Record<string, unknown>): string {
  if (gameId === "wavelength") {
    return String(item.theme || "Algemeen");
  }
  return String(item.category || "Algemeen");
}

export function getCategoriesForGame(
  gameId: GameId,
  store: ContentStoreData
): Array<{ name: string; count: number; enabled: boolean }> {
  const deletedIds = new Set(store.deletedBuiltInIds?.[gameId] ?? []);
  const builtIn = (getBuiltInItems(gameId) as unknown as Array<Record<string, unknown>>).filter(
    (item) => !deletedIds.has(String(item.id))
  );
  const custom = (store.customItems[gameId] ?? []) as unknown as Array<Record<string, unknown>>;
  const disabled = new Set(store.disabledCategories[gameId] ?? []);
  const counts = new Map<string, number>();

  for (const item of [...builtIn, ...custom]) {
    const cat = getItemCategory(gameId, item);
    counts.set(cat, (counts.get(cat) ?? 0) + 1);
  }

  return Array.from(counts.entries()).map(([name, count]) => ({
    name,
    count,
    enabled: !disabled.has(name)
  }));
}

export function getEffectivePool<T = Record<string, unknown>>(
  gameId: GameId,
  store: ContentStoreData,
  selectedCategories?: string[]
): T[] {
  const deletedIds = new Set(store.deletedBuiltInIds?.[gameId] ?? []);
  const builtIn = (getBuiltInItems(gameId) as unknown as Array<Record<string, unknown>>).filter(
    (item) => !deletedIds.has(String(item.id))
  );
  const custom = (store.customItems[gameId] ?? []) as unknown as Array<Record<string, unknown>>;
  const all = [...builtIn, ...custom];
  const disabled = new Set(store.disabledCategories[gameId] ?? []);
  const filterSet =
    selectedCategories && selectedCategories.length > 0
      ? new Set(selectedCategories)
      : null;

  const filtered = all.filter((item) => {
    const cat = getItemCategory(gameId, item);
    if (filterSet) return filterSet.has(cat);
    return !disabled.has(cat);
  });

  return (filtered.length > 0 ? filtered : all) as T[];
}

export function toggleCategoryInStore(
  store: ContentStoreData,
  gameId: GameId,
  categoryName: string
): ContentStoreData {
  const current = new Set(store.disabledCategories[gameId] ?? []);
  if (current.has(categoryName)) {
    current.delete(categoryName);
  } else {
    current.add(categoryName);
  }
  const next: ContentStoreData = {
    ...store,
    disabledCategories: {
      ...store.disabledCategories,
      [gameId]: Array.from(current)
    }
  };
  saveContentStore(next);
  return next;
}

export function enableAllCategoriesInStore(
  store: ContentStoreData,
  gameId: GameId
): ContentStoreData {
  const next: ContentStoreData = {
    ...store,
    disabledCategories: {
      ...store.disabledCategories,
      [gameId]: []
    }
  };
  saveContentStore(next);
  return next;
}

export function addCustomItemToStore<K extends GameId>(
  store: ContentStoreData,
  gameId: K,
  item: Omit<CustomItemsMap[K][number], "id" | "isCustom">
): ContentStoreData {
  const id = `c_${gameId}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  const newItem = { ...item, id, isCustom: true } as CustomItemsMap[K][number];
  const next: ContentStoreData = {
    ...store,
    customItems: {
      ...store.customItems,
      [gameId]: [...store.customItems[gameId], newItem]
    }
  };
  saveContentStore(next);
  return next;
}

export function updateCustomItemInStore<K extends GameId>(
  store: ContentStoreData,
  gameId: K,
  id: string,
  patch: Partial<CustomItemsMap[K][number]>
): ContentStoreData {
  const list = store.customItems[gameId].map((it) =>
    it.id === id ? ({ ...it, ...patch, id, isCustom: true } as CustomItemsMap[K][number]) : it
  );
  const next: ContentStoreData = {
    ...store,
    customItems: {
      ...store.customItems,
      [gameId]: list
    }
  };
  saveContentStore(next);
  return next;
}

export function deleteCustomItemFromStore(
  store: ContentStoreData,
  gameId: GameId,
  id: string
): ContentStoreData {
  const list = store.customItems[gameId].filter((it) => it.id !== id);
  const next: ContentStoreData = {
    ...store,
    customItems: {
      ...store.customItems,
      [gameId]: list
    }
  };
  saveContentStore(next);
  return next;
}

export function deleteBuiltInItemInStore(
  store: ContentStoreData,
  gameId: GameId,
  id: string
): ContentStoreData {
  const current = new Set(store.deletedBuiltInIds?.[gameId] ?? []);
  current.add(id);
  const next: ContentStoreData = {
    ...store,
    deletedBuiltInIds: {
      ...(store.deletedBuiltInIds ?? {}),
      [gameId]: Array.from(current)
    }
  };
  saveContentStore(next);
  return next;
}

export function restoreBuiltInItemsInStore(
  store: ContentStoreData,
  gameId: GameId
): ContentStoreData {
  const next: ContentStoreData = {
    ...store,
    deletedBuiltInIds: {
      ...(store.deletedBuiltInIds ?? {}),
      [gameId]: []
    }
  };
  saveContentStore(next);
  return next;
}

export function getDeletedBuiltInCount(
  store: ContentStoreData,
  gameId: GameId
): number {
  return store.deletedBuiltInIds?.[gameId]?.length ?? 0;
}

export function exportContentJson(store = loadContentStore()): string {
  return JSON.stringify(
    {
      app: "PartyHub",
      version: 2,
      exportedAt: new Date().toISOString(),
      data: store
    },
    null,
    2
  );
}

export function importContentJson(
  raw: string,
  currentStore = loadContentStore()
): { ok: true; store: ContentStoreData; importedCount: number } | { ok: false; error: string } {
  try {
    const parsed = JSON.parse(raw) as {
      data?: Partial<ContentStoreData>;
      customItems?: Partial<CustomItemsMap>;
      disabledCategories?: Partial<Record<GameId, string[]>>;
      deletedBuiltInIds?: Partial<Record<GameId, string[]>>;
    };
    const sourceData = parsed.data ?? parsed;
    if (!sourceData || typeof sourceData !== "object" || !sourceData.customItems) {
      return { ok: false, error: "Ongeldig PartyHub JSON-formaat." };
    }

    const nextCustom: CustomItemsMap = { ...currentStore.customItems };
    const nextDeleted: Partial<Record<GameId, string[]>> = {
      ...(currentStore.deletedBuiltInIds ?? {})
    };
    let importedCount = 0;

    (Object.keys(emptyCustomItems()) as GameId[]).forEach((gid) => {
      const incomingDeleted = sourceData.deletedBuiltInIds?.[gid];
      if (Array.isArray(incomingDeleted)) {
        nextDeleted[gid] = Array.from(
          new Set([...(nextDeleted[gid] ?? []), ...incomingDeleted.map(String)])
        );
      }

      const incoming = sourceData.customItems?.[gid];
      if (!Array.isArray(incoming)) return;
      const existing = nextCustom[gid] as unknown as Array<Record<string, unknown>>;
      const existingSignatures = new Set(
        existing.map((e) => JSON.stringify({ ...e, id: undefined }))
      );

      for (const rawItem of incoming) {
        if (!rawItem || typeof rawItem !== "object") continue;
        const clean = { ...(rawItem as unknown as Record<string, unknown>) };
        const sig = JSON.stringify({ ...clean, id: undefined });
        if (!existingSignatures.has(sig)) {
          existingSignatures.add(sig);
          existing.push({
            ...clean,
            id: String(clean.id || `imp_${gid}_${Date.now()}_${importedCount}`),
            isCustom: true
          });
          importedCount += 1;
        }
      }
    });

    const nextStore: ContentStoreData = {
      version: 2,
      disabledCategories: {
        ...currentStore.disabledCategories,
        ...(sourceData.disabledCategories ?? {})
      },
      deletedBuiltInIds: nextDeleted,
      customItems: nextCustom
    };
    saveContentStore(nextStore);
    return { ok: true, store: nextStore, importedCount };
  } catch {
    return { ok: false, error: "Kon JSON niet lezen. Controleer het bestand." };
  }
}
