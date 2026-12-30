import {
  CARD_TEXT_MARGIN_MM, CardGuide, boundsOfPaths, cardKey, cardRect, cardTextWidth, imageFrame, isInsideCard, linesUpWith, loadCardGuide,
  cardOutlinePath, maxCardMargin, placeFrameOnCard, placeTextOnCard, saveCardGuide
} from '../src/ui/cardGuide';
import { LayerTransform, applyArtworkTransform } from '../src/ui/artworkPlan';
import { matchPlacement } from '../src/ui/textLayer';
import { TEXT_ORIGIN } from '../src/core/text';
import { GCodeGenerator, validateGCodeJob } from '../src/core/gcode';
import { MachineProfile, Path } from '../src/types';
import ta4Profile from '../profiles/ta4.json';

const ta4 = ta4Profile as unknown as MachineProfile;
const BED = { width: 180, height: 210 };
const box = (minX: number, minY: number, maxX: number, maxY: number): Path => ({
  id: 'p', segments: [{ x: minX, y: minY }, { x: maxX, y: maxY }], bounds: { minX, minY, maxX, maxY }
});
const place = (path: Path, t: LayerTransform) => {
  const b = path.bounds;
  return applyArtworkTransform([path], (b.minX + b.maxX) / 2, (b.minY + b.maxY) / 2, t.scale, t.scaleY, t.x, t.y, t.rotation, t.flipX, t.flipY)[0];
};
const portrait4x6 = cardRect({ size: '4x6', orientation: 'portrait', marginMm: 0 }, BED)!;

