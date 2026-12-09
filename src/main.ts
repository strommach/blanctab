import './style.css';
import { Board, type StrokeEntry } from './board';
import { exportPng, Renderer } from './canvas';
import { BACKGROUND, SIZES } from './colors';
import { findHits } from './eraser';
import { KEYS } from './shortcuts';
import {
  createAutoSaver, loadMainBoard, loadPrefs, openBoards, readBoardFiles,
  saveBoard, savePng, savePrefs, stripExt, type OpenedBoard,
} from './storage';
import { finalizeStroke, newId } from './stroke';
import { Tabs, type Tab } from './tabs';
import { currentTheme, initTheme, toggleTheme } from './theme';
import type { DrawTool, Stroke, Tool } from './types';
import { UI, type Action } from './ui';

const ERASER_RADIUS = 10; // screen px
const HOLD_MS = 280; // E held longer than this = temporary eraser
const MAX_WHEEL_DELTA = 40;

// ---------------------------------------------------------------------------
// State
// ---------------------------------------------------------------------------

const committedCanvas = document.getElementById('committed') as HTMLCanvasElement;
const activeCanvas = document.getElementById('active') as HTMLCanvasElement;
const renderer = new Renderer(committedCanvas, activeCanvas);
const prefs = loadPrefs();

let theme = currentTheme();
let tool: Tool = prefs.tool;
let lastDrawTool: DrawTool = prefs.tool === 'eraser' ? 'pen' : prefs.tool;
let ready = false;
let spaceDown = false;
let shiftDown = false;
let penSeen = false;
let hover: { x: number; y: number; type: string } | null = null;
let eKey: { time: number; prev: Tool } | null = null;

type Gesture =
  | { kind: 'draw'; pointerId: number; stroke: Stroke }
  | { kind: 'erase'; pointerId: number; last: [number, number]; hits: Map<string, StrokeEntry>; x: number; y: number }
  | { kind: 'pan'; pointerId: number; lastX: number; lastY: number }
  | { kind: 'pinch'; a: number; b: number; dist: number; midX: number; midY: number };

let gesture: Gesture | null = null;
const pointers = new Map<number, { x: number; y: number; type: string }>();

const mainTab: Tab = { id: 'main', name: 'Scratchpad', board: new Board(), isMain: true };
const tabs = new Tabs(mainTab);
const autoSaver = createAutoSaver(() => tabs.main.board.toFile());

const board = () => tabs.active.board;
const camera = () => board().camera;
const drawTool = (): DrawTool => (tool === 'eraser' ? lastDrawTool : tool);

// ---------------------------------------------------------------------------
// Rendering
// ---------------------------------------------------------------------------

let needCommitted = false;
let needActive = false;
let frameId = 0;

function requestRender(committed = true, active = true): void {
  needCommitted ||= committed;
  needActive ||= active;
  if (!frameId) frameId = requestAnimationFrame(frame);
}

function frame(): void {
  frameId = 0;
  const g = gesture;
  if (needCommitted) renderer.renderBoard(board(), theme, g?.kind === 'erase' ? g.hits : undefined);
  if (needActive) {
    const stroke = g?.kind === 'draw' ? g.stroke : null;
    let cursor: { x: number; y: number; r: number } | null = null;
    if (g?.kind === 'erase') cursor = { x: g.x, y: g.y, r: ERASER_RADIUS };
    else if (!g && tool === 'eraser' && hover && hover.type !== 'touch') cursor = { ...hover, r: ERASER_RADIUS };
    renderer.renderActive(camera(), theme, stroke, cursor);
  }
  needCommitted = needActive = false;
}

function cameraChanged(): void {
  requestRender();
  if (tabs.active.isMain) autoSaver.schedule();
}

function updateCursor(): void {
  const g = gesture;
  let cursor = '';
  if (g?.kind === 'pan') cursor = 'grabbing';
  else if (spaceDown) cursor = 'grab';
  else if (tool === 'eraser' || g?.kind === 'erase') cursor = 'eraser';
  if (cursor) document.body.dataset.cursor = cursor;
  else delete document.body.dataset.cursor;
}

// ---------------------------------------------------------------------------
// UI
// ---------------------------------------------------------------------------

