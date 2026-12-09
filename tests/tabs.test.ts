import { describe, expect, it, vi } from 'vitest';
import { Board } from '../src/board';
import { Tabs, type Tab } from '../src/tabs';
import type { Stroke } from '../src/types';

const makeTab = (id: string, name: string, isMain = false): Tab => ({
  id,
  name,
  board: new Board(),
  isMain,
});

const stroke = (id: string): Stroke => ({
  id,
  tool: 'pen',
  color: 0,
  size: 4,
  simulatePressure: true,
  points: [[0, 0, 0.5], [10, 10, 0.5]],
});

describe('Tabs', () => {
  it('starts with the main tab active and cannot remove it', () => {
    const main = makeTab('main', 'Scratchpad', true);
    const tabs = new Tabs(main);
    expect(tabs.active).toBe(main);
    expect(tabs.main).toBe(main);
    tabs.remove('main');
    expect(tabs.list).toHaveLength(1);
    expect(tabs.active).toBe(main);
  });

  it('adds, activates, cycles, and removes tabs while notifying onChange', () => {
    const tabs = new Tabs(makeTab('main', 'Scratchpad', true));
    const onChange = vi.fn();
    tabs.onChange = onChange;

    const t1 = makeTab(tabs.nextId(), tabs.untitledName());
    tabs.add(t1);
    const t2 = makeTab(tabs.nextId(), tabs.untitledName());
    tabs.add(t2);

    expect(t1.name).toBe('Untitled');
    expect(t2.name).toBe('Untitled 2');
    expect(tabs.active).toBe(t2);

    tabs.cycle(1);
    expect(tabs.active.id).toBe('main');
    tabs.cycle(-1);
    expect(tabs.active).toBe(t2);

    tabs.activateIndex(1);
    expect(tabs.active).toBe(t1);

    // Removing the active middle tab activates the next tab at that index.
    tabs.remove(t1.id);
    expect(tabs.list.map((t) => t.id)).toEqual(['main', t2.id]);
    expect(tabs.active).toBe(t2);

    // Removing the last tab falls back to the previous one.
    tabs.remove(t2.id);
    expect(tabs.active.id).toBe('main');
    expect(onChange).toHaveBeenCalled();
  });

  it('tracks hasUnsaved only for non-main tabs', () => {
    const main = makeTab('main', 'Scratchpad', true);
    const tabs = new Tabs(main);
    main.board.addStroke(stroke('m1'));
    expect(tabs.hasUnsaved).toBe(false);

    const extra = makeTab(tabs.nextId(), 'Notes');
    tabs.add(extra);
    expect(tabs.hasUnsaved).toBe(false);

    extra.board.addStroke(stroke('e1'));
    expect(tabs.hasUnsaved).toBe(true);

    extra.board.markSaved();
    expect(tabs.hasUnsaved).toBe(false);
  });
});
