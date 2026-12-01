/**
 * Dunkle Seitendarstellung (Etappe 8). Die gerenderten Seiten bekommen einen CSS-Filter
 * (`DARK_PAGE_FILTER`): Helligkeit umgekehrt, Farbton erhalten. Die Zeichenebenen werden nicht
 * gefiltert – ein Filter auf dem Low-Latency-Canvas des entstehenden Strichs könnte die
 * Stiftlatenz verschlechtern. Stattdessen zeichnen sie Stiftstriche gleich in der umgerechneten
 * Farbe (`darkInkColor`, dieselbe Rechnung wie der Filter). Textmarker behalten ihre Farbe und
 * werden auf dunklen Seiten aufhellend (`screen`) statt multiplizierend gemischt.
 * Gespeichert wird immer das normale Aussehen.
 */
export const DARK_PAGE_FILTER = 'invert(0.9) hue-rotate(180deg)';

/** Stärke der Umkehrung (wie `invert(0.9)`): Weiß wird zu fast #1a1a1a, Schwarz zu fast #e6e6e6 */
const INVERT = 0.9;

/** Farbmatrix von `hue-rotate(180deg)` (Filter Effects, sRGB) */
const HUE_180 = [
  [-0.574, 1.43, 0.144],
  [0.426, 0.43, 0.144],
  [0.426, 1.43, -0.856],
] as const;

const cache = new Map<string, string>();

/** Farbe eines Stiftstrichs auf einer dunkel dargestellten Seite (`#rrggbb`). */
export function darkInkColor(hex: string): string {
  const known = cache.get(hex);
  if (known) return known;
  const match = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex);
  if (!match) return hex;
  const rgb = [match[1]!, match[2]!, match[3]!].map((v) => Number.parseInt(v, 16) / 255).map((c) => c + INVERT * (1 - 2 * c));
  const out = HUE_180.map((row) => Math.round(255 * Math.min(1, Math.max(0, row[0] * rgb[0]! + row[1] * rgb[1]! + row[2] * rgb[2]!))));
  const result = `#${out.map((v) => v.toString(16).padStart(2, '0')).join('')}`;
  cache.set(hex, result);
  return result;
}
