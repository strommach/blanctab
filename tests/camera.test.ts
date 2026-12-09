import { describe, expect, it } from 'vitest';
import { Camera, MAX_ZOOM, MIN_ZOOM } from '../src/camera';

describe('Camera', () => {
  it('round-trips screen and world coordinates', () => {
    const cam = new Camera({ x: 120, y: -40, zoom: 2.5 });
    const [wx, wy] = cam.screenToWorld(300, 200);
    const [sx, sy] = cam.worldToScreen(wx, wy);
    expect(sx).toBeCloseTo(300);
    expect(sy).toBeCloseTo(200);
  });

  it('keeps the point under the cursor fixed when zooming', () => {
    const cam = new Camera({ x: 10, y: 20, zoom: 1 });
    const before = cam.screenToWorld(400, 300);
    cam.zoomAt(400, 300, 3);
    const after = cam.screenToWorld(400, 300);
    expect(after[0]).toBeCloseTo(before[0]);
    expect(after[1]).toBeCloseTo(before[1]);
    expect(cam.zoom).toBe(3);
  });

  it('clamps zoom', () => {
    const cam = new Camera();
    cam.zoomAt(0, 0, 1e6);
    expect(cam.zoom).toBe(MAX_ZOOM);
    cam.zoomAt(0, 0, 1e-9);
    expect(cam.zoom).toBe(MIN_ZOOM);
  });

  it('pans in screen pixels regardless of zoom', () => {
    const cam = new Camera({ zoom: 4 });
    cam.panBy(40, -80);
    expect(cam.worldToScreen(0, 0)).toEqual([40, -80]);
  });

  it('computes the visible viewport', () => {
    const cam = new Camera({ x: 100, y: 50, zoom: 2 });
    expect(cam.viewport(800, 600)).toEqual({ minX: 100, minY: 50, maxX: 500, maxY: 350 });
  });
});
