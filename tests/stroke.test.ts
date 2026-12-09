import { describe, expect, it } from 'vitest';
import { getStroke } from 'perfect-freehand';
import { Board } from '../src/board';
import { findHits } from '../src/eraser';
import { expandPoints, strokeBounds, strokeOptions, svgPathFromOutline } from '../src/stroke';
import type { Stroke } from '../src/types';

const makeStroke = (overrides: Partial<Stroke> = {}): Stroke => ({
  id: 's1',
  tool: 'pen',
  color: 0,
  size: 6,
  simulatePressure: true,
  points: [[0, 0, 0.5], [10, 5, 0.5], [20, 0, 0.5]],
  ...overrides,
});

describe('stroke geometry & outline', () => {
  it('generates a closed SVG path even for a single-point tap (dot)', () => {
    const dot = makeStroke({ points: [[42, 24, 0.5]] });
    const outline = getStroke(expandPoints(dot), strokeOptions(dot));
    const d = svgPathFromOutline(outline);
    expect(d.startsWith('M')).toBe(true);
    expect(d.endsWith('Z')).toBe(true);
    expect(strokeBounds(dot)).toEqual({ minX: 38, minY: 20, maxX: 46, maxY: 28 });
  });

  it('expands straight lines into intermediate points between first and last only', () => {
    const line = makeStroke({
      size: 10,
      straight: true,
      points: [[0, 0, 0.5], [15, 99, 0.5], [100, 0, 0.5]],
    });
    const pts = expandPoints(line);
    expect(pts.length).toBeGreaterThan(2);
    expect(pts[0]).toEqual([0, 0, 0.5]);
    expect(pts[pts.length - 1]).toEqual([100, 0, 0.5]);
    // Every interpolated point should lie on y = 0, ignoring the discarded middle point.
    for (const [, y] of pts) expect(y).toBeCloseTo(0);
  });

  it('disables thinning and pressure simulation for highlighter strokes', () => {
    const hl = makeStroke({ tool: 'highlighter', size: 20 });
    const opts = strokeOptions(hl);
    expect(opts.thinning).toBe(0);
    expect(opts.simulatePressure).toBe(false);
  });
});

describe('spatial index scale (5,000 strokes)', () => {
  it('bulk-loads, viewport-culls, and hit-tests 5,000 strokes quickly', () => {
    const strokes: Stroke[] = [];
    for (let i = 0; i < 5000; i++) {
      const col = (i % 100) * 100;
      const row = Math.floor(i / 100) * 100;
      strokes.push({
        id: `s-${i}`,
        tool: i % 5 === 0 ? 'highlighter' : 'pen',
        color: i % 5,
        size: 4,
        simulatePressure: true,
        points: [[col, row, 0.5], [col + 40, row + 20, 0.5], [col + 60, row + 10, 0.5]],
      });
    }

    const t0 = performance.now();
    const board = new Board({ strokes });
    const visible = board.query({ minX: 0, minY: 0, maxX: 800, maxY: 600 });
    const hits = findHits(board, 10, 0, 10, 40, 6);
    const elapsed = performance.now() - t0;

    expect(board.size).toBe(5000);
    expect(visible.length).toBeGreaterThan(20);
    expect(visible.length).toBeLessThan(200);
    expect(hits.map((h) => h.stroke.id)).toContain('s-0');
    expect(elapsed).toBeLessThan(1000);
  });
});
