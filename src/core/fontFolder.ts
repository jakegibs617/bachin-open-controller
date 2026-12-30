/** Reads the user's font folder. Runs in the main process; font contents are validated by parseStrokeFont in the UI. */
import * as fs from 'fs/promises';
import * as path from 'path';

export const MAX_FONT_FILE_BYTES = 4_000_000;
export const MAX_FONT_FILES = 50;

export interface FontFile {
  fileName: string;
  contents: string;
}

export interface FontFolder {
  folder: string;
  files: FontFile[];
  /** Files that could not be read, with the reason. */
  problems: string[];
}

export async function readFontFolder(folder: string): Promise<FontFolder> {
  await fs.mkdir(folder, { recursive: true });
  const names = (await fs.readdir(folder, { withFileTypes: true }))
    .filter((entry) => entry.isFile() && entry.name.toLowerCase().endsWith('.json'))
    .map((entry) => entry.name)
    .sort((a, b) => a.localeCompare(b));
  const problems = names.length > MAX_FONT_FILES ? [`Only the first ${MAX_FONT_FILES} fonts were loaded.`] : [];
  const files: FontFile[] = [];
  for (const fileName of names.slice(0, MAX_FONT_FILES)) {
    try {
      const filePath = path.join(folder, fileName);
      if ((await fs.stat(filePath)).size > MAX_FONT_FILE_BYTES) throw new Error('file is too large');
      files.push({ fileName, contents: await fs.readFile(filePath, 'utf8') });
    } catch (error) {
      problems.push(`${fileName}: ${error instanceof Error ? error.message : String(error)}`);
    }
  }
  return { folder, files, problems };
}
