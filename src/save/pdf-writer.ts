import {
  degrees,
  PDFArray,
  PDFPage,
  PDFPageLeaf,
  rgb,
  LineCapStyle,
  PDFBool,
  PDFDict,
  PDFDocument,
  PDFHexString,
  PDFName,
  PDFRef,
  PDFStream,
  PDFString,
  type PDFContext,
  type PDFObject,
} from 'pdf-lib';
import { imageToAnnotation, objectToAnnotation, strokeToAnnotation, type Matrix } from './appearance';
import { isImageObject, isPageObject, type InkElement, type PageObject } from '../ink/objects';
import type { ImageType } from '../ink/images';
import { INK_ATTACHMENT_NAME } from './ink-data';
import { SHAPE_FILL_OPACITY, type Stroke } from '../ink/stroke';
import { PATTERN_STYLES, isIdentityPlan, patternLines, sourceRotation, viewRotation, type PageSource } from '../pdf/page-source';

/**
 * Schreibt und entfernt Inkpane-Anmerkungen mit pdf-lib. Läuft im Save-Worker, damit das
 * Einlesen großer PDFs die Stifteingabe nicht blockiert.
 */

export interface PageInk {
  /** 0-basiert */
  pageIndex: number;
  /** Anzeige-Koordinaten (PDF-Punkte, oben links) → Nutzerkoordinaten der Seite */
  toPdf: Matrix;
  /** Striche und Objekte in Zeichenreihenfolge (so werden die Anmerkungen angelegt) */
  elements: InkElement[];
}

/** Bilddaten eines eingefügten Bilds für die Kopie */
export interface ImagePayload {
  id: string;
  type: ImageType;
  bytes: Uint8Array;
}

/** Wird beim Laden geschützter PDFs geworfen (pdf-lib kann sie nicht schreiben). */
export class EncryptedPdfError extends Error {
  constructor() {
    super('Das PDF ist verschlüsselt.');
    this.name = 'EncryptedPdfError';
  }
}

const KEY_MARK = PDFName.of('Inkpane');
const NM_PREFIX = 'inkpane-';

async function load(bytes: Uint8Array): Promise<PDFDocument> {
  try {
    return await PDFDocument.load(bytes, { updateMetadata: false });
  } catch (error) {
    if (error instanceof Error && /encrypt/i.test(error.message)) throw new EncryptedPdfError();
    throw error;
  }
}

/**
 * Entfernt alles, was Inkpane in eine Kopie geschrieben hat: die Anmerkungen (samt
 * Erscheinungsbildern) und den Anhang mit den Strichdaten. Gibt `null` zurück, wenn es nichts
 * zu entfernen gab (dann bleiben die Originalbytes unangetastet).
 */
export async function stripInkpane(bytes: Uint8Array): Promise<Uint8Array | null> {
  const doc = await load(bytes);
  const removedAnnots = removeInkpaneAnnotations(doc);
  const removedFiles = removeInkAttachment(doc);
  if (!removedAnnots && !removedFiles) return null;
  return doc.save();
}

/**
 * Baut die Kopie: vorhandene Inkpane-Daten entfernen (falls die Basis selbst eine Kopie ist),
 * je Strich eine Ink-Anmerkung mit Erscheinungsbild anlegen und die Strichdaten anhängen.
 */
