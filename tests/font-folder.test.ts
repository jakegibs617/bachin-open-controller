import * as fs from 'fs/promises';
import * as os from 'os';
import * as path from 'path';
import { MAX_FONT_FILES, MAX_FONT_FILE_BYTES, readFontFolder } from '../src/core/fontFolder';

describe('font folder', () => {
  let root: string;
  beforeEach(async () => { root = await fs.mkdtemp(path.join(os.tmpdir(), 'boc-fonts-')); });
  afterEach(async () => { await fs.rm(root, { recursive: true, force: true }); });

  test('creates the folder when it is missing', async () => {
    const folder = path.join(root, 'new', 'fonts');
    expect(await readFontFolder(folder)).toEqual({ folder, files: [], problems: [] });
    expect((await fs.stat(folder)).isDirectory()).toBe(true);
  });
  test('reads only .json files, in name order', async () => {
    await fs.writeFile(path.join(root, 'b.json'), 'B');
    await fs.writeFile(path.join(root, 'A.JSON'), 'A');
    await fs.writeFile(path.join(root, 'font.ttf'), 'x');
    await fs.mkdir(path.join(root, 'folder.json'));
    expect((await readFontFolder(root)).files).toEqual([{ fileName: 'A.JSON', contents: 'A' }, { fileName: 'b.json', contents: 'B' }]);
  });
  test('reports oversized files and keeps the rest', async () => {
    await fs.writeFile(path.join(root, 'big.json'), Buffer.alloc(MAX_FONT_FILE_BYTES + 1, 32));
    await fs.writeFile(path.join(root, 'ok.json'), '{}');
    const result = await readFontFolder(root);
    expect(result.files.map((f) => f.fileName)).toEqual(['ok.json']);
    expect(result.problems).toEqual(['big.json: file is too large']);
  });
  test('stops at the file limit and says so', async () => {
    await Promise.all(Array.from({ length: MAX_FONT_FILES + 1 }, (_, i) => fs.writeFile(path.join(root, `${i}.json`), '{}')));
    const result = await readFontFolder(root);
    expect(result.files).toHaveLength(MAX_FONT_FILES);
    expect(result.problems).toHaveLength(1);
  });
});
