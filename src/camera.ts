import type { Bounds, CameraState } from './types';

export const MIN_ZOOM = 0.05;
export const MAX_ZOOM = 20;

const clampZoom = (z: number) => Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, z));

/**
 * Maps between world and screen space:
 *   screen = (world - offset) * zoom
 */
export class Camera implements CameraState {
  x = 0;
  y = 0;
  zoom = 1;

  constructor(state?: Partial<CameraState>) {
    if (state) this.set(state);
  }

  set(state: Partial<CameraState>): void {
    if (Number.isFinite(state.x)) this.x = state.x!;
    if (Number.isFinite(state.y)) this.y = state.y!;
    if (Number.isFinite(state.zoom) && state.zoom! > 0) this.zoom = clampZoom(state.zoom!);
  }

  screenToWorld(sx: number, sy: number): [number, number] {
    return [sx / this.zoom + this.x, sy / this.zoom + this.y];
  }

  worldToScreen(wx: number, wy: number): [number, number] {
    return [(wx - this.x) * this.zoom, (wy - this.y) * this.zoom];
  }

  /** Pan by a delta expressed in screen pixels. */
  panBy(dx: number, dy: number): void {
    this.x -= dx / this.zoom;
    this.y -= dy / this.zoom;
  }

  /** Zoom by `factor`, keeping the world point under (sx, sy) fixed on screen. */
  zoomAt(sx: number, sy: number, factor: number): void {
    const [wx, wy] = this.screenToWorld(sx, sy);
    this.zoom = clampZoom(this.zoom * factor);
    this.x = wx - sx / this.zoom;
    this.y = wy - sy / this.zoom;
  }

  /** Visible world-space rectangle for a viewport of the given CSS size. */
  viewport(width: number, height: number): Bounds {
    return {
      minX: this.x,
      minY: this.y,
      maxX: this.x + width / this.zoom,
      maxY: this.y + height / this.zoom,
    };
  }

  reset(): void {
    this.x = 0;
    this.y = 0;
    this.zoom = 1;
  }

  toJSON(): CameraState {
    return { x: this.x, y: this.y, zoom: this.zoom };
  }
}
