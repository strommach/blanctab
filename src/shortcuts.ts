const platform = (navigator as Navigator & { userAgentData?: { platform?: string } }).userAgentData?.platform
  ?? navigator.platform ?? navigator.userAgent;

export const isMac = /mac|iphone|ipad|ipod/i.test(platform);

const MOD = isMac ? '⌘' : 'Ctrl+';
const ALT = isMac ? '⌥' : 'Alt+';
const SHIFT = '⇧';

/** Human-readable labels for every shortcut (single source of truth for the UI). */
export const KEYS = {
  pen: 'P',
  highlighter: 'H',
  eraser: 'E',
  colors: '1–5',
  size: '[ ]',
  undo: `${MOD}Z`,
  redo: isMac ? `${SHIFT}${MOD}Z` : `${MOD}${SHIFT}Z`,
  clear: `${SHIFT}⌫`,
  open: `${MOD}O`,
  save: `${MOD}S`,
  saveAs: isMac ? `${SHIFT}${MOD}S` : `${MOD}${SHIFT}S`,
  exportPng: isMac ? `${SHIFT}${MOD}E` : `${MOD}${SHIFT}E`,
  newBoard: `${ALT}N`,
  closeTab: `${ALT}W`,
  switchTab: `${ALT}1–9`,
  cycleTabs: `${ALT}[ ]`,
  tab: (n: number) => `${ALT}${n}`,
  resetView: '0',
  zoom: `${MOD}+ / ${MOD}−`,
  theme: 'D',
  help: '?',
} as const;

export interface ShortcutGroup {
  title: string;
  items: [label: string, keys: string][];
}

export const SHORTCUT_GROUPS: ShortcutGroup[] = [
  {
    title: 'Draw',
    items: [
      ['Pen', KEYS.pen],
      ['Highlighter', KEYS.highlighter],
      ['Eraser (tap: toggle, hold: temporary)', KEYS.eraser],
      ['Color', KEYS.colors],
      ['Smaller / larger', KEYS.size],
      ['Straight line', `${SHIFT} + draw`],
      ['Stylus eraser', 'flip the pen'],
    ],
  },
  {
    title: 'Navigate',
    items: [
      ['Pan', 'Scroll · Space + drag'],
      ['Zoom', `${MOD.replace('+', '')} + scroll · pinch`],
      ['Zoom in / out', KEYS.zoom],
      ['Reset view', KEYS.resetView],
    ],
  },
  {
    title: 'Edit',
    items: [
      ['Undo', KEYS.undo],
      ['Redo', KEYS.redo],
      ['Clear board (undoable)', KEYS.clear],
    ],
  },
  {
    title: 'Boards',
    items: [
      ['Open board(s)', KEYS.open],
      ['Save', KEYS.save],
      ['Save as…', KEYS.saveAs],
      ['Export PNG', KEYS.exportPng],
      ['New board', KEYS.newBoard],
      ['Close board', KEYS.closeTab],
      ['Switch board', KEYS.switchTab],
      ['Previous / next board', KEYS.cycleTabs],
    ],
  },
  {
    title: 'App',
    items: [
      ['Toggle dark mode', KEYS.theme],
      ['Show shortcuts', KEYS.help],
    ],
  },
];
