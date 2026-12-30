import {
  DEFAULT_TEXT_SETTINGS, StrokeFont, TEXT_ORIGIN, TextSettings, layoutText, parseStrokeFont, parseTextSettings, snapToTextLimit
} from '../src/core/text';
import { applyArtworkTransform } from '../src/ui/artworkPlan';
import { buildFontLibrary, chooseFont, fontForText, matchPlacement, rememberFont, textLayerName } from '../src/ui/textLayer';
import { Path } from '../src/types';

const BED = { width: 180, height: 210 };
const bar = (h: number, w = 0) => ({ strokes: [[[0, -h], [w, 0]]] });
const fontData = {
  name: 'Test', format: 'single-line-strokes/1', capHeight: 10,
  glyphs: { a: [bar(5, 4), bar(6, 4)], T: [bar(10, 8)], "'": [bar(9)], '-': [bar(5, 3)] }
};
const font: StrokeFont = parseStrokeFont(JSON.stringify(fontData));
const set = (patch: Partial<TextSettings>): TextSettings => ({ ...DEFAULT_TEXT_SETTINGS, content: 'aa', ...patch });
const extent = (paths: Path[]) => ({
  minX: Math.min(...paths.map((p) => p.bounds.minX)), maxX: Math.max(...paths.map((p) => p.bounds.maxX)),
  minY: Math.min(...paths.map((p) => p.bounds.minY)), maxY: Math.max(...paths.map((p) => p.bounds.maxY))
});
const lay = (patch: Partial<TextSettings>) => layoutText(set(patch), font, BED);

describe('stroke font files', () => {
  test('rejects files that are not stroke fonts', () => {
    expect(() => parseStrokeFont('nope')).toThrow('not valid JSON');
    expect(() => parseStrokeFont('{"glyphs":{}}')).toThrow('not a single-line');
  });
  test.each([
    ['bad point', { ...fontData, glyphs: { a: [{ strokes: [[[0, 0], [1, null]]] }] } }],
    ['huge coordinate', { ...fontData, glyphs: { a: [{ strokes: [[[0, 0], [1e9, 0]]] }] } }],
    ['ink far beyond the letter size', { ...fontData, capHeight: 0.5 }],
    ['too many points', { ...fontData, glyphs: { a: [{ strokes: Array(4).fill(Array(1500).fill([0, 1])) }] } }],
    ['no variants', { ...fontData, glyphs: { a: [] } }],
    ['no strokes', { ...fontData, glyphs: { a: [{ strokes: [] }] } }],
    ['long character name', { ...fontData, glyphs: { ab: [bar(1)] } }],
    ['zero capital height', { ...fontData, capHeight: 0 }],
    ['no characters', { ...fontData, glyphs: {} }]
  ])('rejects %s', (_label, data) => {
    expect(() => parseStrokeFont(JSON.stringify(data))).toThrow('Font file');
  });
});

describe('text layout', () => {
  test('starts every stroke with the pen up', () => {
    for (const path of lay({ content: 'aT a' })) expect(path.segments.map((s) => s.penDown)).toEqual([false, true]);
  });
  test('scales capitals to the chosen letter height', () => {
    const { minY, maxY } = extent(lay({ content: 'T', letterHeightMm: 20 }));
    expect(Math.abs(maxY - minY - 20)).toBeLessThanOrEqual(20 * 0.031);
  });
  test('same settings give the same drawing and another seed changes it', () => {
    expect(lay({ content: 'aaaa' })).toEqual(lay({ content: 'aaaa' }));
    expect(lay({ content: 'aaaa', seed: 2 })).not.toEqual(lay({ content: 'aaaa' }));
  });
  test('neighbouring repeats use different variants', () => {
    const heights = lay({ content: 'aaaaaa', letterHeightMm: 10 }).map((p) => Math.round(p.bounds.maxY - p.bounds.minY));
    heights.slice(1).forEach((h, i) => expect(h).not.toBe(heights[i]));
  });
  test('wraps long lines inside the box', () => {
    const { maxX, maxY } = extent(lay({ content: 'aaa aaa aaa aaa', boxWidthMm: 20 }));
    expect(maxX).toBeLessThanOrEqual(TEXT_ORIGIN.x + 20 + 1e-9);
    expect(maxY).toBeGreaterThan(TEXT_ORIGIN.y + 2 * DEFAULT_TEXT_SETTINGS.letterHeightMm);
  });
  test('aligns left, center and right in the box', () => {
    const left = extent(lay({ align: 'left' }));
    const center = extent(lay({ align: 'center' }));
    const right = extent(lay({ align: 'right' }));
    expect(left.minX).toBeCloseTo(TEXT_ORIGIN.x);
    expect((center.minX + center.maxX) / 2).toBeCloseTo(TEXT_ORIGIN.x + 135 / 2);
    expect(right.maxX).toBeCloseTo(TEXT_ORIGIN.x + 135);
  });
  test('letter spacing, line spacing and leading spaces move the ink', () => {
    expect(extent(lay({ letterSpacingMm: 5 })).maxX).toBeCloseTo(extent(lay({})).maxX + 5);
    const pitch = (lineSpacing: number) => extent(lay({ content: 'T\nT', lineSpacing })).maxY;
    expect(pitch(2)).toBeGreaterThan(pitch(1) + 5);
    expect(extent(lay({ content: '  aa' })).minX).toBeGreaterThan(TEXT_ORIGIN.x + 5);
  });
  test('keeps as much indent as fits when the first word is wide', () => {
    const { minX, maxX } = extent(lay({ content: `${' '.repeat(30)}aaaa`, boxWidthMm: 20 }));
    expect(minX).toBeGreaterThan(TEXT_ORIGIN.x + 1);
    expect(maxX).toBeCloseTo(TEXT_ORIGIN.x + 20);
  });
  test('slant leans the top right and keeps the baseline', () => {
    const upright = lay({ content: "'" })[0].segments;
    const slanted = lay({ content: "'", slantDeg: 20 })[0].segments;
    expect(slanted[0].x).toBeGreaterThan(upright[0].x + 1);
    expect(slanted[1].x).toBeCloseTo(upright[1].x, 0);
  });
  test('large text may lean left of the text box', () => {
    expect(() => lay({ content: 'T', letterHeightMm: 40, slantDeg: -30 })).not.toThrow();
  });
  test('bold draws each stroke twice and underline adds one per line', () => {
    expect(lay({ bold: true })).toHaveLength(4);
    expect(lay({ content: 'aa\naa', underline: true })).toHaveLength(6);
  });
  test('accepts curly quotes, long dashes and Windows line endings', () => {
    expect(lay({ content: 'a\u2019a\r\na\u2014a' })).toHaveLength(6);
  });
  test('explains what is wrong instead of drawing something else', () => {
    expect(() => lay({ content: ' \n ' })).toThrow('Type some text');
    expect(() => lay({ content: 'a@a' })).toThrow('Not in this font yet: @');
    expect(() => lay({ content: 'aaaaaaaaaaaaaa', boxWidthMm: 10 })).toThrow('wider than the text box');
    expect(() => lay({ content: 'a\n'.repeat(60) + 'a' })).toThrow('runs off the plotter bed');
    expect(() => lay({ content: 'a'.repeat(5001) })).toThrow('limited');
  });
});

