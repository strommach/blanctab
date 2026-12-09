import { PALETTES } from './colors';
import { ICONS } from './icons';
import { KEYS, SHORTCUT_GROUPS } from './shortcuts';
import type { DrawTool, Theme, Tool } from './types';

export interface TabView {
  id: string;
  name: string;
  dirty: boolean;
  isMain: boolean;
  active: boolean;
}

export interface UIState {
  tool: Tool;
  drawTool: DrawTool;
  color: number;
  sizeIndex: number;
  theme: Theme;
  canUndo: boolean;
  canRedo: boolean;
  tabs: TabView[];
}

export type Action =
  | 'pen' | 'highlighter' | 'eraser' | 'size' | 'undo' | 'redo' | 'clear'
  | 'open' | 'save' | 'saveAs' | 'exportPng' | 'newBoard' | 'theme'
  | 'resetView' | 'help' | 'toggleHints';

export interface UIHandlers {
  action(action: Action): void;
  color(index: number): void;
  activateTab(id: string): void;
  closeTab(id: string): void;
}

export type ConfirmChoice = 'confirm' | 'alt' | 'cancel';

const HINTS_KEY = 'blanctab:hints';
const PROXIMITY = 72;
const SIZE_DOTS = [4, 7, 11, 16];

const esc = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

function btn(action: string, icon: string, label: string, hint: string, extraClass = ''): string {
  return `<button class="tb-btn ${extraClass}" data-action="${action}" aria-label="${esc(label)} (${esc(hint)})" data-tip="${esc(label)}  ${esc(hint)}">${icon}<span class="hint">${esc(hint)}</span></button>`;
}

const sep = '<span class="tb-sep" aria-hidden="true"></span>';

/** Floating, auto-fading chrome: tab bar, toolbar, menu, toasts, dialogs. */
export class UI {
  private toolbar: HTMLElement;
  private tabbar: HTMLElement;
  private menu: HTMLElement;
  private toastEl: HTMLElement;
  private chrome: HTMLElement[];
  private modal: HTMLElement | null = null;
  private modalKeyHandler: ((e: KeyboardEvent) => void) | null = null;
  private toastTimer?: number;
  private flashTimer?: number;
  private drawingTimer?: number;
  private lastTabsKey = '';
  private state?: UIState;

