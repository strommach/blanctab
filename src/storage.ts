import { del, get, set } from 'idb-keyval';
import type { BoardFile, CameraState, DrawTool, InputPoint, Stroke, Tool } from './types';

const MAIN_BOARD_KEY = 'blanctab:main-board';
const PREFS_KEY = 'blanctab:prefs';

// ---------------------------------------------------------------------------
// Main board auto-save (IndexedDB)
// ---------------------------------------------------------------------------

export async function loadMainBoard(): Promise<BoardFile | null> {
  try {
    const data = await get(MAIN_BOARD_KEY);
    return data ? validateBoard(data) : null;
  } catch (err) {
    console.warn('[blanctab] could not load saved board', err);
    return null;
  }
}

export async function clearMainBoard(): Promise<void> {
  await del(MAIN_BOARD_KEY);
}

/** Debounced, non-blocking writer. `flush()` forces a pending save immediately. */
export function createAutoSaver(getFile: () => BoardFile, delay = 400) {
  let timer: number | undefined;
  let pending = false;
  const write = () => {
    timer = undefined;
    if (!pending) return;
    pending = false;
    set(MAIN_BOARD_KEY, getFile()).catch((err) => console.warn('[blanctab] auto-save failed', err));
  };
  return {
    schedule() {
      pending = true;
      if (timer === undefined) timer = window.setTimeout(write, delay);
    },
    flush() {
      if (timer !== undefined) clearTimeout(timer);
      write();
    },
  };
}

// ---------------------------------------------------------------------------
// Board file (de)serialization
// ---------------------------------------------------------------------------

const isNum = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n);

function validateStroke(raw: unknown): Stroke | null {
  if (!raw || typeof raw !== 'object') return null;
  const s = raw as Record<string, unknown>;
  const tool: DrawTool = s.tool === 'highlighter' ? 'highlighter' : 'pen';
  if (!Array.isArray(s.points) || !s.points.length || !isNum(s.size) || s.size <= 0) return null;
  const points: InputPoint[] = [];
  for (const p of s.points) {
    if (!Array.isArray(p) || !isNum(p[0]) || !isNum(p[1])) return null;
    points.push([p[0], p[1], isNum(p[2]) ? p[2] : 0.5]);
  }
  return {
    id: typeof s.id === 'string' && s.id ? s.id : Math.random().toString(36).slice(2),
    tool,
    color: isNum(s.color) ? Math.max(0, Math.floor(s.color)) : 0,
    size: s.size,
    points,
    simulatePressure: s.simulatePressure !== false,
    ...(s.straight ? { straight: true } : {}),
  };
}

export function validateBoard(raw: unknown): BoardFile {
  if (!raw || typeof raw !== 'object') throw new Error('Not a blanctab board');
  const data = raw as Record<string, unknown>;
  if (data.app !== 'blanctab' || !Array.isArray(data.strokes)) throw new Error('Not a blanctab board');
  if (isNum(data.version) && data.version > 1) throw new Error('Board was made with a newer blanctab');
  const seen = new Set<string>();
  const strokes: Stroke[] = [];
  for (const rawStroke of data.strokes) {
    const stroke = validateStroke(rawStroke);
    if (!stroke) continue;
    if (seen.has(stroke.id)) stroke.id += Math.random().toString(36).slice(2, 6);
    seen.add(stroke.id);
    strokes.push(stroke);
  }
  const cam = data.camera as Partial<CameraState> | undefined;
  const camera = cam && isNum(cam.x) && isNum(cam.y) && isNum(cam.zoom) && cam.zoom > 0
    ? { x: cam.x, y: cam.y, zoom: cam.zoom }
    : undefined;
  return { app: 'blanctab', version: 1, strokes, camera };
}

export function parseBoard(text: string): BoardFile {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new Error('File is not valid JSON');
  }
  return validateBoard(raw);
}

export function serializeBoard(file: BoardFile): string {
  return JSON.stringify(file);
}

// ---------------------------------------------------------------------------
// File I/O: File System Access API when available, download / <input> fallback.
// ---------------------------------------------------------------------------

interface FilePickerWindow {
  showSaveFilePicker?: (opts: unknown) => Promise<FileSystemFileHandle>;
  showOpenFilePicker?: (opts: unknown) => Promise<FileSystemFileHandle[]>;
}

const fsWindow = globalThis as unknown as FilePickerWindow;
const JSON_TYPES = [{ description: 'blanctab board', accept: { 'application/json': ['.json'] } }];

export const supportsFileHandles = typeof fsWindow.showSaveFilePicker === 'function';

export interface OpenedBoard {
  name: string;
  file: BoardFile;
  handle?: FileSystemFileHandle;
}

