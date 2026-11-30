// EyeDropper API (Chromium/Edge), fehlt in lib.dom.d.ts.
// https://wicg.github.io/eyedropper-api/

interface ColorSelectionResult {
  /** Farbe als `#rrggbb` */
  sRGBHex: string;
}

interface ColorSelectionOptions {
  signal?: AbortSignal;
}

declare class EyeDropper {
  constructor();
  open(options?: ColorSelectionOptions): Promise<ColorSelectionResult>;
}

interface Window {
  EyeDropper?: typeof EyeDropper;
}
