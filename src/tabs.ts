import { Board } from './board';

export interface Tab {
  id: string;
  name: string;
  board: Board;
  /** The persistent scratchpad: auto-saved, cannot be closed. */
  isMain: boolean;
  /** File handle for save-in-place (File System Access API). */
  handle?: FileSystemFileHandle;
}

/** Ordered list of open boards with one active tab. */
export class Tabs {
  readonly list: Tab[] = [];
  private activeId = '';
  private counter = 0;
  onChange?: () => void;

  constructor(main: Tab) {
    this.list.push(main);
    this.activeId = main.id;
  }

  get active(): Tab {
    return this.list.find((t) => t.id === this.activeId) ?? this.list[0];
  }

  get main(): Tab {
    return this.list.find((t) => t.isMain)!;
  }

  get activeIndex(): number {
    return this.list.indexOf(this.active);
  }

  nextId(): string {
    return `tab-${++this.counter}`;
  }

  untitledName(): string {
    const names = new Set(this.list.map((t) => t.name));
    if (!names.has('Untitled')) return 'Untitled';
    let n = 2;
    while (names.has(`Untitled ${n}`)) n++;
    return `Untitled ${n}`;
  }

  add(tab: Tab): void {
    this.list.push(tab);
    this.activeId = tab.id;
    this.onChange?.();
  }

  activate(id: string): void {
    if (this.activeId === id || !this.list.some((t) => t.id === id)) return;
    this.activeId = id;
    this.onChange?.();
  }

  activateIndex(index: number): void {
    const tab = this.list[index];
    if (tab) this.activate(tab.id);
  }

  cycle(delta: number): void {
    const n = this.list.length;
    this.activateIndex((((this.activeIndex + delta) % n) + n) % n);
  }

  /** Removes a tab without prompting; callers handle unsaved changes. */
  remove(id: string): void {
    const index = this.list.findIndex((t) => t.id === id);
    if (index < 0 || this.list[index].isMain) return;
    this.list.splice(index, 1);
    if (this.activeId === id) this.activeId = this.list[Math.min(index, this.list.length - 1)].id;
    this.onChange?.();
  }

  get hasUnsaved(): boolean {
    return this.list.some((t) => !t.isMain && t.board.isDirty);
  }
}
