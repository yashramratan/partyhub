import React, { useState } from "react";
import { ChevronDown, Plus, Trash2 } from "lucide-react";
import { sfx } from "../lib/audio";
import { haptics } from "../lib/haptics";

interface CustomContentAccordionProps {
  title?: string;
  placeholder: string;
  items: string[];
  onAdd: (item: string) => void;
  onRemove: (index: number) => void;
  accent?: string;
}

export const CustomContentAccordion: React.FC<CustomContentAccordionProps> = ({
  title = "Eigen vragen / woorden",
  placeholder,
  items,
  onAdd,
  onRemove,
  accent = "#00d4ff"
}) => {
  const [input, setInput] = useState("");

  const handleAdd = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = input.trim();
    if (!trimmed) return;
    sfx.tap();
    haptics.light();
    onAdd(trimmed);
    setInput("");
  };

  return (
    <details className="arcade-card overflow-hidden group">
      <summary className="list-none cursor-pointer px-4 py-3.5 flex items-center justify-between select-none">
        <div className="flex items-center gap-2">
          <span className="font-display font-bold text-sm">{title}</span>
          <span
            className="text-xs font-bold px-2 py-0.5 rounded-full"
            style={{ backgroundColor: `${accent}25`, color: accent }}
          >
            {items.length} eigen
          </span>
        </div>
        <ChevronDown className="w-4 h-4 transition-transform group-open:rotate-180" style={{ color: "var(--text-muted)" }} />
      </summary>

      <div className="px-4 pb-4 pt-1 space-y-3 border-t" style={{ borderColor: "var(--border-glass)" }}>
        <form onSubmit={handleAdd} className="flex gap-2 mt-2">
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder={placeholder}
            className="flex-1 px-3 py-2 rounded-xl border text-sm outline-none"
            style={{
              backgroundColor: "var(--bg-input)",
              borderColor: "var(--border-glass)",
              color: "var(--text-primary)"
            }}
          />
          <button
            type="submit"
            disabled={!input.trim()}
            className="px-3.5 py-2 rounded-xl font-bold text-sm inline-flex items-center gap-1 cursor-pointer disabled:opacity-40"
            style={{ backgroundColor: accent, color: "#070914" }}
          >
            <Plus className="w-4 h-4" /> Toevoegen
          </button>
        </form>

        {items.length === 0 ? (
          <p className="text-xs" style={{ color: "var(--text-muted)" }}>
            Nog geen eigen items toegevoegd.
          </p>
        ) : (
          <div className="flex flex-wrap gap-1.5 max-h-40 overflow-y-auto">
            {items.map((item, idx) => (
              <span
                key={`${item}-${idx}`}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-semibold border"
                style={{
                  backgroundColor: "var(--bg-surface-raised)",
                  borderColor: "var(--border-glass)"
                }}
              >
                {item}
                <button
                  type="button"
                  onClick={() => {
                    sfx.tap();
                    onRemove(idx);
                  }}
                  aria-label="Verwijder"
                  className="text-rose-400 hover:text-rose-300 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </span>
            ))}
          </div>
        )}
      </div>
    </details>
  );
};