  constructor(root: HTMLElement, private handlers: UIHandlers) {
    root.innerHTML = `
      <nav class="tabbar chrome" aria-label="Boards"></nav>
      <div class="toolbar chrome" role="toolbar" aria-label="Tools">
        ${btn('pen', ICONS.pen, 'Pen', KEYS.pen)}
        ${btn('highlighter', ICONS.highlighter, 'Highlighter', KEYS.highlighter)}
        ${btn('eraser', ICONS.eraser, 'Eraser', KEYS.eraser)}
        ${sep}
        ${[0, 1, 2, 3, 4]
          .map((i) => `<button class="tb-btn swatch" data-color="${i}" data-tip="" aria-label="Color ${i + 1}"><span class="dot"></span><span class="hint">${i + 1}</span></button>`)
          .join('')}
        ${sep}
        <button class="tb-btn" data-action="size" aria-label="Stroke size ([ ])" data-tip="Size  ${KEYS.size}"><span class="size-dot"></span><span class="hint">${KEYS.size}</span></button>
        ${sep}
        ${btn('undo', ICONS.undo, 'Undo', KEYS.undo)}
        ${btn('redo', ICONS.redo, 'Redo', KEYS.redo)}
        ${btn('clear', ICONS.clear, 'Clear board', KEYS.clear)}
        ${sep}
        ${btn('open', ICONS.open, 'Open boards', KEYS.open)}
        ${btn('save', ICONS.save, 'Save board', KEYS.save)}
        <button class="tb-btn" data-action="menu" aria-label="More" aria-haspopup="menu" data-tip="More">${ICONS.more}<span class="hint">&nbsp;</span></button>
      </div>
      <div class="menu" role="menu" hidden>
          ${this.menuItem('newBoard', 'New board', KEYS.newBoard)}
          ${this.menuItem('open', 'Open…', KEYS.open)}
          ${this.menuItem('save', 'Save', KEYS.save)}
          ${this.menuItem('saveAs', 'Save as…', KEYS.saveAs)}
          ${this.menuItem('exportPng', 'Export PNG', KEYS.exportPng)}
          <hr />
          ${this.menuItem('clear', 'Clear board', KEYS.clear)}
          ${this.menuItem('resetView', 'Reset view', KEYS.resetView)}
          <hr />
          ${this.menuItem('theme', 'Dark mode', KEYS.theme, 'theme-label')}
          ${this.menuItem('toggleHints', 'Shortcut hints', '', 'hints-label')}
          ${this.menuItem('help', 'All shortcuts', KEYS.help)}
      </div>
      <div class="toast" role="status" aria-live="polite"></div>`;

    this.toolbar = root.querySelector('.toolbar')!;
    this.tabbar = root.querySelector('.tabbar')!;
    this.menu = root.querySelector('.menu')!;
    this.toastEl = root.querySelector('.toast')!;
    this.chrome = [this.tabbar, this.toolbar];
    this.menu.addEventListener('mousedown', (e) => e.preventDefault());
    this.menu.addEventListener('click', (e) => {
      const target = (e.target as HTMLElement).closest<HTMLElement>('[data-action]');
      if (!target) return;
      this.closeMenus();
      this.handlers.action(target.dataset.action as Action);
    });

    try {
      if (localStorage.getItem(HINTS_KEY) === 'off') document.body.classList.add('no-hints');
    } catch { /* ignore */ }

    // Keep keyboard focus on the canvas so Space/E etc. never "click" a focused button.
    for (const el of this.chrome) el.addEventListener('mousedown', (e) => e.preventDefault());

    this.toolbar.addEventListener('click', (e) => {
      const target = (e.target as HTMLElement).closest<HTMLElement>('[data-action],[data-color]');
      if (!target) return;
      if (target.dataset.color) {
        this.handlers.color(Number(target.dataset.color));
        return;
      }
      const action = target.dataset.action!;
      if (action === 'menu') {
        this.toggleMenu();
        return;
      }
      this.closeMenus();
      this.handlers.action(action as Action);
    });

    this.tabbar.addEventListener('click', (e) => {
      const el = e.target as HTMLElement;
      if (el.closest('[data-action="newBoard"]')) return this.handlers.action('newBoard');
      const tab = el.closest<HTMLElement>('[data-tab]');
      if (!tab) return;
      if (el.closest('.tab-close')) this.handlers.closeTab(tab.dataset.tab!);
      else this.handlers.activateTab(tab.dataset.tab!);
    });
    this.tabbar.addEventListener('auxclick', (e) => {
      const tab = (e.target as HTMLElement).closest<HTMLElement>('[data-tab]');
      if (tab && e.button === 1) this.handlers.closeTab(tab.dataset.tab!);
    });

    window.addEventListener('pointerdown', (e) => {
      if (!this.menu.hidden && !(e.target as HTMLElement).closest('.menu,[data-action="menu"]')) this.closeMenus();
    }, true);
    window.addEventListener('pointermove', (e) => this.proximity(e.clientX, e.clientY), { passive: true });
  }

  private menuItem(action: string, label: string, keys: string, cls = ''): string {
    return `<button class="menu-item" role="menuitem" data-action="${action}"><span class="${cls}">${esc(label)}</span><kbd>${esc(keys)}</kbd></button>`;
  }

  get modalOpen(): boolean {
    return this.modal !== null;
  }

