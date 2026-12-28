// @vitest-environment jsdom
import { act, createElement as h, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { CustomTool } from '../src/tools/custom/types';
import { groupBoxes, GroupBoxes, nextOpen, openGroup } from '../src/ui/custom-tools/GroupBoxes';
import { groupsOf } from '../src/ui/custom-tools/Labels';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let host: HTMLDivElement;
const show = async (node: ReactNode) => {
  host = document.createElement('div');
  document.body.append(host);
  await act(async () => createRoot(host).render(node));
};
afterEach(() => host?.remove());

const tool = (id: string, base: string, group?: string, enabled = true): CustomTool => ({ id, name: `t.${id}`, description: '', base, params: {}, enabled, group });
const customs = [
  tool('1', 'web.search'),
  tool('2', 'http', 'Team API'),
  tool('3', 'script', 'Team API', false),
  tool('4', 'web.search', ' Notes '),
];
const groups = groupsOf(customs);

describe('groupBoxes', () => {
  it('counts each group, those on, its kinds, those shown, to check and ticked', () => {
    const boxes = groupBoxes(groups, customs, { shown: [customs[2]!], needsLook: (c) => c.id === '3', ticked: new Set(['2', '3']) });
    expect(boxes).toEqual([
      { group: '', total: 1, on: 1, kinds: ['derived'], matching: 0, needLook: 0, ticked: 0 },
      { group: 'Notes', total: 1, on: 1, kinds: ['derived'], matching: 0, needLook: 0, ticked: 0 },
      { group: 'Team API', total: 2, on: 1, kinds: ['script', 'http'], matching: 1, needLook: 1, ticked: 2 },
    ]);
  });

  it('keeps the group picked open while it has tools shown, else the first that has', () => {
    const boxes = groupBoxes(groups, customs, { shown: customs.slice(1), needsLook: () => false, ticked: new Set() });
    expect(openGroup(boxes, 'Team API')).toBe('Team API');
    expect(openGroup(boxes, undefined)).toBe('Notes'); // no group: none shown
    expect(openGroup(boxes, 'Gone')).toBe('Notes');
    expect(openGroup(groupBoxes(groups, customs, { shown: [], needsLook: () => false, ticked: new Set() }), 'Notes')).toBe('');
  });

  it('steps to the next box that can be opened, going round', () => {
    expect(nextOpen([true, false, true], 0, 1)).toBe(2);
    expect(nextOpen([true, false, true], 0, -1)).toBe(2);
    expect(nextOpen([true, true, false], 1, 1)).toBe(0);
    expect(nextOpen([true, false], 0, 1)).toBeUndefined();
  });
});

describe('GroupBoxes', () => {
  it('shows a tab per group, the open one selected, and opens another by click or arrow key', async () => {
    const onOpen = vi.fn();
    const boxes = groupBoxes(groups, customs, { shown: customs, needsLook: () => false, ticked: new Set(['2']) });
    await show(h(GroupBoxes, { boxes, open: 'Notes', onOpen, filtered: false, selecting: true, listId: 'list' }));
    const tabs = [...host.querySelectorAll<HTMLButtonElement>('[role=tab]')];
    expect(tabs.map((t) => t.querySelector('.group-box-name')!.textContent)).toEqual(['No group', 'Notes', 'Team API']);
    expect(tabs.map((t) => t.getAttribute('aria-selected'))).toEqual(['false', 'true', 'false']);
    expect(tabs[2]!.textContent).toContain('2 tools · 1 on');
    expect(tabs[2]!.textContent).toContain('1 ticked');
    expect([...tabs[2]!.querySelectorAll('.label')].map((l) => l.textContent)).toEqual(['script', 'request']);
    await act(async () => tabs[0]!.click());
    expect(onOpen).toHaveBeenLastCalledWith('');
    await act(async () => tabs[1]!.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true })));
    expect(onOpen).toHaveBeenLastCalledWith('Team API');
    await act(async () => tabs[1]!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Home', bubbles: true })));
    expect(onOpen).toHaveBeenLastCalledWith('');
  });

  it('while filtering, counts the tools shown and dims a group with none', async () => {
    const boxes = groupBoxes(groups, customs, { shown: [customs[1]!], needsLook: () => false, ticked: new Set() });
    await show(h(GroupBoxes, { boxes, open: 'Team API', onOpen: () => undefined, filtered: true, selecting: false, listId: 'list' }));
    const tabs = [...host.querySelectorAll<HTMLButtonElement>('[role=tab]')];
    expect(tabs.map((t) => t.disabled)).toEqual([true, true, false]);
    expect(tabs[2]!.textContent).toContain('1 of 2 tools · 1 on');
  });
});
