/**
 * Card guides: outlines of common card sizes against the right side of the bed (bottom corner).
 * New artwork and text are placed on the chosen card, so every job lands in the same spot.
 */
import { BoundingBox, Path, Point } from '../types';
import { TEXT_ORIGIN } from '../core/text';
import { LayerTransform } from './artworkPlan';

export type CardSize = '4x6' | '5x7';
export type CardOrientation = 'portrait' | 'landscape';

export interface CardGuide {
  size: CardSize | null;
  orientation: CardOrientation;
}

export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

type Size = { width: number; height: number };
type GuideStorage = Pick<Storage, 'getItem' | 'setItem'>;

const MM_PER_INCH = 25.4;
const STORAGE_KEY = 'bachin-open-controller.card-guide';
const EDGE_TOLERANCE_MM = 0.05;
const FRAME_TOLERANCE_MM = 1.5; // trace sizes are rounded to whole pixels

export const CARD_TEXT_MARGIN_MM = 9;
export const CARDS: Readonly<Record<CardSize, { label: string; shortIn: number; longIn: number; color: string }>> = {
  '4x6': { label: '4×6', shortIn: 4, longIn: 6, color: '#ea580c' },
  '5x7': { label: '5×7', shortIn: 5, longIn: 7, color: '#7c3aed' }
};

export function cardRect(guide: CardGuide, bed: Size): Rect | null {
  if (!guide.size) return null;
  const { shortIn, longIn } = CARDS[guide.size];
  const [w, h] = guide.orientation === 'portrait' ? [shortIn, longIn] : [longIn, shortIn];
  const width = w * MM_PER_INCH;
  const height = h * MM_PER_INCH;
  return { x: bed.width - width, y: bed.height - height, width, height };
}

export function cardKey(guide: CardGuide): string | undefined {
  return guide.size ? `${guide.size} ${guide.orientation}` : undefined;
}

/** What is known about artwork already on the bed. frame and card are missing for opened plans. */
export interface PlacedArtwork {
  frame?: Rect;
  card?: string;
  bounds: BoundingBox;
}

/** True if a new image belongs with artwork already placed: same image shape, placed on the same card. */
export function linesUpWith(placed: PlacedArtwork, frame: Rect, guide: CardGuide, card: Rect): boolean {
  const sameShape = !placed.frame || (
    Math.abs(placed.frame.width - frame.width) <= FRAME_TOLERANCE_MM
    && Math.abs(placed.frame.height - frame.height) <= FRAME_TOLERANCE_MM
  );
  return sameShape && (placed.card ? placed.card === cardKey(guide) : isInsideCard(placed.bounds, card));
}

export function boundsOfPaths(paths: Path[]): BoundingBox {
  return paths.reduce((b, { bounds: p }) => ({
    minX: Math.min(b.minX, p.minX), maxX: Math.max(b.maxX, p.maxX),
    minY: Math.min(b.minY, p.minY), maxY: Math.max(b.maxY, p.maxY)
  }), { minX: Infinity, maxX: -Infinity, minY: Infinity, maxY: -Infinity });
}

/** Where the importer puts a whole image on the bed: as large as fits, centered. */
export function imageFrame(image: Size, bed: Size): Rect {
  const scale = Math.min(bed.width / image.width, bed.height / image.height);
  const width = image.width * scale;
  const height = image.height * scale;
  return { x: (bed.width - width) / 2, y: (bed.height - height) / 2, width, height };
}

/**
 * Fits the whole image frame (not just its ink) on the card. Images of the same shape
 * always land in the same place, whatever is drawn on them.
 */
export function placeFrameOnCard(paths: Path[], frame: Rect, card: Rect): LayerTransform {
  const s = Math.min(card.width / frame.width, card.height / frame.height);
  const b = boundsOfPaths(paths);
  const offset = (cardStart: number, cardSize: number, frameStart: number, frameSize: number, center: number) => (
    cardStart + cardSize / 2 - (frameStart + frameSize / 2) * s - center * (1 - s)
  );
  return {
    x: offset(card.x, card.width, frame.x, frame.width, (b.minX + b.maxX) / 2),
    y: offset(card.y, card.height, frame.y, frame.height, (b.minY + b.maxY) / 2),
    scale: s * 100, scaleY: s * 100, rotation: 0, flipX: false, flipY: false
  };
}

/** Puts the text box's top-left corner at the card's margin. `top` overrides the vertical position. */
export function placeTextOnCard(card: Rect, top: number = card.y + CARD_TEXT_MARGIN_MM): LayerTransform {
  const corner: Point = { x: card.x + CARD_TEXT_MARGIN_MM, y: top };
  return {
    x: corner.x - TEXT_ORIGIN.x, y: corner.y - TEXT_ORIGIN.y,
    scale: 100, scaleY: 100, rotation: 0, flipX: false, flipY: false
  };
}

export function cardTextWidth(card: Rect): number {
  return Number((card.width - 2 * CARD_TEXT_MARGIN_MM).toFixed(2));
}

export function isInsideCard(b: BoundingBox, card: Rect): boolean {
  const t = EDGE_TOLERANCE_MM;
  return b.minX >= card.x - t && b.minY >= card.y - t
    && b.maxX <= card.x + card.width + t && b.maxY <= card.y + card.height + t;
}

export function loadCardGuide(storage: GuideStorage | undefined): CardGuide {
  const [size, orientation] = (storage?.getItem(STORAGE_KEY) ?? '').split(' ');
  return {
    size: size === '4x6' || size === '5x7' ? size : null,
    orientation: orientation === 'landscape' ? 'landscape' : 'portrait'
  };
}

export function saveCardGuide(storage: GuideStorage | undefined, guide: CardGuide): void {
  try {
    storage?.setItem(STORAGE_KEY, `${guide.size ?? 'none'} ${guide.orientation}`);
  } catch {
    // Only the preference is lost.
  }
}
