import React from "react";
import { sfx } from "../lib/audio";
import { haptics } from "../lib/haptics";

export interface SegmentOption<T extends string | number> {
  value: T;
  label: string;
}

interface SegmentedControlProps<T extends string | number> {
  options: Array<SegmentOption<T>>;
  value: T;
  onChange: (value: T) => void;
  accent?: string;
}

export function SegmentedControl<T extends string | number>({
  options,
  value,
  onChange,
  accent = "#00d4ff"
}: SegmentedControlProps<T>) {
  return (
    <div
      className="flex flex-wrap gap-1.5 p-1.5 rounded-2xl border"
      style={{
        backgroundColor: "var(--bg-input)",
        borderColor: "var(--border-glass)"
      }}
    >
      {options.map((opt) => {
        const active = opt.value === value;
        return (
          <button
            key={String(opt.value)}
            type="button"
            onClick={() => {
              if (!active) {
                sfx.tap();
                haptics.light();
                onChange(opt.value);
              }
            }}
            className="flex-1 min-w-[64px] px-3 py-2 rounded-xl text-sm font-bold transition-all cursor-pointer"
            style={
              active
                ? {
                    backgroundColor: accent,
                    color: "#070914",
                    boxShadow: "0 4px 12px -4px rgba(0,0,0,0.45)"
                  }
                : {
                    backgroundColor: "transparent",
                    color: "var(--text-secondary)"
                  }
            }
          >
            {opt.label}
          </button>
        );
      })}
    </div>
  );
}