export interface SaveResult {
  name: string;
  handle?: FileSystemFileHandle;
}

export const stripExt = (name: string) => name.replace(/\.(blanctab\.)?json$/i, '');

function download(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

async function writeHandle(handle: FileSystemFileHandle, blob: Blob): Promise<void> {
  const writable = await (handle as unknown as { createWritable(): Promise<FileSystemWritableFileStream> }).createWritable();
  await writable.write(blob);
  await writable.close();
}

const isAbort = (err: unknown) => err instanceof DOMException && err.name === 'AbortError';

/**
 * Saves a board. Re-uses `handle` to save in place; otherwise asks for a location.
 * Returns null if the user cancelled.
 */
export async function saveBoard(
  file: BoardFile,
  suggestedName: string,
  handle?: FileSystemFileHandle,
): Promise<SaveResult | null> {
  const blob = new Blob([serializeBoard(file)], { type: 'application/json' });
  const filename = suggestedName.endsWith('.json') ? suggestedName : `${suggestedName}.json`;
  try {
    if (!handle && fsWindow.showSaveFilePicker) {
      handle = await fsWindow.showSaveFilePicker({ suggestedName: filename, types: JSON_TYPES });
    }
    if (handle) {
      await writeHandle(handle, blob);
      return { name: stripExt(handle.name), handle };
    }
  } catch (err) {
    if (isAbort(err)) return null;
    throw err;
  }
  download(blob, filename);
  return { name: stripExt(filename) };
}

export async function readBoardFiles(files: Iterable<File>): Promise<{ boards: OpenedBoard[]; errors: string[] }> {
  const boards: OpenedBoard[] = [];
  const errors: string[] = [];
  for (const f of files) {
    try {
      boards.push({ name: stripExt(f.name), file: parseBoard(await f.text()) });
    } catch (err) {
      errors.push(`${f.name}: ${(err as Error).message}`);
    }
  }
  return { boards, errors };
}

export async function openBoards(): Promise<{ boards: OpenedBoard[]; errors: string[] }> {
  if (fsWindow.showOpenFilePicker) {
    let handles: FileSystemFileHandle[];
    try {
      handles = await fsWindow.showOpenFilePicker({ multiple: true, types: JSON_TYPES });
    } catch (err) {
      if (isAbort(err)) return { boards: [], errors: [] };
      throw err;
    }
    const boards: OpenedBoard[] = [];
    const errors: string[] = [];
    for (const handle of handles) {
      try {
        const f = await handle.getFile();
        boards.push({ name: stripExt(f.name), file: parseBoard(await f.text()), handle });
      } catch (err) {
        errors.push(`${handle.name}: ${(err as Error).message}`);
      }
    }
    return { boards, errors };
  }
  const files = await new Promise<File[]>((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.json,application/json';
    input.multiple = true;
    input.addEventListener('change', () => resolve([...(input.files ?? [])]));
    input.addEventListener('cancel', () => resolve([]));
    input.click();
  });
  return readBoardFiles(files);
}

export async function savePng(blob: Blob, suggestedName: string): Promise<boolean> {
  const filename = `${suggestedName}.png`;
  if (fsWindow.showSaveFilePicker) {
    try {
      const handle = await fsWindow.showSaveFilePicker({
        suggestedName: filename,
        types: [{ description: 'PNG image', accept: { 'image/png': ['.png'] } }],
      });
      await writeHandle(handle, blob);
      return true;
    } catch (err) {
      if (isAbort(err)) return false;
      throw err;
    }
  }
  download(blob, filename);
  return true;
}

// ---------------------------------------------------------------------------
// Preferences (localStorage: synchronous so the first frame is already right)
// ---------------------------------------------------------------------------

export interface Prefs {
  tool: Tool;
  color: Record<DrawTool, number>;
  size: Record<DrawTool, number>;
}

export const DEFAULT_PREFS: Prefs = {
  tool: 'pen',
  color: { pen: 0, highlighter: 0 },
  size: { pen: 1, highlighter: 1 },
};

export function loadPrefs(): Prefs {
  try {
    const raw = JSON.parse(localStorage.getItem(PREFS_KEY) ?? 'null');
    if (!raw) return structuredClone(DEFAULT_PREFS);
    return {
      tool: ['pen', 'highlighter', 'eraser'].includes(raw.tool) ? raw.tool : 'pen',
      color: { ...DEFAULT_PREFS.color, ...raw.color },
      size: { ...DEFAULT_PREFS.size, ...raw.size },
    };
  } catch {
    return structuredClone(DEFAULT_PREFS);
  }
}

export function savePrefs(prefs: Prefs): void {
  try {
    localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
  } catch {
    /* storage may be unavailable (private mode) */
  }
}