const ui = new UI(document.getElementById('ui')!, {
  action: runAction,
  color: setColor,
  activateTab: (id) => tabs.activate(id),
  closeTab: (id) => void closeTab(id),
});

function syncUI(): void {
  const dt = drawTool();
  const b = board();
  ui.update({
    tool,
    drawTool: dt,
    color: prefs.color[dt],
    sizeIndex: prefs.size[dt],
    theme,
    canUndo: b.history.canUndo,
    canRedo: b.history.canRedo,
    tabs: tabs.list.map((t) => ({
      id: t.id,
      name: t.name,
      dirty: !t.isMain && t.board.isDirty,
      isMain: t.isMain,
      active: t === tabs.active,
    })),
  });
  const active = tabs.active;
  document.title = `${!active.isMain && active.board.isDirty ? '• ' : ''}${active.isMain ? 'blanctab' : `${active.name} — blanctab`}`;
}

function setTool(next: Tool): void {
  if (next !== 'eraser') lastDrawTool = next;
  tool = next;
  prefs.tool = next;
  savePrefs(prefs);
  updateCursor();
  syncUI();
  requestRender(false, true);
}

function setColor(index: number): void {
  const dt = drawTool();
  prefs.color[dt] = index;
  if (tool === 'eraser') setTool(dt);
  else {
    savePrefs(prefs);
    syncUI();
  }
}

function stepSize(delta: number, wrap = false): void {
  const dt = drawTool();
  const n = SIZES[dt].length;
  let i = prefs.size[dt] + delta;
  i = wrap ? (i + n) % n : Math.max(0, Math.min(n - 1, i));
  prefs.size[dt] = i;
  if (tool === 'eraser') setTool(dt);
  savePrefs(prefs);
  syncUI();
}

function runAction(action: Action): void {
  switch (action) {
    case 'pen':
    case 'highlighter':
    case 'eraser':
      return setTool(action);
    case 'size':
      return stepSize(1, true);
    case 'undo':
      board().undo();
      return;
    case 'redo':
      board().redo();
      return;
    case 'clear':
      if (board().clear()) ui.toast(`Board cleared · ${KEYS.undo} to undo`, 3200);
      return;
    case 'open':
      return void openAction();
    case 'save':
      return void save(tabs.active);
    case 'saveAs':
      return void save(tabs.active, true);
    case 'exportPng':
      return void exportPngAction();
    case 'newBoard':
      return newBoard();
    case 'theme':
      theme = toggleTheme();
      requestRender();
      syncUI();
      return;
    case 'resetView':
      camera().reset();
      return cameraChanged();
    case 'help':
      return ui.toggleHelp();
    case 'toggleHints':
      return ui.toggleHints();
  }
}

// ---------------------------------------------------------------------------
// Tabs & files
// ---------------------------------------------------------------------------

function attach(tab: Tab): Tab {
  tab.board.onChange = () => {
    if (tab.isMain) autoSaver.schedule();
    if (tab === tabs.active) requestRender(true, false);
    syncUI();
  };
  return tab;
}

tabs.onChange = () => {
  cancelGesture();
  requestRender();
  syncUI();
};

function newBoard(): void {
  tabs.add(attach({ id: tabs.nextId(), name: tabs.untitledName(), board: new Board(), isMain: false }));
}

async function addBoards(opened: OpenedBoard[]): Promise<void> {
  outer: for (const b of opened) {
    if (b.handle) {
      for (const t of tabs.list) {
        if (t.handle && (await t.handle.isSameEntry(b.handle))) {
          tabs.activate(t.id);
          continue outer;
        }
      }
    }
    tabs.add(attach({ id: tabs.nextId(), name: b.name, board: new Board(b.file), isMain: false, handle: b.handle }));
  }
}

function reportErrors(errors: string[]): void {
  if (errors.length) ui.toast(errors.length === 1 ? `Couldn't open ${errors[0]}` : `Couldn't open ${errors.length} files`, 4000);
}

async function openAction(): Promise<void> {
  try {
    const { boards, errors } = await openBoards();
    await addBoards(boards);
    reportErrors(errors);
  } catch (err) {
    ui.toast(`Couldn't open: ${(err as Error).message}`, 4000);
  }
}

const dateStamp = () => new Date().toISOString().slice(0, 10);