export async function writeCopy(
  base: Uint8Array,
  pages: readonly PageInk[],
  inkJson: Uint8Array,
  plan: readonly PageSource[] | null = null,
  images: readonly ImagePayload[] = [],
): Promise<Uint8Array> {
  const doc = await load(base);
  removeInkpaneAnnotations(doc);
  removeInkAttachment(doc);
  const now = new Date();
  const allPages = plan ? applyPagePlan(doc, plan) : doc.getPages();
  // Jedes Bild nur einmal in die Datei, auch wenn es mehrfach vorkommt
  const imageRefs = new Map<string, PDFRef>();
  for (const image of images) {
    if (imageRefs.has(image.id)) continue;
    try {
      // Kopie im eigenen Realm (pdf-lib prüft mit instanceof)
      const bytes = new Uint8Array(image.bytes);
      const embedded = image.type === 'image/jpeg' ? await doc.embedJpg(bytes) : await doc.embedPng(bytes);
      imageRefs.set(image.id, embedded.ref);
    } catch (error) {
      console.warn('Bild nicht eingebettet', error);
    }
  }
  for (const { pageIndex, toPdf, elements } of pages) {
    const page = allPages[pageIndex];
    if (!page) continue;
    // Reihenfolge der Anmerkungen = Zeichenreihenfolge: Objekte decken ältere Striche ab
    for (const element of elements) {
      const ref = isImageObject(element)
        ? createImageAnnotation(doc.context, page.ref, element, imageRefs.get(element.image), toPdf, now)
        : isPageObject(element)
          ? createObjectAnnotation(doc.context, page.ref, element, toPdf, now)
          : createInkAnnotation(doc.context, page.ref, element, toPdf, now);
      if (ref) page.node.addAnnot(ref);
    }
  }
  attachInkData(doc, inkJson, now);
  doc.setModificationDate(now);
  return doc.save();
}

const INHERITABLE = ['Resources', 'MediaBox', 'CropBox', 'Rotate'] as const;

/**
 * Bringt die Seiten in die Folge, die Inkpane zeigt: Seiten des PDFs (auch mehrfach =
 * dupliziert), leere Seiten mit Muster; nicht mehr vorkommende Seiten fallen heraus. Gibt die
 * Seiten in der neuen Reihenfolge zurück. Wurden Seiten entfernt, werden danach alle nicht mehr
 * erreichbaren Objekte gelöscht – gelöschte Seiten stehen dann wirklich nicht mehr in der Datei.
 */
export function applyPagePlan(doc: PDFDocument, plan: readonly PageSource[]): PDFPage[] {
  const original = doc.getPages();
  if (isIdentityPlan(plan, original.length)) return original;
  if (plan.length === 0) throw new Error('Leere Seitenfolge');

  // Geerbte Werte (Größe, Ressourcen, Drehung) an jede Seite schreiben: Die Seiten hängen danach
  // direkt unter dem Wurzelknoten und dürfen nichts verlieren
  for (const page of original) {
    for (const key of INHERITABLE) {
      const name = PDFName.of(key);
      const value = page.node.getInheritableAttribute(name);
      if (value && !page.node.get(name)) page.node.set(name, value);
    }
  }

  // Drehung im PDF vor allen Änderungen (Duplikate können anders gedreht sein als ihre Vorlage)
  const rotations = original.map((page) => page.getRotation().angle);
  const used = new Set<number>();
  const result = plan.map((source): PDFPage => {
    if (source.kind === 'blank') return createBlankPage(doc, source);
    const page = original[source.index];
    if (!page) throw new Error(`Seite ${source.index + 1} fehlt`);
    let target = page;
    if (!used.has(source.index)) used.add(source.index);
    else target = clonePage(doc, page);
    // „Seite drehen“: zur Drehung im PDF hinzu (/Rotate)
    const angle = viewRotation({ rotate: rotations[source.index] ?? 0 }, sourceRotation(source));
    if (target.getRotation().angle !== angle) target.setRotation(degrees(angle));
    return target;
  });

  for (let i = doc.getPageCount() - 1; i >= 0; i--) doc.removePage(i);
  for (const page of result) doc.addPage(page);
  if (used.size < original.length) pruneUnreachable(doc);
  return result;
}

