import type { Board, StrokeEntry } from './board';
import type { Stroke } from './types';

export function distPointSegment(
  px: number, py: number,
  ax: number, ay: number,
  bx: number, by: number,
): number {
  const dx = bx - ax;
  const dy = by - ay;
  const lenSq = dx * dx + dy * dy;
  let t = lenSq ? ((px - ax) * dx + (py - ay) * dy) / lenSq : 0;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}

const cross = (ax: number, ay: number, bx: number, by: number, cx: number, cy: number) =>
  (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);

export function segmentsIntersect(
  ax: number, ay: number, bx: number, by: number,
  cx: number, cy: number, dx: number, dy: number,
): boolean {
  const d1 = cross(cx, cy, dx, dy, ax, ay);
  const d2 = cross(cx, cy, dx, dy, bx, by);
  const d3 = cross(ax, ay, bx, by, cx, cy);
  const d4 = cross(ax, ay, bx, by, dx, dy);
  return ((d1 > 0 && d2 < 0) || (d1 < 0 && d2 > 0)) && ((d3 > 0 && d4 < 0) || (d3 < 0 && d4 > 0));
}

export function distSegmentSegment(
  ax: number, ay: number, bx: number, by: number,
  cx: number, cy: number, dx: number, dy: number,
): number {
  if (segmentsIntersect(ax, ay, bx, by, cx, cy, dx, dy)) return 0;
  return Math.min(
    distPointSegment(ax, ay, cx, cy, dx, dy),
    distPointSegment(bx, by, cx, cy, dx, dy),
    distPointSegment(cx, cy, ax, ay, bx, by),
    distPointSegment(dx, dy, ax, ay, bx, by),
  );
}

/**
 * Narrow-phase test: does the eraser sweep (segment a→b with `radius`) touch the stroke?
 * Uses segment-to-segment distance so fast swipes never tunnel through thin lines.
 */
export function hitsStroke(
  stroke: Stroke,
  ax: number, ay: number, bx: number, by: number,
  radius: number,
): boolean {
  const pts = stroke.points;
  const r = radius + stroke.size / 2;
  if (pts.length === 1) return distPointSegment(pts[0][0], pts[0][1], ax, ay, bx, by) <= r;
  if (stroke.straight) {
    const p = pts[0];
    const q = pts[pts.length - 1];
    return distSegmentSegment(ax, ay, bx, by, p[0], p[1], q[0], q[1]) <= r;
  }
  for (let i = 1; i < pts.length; i++) {
    const p = pts[i - 1];
    const q = pts[i];
    if (distSegmentSegment(ax, ay, bx, by, p[0], p[1], q[0], q[1]) <= r) return true;
  }
  return false;
}

/** Broad phase via the board's R-tree, then exact hit testing. */
export function findHits(
  board: Board,
  ax: number, ay: number, bx: number, by: number,
  radius: number,
  exclude?: { has(id: string): boolean },
): StrokeEntry[] {
  const candidates = board.query({
    minX: Math.min(ax, bx) - radius,
    minY: Math.min(ay, by) - radius,
    maxX: Math.max(ax, bx) + radius,
    maxY: Math.max(ay, by) + radius,
  });
  return candidates.filter(
    (e) => !exclude?.has(e.stroke.id) && hitsStroke(e.stroke, ax, ay, bx, by, radius),
  );
}
