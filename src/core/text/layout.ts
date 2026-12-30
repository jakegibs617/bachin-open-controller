/**
 * Sets text in a stroke font and returns pen paths in bed millimetres.
 * Letters are spaced by the shape of their edges, so an "a" tucks in next to a "T".
 */
import { BoundingBox, Path, Point } from '../../types';
import { Stroke, StrokeFont } from './strokeFont';
import { MAX_TEXT_LENGTH, TextSettings } from './settings';

/** Top-left corner of the text box on the bed. Moving the layer is done by its transform. */
export const TEXT_ORIGIN: Point = { x: 10, y: 10 };

// Proportions of capital height, measured from real handwriting.
const LETTER_GAP = 0.107;
const WORD_GAP = 0.51;
const LINE_PITCH = 1.48;
const BAND_HEIGHT = 0.067;
const MIN_ADVANCE = 0.55;
const UNDERLINE_DEPTH = 0.24;
const BASELINE_WOBBLE = 0.02;
const SIZE_WOBBLE = 0.03;
const EXTRA_GAP: Readonly<Record<string, number>> = { '!': 0.067, '-': 0.094, '?': 0.054 };

const BOLD_OFFSET_MM = 0.3;
const MAX_TOTAL_POINTS = 400_000;

const PLAIN_CHARACTERS: Readonly<Record<string, string>> = {
  '\u2018': "'", '\u2019': "'", '\u201c': '"', '\u201d': '"', '\u2013': '-', '\u2014': '-', '\u00a0': ' ', '\t': '    '
};

interface EdgeProfile { left: Map<number, number>; right: Map<number, number>; width: number }
interface Word { strokes: Stroke[]; width: number }
interface Line { strokes: Stroke[]; width: number }
type GlyphPicker = (character: string) => Stroke[];

/** Small seeded generator (mulberry32), so a saved layer always redraws the same way. */
function createRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shift(strokes: Stroke[], dx: number, dy = 0): Stroke[] {
  return strokes.map((stroke) => stroke.map((p) => ({ x: p.x + dx, y: p.y + dy })));
}

/** Never uses the same variant twice running, and varies size and height slightly. Unit: capital height = 1. */
function createGlyphPicker(font: StrokeFont, seed: number): GlyphPicker {
  const random = createRandom(seed);
  const last = new Map<string, number>();
  const spread = (amount: number) => (random() * 2 - 1) * amount;
  return (character) => {
    const variants = font.glyphs.get(character) ?? [];
    const previous = last.get(character);
    const choices = variants.map((_, index) => index).filter((index) => index !== previous || variants.length === 1);
    const pick = choices[Math.floor(random() * choices.length)];
    last.set(character, pick);
    const scale = (1 + spread(SIZE_WOBBLE)) / font.capHeight;
    const dy = spread(BASELINE_WOBBLE);
    return variants[pick].map((stroke) => stroke.map((p) => ({ x: p.x * scale, y: p.y * scale + dy })));
  };
}

/** Leftmost and rightmost ink in each height band, spread one band up and down. */
function edgeProfile(strokes: Stroke[]): EdgeProfile {
  const left = new Map<number, number>();
  const right = new Map<number, number>();
  const mark = (x: number, y: number) => {
    const band = Math.round(y / BAND_HEIGHT);
    for (const b of [band - 1, band, band + 1]) {
      left.set(b, Math.min(left.get(b) ?? x, x));
      right.set(b, Math.max(right.get(b) ?? x, x));
    }
  };
  for (const stroke of strokes) {
    for (let i = 1; i < stroke.length; i += 1) {
      const [a, b] = [stroke[i - 1], stroke[i]];
      const steps = Math.max(1, Math.ceil(Math.abs(b.y - a.y) / BAND_HEIGHT));
      for (let s = 0; s <= steps; s += 1) mark(a.x + (b.x - a.x) * s / steps, a.y + (b.y - a.y) * s / steps);
    }
  }
  return { left, right, width: Math.max(...right.values()) };
}

function layoutWord(text: string, pickGlyph: GlyphPicker, letterGap: number): Word {
  const strokes: Stroke[] = [];
  let x = 0;
  let width = 0;
  let previous: EdgeProfile | undefined;
  for (const character of text) {
    const glyph = pickGlyph(character);
    const profile = edgeProfile(glyph);
    if (previous) {
      let advance = previous.width * MIN_ADVANCE;
      for (const [band, leftEdge] of profile.left) {
        const rightEdge = previous.right.get(band);
        if (rightEdge !== undefined) advance = Math.max(advance, rightEdge - leftEdge);
      }
      x += Math.max(0, advance + letterGap + (EXTRA_GAP[character] ?? 0));
    }
    strokes.push(...shift(glyph, x));
    width = Math.max(width, x + profile.width);
    previous = profile;
  }
  return { strokes, width };
}

