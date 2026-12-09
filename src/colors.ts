import type { DrawTool, Theme } from './types';

interface Swatch {
  name: string;
  light: string;
  dark: string;
}

/** Palettes are semantic: index 0 of the pen is "ink" and flips with the theme. */
export const PALETTES: Record<DrawTool, Swatch[]> = {
  pen: [
    { name: 'Ink', light: '#1f2328', dark: '#e8e6e3' },
    { name: 'Red', light: '#e03131', dark: '#ff6b6b' },
    { name: 'Blue', light: '#1971c2', dark: '#4dabf7' },
    { name: 'Green', light: '#2f9e44', dark: '#69db7c' },
    { name: 'Orange', light: '#e8590c', dark: '#ffa94d' },
  ],
  highlighter: [
    { name: 'Yellow', light: '#fcc419', dark: '#ffe066' },
    { name: 'Green', light: '#69db7c', dark: '#8ce99a' },
    { name: 'Pink', light: '#f783ac', dark: '#faa2c1' },
    { name: 'Blue', light: '#4dabf7', dark: '#74c0fc' },
    { name: 'Orange', light: '#ffa94d', dark: '#ffc078' },
  ],
};

export const HIGHLIGHTER_ALPHA: Record<Theme, number> = { light: 0.4, dark: 0.32 };

/** Size presets in screen pixels at the moment of drawing. */
export const SIZES: Record<DrawTool, number[]> = {
  pen: [2.5, 5, 9, 16],
  highlighter: [12, 20, 32, 48],
};

export const BACKGROUND: Record<Theme, string> = { light: '#fbfaf8', dark: '#18181b' };

export function strokeColor(tool: DrawTool, index: number, theme: Theme): string {
  const palette = PALETTES[tool];
  const swatch = palette[index] ?? palette[0];
  return swatch[theme];
}
