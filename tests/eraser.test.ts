import { describe, expect, it } from 'vitest';
import { Board } from '../src/board';
import { distPointSegment, distSegmentSegment, findHits, hitsStroke } from '../src/eraser';
import type { Stroke } from '../src/types';

const stroke = (id: string, points: [number, number][], extra: Partial<Stroke> = {}): Stroke => ({
  id,
  tool: 'pen',
  color: 0,
  size: 2,
  simulatePressure: true,
  points: points.map(([x, y]) => [x, y, 0.5]),
  ...extra,
});

describe('geometry', () => {
  it('measures point-to-segment distance', () => {
    expect(distPointSegment(5, 5, 0, 0, 10, 0)).toBe(5);
    expect(distPointSegment(-3, 4, 0, 0, 10, 0)).toBe(5);
  });

  it('detects crossing segments as distance 0', () => {
    expect(distSegmentSegment(0, 0, 10, 10, 0, 10, 10, 0)).toBe(0);
    expect(distSegmentSegment(0, 0, 10, 0, 0, 3, 10, 3)).toBe(3);
  });
});

describe('eraser hit testing', () => {
  it('catches a fast swipe that jumps across a thin line (no tunneling)', () => {
    const s = stroke('a', [[50, 0], [50, 100]]);
    // Eraser sampled at x=0 then x=100 — neither sample is near the line.
    expect(hitsStroke(s, 0, 50, 100, 50, 1)).toBe(true);
  });

  it('misses strokes outside the radius', () => {
    const s = stroke('a', [[0, 0], [100, 0]]);
    expect(hitsStroke(s, 0, 20, 100, 20, 5)).toBe(false);
  });

  it('accounts for stroke width', () => {
    const thick = stroke('a', [[0, 0], [100, 0]], { size: 30 });
    expect(hitsStroke(thick, 0, 18, 100, 18, 5)).toBe(true);
  });

  it('handles single-point dots and straight lines', () => {
    expect(hitsStroke(stroke('dot', [[10, 10]]), 0, 10, 20, 10, 1)).toBe(true);
    const line = stroke('line', [[0, 0], [30, 1], [100, 100]], { straight: true });
    // Erasing near the stored middle point should not hit: a straight stroke spans first→last only.
    expect(hitsStroke(line, 30, 1, 30, 1, 1)).toBe(false);
    expect(hitsStroke(line, 50, 50, 50, 50, 1)).toBe(true);
  });

  it('uses the board index and honours exclusions', () => {
    const board = new Board();
    board.addStroke(stroke('a', [[0, 0], [10, 0]]));
    board.addStroke(stroke('b', [[1000, 1000], [1010, 1000]]));
    expect(findHits(board, 5, -5, 5, 5, 2).map((e) => e.stroke.id)).toEqual(['a']);
    expect(findHits(board, 5, -5, 5, 5, 2, new Set(['a']))).toEqual([]);
  });
});
