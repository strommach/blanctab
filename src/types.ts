export type DrawTool = 'pen' | 'highlighter';
export type Tool = DrawTool | 'eraser';
export type Theme = 'light' | 'dark';

/** A captured input sample in world coordinates: [x, y, pressure]. */
export type InputPoint = [x: number, y: number, pressure: number];

export interface Stroke {
  id: string;
  tool: DrawTool;
  /** Index into the tool's theme-adaptive palette. */
  color: number;
  /** Stroke diameter in world units. */
  size: number;
  points: InputPoint[];
  /** True for mouse/touch input, where pressure is derived from velocity. */
  simulatePressure: boolean;
  /** Straight segment between the first and last point. */
  straight?: boolean;
}

export interface CameraState {
  x: number;
  y: number;
  zoom: number;
}

export interface Bounds {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

export interface BoardFile {
  app: 'blanctab';
  version: 1;
  strokes: Stroke[];
  camera?: CameraState;
}
