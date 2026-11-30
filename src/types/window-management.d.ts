// Window Management API (Chromium/Edge), fehlt in lib.dom.d.ts.
// https://w3c.github.io/window-management/

interface ScreenDetailed extends Screen {
  readonly availLeft: number;
  readonly availTop: number;
  readonly left: number;
  readonly top: number;
  readonly isPrimary: boolean;
  readonly isInternal: boolean;
  readonly devicePixelRatio: number;
  readonly label: string;
}

interface ScreenDetails extends EventTarget {
  readonly screens: readonly ScreenDetailed[];
  readonly currentScreen: ScreenDetailed;
}

interface Window {
  getScreenDetails?: () => Promise<ScreenDetails>;
}

interface Screen {
  /** true, wenn mehr als ein Bildschirm angeschlossen ist (Window Management API) */
  readonly isExtended?: boolean;
}