async function save(tab: Tab, as = false): Promise<boolean> {
  try {
    const name = tab.isMain ? `blanctab-${dateStamp()}` : tab.name;
    const res = await saveBoard(tab.board.toFile(), name, as ? undefined : tab.handle);
    if (!res) return false;
    if (res.handle) tab.handle = res.handle;
    if (!tab.isMain) tab.name = res.name;
    tab.board.markSaved();
    ui.toast(`Saved ${res.name}.json`);
    syncUI();
    return true;
  } catch (err) {
    ui.toast(`Couldn't save: ${(err as Error).message}`, 4000);
    return false;
  }
}

async function closeTab(id: string): Promise<void> {
  const tab = tabs.list.find((t) => t.id === id);
  if (!tab) return;
  if (tab.isMain) {
    ui.toast('The scratchpad stays open — it saves automatically');
    return;
  }
  if (tab.board.isDirty) {
    tabs.activate(tab.id);
    const choice = await ui.confirm({
      title: `Save changes to “${tab.name}”?`,
      message: "Your changes will be lost if you don't save them.",
      confirm: 'Save',
      alt: "Don't save",
    });
    if (choice === 'cancel') return;
    if (choice === 'confirm' && !(await save(tab))) return;
  }
  tabs.remove(tab.id);
}

async function exportPngAction(): Promise<void> {
  const tab = tabs.active;
  const blob = await exportPng(tab.board, theme, BACKGROUND[theme]);
  if (!blob) {
    ui.toast('Nothing to export yet');
    return;
  }
  try {
    const name = tab.isMain ? `blanctab-${dateStamp()}` : tab.name;
    if (await savePng(blob, name)) ui.toast(`Exported ${name}.png`);
  } catch (err) {
    ui.toast(`Couldn't export: ${(err as Error).message}`, 4000);
  }
}

// ---------------------------------------------------------------------------
// Pointer input
// ---------------------------------------------------------------------------

const pressureOf = (e: PointerEvent) => (e.pointerType === 'pen' && e.pressure > 0 ? e.pressure : 0.5);

function cancelGesture(): void {
  if (!gesture) return;
  gesture = null;
  ui.setDrawing(false);
  updateCursor();
  requestRender();
}

function startDraw(e: PointerEvent): void {
  const cam = camera();
  const [x, y] = cam.screenToWorld(e.clientX, e.clientY);
  const dt = drawTool();
  gesture = {
    kind: 'draw',
    pointerId: e.pointerId,
    stroke: {
      id: newId(),
      tool: dt,
      color: prefs.color[dt],
      // Sizes are screen-relative at draw time: zoom in for finer detail.
      size: SIZES[dt][prefs.size[dt]] / cam.zoom,
      points: [[x, y, pressureOf(e)]],
      simulatePressure: e.pointerType !== 'pen',
      straight: e.shiftKey || undefined,
    },
  };
  ui.setDrawing(true);
  requestRender(false, true);
}

function addPoints(stroke: Stroke, events: PointerEvent[]): void {
  const cam = camera();
  const minDist = 0.6 / cam.zoom;
  for (const ev of events) {
    const [x, y] = cam.screenToWorld(ev.clientX, ev.clientY);
    const last = stroke.points[stroke.points.length - 1];
    if (Math.hypot(x - last[0], y - last[1]) < minDist) continue;
    stroke.points.push([x, y, pressureOf(ev)]);
  }
}

function startErase(e: PointerEvent): void {
  const [x, y] = camera().screenToWorld(e.clientX, e.clientY);
  gesture = { kind: 'erase', pointerId: e.pointerId, last: [x, y], hits: new Map(), x: e.clientX, y: e.clientY };
  eraseTo(gesture, e);
  ui.setDrawing(true);
  updateCursor();
}

function eraseTo(g: Extract<Gesture, { kind: 'erase' }>, ev: PointerEvent): void {
  const b = board();
  const [x, y] = b.camera.screenToWorld(ev.clientX, ev.clientY);
  const hits = findHits(b, g.last[0], g.last[1], x, y, ERASER_RADIUS / b.camera.zoom, g.hits);
  for (const h of hits) g.hits.set(h.stroke.id, h);
  g.last = [x, y];
  g.x = ev.clientX;
  g.y = ev.clientY;
  requestRender(hits.length > 0, true);
}

