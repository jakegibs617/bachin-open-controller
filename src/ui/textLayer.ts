/** Helpers that connect text settings to artwork layers and browser storage. */
import { Path, Point } from '../types';
import { FontFolder } from '../core/fontFolder';
import { StrokeFont, TEXT_ORIGIN, parseStrokeFont } from '../core/text';
import { LayerTransform, applyArtworkTransform } from './artworkPlan';

const FONT_CHOICE_KEY = 'bachin-open-controller.text-font-file';
const LAYER_NAME_LENGTH = 28;

type FontStorage = Pick<Storage, 'getItem' | 'setItem'>;

export interface LoadedFont {
  fileName: string;
  font: StrokeFont;
}

export interface FontLibrary {
  folder: string;
  fonts: LoadedFont[];
  problems: string[];
}

export const EMPTY_FONT_LIBRARY: FontLibrary = { folder: '', fonts: [], problems: [] };

/** Checks every file from the font folder. One bad file is reported without hiding the good ones. */
export function buildFontLibrary({ folder, files, problems }: FontFolder): FontLibrary {
  return files.reduce<FontLibrary>((library, { fileName, contents }) => {
    try {
      return { ...library, fonts: [...library.fonts, { fileName, font: parseStrokeFont(contents) }] };
    } catch (caught) {
      const reason = caught instanceof Error ? caught.message : String(caught);
      return { ...library, problems: [...library.problems, `${fileName}: ${reason}`] };
    }
  }, { folder, fonts: [], problems });
}

/** The font used last time, or the first one in the folder. */
export function chooseFont(library: FontLibrary, storage: FontStorage | undefined): LoadedFont | null {
  const remembered = storage?.getItem(FONT_CHOICE_KEY);
  return library.fonts.find((entry) => entry.fileName === remembered) ?? library.fonts[0] ?? null;
}

/** The font a text layer was drawn with, so editing saved text never swaps the handwriting. */
export function fontForText(library: FontLibrary, fontFile: string, fallback: LoadedFont | null): LoadedFont {
  if (!fontFile) {
    if (!fallback) throw new Error('Add a font to the fonts folder first.');
    return fallback;
  }
  const font = library.fonts.find((entry) => entry.fileName === fontFile);
  if (!font) throw new Error(`This text uses the font "${fontFile}", which is not in the fonts folder. Add it there or pick another font.`);
  return font;
}

export function rememberFont(storage: FontStorage | undefined, fileName: string): void {
  try {
    storage?.setItem(FONT_CHOICE_KEY, fileName);
  } catch {
    // Only the preference is lost; the font still works.
  }
}

export function textLayerName(content: string): string {
  const words = content.trim().replace(/\s+/g, ' ');
  return `Text: ${words.length > LAYER_NAME_LENGTH ? `${words.slice(0, LAYER_NAME_LENGTH)}…` : words}`;
}

function pathsCenter(paths: Path[]): Point {
  const xs = paths.flatMap((p) => [p.bounds.minX, p.bounds.maxX]);
  const ys = paths.flatMap((p) => [p.bounds.minY, p.bounds.maxY]);
  const range = (values: number[]) => values.reduce(([lo, hi], v) => [Math.min(lo, v), Math.max(hi, v)], [Infinity, -Infinity]);
  const [x0, x1] = range(xs);
  const [y0, y1] = range(ys);
  return { x: (x0 + x1) / 2, y: (y0 + y1) / 2 };
}

function placeOrigin(paths: Path[], t: LayerTransform): Point {
  const center = pathsCenter(paths);
  const marker: Path = {
    id: 'origin',
    segments: [{ ...TEXT_ORIGIN }],
    bounds: { minX: TEXT_ORIGIN.x, maxX: TEXT_ORIGIN.x, minY: TEXT_ORIGIN.y, maxY: TEXT_ORIGIN.y }
  };
  const [placed] = applyArtworkTransform(
    [marker], center.x, center.y, t.scale, t.scaleY, t.x, t.y, t.rotation, t.flipX, t.flipY
  );
  return placed.segments[0];
}

/**
 * Layers scale and rotate around their own center, which moves when their paths change.
 * This adjusts the offset so every point of the bed drawing keeps landing where it did before:
 * edited text stays put, and a new pen-color layer lines up with the one already placed.
 */
export function matchPlacement<T extends LayerTransform>(
  before: Path[], after: Path[], transform: T
): T {
  const from = placeOrigin(before, transform);
  const to = placeOrigin(after, transform);
  return { ...transform, x: transform.x + from.x - to.x, y: transform.y + from.y - to.y };
}

export function pathsToSvgDataUrl(paths: Path[], bed: { width: number; height: number }): string {
  const d = paths.map((path) => (
    path.segments.map((s, i) => `${i === 0 ? 'M' : 'L'} ${s.x.toFixed(3)} ${s.y.toFixed(3)}`).join(' ')
  )).join(' ');
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${bed.width}mm" height="${bed.height}mm" `
    + `viewBox="0 0 ${bed.width} ${bed.height}"><path d="${d}" fill="none" stroke="#000" stroke-width="0.3"/></svg>`;
  return `data:image/svg+xml;base64,${btoa(svg)}`;
}
