import RBush from 'rbush';
import { Camera } from './camera';
import { History } from './history';
import { strokeBounds } from './stroke';
import type { BoardFile, Bounds, Stroke } from './types';

export interface StrokeEntry {
  stroke: Stroke;
  /** Z-order; preserved across undo/redo so strokes return to their layer. */
  seq: number;
  bounds: Bounds;
  /** Lazily built, cached outline. */
  path?: Path2D;
}

interface IndexItem extends Bounds {
  entry: StrokeEntry;
}

const bySeq = (a: StrokeEntry, b: StrokeEntry) => a.seq - b.seq;

/** Stroke store + R-tree spatial index + undo history for one board. */
export class Board {
  readonly camera: Camera;
  readonly history = new History<StrokeEntry>();
  private entries = new Map<string, StrokeEntry>();
  private items = new Map<string, IndexItem>();
  private tree = new RBush<IndexItem>();
  private seq = 0;
  private savedHead = 0;
  /** Called after any content change (not camera moves). */
  onChange?: () => void;

  constructor(file?: Pick<BoardFile, 'strokes' | 'camera'>) {
    this.camera = new Camera(file?.camera);
    if (file?.strokes.length) {
      const items: IndexItem[] = [];
      for (const stroke of file.strokes) {
        const entry = this.createEntry(stroke);
        const item = { ...entry.bounds, entry };
        this.entries.set(stroke.id, entry);
        this.items.set(stroke.id, item);
        items.push(item);
      }
      this.tree.load(items);
    }
  }

  get size(): number {
    return this.entries.size;
  }

  get isDirty(): boolean {
    return this.history.headId !== this.savedHead;
  }

  markSaved(): void {
    this.savedHead = this.history.headId;
  }

  addStroke(stroke: Stroke): void {
    const entry = this.createEntry(stroke);
    this.insert(entry);
    this.history.push('add', [entry]);
    this.changed();
  }

  removeEntries(entries: StrokeEntry[]): void {
    const present = entries.filter((e) => this.entries.get(e.stroke.id) === e);
    if (!present.length) return;
    for (const e of present) this.delete(e);
    this.history.push('remove', present);
    this.changed();
  }

  clear(): boolean {
    if (!this.entries.size) return false;
    this.removeEntries([...this.entries.values()]);
    return true;
  }

  undo(): boolean {
    const cmd = this.history.undo();
    if (!cmd) return false;
    if (cmd.type === 'add') cmd.items.forEach((e) => this.delete(e));
    else cmd.items.forEach((e) => this.insert(e));
    this.changed();
    return true;
  }

  redo(): boolean {
    const cmd = this.history.redo();
    if (!cmd) return false;
    if (cmd.type === 'add') cmd.items.forEach((e) => this.insert(e));
    else cmd.items.forEach((e) => this.delete(e));
    this.changed();
    return true;
  }

  /** Entries intersecting `bounds`, in z-order. */
  query(bounds: Bounds): StrokeEntry[] {
    return this.tree.search(bounds).map((i) => i.entry).sort(bySeq);
  }

  all(): StrokeEntry[] {
    return [...this.entries.values()].sort(bySeq);
  }

  contentBounds(): Bounds | null {
    if (!this.entries.size) return null;
    const { minX, minY, maxX, maxY } = this.tree.toJSON() as Bounds;
    return { minX, minY, maxX, maxY };
  }

  toFile(): BoardFile {
    return {
      app: 'blanctab',
      version: 1,
      strokes: this.all().map((e) => e.stroke),
      camera: this.camera.toJSON(),
    };
  }

  private createEntry(stroke: Stroke): StrokeEntry {
    return { stroke, seq: this.seq++, bounds: strokeBounds(stroke) };
  }

  private insert(entry: StrokeEntry): void {
    const item = { ...entry.bounds, entry };
    this.entries.set(entry.stroke.id, entry);
    this.items.set(entry.stroke.id, item);
    this.tree.insert(item);
  }

  private delete(entry: StrokeEntry): void {
    const item = this.items.get(entry.stroke.id);
    if (item) this.tree.remove(item);
    this.items.delete(entry.stroke.id);
    this.entries.delete(entry.stroke.id);
  }

  private changed(): void {
    this.onChange?.();
  }
}