/** Duplikat einer Seite: gleicher Inhalt (Streams und Ressourcen geteilt), eigene Anmerkungen. */
function clonePage(doc: PDFDocument, page: PDFPage): PDFPage {
  const context = doc.context;
  const node = page.node.clone(context);
  const ref = context.register(node);
  // Strukturbaum (Barrierefreiheit) gehört zur Originalseite
  node.delete(PDFName.of('StructParents'));
  const annots = page.node.Annots();
  node.delete(PDFName.of('Annots'));
  if (annots) {
    const copies: PDFRef[] = [];
    for (let i = 0; i < annots.size(); i++) {
      const dict = annots.lookup(i);
      if (!(dict instanceof PDFDict)) continue;
      const subtype = dict.lookup(PDFName.of('Subtype'));
      // Formularfelder und Popups hängen an anderen Objekten – nicht mitkopieren
      if (subtype === PDFName.of('Widget') || subtype === PDFName.of('Popup')) continue;
      const copy = dict.clone(context);
      copy.delete(PDFName.of('Popup'));
      copy.delete(PDFName.of('IRT'));
      copy.set(PDFName.of('P'), ref);
      copies.push(context.register(copy));
    }
    if (copies.length > 0) node.set(PDFName.of('Annots'), context.obj(copies));
  }
  return PDFPage.of(node as PDFPageLeaf, ref, doc);
}

/** Leere Seite, weiß oder mit Muster (kariert, liniert, Lineatur, Koordinaten …) als Vektorlinien. */
function createBlankPage(doc: PDFDocument, source: Extract<PageSource, { kind: 'blank' }>): PDFPage {
  const page = PDFPage.create(doc);
  page.setSize(source.width, source.height);
  for (const line of patternLines(source.width, source.height, source.background)) {
    const style = PATTERN_STYLES[line.weight ?? 'normal'];
    const [r, g, b] = style.color;
    page.drawLine({
      start: { x: line.x1, y: source.height - line.y1 },
      end: { x: line.x2, y: source.height - line.y2 },
      thickness: style.width,
      color: rgb(r, g, b),
      lineCap: line.weight === 'axis' ? LineCapStyle.Round : undefined,
    });
  }
  return page;
}

/** Löscht alle indirekten Objekte, die vom Trailer aus nicht mehr erreichbar sind. */
export function pruneUnreachable(doc: PDFDocument): number {
  const context = doc.context;
  const seen = new Set<string>();
  const info = context.trailerInfo;
  const stack: (PDFObject | undefined)[] = [info.Root, info.Info, info.Encrypt, info.ID];
  while (stack.length > 0) {
    const object = stack.pop();
    if (!object) continue;
    if (object instanceof PDFRef) {
      if (seen.has(object.tag)) continue;
      seen.add(object.tag);
      stack.push(context.lookup(object));
    } else if (object instanceof PDFStream) {
      stack.push(object.dict);
    } else if (object instanceof PDFDict) {
      for (const [, value] of object.entries()) stack.push(value);
    } else if (object instanceof PDFArray) {
      for (let i = 0; i < object.size(); i++) stack.push(object.get(i));
    }
  }
  let removed = 0;
  for (const [ref] of context.enumerateIndirectObjects()) {
    if (seen.has(ref.tag)) continue;
    context.delete(ref);
    removed++;
  }
  return removed;
}

function createInkAnnotation(context: PDFContext, pageRef: PDFRef, stroke: Stroke, toPdf: Matrix, now: Date): PDFRef | null {
  const data = strokeToAnnotation(stroke, toPdf);
  if (!data) return null;
  const highlighter = data.tool === 'highlighter';
  const states: Record<string, unknown> = {};
  if (highlighter) states.GS0 = { Type: 'ExtGState', BM: 'Multiply', ca: 0.4, CA: 0.4 };
  if (data.fill) states.GS1 = { Type: 'ExtGState', ca: SHAPE_FILL_OPACITY };
  const resources = Object.keys(states).length > 0 ? context.obj({ ExtGState: states } as never) : context.obj({});
  const appearance = context.flateStream(data.content, {
    Type: 'XObject',
    Subtype: 'Form',
    BBox: data.rect,
    Resources: resources,
  });
  const apRef = context.register(appearance);
  const annot = context.obj({
    Type: 'Annot',
    Subtype: 'Ink',
    Rect: data.rect,
    InkList: [data.inkList],
    C: data.rgb,
    BS: { Type: 'Border', W: Math.round(data.width * 100) / 100, S: 'S' },
    // Drucken
    F: 4,
    P: pageRef,
    AP: { N: apRef },
  });
  annot.set(PDFName.of('NM'), PDFString.of(`${NM_PREFIX}${stroke.id}-${now.getTime().toString(36)}`));
  annot.set(PDFName.of('M'), PDFString.fromDate(now));
  // Bewusst kein /Contents: Edge zeigt sonst an jedem Strich ein Kommentar-Symbol
  annot.set(KEY_MARK, PDFBool.True);
  return context.register(annot);
}

