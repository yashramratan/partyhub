import React, { useMemo, useRef, useState } from "react";
import { Check, Download, Pencil, Plus, RotateCcw, Search, Trash2, Upload, X } from "lucide-react";
import {
  addCustomItemToStore,
  deleteBuiltInItemInStore,
  deleteCustomItemFromStore,
  enableAllCategoriesInStore,
  exportContentJson,
  getBuiltInItems,
  getCategoriesForGame,
  getDeletedBuiltInCount,
  getItemCategory,
  importContentJson,
  loadContentStore,
  restoreBuiltInItemsInStore,
  toggleCategoryInStore,
  updateCustomItemInStore,
  type ContentStoreData
} from "../lib/contentStore";
import { GAMES_META, type GameId } from "../lib/gamesMeta";
import { sfx } from "../lib/audio";
import { haptics } from "../lib/haptics";
import { TactileButton } from "../components/TactileButton";

interface ListsManagerViewProps {
  initialGameId?: GameId;
  onStoreChanged?: () => void;
}

export const ListsManagerView: React.FC<ListsManagerViewProps> = ({
  initialGameId = "woordrush",
  onStoreChanged
}) => {
  const [selectedGame, setSelectedGame] = useState<GameId>(initialGameId);
  const [store, setStore] = useState<ContentStoreData>(() => loadContentStore());
  const [search, setSearch] = useState("");
  const [statusMsg, setStatusMsg] = useState<string>("");
  const [importText, setImportText] = useState("");
  const [showPasteImport, setShowPasteImport] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Add/Edit form fields
  const [editingId, setEditingId] = useState<string | null>(null);
  const [fieldA, setFieldA] = useState("");
  const [fieldB, setFieldB] = useState("");
  const [fieldC, setFieldC] = useState("");
  const [fieldCat, setFieldCat] = useState("");

  const activeMeta = GAMES_META.find((g) => g.id === selectedGame)!;
  const accent = activeMeta.accent;

  const commitStore = (next: ContentStoreData) => {
    setStore(next);
    onStoreChanged?.();
  };

  const resetForm = () => {
    setEditingId(null);
    setFieldA("");
    setFieldB("");
    setFieldC("");
    setFieldCat("");
  };

  const categories = useMemo(
    () => getCategoriesForGame(selectedGame, store),
    [selectedGame, store]
  );

  const builtInItems = useMemo(() => {
    const deleted = new Set(store.deletedBuiltInIds?.[selectedGame] ?? []);
    return (getBuiltInItems(selectedGame) as unknown as Array<Record<string, unknown>>).filter(
      (it) => !deleted.has(String(it.id))
    );
  }, [selectedGame, store]);

  const deletedCount = useMemo(
    () => getDeletedBuiltInCount(store, selectedGame),
    [store, selectedGame]
  );

  const customItems = useMemo(
    () => (store.customItems[selectedGame] ?? []) as unknown as Array<Record<string, unknown>>,
    [selectedGame, store]
  );

  const combinedItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list: Array<Record<string, unknown> & { _isCustom: boolean }> = [
      ...customItems.map((it) => ({ ...it, _isCustom: true })),
      ...builtInItems.map((it) => ({ ...it, _isCustom: false }))
    ];
    if (!q) return list;
    return list.filter((it) => JSON.stringify(it).toLowerCase().includes(q));
  }, [customItems, builtInItems, search]);

  const handleExport = async () => {
    sfx.tap();
    haptics.light();
    const json = exportContentJson(store);
    try {
      await navigator.clipboard.writeText(json);
    } catch {
      // ignore clipboard errors on restricted webviews
    }
    try {
      const blob = new Blob([json], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `partyhub-lijsten-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      URL.revokeObjectURL(url);
    } catch {
      // ignore
    }
    setStatusMsg("Eigen lijsten geëxporteerd (JSON-bestand + klembord)!");
    setTimeout(() => setStatusMsg(""), 3000);
  };

  const handleImportString = (raw: string) => {
    const res = importContentJson(raw, store);
    if (!res.ok) {
      setStatusMsg(res.error);
      return;
    }
    commitStore(res.store);
    setImportText("");
    setShowPasteImport(false);
    sfx.guessed();
    setStatusMsg(`${res.importedCount} eigen items geïmporteerd!`);
    setTimeout(() => setStatusMsg(""), 3200);
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") {
        handleImportString(reader.result);
      }
    };
    reader.readAsText(file);
    e.target.value = "";
  };

  const handleSaveItem = (e: React.FormEvent) => {
    e.preventDefault();
    const cat = fieldCat.trim() || (selectedGame === "wavelength" ? "Eigen Thema" : "Eigen");

    let payload: Record<string, unknown> | null = null;
    if (selectedGame === "woordrush" || selectedGame === "headsup" || selectedGame === "tekenraad" || selectedGame === "galgje") {
      if (!fieldA.trim()) return;
      payload = { word: fieldA.trim(), category: cat };
    } else if (selectedGame === "schattingen") {
      const num = Number(fieldB.trim().replace(",", "."));
      if (!fieldA.trim() || !Number.isFinite(num)) return;
      payload = {
        question: fieldA.trim(),
        answer: num,
        unit: fieldC.trim(),
        category: cat
      };
    } else if (selectedGame === "pimpampet") {
      if (!fieldA.trim()) return;
      payload = { text: fieldA.trim(), category: cat };
    } else if (selectedGame === "infiltrant") {
      if (!fieldA.trim()) return;
      payload = {
        location: fieldA.trim(),
        undercoverWord: fieldB.trim() || fieldA.trim(),
        category: cat
      };
    } else if (selectedGame === "blufquiz") {
      if (!fieldA.trim() || !fieldB.trim()) return;
      payload = { prompt: fieldA.trim(), realAnswer: fieldB.trim(), category: cat };
    } else if (selectedGame === "mostlikely") {
      if (!fieldA.trim()) return;
      payload = { prompt: fieldA.trim(), category: cat };
    } else if (selectedGame === "pubquiz") {
      if (!fieldA.trim() || !fieldB.trim()) return;
      const opts = fieldC
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean);
      payload = {
        question: fieldA.trim(),
        answer: fieldB.trim(),
        options: opts.length >= 2 ? opts : undefined,
        category: cat
      };
    } else if (selectedGame === "wavelength") {
      if (!fieldA.trim() || !fieldB.trim()) return;
      payload = {
        theme: cat,
        left: fieldA.trim(),
        right: fieldB.trim()
      };
    }

    if (!payload) return;
    sfx.guessed();
    haptics.light();

    if (editingId) {
      commitStore(updateCustomItemInStore(store, selectedGame, editingId, payload as never));
      setStatusMsg("Item bijgewerkt!");
    } else {
      commitStore(addCustomItemToStore(store, selectedGame, payload as never));
      setStatusMsg("Item toegevoegd!");
    }
    resetForm();
    setTimeout(() => setStatusMsg(""), 2200);
  };

  const startEditing = (it: Record<string, unknown>) => {
    setEditingId(String(it.id));
    setFieldCat(getItemCategory(selectedGame, it));
    if (selectedGame === "woordrush" || selectedGame === "headsup" || selectedGame === "tekenraad" || selectedGame === "galgje") {
      setFieldA(String(it.word ?? ""));
    } else if (selectedGame === "schattingen") {
      setFieldA(String(it.question ?? ""));
      setFieldB(String(it.answer ?? ""));
      setFieldC(String(it.unit ?? ""));
    } else if (selectedGame === "pimpampet") {
      setFieldA(String(it.text ?? ""));
    } else if (selectedGame === "infiltrant") {
      setFieldA(String(it.location ?? ""));
      setFieldB(String(it.undercoverWord ?? ""));
    } else if (selectedGame === "blufquiz") {
      setFieldA(String(it.prompt ?? ""));
      setFieldB(String(it.realAnswer ?? ""));
    } else if (selectedGame === "mostlikely") {
      setFieldA(String(it.prompt ?? ""));
    } else if (selectedGame === "pubquiz") {
      setFieldA(String(it.question ?? ""));
      setFieldB(String(it.answer ?? ""));
      setFieldC(Array.isArray(it.options) ? it.options.join(", ") : "");
    } else if (selectedGame === "wavelength") {
      setFieldA(String(it.left ?? ""));
      setFieldB(String(it.right ?? ""));
    }
  };

  const renderItemTitle = (it: Record<string, unknown>) => {
    switch (selectedGame) {
      case "woordrush":
      case "headsup":
      case "tekenraad":
      case "galgje":
        return String(it.word ?? "");
      case "schattingen":
        return `${it.question} → ${it.answer}${it.unit ? ` ${it.unit}` : ""}`;
      case "pimpampet":
        return String(it.text ?? "");
      case "infiltrant":
        return `${it.location} (Undercover: ${it.undercoverWord})`;
      case "blufquiz":
        return `${it.prompt} → ${it.realAnswer}`;
      case "mostlikely":
        return String(it.prompt ?? "");
      case "pubquiz":
        return `${it.question} → ${it.answer}`;
      case "wavelength":
        return `${it.left} ↔ ${it.right}`;
      case "mememaker":
        return "";
    }
  };

  return (
    <div className="space-y-4">
      {/* Game selector pills */}
      <div className="flex flex-wrap gap-1.5">
        {GAMES_META.filter((g) => g.id !== "mememaker").map((g) => {
          const active = g.id === selectedGame;
          return (
            <button
              key={g.id}
              type="button"
              onClick={() => {
                sfx.tap();
                setSelectedGame(g.id);
                setSearch("");
                resetForm();
              }}
              className="px-3 py-1.5 rounded-full text-xs font-bold border cursor-pointer"
              style={
                active
                  ? { backgroundColor: `${g.accent}28`, borderColor: g.accent, color: g.accent }
                  : { backgroundColor: "var(--bg-surface)", borderColor: "var(--border-glass)", color: "var(--text-muted)" }
              }
            >
              {g.title}
            </button>
          );
        })}
      </div>

      {/* Backup Export / Import */}
      <div className="arcade-card p-4 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h2 className="font-display font-bold text-sm">Backup & Herstel (JSON)</h2>
            <p className="text-[11px]" style={{ color: "var(--text-muted)" }}>
              Bewaar eigen lijsten en thema&apos;s veilig bij een APK-update.
            </p>
          </div>
        </div>
        <div className="grid grid-cols-2 gap-2">
          <TactileButton variant="cyan" onClick={handleExport}>
            <Download className="w-4 h-4" /> Exporteer
          </TactileButton>
          <TactileButton variant="neutral" onClick={() => fileInputRef.current?.click()}>
            <Upload className="w-4 h-4" /> Importeer bestand
          </TactileButton>
          <input
            ref={fileInputRef}
            type="file"
            accept=".json,application/json"
            onChange={handleFileChange}
            className="hidden"
          />
        </div>
        <button
          type="button"
          onClick={() => setShowPasteImport((v) => !v)}
          className="text-xs font-bold underline cursor-pointer"
          style={{ color: accent }}
        >
          {showPasteImport ? "Sluit plakveld" : "Of plak JSON via klembord"}
        </button>

        {showPasteImport && (
          <div className="space-y-2">
            <textarea
              rows={4}
              value={importText}
              onChange={(e) => setImportText(e.target.value)}
              placeholder='Plak hier de geëxporteerde JSON...'
              className="w-full p-2.5 rounded-xl border text-xs outline-none"
              style={{ backgroundColor: "var(--bg-input)", borderColor: "var(--border-glass)" }}
            />
            <TactileButton variant="emerald" className="w-full" onClick={() => handleImportString(importText)}>
              <Check className="w-4 h-4" /> Importeer JSON
            </TactileButton>
          </div>
        )}

        {statusMsg && (
          <p className="text-xs font-bold text-emerald-400">{statusMsg}</p>
        )}
      </div>

      {/* Categories / Themes toggle */}
      <div className="arcade-card p-4 space-y-2.5">
        <div className="flex items-center justify-between">
          <span className="text-xs font-bold" style={{ color: "var(--text-muted)" }}>
            {selectedGame === "wavelength" ? "Thema's aan/uit" : "Categorieën aan/uit"}
          </span>
          <button
            type="button"
            onClick={() => commitStore(enableAllCategoriesInStore(store, selectedGame))}
            className="text-xs font-bold cursor-pointer"
            style={{ color: accent }}
          >
            Alles aan
          </button>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {categories.map((cat) => (
            <button
              key={cat.name}
              type="button"
              onClick={() => {
                sfx.tap();
                commitStore(toggleCategoryInStore(store, selectedGame, cat.name));
              }}
              className="px-2.5 py-1 rounded-full text-xs font-bold border cursor-pointer"
              style={
                cat.enabled
                  ? { backgroundColor: `${accent}24`, borderColor: accent, color: accent }
                  : { backgroundColor: "transparent", borderColor: "var(--border-glass)", color: "var(--text-muted)", opacity: 0.55 }
              }
            >
              {cat.name} ({cat.count})
            </button>
          ))}
        </div>
      </div>

      {/* Add / Edit Custom Item */}
      <form onSubmit={handleSaveItem} className="arcade-card p-4 space-y-2.5">
        <div className="flex items-center justify-between">
          <h3 className="font-display font-bold text-sm">
            {editingId ? "Eigen item bewerken" : `+ Nieuw item voor ${activeMeta.title}`}
          </h3>
          {editingId && (
            <button type="button" onClick={resetForm} className="text-xs font-bold text-rose-400 inline-flex items-center gap-1 cursor-pointer">
              <X className="w-3.5 h-3.5" /> Annuleer
            </button>
          )}
        </div>

        <input
          type="text"
          value={fieldCat}
          onChange={(e) => setFieldCat(e.target.value)}
          placeholder={selectedGame === "wavelength" ? "Thema (bijv. Eten & Drinken of nieuw thema)" : "Categorie (optioneel, bijv. Eigen)"}
          className="w-full px-3 py-2 rounded-xl border text-xs font-bold outline-none"
          style={{ backgroundColor: "var(--bg-input)", borderColor: "var(--border-glass)" }}
        />

        <input
          type="text"
          value={fieldA}
          onChange={(e) => setFieldA(e.target.value)}
          placeholder={
            selectedGame === "wavelength"
              ? "Linker uiterste (bijv. Slecht op pizza)"
              : selectedGame === "infiltrant"
              ? "Geheime locatie / woord (bijv. Sauna)"
              : selectedGame === "blufquiz"
              ? "Trivia-stelling met ___"
              : selectedGame === "pubquiz"
              ? "Vraag"
              : selectedGame === "schattingen"
              ? "Schattingsvraag (bijv. In welk jaar...)"
              : selectedGame === "pimpampet"
              ? "Vraag (bijv. Iets wat je op vakantie meeneemt)"
              : selectedGame === "mostlikely"
              ? "Stelling (bijv. Wie zou het eerst...)"
              : "Woord (bijv. Kaasfondue)"
          }
          className="w-full px-3 py-2 rounded-xl border text-sm font-bold outline-none"
          style={{ backgroundColor: "var(--bg-input)", borderColor: "var(--border-glass)" }}
        />

        {(selectedGame === "infiltrant" || selectedGame === "blufquiz" || selectedGame === "pubquiz" || selectedGame === "wavelength" || selectedGame === "schattingen") && (
          <input
            type={selectedGame === "schattingen" ? "number" : "text"}
            value={fieldB}
            onChange={(e) => setFieldB(e.target.value)}
            placeholder={
              selectedGame === "wavelength"
                ? "Rechter uiterste (bijv. Top op pizza)"
                : selectedGame === "infiltrant"
                ? "Undercover-woord (bijv. Stoombad)"
                : selectedGame === "blufquiz"
                ? "Echte antwoord"
                : selectedGame === "schattingen"
                ? "Juiste getal (bijv. 2013)"
                : "Juiste antwoord"
            }
            className="w-full px-3 py-2 rounded-xl border text-sm font-bold outline-none"
            style={{ backgroundColor: "var(--bg-input)", borderColor: "var(--border-glass)" }}
          />
        )}

        {(selectedGame === "pubquiz" || selectedGame === "schattingen") && (
          <input
            type="text"
            value={fieldC}
            onChange={(e) => setFieldC(e.target.value)}
            placeholder={
              selectedGame === "schattingen"
                ? "Eenheid (optioneel, bijv. meter, km/u, jaar)"
                : "Meerkeuze-opties (komma-gescheiden, optioneel)"
            }
            className="w-full px-3 py-2 rounded-xl border text-xs font-bold outline-none"
            style={{ backgroundColor: "var(--bg-input)", borderColor: "var(--border-glass)" }}
          />
        )}

        <TactileButton
          type="submit"
          customBg={accent}
          customLip="#0f172a"
          customFg="#070914"
          className="w-full"
        >
          <Plus className="w-4 h-4" />
          {editingId ? "Wijzigingen opslaan" : "Toevoegen aan lijst"}
        </TactileButton>
      </form>

      {/* Search & Full List */}
      <div className="arcade-card p-4 space-y-3">
        <div className="relative">
          <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2" style={{ color: "var(--text-muted)" }} />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={`Zoek in ${combinedItems.length} items van ${activeMeta.title}...`}
            className="w-full pl-9 pr-3 py-2 rounded-xl border text-xs font-bold outline-none"
            style={{ backgroundColor: "var(--bg-input)", borderColor: "var(--border-glass)" }}
          />
        </div>

        {deletedCount > 0 && (
          <div className="flex items-center justify-between px-3 py-2 rounded-xl border border-amber-500/40 bg-amber-500/10 text-xs">
            <span className="font-bold text-amber-300">
              {deletedCount} standaarditem(s) verwijderd
            </span>
            <button
              type="button"
              onClick={() => {
                sfx.tap();
                commitStore(restoreBuiltInItemsInStore(store, selectedGame));
                setStatusMsg("Standaardlijst hersteld!");
                setTimeout(() => setStatusMsg(""), 2500);
              }}
              className="inline-flex items-center gap-1 font-extrabold text-amber-400 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" /> Herstel standaardlijst
            </button>
          </div>
        )}

        <div className="space-y-1.5 max-h-96 overflow-y-auto">
          {combinedItems.map((it) => {
            const isCustom = Boolean(it._isCustom);
            const cat = getItemCategory(selectedGame, it);
            return (
              <div
                key={String(it.id)}
                className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl text-xs"
                style={{ backgroundColor: "var(--bg-input)" }}
              >
                <div className="min-w-0 flex-1">
                  <div className="font-bold break-words">{renderItemTitle(it)}</div>
                  <div className="flex items-center gap-1.5 mt-0.5">
                    <span className="text-[10px] font-bold px-1.5 py-0.5 rounded" style={{ backgroundColor: `${accent}22`, color: accent }}>
                      {cat}
                    </span>
                    <span className="text-[10px]" style={{ color: isCustom ? "#00e676" : "var(--text-muted)" }}>
                      {isCustom ? "Eigen" : "Standaard"}
                    </span>
                  </div>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  {isCustom && (
                    <button
                      type="button"
                      onClick={() => startEditing(it)}
                      aria-label="Bewerk"
                      className="p-1.5 rounded-lg text-cyan-400 hover:bg-cyan-500/20 cursor-pointer"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      sfx.tap();
                      if (isCustom) {
                        commitStore(deleteCustomItemFromStore(store, selectedGame, String(it.id)));
                      } else {
                        commitStore(deleteBuiltInItemInStore(store, selectedGame, String(it.id)));
                      }
                    }}
                    aria-label="Verwijder"
                    className="p-1.5 rounded-lg text-rose-400 hover:bg-rose-500/20 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