function startPan(e: PointerEvent): void {
  gesture = { kind: 'pan', pointerId: e.pointerId, lastX: e.clientX, lastY: e.clientY };
  updateCursor();
}

function startPinch(a: number, b: number): void {
  const pa = pointers.get(a)!;
  const pb = pointers.get(b)!;
  gesture = {
    kind: 'pinch', a, b,
    dist: Math.hypot(pa.x - pb.x, pa.y - pb.y) || 1,
    midX: (pa.x + pb.x) / 2,
    midY: (pa.y + pb.y) / 2,
  };
}

activeCanvas.addEventListener('pointerdown', (e) => {
  if (!ready || ui.modalOpen) return;
  ui.closeMenus();
  pointers.set(e.pointerId, { x: e.clientX, y: e.clientY, type: e.pointerType });
  activeCanvas.setPointerCapture(e.pointerId);
  if (e.pointerType === 'pen') penSeen = true;

  if (e.pointerType === 'touch') {
    const touches = [...pointers].filter(([, p]) => p.type === 'touch');
    if (touches.length >= 2) {
      // A second finger turns any gesture into pan/pinch (discarding a just-started stroke).
      gesture = null;
      ui.setDrawing(false);
      startPinch(touches[0][0], touches[1][0]);
      requestRender();
      return;
    }
    // Once a stylus has been used, fingers navigate and the pen draws (palm rejection).
    if (penSeen && !gesture) return startPan(e);
  }
  if (gesture) return;
  if (e.button === 1 || (e.button === 0 && spaceDown)) return startPan(e);
  if (e.button === 5 || (e.buttons & 32) || (e.button === 0 && tool === 'eraser')) return startErase(e);
  if (e.button === 0) startDraw(e);
});

activeCanvas.addEventListener('pointermove', (e) => {
  const p = pointers.get(e.pointerId);
  if (p) {
    p.x = e.clientX;
    p.y = e.clientY;
  }
  const g = gesture;
  if (!g) {
    hover = { x: e.clientX, y: e.clientY, type: e.pointerType };
    if (tool === 'eraser') requestRender(false, true);
    return;
  }
  switch (g.kind) {
    case 'draw': {
      if (e.pointerId !== g.pointerId) return;
      const events = e.getCoalescedEvents?.() ?? [];
      addPoints(g.stroke, events.length ? events : [e]);
      g.stroke.straight = e.shiftKey || shiftDown || undefined;
      requestRender(false, true);
      return;
    }
    case 'erase': {
      if (e.pointerId !== g.pointerId) return;
      const events = e.getCoalescedEvents?.() ?? [];
      for (const ev of events.length ? events : [e]) eraseTo(g, ev);
      return;
    }
    case 'pan':
      if (e.pointerId !== g.pointerId) return;
      camera().panBy(e.clientX - g.lastX, e.clientY - g.lastY);
      g.lastX = e.clientX;
      g.lastY = e.clientY;
      return cameraChanged();
    case 'pinch': {
      if (e.pointerId !== g.a && e.pointerId !== g.b) return;
      const pa = pointers.get(g.a);
      const pb = pointers.get(g.b);
      if (!pa || !pb) return;
      const dist = Math.hypot(pa.x - pb.x, pa.y - pb.y) || 1;
      const midX = (pa.x + pb.x) / 2;
      const midY = (pa.y + pb.y) / 2;
      const cam = camera();
      cam.panBy(midX - g.midX, midY - g.midY);
      cam.zoomAt(midX, midY, dist / g.dist);
      Object.assign(g, { dist, midX, midY });
      return cameraChanged();
    }
  }
});

function onPointerEnd(e: PointerEvent, cancelled: boolean): void {
  pointers.delete(e.pointerId);
  const g = gesture;
  if (!g) return;
  if (g.kind === 'pinch') {
    if (e.pointerId !== g.a && e.pointerId !== g.b) return;
    // Keep navigating with the remaining finger.
    const rest = g.a === e.pointerId ? g.b : g.a;
    const p = pointers.get(rest);
    gesture = p ? { kind: 'pan', pointerId: rest, lastX: p.x, lastY: p.y } : null;
    return;
  }
  if (g.pointerId !== e.pointerId) return;
  gesture = null;
  if (g.kind === 'draw' && !cancelled) {
    board().addStroke(finalizeStroke(g.stroke));
  } else if (g.kind === 'erase' && !cancelled) {
    board().removeEntries([...g.hits.values()]);
  }
  ui.setDrawing(false);
  updateCursor();
  requestRender();
}

