import type { Board } from './board';
import type { Camera } from './camera';
import { HIGHLIGHTER_ALPHA, strokeColor } from './colors';
import { buildPath } from './stroke';
import type { Stroke, Theme } from './types';

const PENDING_ERASE_ALPHA = 0.2;

/**
 * Dual-layer renderer: the committed layer holds finished strokes (redrawn only on
 * change / camera move), the active layer holds the in-progress stroke and cursors.
 */
export class Renderer {
  width = 0;
  height = 0;
  dpr = 1;
  private committed: CanvasRenderingContext2D;
  private active: CanvasRenderingContext2D;

  constructor(
    private committedCanvas: HTMLCanvasElement,
    private activeCanvas: HTMLCanvasElement,
  ) {
    this.committed = committedCanvas.getContext('2d')!;
    this.active = activeCanvas.getContext('2d', { desynchronized: true }) ?? activeCanvas.getContext('2d')!;
  }

  resize(): void {
    this.dpr = window.devicePixelRatio || 1;
    this.width = window.innerWidth;
    this.height = window.innerHeight;
    for (const c of [this.committedCanvas, this.activeCanvas]) {
      c.width = Math.round(this.width * this.dpr);
      c.height = Math.round(this.height * this.dpr);
      c.style.width = `${this.width}px`;
      c.style.height = `${this.height}px`;
    }
  }

  private applyCamera(ctx: CanvasRenderingContext2D, camera: Camera): void {
    const s = this.dpr * camera.zoom;
    ctx.setTransform(s, 0, 0, s, -camera.x * s, -camera.y * s);
  }

  private clear(ctx: CanvasRenderingContext2D): void {
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height);
  }

  renderBoard(board: Board, theme: Theme, pendingErase?: { has(id: string): boolean }): void {
    const ctx = this.committed;
    this.clear(ctx);
    this.applyCamera(ctx, board.camera);
    const visible = board.query(board.camera.viewport(this.width, this.height));
    // Highlighters sit beneath ink, like a real marker under pen.
    for (const pass of ['highlighter', 'pen'] as const) {
      for (const entry of visible) {
        if (entry.stroke.tool !== pass) continue;
        entry.path ??= buildPath(entry.stroke);
        const pending = pendingErase?.has(entry.stroke.id);
        this.fill(ctx, entry.stroke, entry.path, theme, pending ? PENDING_ERASE_ALPHA : 1);
      }
    }
  }

  renderActive(
    camera: Camera,
    theme: Theme,
    stroke: Stroke | null,
    eraserCursor: { x: number; y: number; r: number } | null,
  ): void {
    const ctx = this.active;
    this.clear(ctx);
    if (stroke) {
      this.applyCamera(ctx, camera);
      this.fill(ctx, stroke, buildPath(stroke), theme, 1);
    }
    if (eraserCursor) {
      ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
      ctx.beginPath();
      ctx.arc(eraserCursor.x, eraserCursor.y, eraserCursor.r, 0, Math.PI * 2);
      ctx.lineWidth = 1;
      ctx.strokeStyle = theme === 'dark' ? 'rgba(255,255,255,0.55)' : 'rgba(0,0,0,0.45)';
      ctx.fillStyle = theme === 'dark' ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.04)';
      ctx.fill();
      ctx.stroke();
    }
  }

  private fill(ctx: CanvasRenderingContext2D, stroke: Stroke, path: Path2D, theme: Theme, alpha: number): void {
    const base = stroke.tool === 'highlighter' ? HIGHLIGHTER_ALPHA[theme] : 1;
    ctx.globalAlpha = base * alpha;
    ctx.fillStyle = strokeColor(stroke.tool, stroke.color, theme);
    ctx.fill(path);
    ctx.globalAlpha = 1;
  }
}

/** Renders the whole board, cropped to its content, into a PNG blob. */
export async function exportPng(board: Board, theme: Theme, background: string, scale = 2): Promise<Blob | null> {
  const bounds = board.contentBounds();
  if (!bounds) return null;
  const pad = 32;
  const w = bounds.maxX - bounds.minX + pad * 2;
  const h = bounds.maxY - bounds.minY + pad * 2;
  // Keep within typical browser canvas limits.
  const s = Math.min(scale, 16384 / w, 16384 / h);
  const canvas = document.createElement('canvas');
  canvas.width = Math.ceil(w * s);
  canvas.height = Math.ceil(h * s);
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = background;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.setTransform(s, 0, 0, s, (pad - bounds.minX) * s, (pad - bounds.minY) * s);
  const entries = board.all();
  for (const pass of ['highlighter', 'pen'] as const) {
    for (const e of entries) {
      if (e.stroke.tool !== pass) continue;
      e.path ??= buildPath(e.stroke);
      ctx.globalAlpha = pass === 'highlighter' ? HIGHLIGHTER_ALPHA[theme] : 1;
      ctx.fillStyle = strokeColor(e.stroke.tool, e.stroke.color, theme);
      ctx.fill(e.path);
    }
  }
  return new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
}