  update(state: UIState): void {
    this.state = state;
    for (const t of ['pen', 'highlighter', 'eraser'] as const) {
      this.toolbar.querySelector(`[data-action="${t}"]`)!.classList.toggle('active', state.tool === t);
    }
    const palette = PALETTES[state.drawTool];
    this.toolbar.querySelectorAll<HTMLElement>('.swatch').forEach((el, i) => {
      const swatch = palette[i];
      const dot = el.querySelector<HTMLElement>('.dot')!;
      dot.style.background = swatch[state.theme];
      dot.classList.toggle('hl', state.drawTool === 'highlighter');
      el.classList.toggle('active', state.tool !== 'eraser' && state.color === i);
      el.dataset.tip = `${swatch.name}  ${i + 1}`;
      el.setAttribute('aria-label', `${swatch.name} (${i + 1})`);
    });
    const dot = this.toolbar.querySelector<HTMLElement>('.size-dot')!;
    const d = SIZE_DOTS[state.sizeIndex] ?? SIZE_DOTS[1];
    dot.style.width = dot.style.height = `${d}px`;
    dot.classList.toggle('hl', state.drawTool === 'highlighter');
    this.toolbar.querySelector<HTMLButtonElement>('[data-action="undo"]')!.disabled = !state.canUndo;
    this.toolbar.querySelector<HTMLButtonElement>('[data-action="redo"]')!.disabled = !state.canRedo;
    this.menu.querySelector('.theme-label')!.textContent = state.theme === 'dark' ? 'Light mode' : 'Dark mode';
    this.menu.querySelector('.hints-label')!.textContent =
      document.body.classList.contains('no-hints') ? 'Show shortcut hints' : 'Hide shortcut hints';
    this.renderTabs(state.tabs);
  }

  private renderTabs(tabs: TabView[]): void {
    const key = JSON.stringify(tabs);
    if (key === this.lastTabsKey) return;
    this.lastTabsKey = key;
    this.tabbar.innerHTML =
      tabs
        .map((t, i) => {
          const title = t.isMain ? 'Scratchpad · saved automatically in this browser' : t.dirty ? `${t.name} · unsaved changes` : t.name;
          return `<div class="tab${t.active ? ' active' : ''}${t.dirty ? ' dirty' : ''}${t.isMain ? ' main' : ''}" data-tab="${t.id}" title="${esc(title)}" role="tab" aria-selected="${t.active}">
            <span class="tab-name">${esc(t.name)}</span>
            ${i < 9 ? `<span class="hint">${esc(KEYS.tab(i + 1))}</span>` : ''}
            ${t.isMain ? '' : `<button class="tab-close" aria-label="Close ${esc(t.name)} (${esc(KEYS.closeTab)})">${ICONS.close}<span class="dirty-dot"></span></button>`}
          </div>`;
        })
        .join('') +
      `<button class="tab-new" data-action="newBoard" aria-label="New board (${esc(KEYS.newBoard)})" data-tip="New board  ${esc(KEYS.newBoard)}">${ICONS.plus}</button>`;
  }

  toggleHints(): void {
    const off = document.body.classList.toggle('no-hints');
    try {
      localStorage.setItem(HINTS_KEY, off ? 'off' : 'on');
    } catch { /* ignore */ }
    if (this.state) this.update(this.state);
  }

  /** Hide chrome while a stroke is in progress; bring it back shortly after. */
  setDrawing(drawing: boolean): void {
    clearTimeout(this.drawingTimer);
    if (drawing) document.body.classList.add('is-drawing');
    else this.drawingTimer = window.setTimeout(() => document.body.classList.remove('is-drawing'), 350);
  }

  /** Briefly reveal the chrome, e.g. after a keyboard shortcut changed the tool. */
  flash(): void {
    clearTimeout(this.flashTimer);
    for (const el of this.chrome) el.classList.add('flash');
    this.flashTimer = window.setTimeout(() => this.chrome.forEach((el) => el.classList.remove('flash')), 1200);
  }

  private proximity(x: number, y: number): void {
    for (const el of this.chrome) {
      const r = el.getBoundingClientRect();
      const dx = Math.max(r.left - x, 0, x - r.right);
      const dy = Math.max(r.top - y, 0, y - r.bottom);
      el.classList.toggle('near', Math.hypot(dx, dy) < PROXIMITY);
    }
  }

