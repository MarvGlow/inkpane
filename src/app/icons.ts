// Schlichte Strich-Icons (24×24, currentColor), direkt eingebettet – keine externen Dateien.
const PATHS = {
  open: 'M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z M12 10v6 M9 13h6',
  newDoc: 'M6 3h9l4 4v14H6z M15 3v4h4 M12.5 10.5v7 M9 14h7',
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
  pipette: 'M12.5 4.5l7 7 M15 6.5l2.3-2.3a2.12 2.12 0 0 1 3 3L18 9.5 M17 10l-8.5 8.5H5.5v-3L14 7 M5.5 18.5L3.5 20.5 M7 17l4-4',
  present: 'M3 4h18v12H3z M8 20h8 M12 16v4',
  presentStop: 'M3 4h18v12H3z M8 20h8 M12 16v4 M9.5 7.5l5 5 M14.5 7.5l-5 5',
  freeze: 'M12 3L12 21 M19.79 7.5L4.21 16.5 M19.79 16.5L4.21 7.5 M12 6.8L9.88 4.68 M12 6.8L14.12 4.68 M16.5 9.4L17.28 6.5 M16.5 9.4L19.4 10.18 M16.5 14.6L19.4 13.82 M16.5 14.6L17.28 17.5 M12 17.2L14.12 19.32 M12 17.2L9.88 19.32 M7.5 14.6L6.72 17.5 M7.5 14.6L4.6 13.82 M7.5 9.4L4.6 10.18 M7.5 9.4L6.72 6.5',
  release: 'M8 5l11 7-11 7z',
  pages: 'M8 3h9l3 3v11H8z M17 3v3h3 M5 7v14h11',
  duplicate: 'M8 8h12v12H8z M4 16V4h12 M14 11v6 M11 14h6',
  pageUp: 'M12 19V5 M6 11l6-6 6 6',
  pageDown: 'M12 5v14 M6 13l6 6 6-6',
  rotateRight: 'M21 4v6h-6 M19.5 15a8 8 0 1 1-1.9-8.3L21 10',
  rotateLeft: 'M3 4v6h6 M4.5 15a8 8 0 1 0 1.9-8.3L3 10',
  toFront: 'M4 14V4h10v4 M8 8h12v12H8z M14 17v-6 M11.5 13.5L14 11l2.5 2.5',
  toBack: 'M16 8h4v12H8v-4 M4 4h12v12H4z M10 7v6 M7.5 10.5L10 13l2.5-2.5',
  trash: 'M4 7h16 M10 4h4 M6 7l1 13h10l1-13 M10 11v6 M14 11v6',
  laser: 'M15 9m-3 0a3 3 0 1 0 6 0a3 3 0 1 0-6 0 M12.5 11.5L4 20 M10.5 9.5L5 11 M14.5 13.5L13 19',
  power: 'M12 3v8 M7.1 6.2a7.5 7.5 0 1 0 9.8 0',
  gear: 'M10.33 5.3L10.69 2.69A9.4 9.4 0 0 1 13.31 2.69L13.67 5.3A6.9 6.9 0 0 1 15.55 6.09L17.66 4.49A9.4 9.4 0 0 1 19.51 6.34L17.91 8.45A6.9 6.9 0 0 1 18.7 10.33L21.31 10.69A9.4 9.4 0 0 1 21.31 13.31L18.7 13.67A6.9 6.9 0 0 1 17.91 15.55L19.51 17.66A9.4 9.4 0 0 1 17.66 19.51L15.55 17.91A6.9 6.9 0 0 1 13.67 18.7L13.31 21.31A9.4 9.4 0 0 1 10.69 21.31L10.33 18.7A6.9 6.9 0 0 1 8.45 17.91L6.34 19.51A9.4 9.4 0 0 1 4.49 17.66L6.09 15.55A6.9 6.9 0 0 1 5.3 13.67L2.69 13.31A9.4 9.4 0 0 1 2.69 10.69L5.3 10.33A6.9 6.9 0 0 1 6.09 8.45L4.49 6.34A9.4 9.4 0 0 1 6.34 4.49L8.45 6.09A6.9 6.9 0 0 1 10.33 5.3Z M12 9.2a2.8 2.8 0 1 0 0 5.6a2.8 2.8 0 1 0 0-5.6z',
  closeDoc: 'M6 3h9l4 4v14H6z M15 3v4h4 M9.5 11.5l6 6 M15.5 11.5l-6 6',
  settings: 'M4 7h9 M17 7h3 M15 5v4 M4 12h3 M11 12h9 M9 10v4 M4 17h11 M19 17h1 M17 15v4',
  copy: 'M9 9h11v11H9z M15 9V4H4v11h5',
  cut: 'M6 7m-3 0a3 3 0 1 0 6 0a3 3 0 1 0-6 0 M6 17m-3 0a3 3 0 1 0 6 0a3 3 0 1 0-6 0 M8.6 8.6L20 19 M8.6 15.4L20 5',
  imageFile: 'M6 3h9l4 4v14H6z M15 3v4h4 M8.5 18l3-3.5 2 2 1.5-1.5 2 3z M10.5 11a1.2 1.2 0 1 0-2.4 0a1.2 1.2 0 1 0 2.4 0z',
  paste: 'M8 3h8v3H8z M6 4.5H5V21h14V4.5h-1 M12 10v7 M9 14l3 3 3-3',
  shape: 'M4 20L11 5 M14 4h6v6h-6z M16.5 20a3.5 3.5 0 1 0 0-7a3.5 3.5 0 1 0 0 7z',
  shapeLine: 'M5 19L19 5',
  shapeArrow: 'M5 19L19 5 M11 5h8v8',
  shapeRect: 'M4 6h16v12H4z',
  shapeEllipse: 'M3 12a9 6.5 0 1 0 18 0a9 6.5 0 1 0-18 0z',
  shapeTriangle: 'M12 4.5L21 19.5H3z',
  lasso: 'M7.5 15.5C4.5 14.5 3 12.6 3 10.5C3 6.9 7 4 12 4s9 2.9 9 6.5S17 17 12 17c-1.2 0-2.4-.2-3.4-.5 M7.5 15.5a2 2 0 1 0 1.1 1 M8 18c-.5 1.3-1.5 2-3 2.5',
  fill:'M4 6h16v12H4z M4 10l4-4 M4 14l8-8 M4 18l12-12 M8 18l12-12 M12 18l8-8 M16 18l4-4',
  object: 'M4 4h16v11l-5 5H4z M20 15h-5v5 M8 9h8 M8 13h5',
  objNote: 'M4 4h16v11l-5 5H4z M20 15h-5v5',
  objTask: 'M4 5h16v14H4z M4 9.5h16 M7 7.25h5',
  objField: 'M5 4h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2z',
  objThought: 'M7 15.5a3.5 3.5 0 0 1-1-6.8A4 4 0 0 1 12 5.6a4 4 0 0 1 6.4 2.6A3.5 3.5 0 0 1 17.5 15.5z M6.3 18.6a1.2 1.2 0 1 0 2.4 0a1.2 1.2 0 1 0-2.4 0z M3.8 21a0.8 0.8 0 1 0 1.6 0a0.8 0.8 0 1 0-1.6 0z',
  image: 'M3 5h18v14H3z M3 16l5-5 4 4 3-3 6 6 M16.5 9.5a1.5 1.5 0 1 0-3 0a1.5 1.5 0 1 0 3 0z',
  ruler: 'M3 15.5L15.5 3 21 8.5 8.5 21z M6 12.5l2.5 2.5 M9 9.5l1.5 1.5 M12 6.5l2.5 2.5',
  compass: 'M12 2v1.5 M12 6.5a1.5 1.5 0 1 0 0-3a1.5 1.5 0 1 0 0 3z M11.3 6.3L6 21 M12.7 6.3L18 21 M7.8 15.5q4.2 2 8.4 0',
  triangle: 'M2.5 18h19L12 8.5z M9 18a3 3 0 0 1 6 0 M6.5 18v-1.5 M17.5 18v-1.5',
  objSpeech: 'M6 4h12a3 3 0 0 1 3 3v6a3 3 0 0 1-3 3h-7l-5 4 1-4H6a3 3 0 0 1-3-3V7a3 3 0 0 1 3-3z',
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