/**
 * Standardobjekt als Quadrat-Anmerkung mit eigenem Erscheinungsbild (Fläche, Rand, ggf. Text).
 * /C und /IC tragen Rand- und Flächenfarbe für Programme, die das Erscheinungsbild neu aufbauen.
 */
function createObjectAnnotation(context: PDFContext, pageRef: PDFRef, obj: PageObject, toPdf: Matrix, now: Date): PDFRef {
  const data = objectToAnnotation(obj, toPdf);
  const resources = data.hasText
    ? context.obj({ Font: { F1: { Type: 'Font', Subtype: 'Type1', BaseFont: 'Helvetica-Bold', Encoding: 'WinAnsiEncoding' } } } as never)
    : context.obj({});
  const appearance = context.flateStream(data.content, {
    Type: 'XObject',
    Subtype: 'Form',
    BBox: data.rect,
    Resources: resources,
  });
  const apRef = context.register(appearance);
  const annot = context.obj({
    Type: 'Annot',
    Subtype: 'Square',
    Rect: data.rect,
    C: data.line,
    IC: data.interior,
    BS: { Type: 'Border', W: Math.round(data.lineWidth * 100) / 100, S: 'S' },
    F: 4,
    P: pageRef,
    AP: { N: apRef },
  });
  annot.set(PDFName.of('NM'), PDFString.of(`${NM_PREFIX}obj-${obj.id}-${now.getTime().toString(36)}`));
  annot.set(PDFName.of('M'), PDFString.fromDate(now));
  annot.set(KEY_MARK, PDFBool.True);
  return context.register(annot);
}

/**
 * Eingefügtes Bild als Stempel-Anmerkung, deren Erscheinungsbild das Bild zeigt (so erscheint es
 * in Edge, Acrobat usw. an seiner Stelle und in Zeichenreihenfolge zwischen den Strichen).
 */
function createImageAnnotation(context: PDFContext, pageRef: PDFRef, obj: PageObject, imageRef: PDFRef | undefined, toPdf: Matrix, now: Date): PDFRef | null {
  if (!imageRef) return null;
  const data = imageToAnnotation(obj, toPdf);
  const appearance = context.flateStream(data.content, {
    Type: 'XObject',
    Subtype: 'Form',
    BBox: data.rect,
    Resources: { XObject: { Im0: imageRef } },
  });
  const apRef = context.register(appearance);
  const annot = context.obj({
    Type: 'Annot',
    Subtype: 'Stamp',
    Rect: data.rect,
    F: 4,
    P: pageRef,
    AP: { N: apRef },
  });
  annot.set(PDFName.of('NM'), PDFString.of(`${NM_PREFIX}img-${obj.id}-${now.getTime().toString(36)}`));
  annot.set(PDFName.of('M'), PDFString.fromDate(now));
  annot.set(KEY_MARK, PDFBool.True);
  return context.register(annot);
}

/** Inkpane-Anmerkung? Erkannt am eigenen Schlüssel oder an der Kennung (NM). */
function isInkpaneAnnot(dict: PDFDict): boolean {
  if (dict.has(KEY_MARK)) return true;
  const nm = dict.lookup(PDFName.of('NM'));
  return (nm instanceof PDFString || nm instanceof PDFHexString) && nm.decodeText().startsWith(NM_PREFIX);
}

