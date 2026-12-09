import { describe, expect, it } from 'vitest';
import { Board } from '../src/board';
import { parseBoard, serializeBoard } from '../src/storage';
import { finalizeStroke } from '../src/stroke';
import type { Stroke } from '../src/types';

const stroke = (id: string, x = 0): Stroke => ({
  id,
  tool: 'pen',
  color: 0,
  size: 4,
  simulatePressure: true,
  points: [[x, 0, 0.5], [x + 10, 10, 0.5]],
});

const ids = (b: Board) => b.all().map((e) => e.stroke.id);

describe('Board history', () => {
  it('undoes and redoes adds', () => {
    const b = new Board();
    b.addStroke(stroke('a'));
    b.addStroke(stroke('b'));
    b.undo();
    expect(ids(b)).toEqual(['a']);
    b.redo();
    expect(ids(b)).toEqual(['a', 'b']);
  });

  it('restores erased strokes to their original z-order', () => {
    const b = new Board();
    ['a', 'b', 'c'].forEach((id, i) => b.addStroke(stroke(id, i * 20)));
    const middle = b.all()[1];
    b.removeEntries([middle]);
    expect(ids(b)).toEqual(['a', 'c']);
    b.undo();
    expect(ids(b)).toEqual(['a', 'b', 'c']);
  });

  it('clears in one undoable step', () => {
    const b = new Board();
    b.addStroke(stroke('a'));
    b.addStroke(stroke('b', 50));
    expect(b.clear()).toBe(true);
    expect(b.size).toBe(0);
    expect(b.query({ minX: -1e9, minY: -1e9, maxX: 1e9, maxY: 1e9 })).toEqual([]);
    b.undo();
    expect(ids(b)).toEqual(['a', 'b']);
    expect(new Board().clear()).toBe(false);
  });

  it('a new action drops the redo stack', () => {
    const b = new Board();
    b.addStroke(stroke('a'));
    b.undo();
    b.addStroke(stroke('b'));
    expect(b.redo()).toBe(false);
    expect(ids(b)).toEqual(['b']);
  });

  it('tracks dirty state relative to the last save, including undo back to it', () => {
    const b = new Board();
    expect(b.isDirty).toBe(false);
    b.addStroke(stroke('a'));
    expect(b.isDirty).toBe(true);
    b.markSaved();
    expect(b.isDirty).toBe(false);
    b.addStroke(stroke('b'));
    expect(b.isDirty).toBe(true);
    b.undo();
    expect(b.isDirty).toBe(false);
  });
});

describe('board files', () => {
  it('round-trips through JSON', () => {
    const b = new Board({ strokes: [stroke('a'), stroke('b', 30)], camera: { x: 5, y: 6, zoom: 2 } });
    const loaded = new Board(parseBoard(serializeBoard(b.toFile())));
    expect(ids(loaded)).toEqual(['a', 'b']);
    expect(loaded.camera.toJSON()).toEqual({ x: 5, y: 6, zoom: 2 });
    expect(loaded.contentBounds()).toEqual(b.contentBounds());
  });

  it('rejects foreign or malformed files', () => {
    expect(() => parseBoard('not json')).toThrow(/JSON/);
    expect(() => parseBoard('{"strokes":[]}')).toThrow(/blanctab/);
    expect(() => parseBoard('{"app":"blanctab","version":99,"strokes":[]}')).toThrow(/newer/);
  });

  it('skips invalid strokes and de-duplicates ids', () => {
    const file = parseBoard(JSON.stringify({
      app: 'blanctab',
      version: 1,
      strokes: [stroke('a'), { id: 'bad', points: 'nope', size: 1 }, stroke('a', 40)],
    }));
    expect(file.strokes).toHaveLength(2);
    expect(new Set(file.strokes.map((s) => s.id)).size).toBe(2);
  });

  it('compacts finished strokes', () => {
    const s = finalizeStroke({
      ...stroke('x'),
      straight: true,
      points: [[0.123456, 1.98765, 0.51234], [5, 5, 0.5], [10.005, 20, 0.5]],
    });
    expect(s.points).toEqual([[0.12, 1.99, 0.512], [10.01, 20, 0.5]]);
  });
});
