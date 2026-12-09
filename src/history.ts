export type CommandType = 'add' | 'remove';

export interface Command<T> {
  id: number;
  type: CommandType;
  items: T[];
}

const MAX_HISTORY = 1000;

/** Diff-based undo/redo stack. Each command records what was added or removed. */
export class History<T> {
  private undoStack: Command<T>[] = [];
  private redoStack: Command<T>[] = [];
  private nextId = 1;

  push(type: CommandType, items: T[]): Command<T> {
    const cmd = { id: this.nextId++, type, items };
    this.undoStack.push(cmd);
    if (this.undoStack.length > MAX_HISTORY) this.undoStack.shift();
    this.redoStack = [];
    return cmd;
  }

  undo(): Command<T> | undefined {
    const cmd = this.undoStack.pop();
    if (cmd) this.redoStack.push(cmd);
    return cmd;
  }

  redo(): Command<T> | undefined {
    const cmd = this.redoStack.pop();
    if (cmd) this.undoStack.push(cmd);
    return cmd;
  }

  get canUndo(): boolean {
    return this.undoStack.length > 0;
  }

  get canRedo(): boolean {
    return this.redoStack.length > 0;
  }

  /** Identity of the current state; used for dirty tracking. */
  get headId(): number {
    return this.undoStack.at(-1)?.id ?? 0;
  }
}