function removeInkpaneAnnotations(doc: PDFDocument): boolean {
  const context = doc.context;
  let removedAny = false;
  for (const page of doc.getPages()) {
    const annots = page.node.Annots();
    if (!annots) continue;
    for (let i = annots.size() - 1; i >= 0; i--) {
      const entry = annots.get(i);
      const dict = entry instanceof PDFRef ? context.lookup(entry) : entry;
      if (!(dict instanceof PDFDict) || !isInkpaneAnnot(dict)) continue;
      annots.remove(i);
      deleteAppearance(context, dict);
      if (entry instanceof PDFRef) context.delete(entry);
      removedAny = true;
    }
    if (annots.size() === 0) page.node.delete(PDFName.of('Annots'));
  }
  return removedAny;
}

/** Löscht die Erscheinungsbild-Streams einer Anmerkung, damit keine verwaisten Objekte bleiben. */
function deleteAppearance(context: PDFContext, annot: PDFDict): void {
  const ap = annot.lookup(PDFName.of('AP'));
  if (!(ap instanceof PDFDict)) return;
  for (const key of ['N', 'R', 'D']) {
    const raw = ap.get(PDFName.of(key));
    if (raw instanceof PDFRef) {
      const target = context.lookup(raw);
      if (target instanceof PDFDict) deleteRefs(context, target);
      if (target instanceof PDFStream) deleteImages(context, target.dict);
      context.delete(raw);
    } else if (raw instanceof PDFDict) {
      deleteRefs(context, raw);
    }
  }
}

/**
 * Bilder im Erscheinungsbild einer Inkpane-Anmerkung (eingefügte Bilder) samt Transparenzmaske
 * löschen – sie gehören nur zu Inkpane-Anmerkungen und kämen beim nächsten Speichern neu hinzu.
 */
function deleteImages(context: PDFContext, form: PDFDict): void {
  const resources = form.lookup(PDFName.of('Resources'));
  const xobjects = resources instanceof PDFDict ? resources.lookup(PDFName.of('XObject')) : undefined;
  if (!(xobjects instanceof PDFDict)) return;
  for (const [, value] of xobjects.entries()) {
    if (!(value instanceof PDFRef)) continue;
    const image = context.lookup(value);
    if (!(image instanceof PDFStream) || image.dict.lookup(PDFName.of('Subtype')) !== PDFName.of('Image')) continue;
    const mask = image.dict.get(PDFName.of('SMask'));
    if (mask instanceof PDFRef) context.delete(mask);
    context.delete(value);
  }
}

/** Für Zustands-Wörterbücher im Erscheinungsbild: referenzierte Streams löschen. */
function deleteRefs(context: PDFContext, dict: PDFDict): void {
  for (const [, value] of dict.entries()) {
    if (value instanceof PDFRef && context.lookup(value) instanceof PDFStream) context.delete(value);
  }
}

// ---- Anhang mit den Strichdaten (Namensbaum /Names /EmbeddedFiles) ----

function embeddedFilesRoot(doc: PDFDocument, create: boolean): PDFDict | null {
  const catalog = doc.catalog;
  let names = catalog.lookup(PDFName.of('Names'));
  if (!(names instanceof PDFDict)) {
    if (!create) return null;
    names = doc.context.obj({});
    catalog.set(PDFName.of('Names'), names);
  }
  const namesDict = names as PDFDict;
  let files = namesDict.lookup(PDFName.of('EmbeddedFiles'));
  if (!(files instanceof PDFDict)) {
    if (!create) return null;
    files = doc.context.obj({ Names: [] });
    namesDict.set(PDFName.of('EmbeddedFiles'), files);
  }
  return files as PDFDict;
}

function nameText(value: PDFObject | undefined): string | null {
  return value instanceof PDFString || value instanceof PDFHexString ? value.decodeText() : null;
}