/** Splits one typed line into lines that fit the box. Typed spaces, including leading ones, are kept. */
function wrapLine(raw: string, boxWidth: number, pickGlyph: GlyphPicker, letterGap: number): Line[] {
  const lines: Line[] = [];
  let strokes: Stroke[] = [];
  let width = 0;
  let pendingSpace = 0;
  for (const token of raw.match(/ +|[^ ]+/g) ?? []) {
    if (token[0] === ' ') {
      pendingSpace = token.length * WORD_GAP;
      continue;
    }
    const word = layoutWord(token, pickGlyph, letterGap);
    if (word.width > boxWidth) {
      throw new Error(`"${token.slice(0, 30)}" is wider than the text box. Make the letters smaller or the box wider.`);
    }
    if (strokes.length === 0) {
      pendingSpace = Math.min(pendingSpace, boxWidth - word.width);      // keep as much indent as fits
    } else if (width + pendingSpace + word.width > boxWidth) {
      lines.push({ strokes, width });
      strokes = [];
      width = 0;
      pendingSpace = 0;
    }
    const x = width + pendingSpace;
    strokes.push(...shift(word.strokes, x));
    width = x + word.width;
    pendingSpace = 0;
  }
  return [...lines, { strokes, width }];
}

function underlineFor(line: Line): Stroke[] {
  if (line.strokes.length === 0) return [];
  const start = line.strokes.reduce((min, stroke) => stroke.reduce((m, p) => Math.min(m, p.x), min), Infinity);
  return [[{ x: start, y: UNDERLINE_DEPTH }, { x: line.width, y: UNDERLINE_DEPTH }]];
}

function boundsOf(stroke: Stroke): BoundingBox {
  return stroke.reduce((b, p) => ({
    minX: Math.min(b.minX, p.x), maxX: Math.max(b.maxX, p.x), minY: Math.min(b.minY, p.y), maxY: Math.max(b.maxY, p.y)
  }), { minX: Infinity, maxX: -Infinity, minY: Infinity, maxY: -Infinity });
}

function toPath(stroke: Stroke, index: number): Path {
  return {
    id: `text-${index + 1}`,
    segments: stroke.map((p, i) => ({ x: p.x, y: p.y, penDown: i > 0 })),
    bounds: boundsOf(stroke)
  };
}

function plainText(content: string): string {
  return content.replace(/\r\n?/g, '\n').replace(/[\u2018\u2019\u201c\u201d\u2013\u2014\u00a0\t]/g, (c) => PLAIN_CHARACTERS[c]);
}

export function missingCharacters(content: string, font: StrokeFont): string[] {
  return [...new Set(plainText(content))].filter((c) => c !== ' ' && c !== '\n' && !font.glyphs.has(c));
}

export function layoutText(settings: TextSettings, font: StrokeFont, bed: { width: number; height: number }): Path[] {
  const { letterHeightMm: size, align, lineSpacing } = settings;
  const content = plainText(settings.content).trimEnd();
  if (!content.trim()) throw new Error('Type some text first.');
  if (content.length > MAX_TEXT_LENGTH) throw new Error(`Text is limited to ${MAX_TEXT_LENGTH} characters.`);
  const missing = missingCharacters(content, font);
  if (missing.length > 0) throw new Error(`Not in this font yet: ${missing.slice(0, 10).join(' ')}`);

  const boxWidth = settings.boxWidthMm / size;
  const pickGlyph = createGlyphPicker(font, settings.seed);
  const letterGap = LETTER_GAP + settings.letterSpacingMm / size;
  const lines = content.split('\n').flatMap((raw) => wrapLine(raw, boxWidth, pickGlyph, letterGap));
  const slant = Math.tan(settings.slantDeg * Math.PI / 180);
  const alignFactor = { left: 0, center: 0.5, right: 1 }[align];

  const strokes = lines.flatMap((line, row) => {
    const dx = TEXT_ORIGIN.x + (boxWidth - line.width) * alignFactor * size;
    const baseline = TEXT_ORIGIN.y + size * (1 + row * LINE_PITCH * lineSpacing);
    const inked = settings.underline ? [...line.strokes, ...underlineFor(line)] : line.strokes;
    return inked.map((stroke) => stroke.map((p) => ({ x: dx + (p.x - p.y * slant) * size, y: baseline + p.y * size })));
  });
  const drawn = settings.bold ? strokes.flatMap((s) => [s, ...shift([s], BOLD_OFFSET_MM)]) : strokes;
  if (drawn.reduce((sum, s) => sum + s.length, 0) > MAX_TOTAL_POINTS) throw new Error('That is too much text for one layer.');

  const paths = drawn.map(toPath);
  // A backward slant may lean left of the text box, so the left side is checked by width, not position.
  const left = paths.reduce((min, { bounds }) => Math.min(min, bounds.minX), Infinity);
  const right = paths.reduce((max, { bounds }) => Math.max(max, bounds.maxX), -Infinity);
  if (right > bed.width || right - left > bed.width || paths.some(({ bounds: b }) => b.minY < 0 || b.maxY > bed.height)) {
    throw new Error('The text runs off the plotter bed. Use smaller letters, a narrower box or less text.');
  }
  return paths;
}