describe('saved text layers', () => {
  test('settings survive saving, and damaged ones are ignored', () => {
    const settings = set({ align: 'center', bold: true });
    expect(parseTextSettings(JSON.parse(JSON.stringify(settings)))).toEqual(settings);
    for (const bad of [null, {}, { ...settings, align: 'x' }, { ...settings, letterHeightMm: 1e6 }, { ...settings, slantDeg: '5' }, { ...settings, content: 5 }, { ...settings, bold: 1 }]) {
      expect(parseTextSettings(bad)).toBeUndefined();
    }
  });
  test('editing keeps the text corner in place when moved, scaled, rotated and flipped', () => {
    const before = lay({ content: 'a' });
    const after = lay({ content: 'aaaa\nTT' });
    const transform = { x: 12, y: -3, scale: 150, scaleY: 80, rotation: 30, flipX: true, flipY: false };
    const corner = (paths: Path[], t: typeof transform) => {
      const e = extent(paths);
      const p: Path = { id: 'c', segments: [{ ...TEXT_ORIGIN }], bounds: e };
      return applyArtworkTransform([p], (e.minX + e.maxX) / 2, (e.minY + e.maxY) / 2, t.scale, t.scaleY, t.x, t.y, t.rotation, t.flipX, t.flipY)[0].segments[0];
    };
    const kept = corner(after, matchPlacement(before, after, transform));
    expect(kept.x).toBeCloseTo(corner(before, transform).x);
    expect(kept.y).toBeCloseTo(corner(before, transform).y);
  });
  test('keeps good fonts when another file is broken, and remembers the choice', () => {
    const contents = JSON.stringify(fontData);
    const library = buildFontLibrary({
      folder: 'fonts',
      files: [{ fileName: 'a.json', contents }, { fileName: 'bad.json', contents: '{}' }, { fileName: 'b.json', contents }],
      problems: []
    });
    expect(library.fonts.map((f) => f.fileName)).toEqual(['a.json', 'b.json']);
    expect(library.problems).toEqual([expect.stringContaining('bad.json')]);
    const data = new Map<string, string>();
    const storage = { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => { data.set(k, v); } };
    expect(chooseFont(library, storage)?.fileName).toBe('a.json');
    rememberFont(storage, 'b.json');
    expect(chooseFont(library, storage)?.fileName).toBe('b.json');
    rememberFont(storage, 'deleted.json');
    expect(chooseFont(library, storage)?.fileName).toBe('a.json');
    expect(chooseFont({ ...library, fonts: [] }, storage)).toBeNull();
  });
  test('limits survive rounding to inches', () => {
    expect(snapToTextLimit('boxWidthMm', 8.268 * 25.4, 0.013)).toBe(210);
    expect(snapToTextLimit('letterSpacingMm', -0.079 * 25.4, 0.013)).toBe(-2);
    expect(snapToTextLimit('boxWidthMm', 211, 0.013)).toBeUndefined();
    expect(snapToTextLimit('boxWidthMm', NaN, 0.013)).toBeUndefined();
  });
  test('text keeps its own font, and a missing one is named', () => {
    const contents = JSON.stringify(fontData);
    const library = buildFontLibrary({ folder: '', files: ['a.json', 'b.json'].map((fileName) => ({ fileName, contents })), problems: [] });
    const [a, b] = library.fonts;
    expect(fontForText(library, 'b.json', a)).toBe(b);
    expect(fontForText(library, '', a)).toBe(a);
    expect(() => fontForText(library, 'gone.json', a)).toThrow('gone.json');
    expect(() => fontForText(library, '', null)).toThrow('Add a font');
  });
  test('plans saved before fonts were recorded still open', () => {
    const { fontFile, ...older } = set({ fontFile: 'a.json' });
    expect(fontFile).toBe('a.json');
    expect(parseTextSettings(older)?.fontFile).toBe('');
    expect(parseTextSettings({ ...older, fontFile: 5 })).toBeUndefined();
  });
  test('names layers after their text', () => {
    expect(textLayerName(' Happy\n New Year ')).toBe('Text: Happy New Year');
    expect(textLayerName('a'.repeat(99))).toHaveLength(35);
  });
});