function removeInkAttachment(doc: PDFDocument): boolean {
  const root = embeddedFilesRoot(doc, false);
  if (!root) return false;
  const removed: PDFRef[] = [];
  const visit = (node: PDFDict, depth: number): void => {
    if (depth > 20) return;
    const names = node.lookup(PDFName.of('Names'));
    if (names instanceof PDFArray) {
      for (let i = names.size() - 2; i >= 0; i -= 2) {
        if (nameText(names.get(i)) !== INK_ATTACHMENT_NAME) continue;
        const spec = names.get(i + 1);
        names.remove(i + 1);
        names.remove(i);
        if (spec instanceof PDFRef) removed.push(spec);
      }
    }
    const kids = node.lookup(PDFName.of('Kids'));
    if (kids instanceof PDFArray) {
      for (let i = 0; i < kids.size(); i++) {
        const kid = kids.lookup(i);
        if (kid instanceof PDFDict) visit(kid, depth + 1);
      }
    }
  };
  visit(root, 0);
  if (removed.length === 0) return false;

  const context = doc.context;
  for (const ref of removed) {
    const spec = context.lookup(ref);
    if (spec instanceof PDFDict) {
      const ef = spec.lookup(PDFName.of('EF'));
      if (ef instanceof PDFDict) {
        const file = ef.get(PDFName.of('F'));
        if (file instanceof PDFRef) context.delete(file);
      }
    }
    context.delete(ref);
  }
  // Verweise in /AF (Associated Files) ebenfalls entfernen
  const af = doc.catalog.lookup(PDFName.of('AF'));
  if (af instanceof PDFArray) {
    for (let i = af.size() - 1; i >= 0; i--) {
      const entry = af.get(i);
      if (entry instanceof PDFRef && removed.some((r) => r === entry || r.toString() === entry.toString())) af.remove(i);
    }
  }
  return true;
}

function attachInkData(doc: PDFDocument, json: Uint8Array, now: Date): void {
  const context = doc.context;
  // Kopie im eigenen Realm: pdf-lib prüft mit instanceof (Test-Umgebung, Worker-Übergabe)
  const fileStream = context.flateStream(new Uint8Array(json), {
    Type: 'EmbeddedFile',
    Subtype: 'application/json',
    Params: { Size: json.length, ModDate: PDFString.fromDate(now) },
  });
  const fileRef = context.register(fileStream);
  const spec = context.obj({ Type: 'Filespec', EF: { F: fileRef } });
  spec.set(PDFName.of('F'), PDFString.of(INK_ATTACHMENT_NAME));
  spec.set(PDFName.of('UF'), PDFHexString.fromText(INK_ATTACHMENT_NAME));
  spec.set(PDFName.of('Desc'), PDFHexString.fromText('Inkpane-Strichdaten (damit die Zeichnungen in Inkpane bearbeitbar bleiben)'));
  const specRef = context.register(spec);

  const root = embeddedFilesRoot(doc, true)!;
  const key = PDFHexString.fromText(INK_ATTACHMENT_NAME);
  const names = root.lookup(PDFName.of('Names'));
  if (names instanceof PDFArray) {
    // Namensbaum ist sortiert: an passender Stelle einfügen
    let index = 0;
    while (index < names.size() && (nameText(names.get(index)) ?? '') < INK_ATTACHMENT_NAME) index += 2;
    names.insert(index, specRef);
    names.insert(index, key);
    return;
  }
  const kids = root.lookup(PDFName.of('Kids'));
  if (kids instanceof PDFArray) {
    // Baum mit Unterknoten: eigenes Blatt anhängen (Leser durchlaufen alle Blätter)
    const leaf = context.obj({ Names: [key, specRef], Limits: [key, key] });
    kids.push(context.register(leaf));
    return;
  }
  root.set(PDFName.of('Names'), context.obj([key, specRef]));
}
