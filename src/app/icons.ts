// Schlichte Strich-Icons (24×24, currentColor), direkt eingebettet – keine externen Dateien.
const PATHS = {
  open: 'M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z M12 10v6 M9 13h6',
  save: 'M5 4h11l3 3v12a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1z M8 4v5h7V4 M8 20v-6h8v6',
  sidebar:'M4 5h16v14H4z M9 5v14',
  prev: 'M15 6l-6 6 6 6',
  next: 'M9 6l6 6-6 6',
  minus: 'M6 12h12',
  plus: 'M6 12h12 M12 6v12',
  fitWidth: 'M4 5v14 M20 5v14 M8 12h8 M10 9l-3 3 3 3 M14 9l3 3-3 3',
  fitPage: 'M7 3h10v18H7z M4 8V4h3 M20 8V4h-3 M4 16v4h3 M20 16v4h-3',
  close: 'M7 7l10 10 M17 7L7 17',
  hand: 'M8 13V5.5a1.5 1.5 0 0 1 3 0V11 M11 10.5V4a1.5 1.5 0 0 1 3 0v7 M14 10.5V5.5a1.5 1.5 0 0 1 3 0V11 M17 9.5a1.5 1.5 0 0 1 3 0V14a7 7 0 0 1-7 7h-1.5a6 6 0 0 1-4.6-2.2L3.6 15a1.5 1.5 0 0 1 2.3-1.9L8 15.5',
  pen: 'M16 3.5l4.5 4.5L9 19.5 3.5 21 5 15.5z M13.5 6l4.5 4.5',
  highlighter: 'M15 3l6 6-8.5 8.5-6-6z M6.5 11.5L4 17l3 3 5.5-2.5 M3 21h5',
  eraser: 'M14.5 4l5.5 5.5-9.5 9.5H6.5L3.5 16a1.5 1.5 0 0 1 0-2.1z M9 9.5l5.5 5.5 M10.5 19H20',
  undo: 'M9 14L4 9l5-5 M4 9h10.5a5.5 5.5 0 0 1 0 11H11',
  redo: 'M15 14l5-5-5-5 M20 9H9.5a5.5 5.5 0 0 0 0 11H13',
  pipette: 'M14.5 4.5l5 5 M16.5 2.5a2.1 2.1 0 0 1 3 3L17 8l-1 1-4-4 1-1z M12.5 7.5L5 15v4h4l7.5-7.5 M5 19l-2 2',
  present: 'M3 4h18v12H3z M8 20h8 M12 16v4',
  presentStop: 'M3 4h18v12H3z M8 20h8 M12 16v4 M9.5 7.5l5 5 M14.5 7.5l-5 5',
  freeze: 'M12 3v18 M4.2 7.5l15.6 9 M19.8 7.5l-15.6 9 M9.5 4.5L12 6l2.5-1.5 M9.5 19.5L12 18l2.5 1.5',
  release: 'M8 5l11 7-11 7z',
  pages: 'M8 3h9l3 3v11H8z M17 3v3h3 M5 7v14h11',
  duplicate: 'M8 8h12v12H8z M4 16V4h12 M14 11v6 M11 14h6',
  pageUp: 'M12 19V5 M6 11l6-6 6 6',
  pageDown: 'M12 5v14 M6 13l6 6 6-6',
  trash: 'M4 7h16 M10 4h4 M6 7l1 13h10l1-13 M10 11v6 M14 11v6',
  laser: 'M15 9m-3 0a3 3 0 1 0 6 0a3 3 0 1 0-6 0 M12.5 11.5L4 20 M10.5 9.5L5 11 M14.5 13.5L13 19',
  power: 'M12 3v8 M7.1 6.2a7.5 7.5 0 1 0 9.8 0',
  gear: 'M10.3 3h3.4l.5 2.4 1.7.8 2.1-1.3 2.4 2.4-1.3 2.1.8 1.7 2.4.5v3.4l-2.4.5-.8 1.7 1.3 2.1-2.4 2.4-2.1-1.3-1.7.8-.5 2.4h-3.4l-.5-2.4-1.7-.8-2.1 1.3-2.4-2.4 1.3-2.1-.8-1.7L3 13.7v-3.4l2.4-.5.8-1.7-1.3-2.1 2.4-2.4 2.1 1.3 1.7-.8z M12 9a3 3 0 1 0 0 6a3 3 0 1 0 0-6z',
  closeDoc: 'M6 3h9l4 4v14H6z M15 3v4h4 M9.5 11.5l6 6 M15.5 11.5l-6 6',
  settings: 'M4 7h9 M17 7h3 M15 5v4 M4 12h3 M11 12h9 M9 10v4 M4 17h11 M19 17h1 M17 15v4',
} as const;

export type IconName = keyof typeof PATHS;

export function icon(name: IconName): SVGSVGElement {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('class', 'icon');
  svg.setAttribute('aria-hidden', 'true');
  const path = document.createElementNS(ns, 'path');
  path.setAttribute('d', PATHS[name]);
  svg.append(path);
  return svg;
}
