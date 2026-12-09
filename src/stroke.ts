import { getStroke, type StrokeOptions } from 'perfect-freehand';
import type { Bounds, InputPoint, Stroke } from './types';

export function strokeOptions(stroke: Stroke): StrokeOptions {
  const size = stroke.size;
  if (stroke.tool === 'highlighter') {
    return {
      size,
      thinning: 0,
      smoothing: 0.5,
      streamline: stroke.straight ? 0 : 0.45,
      simulatePressure: false,
      last: true,
    };
  }
  if (stroke.straight) {
    return { size, thinning: 0, smoothing: 0.5, streamline: 0, simulatePressure: false, last: true };
  }
  return {
    size,
    thinning: 0.6,
    smoothing: 0.5,
    streamline: 0.45,
    simulatePressure: stroke.simulatePressure,
    last: true,
  };
}

/** Straight strokes store only their endpoints; expand them so caps render evenly. */
export function expandPoints(stroke: Stroke): InputPoint[] {
  const pts = stroke.points;
  if (!stroke.straight || pts.length < 2) return pts;
  const [ax, ay] = pts[0];
  const [bx, by] = pts[pts.length - 1];
  const len = Math.hypot(bx - ax, by - ay);
  const steps = Math.max(2, Math.ceil(len / Math.max(1, stroke.size * 0.5)));
  const out: InputPoint[] = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    out.push([ax + (bx - ax) * t, ay + (by - ay) * t, 0.5]);
  }
  return out;
}

const avg = (a: number, b: number) => (a + b) / 2;

/** Converts a perfect-freehand outline into a smooth closed SVG path. */
export function svgPathFromOutline(points: number[][]): string {
  const len = points.length;
  if (len < 4) return '';
  let a = points[0];
  let b = points[1];
  const c = points[2];
  let d = `M${a[0].toFixed(2)},${a[1].toFixed(2)} Q${b[0].toFixed(2)},${b[1].toFixed(2)} ${avg(b[0], c[0]).toFixed(2)},${avg(b[1], c[1]).toFixed(2)} T`;
  for (let i = 2; i < len - 1; i++) {
    a = points[i];
    b = points[i + 1];
    d += `${avg(a[0], b[0]).toFixed(2)},${avg(a[1], b[1]).toFixed(2)} `;
  }
  return d + 'Z';
}

export function buildPath(stroke: Stroke): Path2D {
  const outline = getStroke(expandPoints(stroke), strokeOptions(stroke));
  return new Path2D(svgPathFromOutline(outline));
}

export function strokeBounds(stroke: Stroke): Bounds {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const [x, y] of stroke.points) {
    if (x < minX) minX = x;
    if (y < minY) minY = y;
    if (x > maxX) maxX = x;
    if (y > maxY) maxY = y;
  }
  const pad = stroke.size / 2 + 1;
  return { minX: minX - pad, minY: minY - pad, maxX: maxX + pad, maxY: maxY + pad };
}

export function newId(): string {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
}

const round = (n: number, f: number) => Math.round(n * f) / f;

/** Compacts a finished stroke for storage (2-decimal coords, 3-decimal pressure). */
export function finalizeStroke(stroke: Stroke): Stroke {
  let points = stroke.points;
  if (stroke.straight && points.length > 2) points = [points[0], points[points.length - 1]];
  return {
    ...stroke,
    size: round(stroke.size, 1000),
    points: points.map(([x, y, p]) => [round(x, 100), round(y, 100), round(p, 1000)] as InputPoint),
  };
}