describe('card guide', () => {
  test.each([
    ['4x6', 'portrait', 101.6, 152.4], ['4x6', 'landscape', 152.4, 101.6],
    ['5x7', 'portrait', 127, 177.8], ['5x7', 'landscape', 177.8, 127]
  ] as const)('%s %s sits against the right and bottom of the bed', (size, orientation, width, height) => {
    const r = cardRect({ size, orientation, marginMm: 0 }, BED)!;
    expect(r.width).toBeCloseTo(width);
    expect(r.height).toBeCloseTo(height);
    expect(r.x + r.width).toBeCloseTo(180);
    expect(r.y + r.height).toBeCloseTo(210);
    expect(r.x).toBeGreaterThanOrEqual(0);
  });
  test('a card-shaped image covers the card exactly', () => {
    const frame = imageFrame({ width: 400, height: 600 }, BED);
    const whole = box(frame.x, frame.y, frame.x + frame.width, frame.y + frame.height);
    const { bounds } = place(whole, placeFrameOnCard([whole], frame, portrait4x6));
    expect(bounds.minX).toBeCloseTo(portrait4x6.x);
    expect(bounds.minY).toBeCloseTo(portrait4x6.y);
    expect(bounds.maxX).toBeCloseTo(180);
    expect(isInsideCard(bounds, portrait4x6)).toBe(true);
  });
  test('the same spot in two different images lands in the same place, also when lined up with a moved layer', () => {
    const frame = imageFrame({ width: 400, height: 600 }, BED);
    const [a, b] = [box(50, 50, 60, 60), box(50, 50, 120, 90)];
    const ta = placeFrameOnCard([a], frame, portrait4x6);
    const spotA = place(a, ta).segments[0];
    const spotB = place(b, placeFrameOnCard([b], frame, portrait4x6)).segments[0];
    expect(spotB.x).toBeCloseTo(spotA.x);
    expect(spotB.y).toBeCloseTo(spotA.y);
    const moved = { ...ta, x: ta.x - 7, y: ta.y + 3 };
    const lined = place(b, matchPlacement([a], [b], moved)).segments[0];
    expect(lined.x).toBeCloseTo(spotA.x - 7);
    expect(lined.y).toBeCloseTo(spotA.y + 3);
  });
  test('text starts at the card margin and wraps to the card', () => {
    const ink = box(TEXT_ORIGIN.x, TEXT_ORIGIN.y, TEXT_ORIGIN.x + cardTextWidth(portrait4x6), 40);
    const { bounds } = place(ink, placeTextOnCard(portrait4x6));
    expect(bounds.minX).toBeCloseTo(portrait4x6.x + CARD_TEXT_MARGIN_MM);
    expect(bounds.minY).toBeCloseTo(portrait4x6.y + CARD_TEXT_MARGIN_MM);
    expect(bounds.maxX).toBeCloseTo(180 - CARD_TEXT_MARGIN_MM);
  });
  test('notices artwork outside the card', () => {
    expect(isInsideCard(boundsOfPaths([box(0, 0, 10, 10)]), portrait4x6)).toBe(false);
  });
  test('lines up only with same-shaped artwork placed on the same card', () => {
    const frame = imageFrame({ width: 400, height: 600 }, BED);
    const wide = imageFrame({ width: 600, height: 400 }, BED);
    const on4x6: CardGuide = { size: '4x6', orientation: 'portrait', marginMm: 0 };
    const on5x7: CardGuide = { size: '5x7', orientation: 'portrait', marginMm: 0 };
    const bounds = { minX: 90, maxX: 170, minY: 70, maxY: 200 };
    const placed = { frame, card: '4x6 portrait', bounds };
    expect(linesUpWith(placed, frame, on4x6, portrait4x6)).toBe(true);
    expect(linesUpWith(placed, wide, on4x6, portrait4x6)).toBe(false);
    expect(linesUpWith(placed, frame, on5x7, cardRect(on5x7, BED)!)).toBe(false);
    expect(linesUpWith({ bounds }, frame, on4x6, portrait4x6)).toBe(true);
    expect(linesUpWith({ bounds: { ...bounds, minX: 0 } }, frame, on4x6, portrait4x6)).toBe(false);
  });
  test('remembers the choice and ignores damaged settings', () => {
    let saved: string | null = null;
    const storage = { getItem: () => saved, setItem: (_k: string, v: string) => { saved = v; } };
    expect(loadCardGuide(storage)).toEqual({ size: null, orientation: 'portrait', marginMm: 0 });
    const guide: CardGuide = { size: '5x7', orientation: 'landscape', marginMm: 25.4 };
    saveCardGuide(storage, guide);
    expect(loadCardGuide(storage)).toEqual(guide);
    saved = '9x9 sideways';
    expect(loadCardGuide(storage)).toEqual({ size: null, orientation: 'portrait', marginMm: 0 });
  });
  test('a margin moves the card in from the right and bottom edges without resizing it', () => {
    const r = cardRect({ size: '4x6', orientation: 'portrait', marginMm: 25.4 }, BED)!;
    expect(r.x).toBeCloseTo(53);
    expect(r.y).toBeCloseTo(32.2);
    expect(r.width).toBeCloseTo(101.6);
    expect(r.height).toBeCloseTo(152.4);
  });
  test('a margin too big for the bed is limited equally on both edges, so the card stays on the bed', () => {
    const guide: CardGuide = { size: '5x7', orientation: 'landscape', marginMm: 25.4 };
    const r = cardRect(guide, BED)!;
    expect(maxCardMargin(guide, BED)).toBeCloseTo(2.2);
    expect(r.x).toBeCloseTo(0);
    expect(180 - (r.x + r.width)).toBeCloseTo(2.2);
    expect(210 - (r.y + r.height)).toBeCloseTo(2.2);
  });
  test.each([0, 10, 25.4])('the outline follows the guide at a %s mm margin and runs without warnings', (marginMm) => {
    const card = cardRect({ size: '4x6', orientation: 'portrait', marginMm }, BED)!;
    const path = cardOutlinePath(card);
    expect(path.bounds.minX).toBeCloseTo(card.x);
    expect(path.bounds.maxY).toBeCloseTo(210 - marginMm);
    expect(path.segments[4]).toMatchObject({ x: path.segments[0].x, y: path.segments[0].y });
    const { gcode, warnings } = new GCodeGenerator(ta4, { ...BED, offsetX: 0, offsetY: 0 }).generate([path]);
    expect(warnings).toEqual([]);
    expect(() => validateGCodeJob(gcode, ta4)).not.toThrow();
    expect(gcode.filter((line) => line.startsWith('G1 X'))).toHaveLength(4);
  });
  test.each([-5, NaN, Infinity])('ignores an unusable margin of %s', (marginMm) => {
    expect(cardRect({ size: '4x6', orientation: 'portrait', marginMm }, BED)).toEqual(portrait4x6);
  });
  test('does not line new images up with artwork placed at another margin', () => {
    const frame = imageFrame({ width: 400, height: 600 }, BED);
    const moved: CardGuide = { size: '4x6', orientation: 'portrait', marginMm: 25.4 };
    const bounds = { minX: 90, maxX: 150, minY: 70, maxY: 180 };
    const card = cardRect(moved, BED)!;
    expect(linesUpWith({ frame, card: '4x6 portrait', bounds }, frame, moved, card)).toBe(false);
    expect(linesUpWith({ frame, card: cardKey(moved), bounds }, frame, moved, card)).toBe(true);
  });
  test.each([
    ['4x6 portrait', 0], ['4x6 portrait 25.4', 25.4], ['4x6 portrait -3', 0], ['4x6 portrait junk', 0]
  ])('reads the saved setting "%s" as a %s mm margin', (saved, marginMm) => {
    const storage = { getItem: () => saved, setItem: () => undefined };
    expect(loadCardGuide(storage)).toEqual({ size: '4x6', orientation: 'portrait', marginMm });
  });
});
