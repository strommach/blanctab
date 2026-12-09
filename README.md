# blanctab

A fast-startup, offline-first freehand whiteboard built for quick sketching, precise ink, and effortless navigation—with no backend or bloated UI.

## Features

- **Fast Startup:** No UI framework and no hydration; ~18 KB of gzipped JS opens straight into a blank canvas.
- **High-Precision Ink:** Uses the Pointer Events API (`getCoalescedEvents`) and `perfect-freehand` for smooth, pressure- and velocity-sensitive strokes. Stroke size is screen-relative, so zooming in gives you finer detail.
- **Pen, Highlighter & Straight Lines:** Highlighters render beneath ink, like a real marker. Hold `Shift` while drawing for a straight line.
- **Fast Vector Erasing:** Swipe to remove whole strokes using bounding-box spatial indexing (`rbush`) with segment-sweep hit testing, so fast swipes never skip thin lines. Hardware stylus erasers work automatically.
- **Infinite Canvas Navigation:** Smooth pan and cursor-centered zoom across large boards using R-tree viewport culling.
- **Adaptive Dark Mode:** Follows your OS setting or toggle with `D`. Ink colors are semantic, so drawings stay readable in both themes.
- **Quiet, Auto-Fading Chrome:** A tiny floating toolbar that vanishes while you draw and shows the shortcut under every button, so you can learn the keys and stop needing it.
- **Boards in Tabs:** A persistent scratchpad that auto-saves to IndexedDB, plus tabs for any number of `.json` boards you open, drop in, or create. Other boards only change on disk when you save them explicitly; closing one with unsaved changes asks first.
- **Local-First Files:** Save/open `.json` boards (saving in place via the File System Access API where supported) and export cropped `.png` images.

## Tech Stack

- **Core:** Vanilla TypeScript + Vite
- **Rendering:** Dual-layer HTML5 2D `<canvas>` (active stroke layer + committed layer) with cached `Path2D` outlines
- **Ink & Geometry:** `perfect-freehand`, `rbush`
- **Storage & Offline:** `idb-keyval` (IndexedDB), `vite-plugin-pwa`
- **Tests:** Vitest

## Getting Started

### Prerequisites

- [Node.js](https://nodejs.org/) (v18+ recommended)

### Installation & Development

```bash
# Clone the repository
git clone https://github.com/your-username/blanctab.git
cd blanctab

# Install dependencies
npm install

# Start the local dev server
npm run dev

# Run the unit tests
npm test
```

### Production Build

```bash
npm run build
npm run preview
```

## Controls & Shortcuts

`Mod` is `Cmd` on macOS and `Ctrl` elsewhere. Press `?` in the app to see every shortcut.

| Action | Shortcut / Gesture |
| :--- | :--- |
| **Pen / Highlighter** | `P` / `H` |
| **Erase** | `E` (tap to toggle, hold for a temporary eraser) / Stylus eraser end |
| **Color / Size** | `1`–`5` / `[` and `]` |
| **Straight line** | Hold `Shift` while drawing |
| **Pan** | Scroll / `Space` + Drag / Middle-mouse drag / Two-finger drag |
| **Zoom** | `Mod` + Scroll wheel / Trackpad or touch pinch / `Mod` + `+` / `-` |
| **Reset View** | `0` |
| **Undo / Redo** | `Mod + Z` / `Mod + Shift + Z` |
| **Clear board** (undoable) | `Shift + Backspace` |
| **Open / Save / Save as** | `Mod + O` / `Mod + S` / `Mod + Shift + S` |
| **Export PNG** | `Mod + Shift + E` |
| **New / Close board** | `Alt + N` / `Alt + W` |
| **Switch board** | `Alt + 1`–`9` / `Alt + [` and `]` |
| **Dark mode** | `D` |

Once a stylus has been used, single-finger touch pans instead of drawing (palm rejection).

## Project Structure

```text
blanctab/
├── index.html          # Minimal entry point with stacked canvases + pre-paint theme script
├── public/favicon.svg  # App / PWA icon
├── src/
│   ├── main.ts         # App bootstrap, input handling, actions and render loop wiring
│   ├── board.ts        # Stroke store, R-tree index, z-order and dirty tracking
│   ├── canvas.ts       # Dual-canvas renderer, DPR scaling, viewport culling, PNG export
│   ├── camera.ts       # Pan, cursor-centered zoom, and screen-to-world math
│   ├── stroke.ts       # perfect-freehand options, straight lines, Path2D generation
│   ├── eraser.ts       # Segment-sweep hit testing on top of the R-tree
│   ├── history.ts      # Diff-based undo/redo command stack
│   ├── storage.ts      # IndexedDB auto-save, JSON validation, file open/save, prefs
│   ├── tabs.ts         # Open boards and the active tab
│   ├── ui.ts           # Auto-fading toolbar, tab bar, menu, toasts and dialogs
│   ├── shortcuts.ts    # Platform-aware shortcut labels (single source for the UI)
│   ├── theme.ts        # Light/dark mode following the OS unless overridden
│   ├── colors.ts       # Theme-adaptive palettes and size presets
│   ├── icons.ts        # Inline SVG icons
│   ├── style.css       # All styling
│   └── types.ts        # Core Stroke, Camera, and BoardFile interfaces
├── tests/              # Vitest unit tests (camera, eraser geometry, history, file format)
├── package.json
├── tsconfig.json
└── vite.config.ts
```

## Roadmap

- Copy board as PNG to clipboard, SVG export
- Optional dot grid, "fit to content" navigation
- Low-latency pen tip prediction (`getPredictedEvents`)
- Restoring open board tabs after a reload