  private toggleMenu(): void {
    this.menu.hidden = !this.menu.hidden;
    this.toolbar.classList.toggle('open', !this.menu.hidden);
    if (this.menu.hidden) return;
    const anchor = this.toolbar.querySelector('[data-action="menu"]')!.getBoundingClientRect();
    const bar = this.toolbar.getBoundingClientRect();
    const width = this.menu.offsetWidth;
    this.menu.style.left = `${Math.max(8, Math.min(anchor.right - width, window.innerWidth - width - 8))}px`;
    this.menu.style.bottom = `${window.innerHeight - bar.top + 8}px`;
  }

  closeMenus(): void {
    this.menu.hidden = true;
    this.toolbar.classList.remove('open');
  }

  toast(message: string, ms = 2200): void {
    clearTimeout(this.toastTimer);
    this.toastEl.textContent = message;
    this.toastEl.classList.add('show');
    this.toastTimer = window.setTimeout(() => this.toastEl.classList.remove('show'), ms);
  }

  private openModal(content: string, onKey: (e: KeyboardEvent) => void, onBackdrop: () => void): HTMLElement {
    this.closeModal();
    this.closeMenus();
    const backdrop = document.createElement('div');
    backdrop.className = 'modal-backdrop';
    backdrop.innerHTML = `<div class="modal" role="dialog" aria-modal="true">${content}</div>`;
    backdrop.addEventListener('pointerdown', (e) => {
      if (e.target === backdrop) onBackdrop();
    });
    document.body.appendChild(backdrop);
    this.modal = backdrop;
    this.modalKeyHandler = (e) => {
      e.stopPropagation();
      onKey(e);
    };
    window.addEventListener('keydown', this.modalKeyHandler, true);
    return backdrop;
  }

  private closeModal(): void {
    if (this.modalKeyHandler) window.removeEventListener('keydown', this.modalKeyHandler, true);
    this.modalKeyHandler = null;
    this.modal?.remove();
    this.modal = null;
  }

  confirm(opts: { title: string; message: string; confirm: string; alt?: string; cancel?: string }): Promise<ConfirmChoice> {
    return new Promise((resolve) => {
      const done = (choice: ConfirmChoice) => {
        this.closeModal();
        resolve(choice);
      };
      const el = this.openModal(
        `<h2>${esc(opts.title)}</h2>
         <p>${esc(opts.message)}</p>
         <div class="modal-actions">
           ${opts.alt ? `<button data-choice="alt" class="danger">${esc(opts.alt)}</button>` : ''}
           <span class="spacer"></span>
           <button data-choice="cancel">${esc(opts.cancel ?? 'Cancel')}</button>
           <button data-choice="confirm" class="primary">${esc(opts.confirm)}</button>
         </div>`,
        (e) => {
          if (e.key === 'Escape') done('cancel');
          else if (e.key === 'Enter') done('confirm');
        },
        () => done('cancel'),
      );
      el.querySelectorAll<HTMLButtonElement>('[data-choice]').forEach((b) =>
        b.addEventListener('click', () => done(b.dataset.choice as ConfirmChoice)),
      );
      el.querySelector<HTMLButtonElement>('.primary')?.focus();
    });
  }

  toggleHelp(): void {
    if (this.modal?.classList.contains('help')) return this.closeModal();
    const groups = SHORTCUT_GROUPS.map(
      (g) => `<section><h3>${esc(g.title)}</h3><dl>${g.items
        .map(([label, keys]) => `<dt>${esc(label)}</dt><dd><kbd>${esc(keys)}</kbd></dd>`)
        .join('')}</dl></section>`,
    ).join('');
    const el = this.openModal(
      `<h2>Shortcuts</h2><div class="help-grid">${groups}</div><p class="muted">Press <kbd>?</kbd> or <kbd>Esc</kbd> to close.</p>`,
      (e) => {
        if (e.key === 'Escape' || e.key === '?') {
          e.preventDefault();
          this.closeModal();
        }
      },
      () => this.closeModal(),
    );
    el.classList.add('help');
  }
}
