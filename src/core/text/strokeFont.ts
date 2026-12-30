/**
 * Single-line stroke fonts: each character is a set of pen strokes, not an outline.
 * Fonts are JSON files the user loads, so every value is checked before use.
 */
import { Point } from '../../types';
import { isRecord } from '../typeGuards';

export type Stroke = Point[];

export interface StrokeFont {
  name: string;
  /** Height of a capital letter in the font's own millimetres. Baseline is y = 0 and y grows downwards. */
  capHeight: number;
  glyphs: ReadonlyMap<string, readonly Stroke[][]>;
}

export const STROKE_FONT_FORMAT = 'single-line-strokes/1';
export const MAX_FONT_FILE_CHARS = 4_000_000;
const MAX_CHARACTERS = 1000;
const MAX_VARIANTS = 20;
const MAX_STROKES = 60;
const MAX_POINTS = 2000;
const MAX_VARIANT_POINTS = 5000;
/** Ink may reach this many capital heights from the baseline; keeps layout work bounded. */
const MAX_REACH = 5;
const CAP_HEIGHT_RANGE = { min: 0.5, max: 100 };
const DEFAULT_NAME = 'Handwriting';

function isCoordinate(value: unknown, limit: number): value is number {
  return typeof value === 'number' && Number.isFinite(value) && Math.abs(value) <= limit;
}

function parseStroke(value: unknown, label: string, limit: number): Stroke {
  if (!Array.isArray(value) || value.length < 2 || value.length > MAX_POINTS) {
    throw new Error(`Font file has an invalid stroke in ${label}.`);
  }
  return value.map((point: unknown) => {
    if (!Array.isArray(point) || !isCoordinate(point[0], limit) || !isCoordinate(point[1], limit)) {
      throw new Error(`Font file has an invalid point in ${label}.`);
    }
    return { x: point[0], y: point[1] };
  });
}

function parseVariants(value: unknown, label: string, limit: number): Stroke[][] {
  if (!Array.isArray(value) || value.length === 0 || value.length > MAX_VARIANTS) {
    throw new Error(`Font file has no usable drawing for ${label}.`);
  }
  return value.map((variant: unknown) => {
    const strokes = isRecord(variant) ? variant.strokes : undefined;
    if (!Array.isArray(strokes) || strokes.length === 0 || strokes.length > MAX_STROKES) {
      throw new Error(`Font file has no usable drawing for ${label}.`);
    }
    const parsed = strokes.map((stroke) => parseStroke(stroke, label, limit));
    if (parsed.reduce((sum, stroke) => sum + stroke.length, 0) > MAX_VARIANT_POINTS) {
      throw new Error(`Font file has too much detail in ${label}.`);
    }
    return parsed;
  });
}

export function parseStrokeFont(contents: string): StrokeFont {
  if (contents.length > MAX_FONT_FILE_CHARS) throw new Error('Font file is too large.');
  let data: unknown;
  try {
    data = JSON.parse(contents);
  } catch {
    throw new Error('Font file is not valid JSON.');
  }
  if (!isRecord(data) || data.format !== STROKE_FONT_FORMAT || !isRecord(data.glyphs)) {
    throw new Error('This is not a single-line handwriting font file.');
  }
  const { capHeight } = data;
  if (typeof capHeight !== 'number' || !(capHeight >= CAP_HEIGHT_RANGE.min && capHeight <= CAP_HEIGHT_RANGE.max)) {
    throw new Error('Font file has an invalid capital height.');
  }
  const entries = Object.entries(data.glyphs);
  if (entries.length === 0 || entries.length > MAX_CHARACTERS) {
    throw new Error('Font file has no characters, or too many.');
  }
  const glyphs = new Map(entries.map(([character, variants]) => {
    if (Array.from(character).length !== 1) throw new Error('Font file has an invalid character name.');
    return [character, parseVariants(variants, `"${character}"`, capHeight * MAX_REACH)] as const;
  }));
  const name = typeof data.name === 'string' && data.name.trim() ? data.name.trim().slice(0, 60) : DEFAULT_NAME;
  return { name, capHeight, glyphs };
}