activeCanvas.addEventListener('pointerup', (e) => onPointerEnd(e, false));
activeCanvas.addEventListener('pointercancel', (e) => onPointerEnd(e, true));
activeCanvas.addEventListener('pointerleave', () => {
  hover = null;
  requestRender(false, true);
});
activeCanvas.addEventListener('contextmenu', (e) => e.preventDefault());

// Wheel: scroll pans, Ctrl/Cmd + scroll (and trackpad pinch) zooms at the cursor.
let safariGesture = false;
window.addEventListener('wheel', (e) => {
  e.preventDefault();
  if (!ready || ui.modalOpen || safariGesture) return;
  const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? window.innerHeight : 1;
  const dx = e.deltaX * unit;
  const dy = e.deltaY * unit;
  const cam = camera();
  if (e.ctrlKey || e.metaKey) {
    const d = Math.max(-MAX_WHEEL_DELTA, Math.min(MAX_WHEEL_DELTA, dy));
    cam.zoomAt(e.clientX, e.clientY, Math.exp(-d * 0.01));
  } else if (e.shiftKey && !dx) {
    cam.panBy(-dy, 0);
  } else {
    cam.panBy(-dx, -dy);
  }
  cameraChanged();
}, { passive: false });

// Safari (macOS) trackpad pinch arrives as proprietary gesture events.
type GestureEvt = UIEvent & { scale: number; clientX: number; clientY: number };
let gestureScale = 1;
window.addEventListener('gesturestart', (e) => {
  e.preventDefault();
  safariGesture = true;
  gestureScale = 1;
});
window.addEventListener('gesturechange', (e) => {
  e.preventDefault();
  const g = e as GestureEvt;
  if (pointers.size) return; // touch pinch is handled by pointer events
  camera().zoomAt(g.clientX, g.clientY, g.scale / gestureScale);
  gestureScale = g.scale;
  cameraChanged();
});
window.addEventListener('gestureend', (e) => {
  e.preventDefault();
  safariGesture = false;
});

// ---------------------------------------------------------------------------
// Keyboard
// ---------------------------------------------------------------------------

function setStraight(on: boolean): void {
  shiftDown = on;
  if (gesture?.kind === 'draw') {
    gesture.stroke.straight = on || undefined;
    requestRender(false, true);
  }
}

function zoomCenter(factor: number): void {
  camera().zoomAt(renderer.width / 2, renderer.height / 2, factor);
  cameraChanged();
}

window.addEventListener('keydown', (e) => {
  if (ui.modalOpen) return;
  const key = e.key.toLowerCase();
  if (e.key === 'Shift') setStraight(true);

  if (e.metaKey || e.ctrlKey) {
    let handled = true;
    if (key === 'z') e.shiftKey ? runAction('redo') : runAction('undo');
    else if (key === 'y') runAction('redo');
    else if (key === 's') runAction(e.shiftKey ? 'saveAs' : 'save');
    else if (key === 'o') runAction('open');
    else if (key === 'e' && e.shiftKey) runAction('exportPng');
    else if (key === '=' || key === '+') zoomCenter(1.25);
    else if (key === '-') zoomCenter(0.8);
    else if (key === '0') runAction('resetView');
    else handled = false;
    if (handled) e.preventDefault();
    return;
  }

  if (e.altKey) {
    let handled = true;
    if (e.code === 'KeyN') runAction('newBoard');
    else if (e.code === 'KeyW') void closeTab(tabs.active.id);
    else if (e.code === 'BracketRight') tabs.cycle(1);
    else if (e.code === 'BracketLeft') tabs.cycle(-1);
    else if (/^Digit[1-9]$/.test(e.code)) tabs.activateIndex(Number(e.code.slice(5)) - 1);
    else handled = false;
    if (handled) {
      e.preventDefault();
      ui.flash();
    }
    return;
  }

  if (e.key === ' ') {
    e.preventDefault();
    if (!spaceDown) {
      spaceDown = true;
      updateCursor();
    }
    return;
  }
  if (e.key === 'Escape') return ui.closeMenus();
  if (e.repeat && key !== '[' && key !== ']') return;

  switch (key) {
    case 'p':
      setTool('pen');
      break;
    case 'h':
      setTool('highlighter');
      break;
    case 'e':
      eKey = { time: performance.now(), prev: tool };
      if (tool !== 'eraser') setTool('eraser');
      break;
    case '[':
      stepSize(-1);
      break;
    case ']':
      stepSize(1);
      break;
    case '0':
      runAction('resetView');
      return;
    case 'd':
      runAction('theme');
      return;
    case '?':
      runAction('help');
      return;
    case 'backspace':
    case 'delete':
      if (!e.shiftKey) return;
      e.preventDefault();
      runAction('clear');
      return;
    default:
      if (/^[1-5]$/.test(key)) setColor(Number(key) - 1);
      else return;
  }
  ui.flash();
});

