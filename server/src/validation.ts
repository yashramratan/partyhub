export const MAX_TEXT_LENGTH = 120;
export const MAX_CUSTOM_POOL_ITEMS = 300;
export const MAX_IMAGE_DATA_URL_LENGTH = 260_000;

export interface DrawPoint {
  x: number;
  y: number;
}

export interface DrawStroke {
  id?: string;
  playerId?: string;
  points: DrawPoint[];
  color: string;
  width: number;
  isEraser?: boolean;
}

export function sanitizeString(val: unknown, maxLen = MAX_TEXT_LENGTH): string {
  if (typeof val !== "string") return "";
  // Strip C0 control chars except basic whitespace, then trim and cap length
  return val.replace(/[\u0000-\u001F\u007F]/g, " ").trim().slice(0, maxLen);
}

export function sanitizeOptionalInt(
  val: unknown,
  min: number,
  max: number,
  fallback: number
): number {
  if (typeof val !== "number" || !Number.isFinite(val)) return fallback;
  return Math.max(min, Math.min(max, Math.round(val)));
}

export function sanitizeFiniteNumber(val: unknown): number | null {
  if (typeof val === "number" && Number.isFinite(val)) return val;
  if (typeof val === "string" && val.trim() !== "") {
    const parsed = Number(val.trim().replace(",", "."));
    if (Number.isFinite(parsed)) return parsed;
  }
  return null;
}

export function sanitizeCustomPool(
  raw: unknown
): { ok: true; items: any[] } | { ok: false; reason: string } {
  if (!Array.isArray(raw)) {
    return { ok: false, reason: "customPool moet een array zijn." };
  }
  const capped = raw.slice(0, MAX_CUSTOM_POOL_ITEMS);
  const sanitized: any[] = [];

  for (const item of capped) {
    if (typeof item === "string") {
      const clean = sanitizeString(item);
      if (clean) sanitized.push(clean);
      continue;
    }
    if (item === null || typeof item !== "object" || Array.isArray(item)) {
      return { ok: false, reason: "Ongeldig item-datatype in customPool." };
    }
    const obj: Record<string, any> = {};
    for (const [key, value] of Object.entries(item as Record<string, unknown>)) {
      if (value === undefined || value === null) continue;
      const cleanKey = sanitizeString(key, 40);
      if (!cleanKey) continue;
      if (typeof value === "string") {
        obj[cleanKey] = sanitizeString(value, MAX_TEXT_LENGTH);
      } else if (typeof value === "number") {
        if (!Number.isFinite(value)) {
          return { ok: false, reason: `Ongeldig getal voor ${cleanKey}.` };
        }
        obj[cleanKey] = value;
      } else if (typeof value === "boolean") {
        obj[cleanKey] = value;
      } else if (Array.isArray(value)) {
        const arr: string[] = [];
        for (const el of value.slice(0, 12)) {
          if (typeof el !== "string") {
            return { ok: false, reason: `Ongeldig array-element in ${cleanKey}.` };
          }
          const s = sanitizeString(el, MAX_TEXT_LENGTH);
          if (s) arr.push(s);
        }
        obj[cleanKey] = arr;
      } else {
        return { ok: false, reason: `Niet-ondersteund veldtype voor ${cleanKey}.` };
      }
    }
    sanitized.push(obj);
  }

  return { ok: true, items: sanitized };
}

const HEX_COLOR_RE = /^#[0-9a-fA-F]{3,8}$/;

export function sanitizeStroke(raw: unknown): DrawStroke | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const r = raw as Record<string, unknown>;
  if (!Array.isArray(r.points) || r.points.length === 0) return null;

  const points: DrawPoint[] = [];
  for (const pt of r.points.slice(0, 300)) {
    if (!pt || typeof pt !== "object") return null;
    const p = pt as Record<string, unknown>;
    if (
      typeof p.x !== "number" ||
      typeof p.y !== "number" ||
      !Number.isFinite(p.x) ||
      !Number.isFinite(p.y)
    ) {
      return null;
    }
    points.push({
      x: Math.max(0, Math.min(1, p.x)),
      y: Math.max(0, Math.min(1, p.y))
    });
  }

  const colorRaw = typeof r.color === "string" ? r.color.trim() : "#ffffff";
  const color = HEX_COLOR_RE.test(colorRaw) ? colorRaw : "#ffffff";
  const width = sanitizeOptionalInt(r.width, 1, 32, 4);
  const isEraser = Boolean(r.isEraser);

  return { points, color, width, isEraser };
}

const IMAGE_DATA_URL_RE = /^data:image\/(jpeg|webp|png);base64,[A-Za-z0-9+/=]+$/;

export function sanitizeImageDataUrl(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (trimmed.length === 0 || trimmed.length > MAX_IMAGE_DATA_URL_LENGTH) return null;
  if (!IMAGE_DATA_URL_RE.test(trimmed)) return null;
  return trimmed;
}
