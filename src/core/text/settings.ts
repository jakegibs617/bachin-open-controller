/** Text layer settings: what is saved in a plan so the text can be edited again. */
import { isRecord } from '../typeGuards';

export type TextAlign = 'left' | 'center' | 'right';

export interface TextSettings {
  content: string;
  letterHeightMm: number;
  boxWidthMm: number;
  align: TextAlign;
  /** 1 = the font's natural line distance. */
  lineSpacing: number;
  /** Extra room between letters in mm; negative tightens. */
  letterSpacingMm: number;
  slantDeg: number;
  bold: boolean;
  underline: boolean;
  /** Picks which letter variants are used, so the same text always looks the same. */
  seed: number;
  /** Font file the text was drawn with; empty means the font chosen in the app. */
  fontFile: string;
}

export const MAX_TEXT_LENGTH = 5000;
const MAX_FILE_NAME_LENGTH = 255;
export const TEXT_LIMITS = {
  letterHeightMm: { min: 1, max: 100 },
  boxWidthMm: { min: 5, max: 210 },
  lineSpacing: { min: 0.5, max: 4 },
  letterSpacingMm: { min: -2, max: 20 },
  slantDeg: { min: -30, max: 45 },
  seed: { min: 0, max: 0xffffffff }
} as const;

export const DEFAULT_TEXT_SETTINGS: TextSettings = {
  content: '',
  letterHeightMm: 6,
  boxWidthMm: 135,
  align: 'left',
  lineSpacing: 1,
  letterSpacingMm: 0,
  slantDeg: 0,
  bold: false,
  underline: false,
  seed: 1,
  fontFile: ''
};

export function isWithinTextLimit(key: keyof typeof TEXT_LIMITS, value: unknown): value is number {
  const { min, max } = TEXT_LIMITS[key];
  return typeof value === 'number' && value >= min && value <= max;
}

/** Accepts values that only miss a limit through display rounding. Returns undefined if out of range. */
export function snapToTextLimit(key: keyof typeof TEXT_LIMITS, value: number, tolerance: number): number | undefined {
  const { min, max } = TEXT_LIMITS[key];
  const snapped = Math.min(max, Math.max(min, value));
  return Math.abs(snapped - value) <= tolerance ? snapped : undefined;
}

/** Reads settings from a plan file. Returns undefined if anything is missing or out of range. */
export function parseTextSettings(value: unknown): TextSettings | undefined {
  if (!isRecord(value)) return undefined;
  const fontFile = value.fontFile ?? '';
  if (typeof fontFile !== 'string' || fontFile.length > MAX_FILE_NAME_LENGTH) return undefined;
  const { content, align, bold, underline, letterHeightMm, boxWidthMm, lineSpacing, letterSpacingMm, slantDeg, seed } = value;
  if (typeof content !== 'string' || content.length > MAX_TEXT_LENGTH) return undefined;
  if (align !== 'left' && align !== 'center' && align !== 'right') return undefined;
  if (typeof bold !== 'boolean' || typeof underline !== 'boolean') return undefined;
  if (
    !isWithinTextLimit('letterHeightMm', letterHeightMm) || !isWithinTextLimit('boxWidthMm', boxWidthMm)
    || !isWithinTextLimit('lineSpacing', lineSpacing) || !isWithinTextLimit('letterSpacingMm', letterSpacingMm)
    || !isWithinTextLimit('slantDeg', slantDeg) || !isWithinTextLimit('seed', seed)
  ) return undefined;
  return { content, align, bold, underline, letterHeightMm, boxWidthMm, lineSpacing, letterSpacingMm, slantDeg, seed, fontFile };
}