window.addEventListener('keyup', (e) => {
  if (e.key === 'Shift') setStraight(false);
  if (e.key === ' ') {
    spaceDown = false;
    updateCursor();
  }
  if (e.key.toLowerCase() === 'e' && eKey) {
    const held = performance.now() - eKey.time > HOLD_MS;
    if (eKey.prev === 'eraser') {
      if (!held) setTool(lastDrawTool); // tap while erasing: back to drawing
    } else if (held) {
      setTool(eKey.prev); // spring-loaded: release returns to the previous tool
    }
    eKey = null;
  }
});

window.addEventListener('blur', () => {
  spaceDown = false;
  setStraight(false);
  eKey = null;
  updateCursor();
});

// ---------------------------------------------------------------------------
// Drag & drop boards
// ---------------------------------------------------------------------------

const hasFiles = (e: DragEvent) => e.dataTransfer?.types.includes('Files') ?? false;

window.addEventListener('dragover', (e) => {
  if (!hasFiles(e)) return;
  e.preventDefault();
  document.body.classList.add('drop-target');
});
window.addEventListener('dragleave', (e) => {
  if (!e.relatedTarget) document.body.classList.remove('drop-target');
});
window.addEventListener('drop', (e) => {
  if (!hasFiles(e)) return;
  e.preventDefault();
  document.body.classList.remove('drop-target');
  const items = [...(e.dataTransfer?.items ?? [])].filter((i) => i.kind === 'file');
  // Handles must be requested synchronously, before the DataTransfer is invalidated.
  type HandleItem = DataTransferItem & { getAsFileSystemHandle?: () => Promise<FileSystemHandle | null> };
  const pending = items.map((item) => ({
    file: item.getAsFile(),
    handle: (item as HandleItem).getAsFileSystemHandle?.().catch(() => null),
  }));
  void (async () => {
    const opened: OpenedBoard[] = [];
    const allErrors: string[] = [];
    for (const { file, handle } of pending) {
      if (!file) continue;
      const { boards, errors } = await readBoardFiles([file]);
      allErrors.push(...errors);
      const h = await handle;
      for (const b of boards) opened.push({ ...b, name: stripExt(file.name), handle: h?.kind === 'file' ? (h as FileSystemFileHandle) : undefined });
    }
    await addBoards(opened);
    reportErrors(allErrors);
  })();
});

// ---------------------------------------------------------------------------
// Lifecycle
// ---------------------------------------------------------------------------

function resize(): void {
  renderer.resize();
  requestRender();
}

function watchDpr(): void {
  matchMedia(`(resolution: ${window.devicePixelRatio}dppx)`).addEventListener('change', () => {
    resize();
    watchDpr();
  }, { once: true });
}

window.addEventListener('resize', resize);
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') autoSaver.flush();
});
window.addEventListener('pagehide', () => autoSaver.flush());
window.addEventListener('beforeunload', (e) => {
  autoSaver.flush();
  if (tabs.hasUnsaved) {
    e.preventDefault();
    e.returnValue = '';
  }
});

initTheme((t) => {
  theme = t;
  requestRender();
  syncUI();
});

attach(mainTab);
resize();
watchDpr();
updateCursor();
syncUI();

loadMainBoard().then((saved) => {
  if (saved) {
    mainTab.board = new Board(saved);
    attach(mainTab);
  }
  ready = true;
  requestRender();
  syncUI();
});
