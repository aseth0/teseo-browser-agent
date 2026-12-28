// @vitest-environment jsdom
import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { describe, expect, it } from 'vitest';
import { JsonTree } from '../src/ui/JsonTree';

// The JSON tree: objects and arrays that fold, open to a depth, and long texts cut with a button for the rest.
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

async function tree(props: Parameters<typeof JsonTree>[0]) {
  const box = document.createElement('div');
  await act(async () => createRoot(box).render(createElement(JsonTree, props)));
  return box;
}

const value = [{ role: 'system', content: 'x'.repeat(50), parts: [{ n: 1, ok: true, none: null }] }];

describe('JsonTree', () => {
  it('opens the levels asked for and folds the rest, each closed one saying how many it holds', async () => {
    const box = await tree({ value, openDepth: 2 });
    const nodes = [...box.querySelectorAll('details')];
    expect(nodes.map((d) => d.open)).toEqual([true, true, false, false]);
    expect(nodes[2]!.querySelector('summary')!.textContent).toBe('"parts": [ 1 item ]');
    expect(box.querySelector('.hljs-number')!.textContent).toBe('1');
    expect([...box.querySelectorAll('.hljs-literal')].map((l) => l.textContent)).toEqual(['true', 'null']);
  });

  it('cuts a text longer than the clip, and shows it whole on a click', async () => {
    const box = await tree({ value, clip: 10 });
    const content = () => [...box.querySelectorAll('.hljs-string')].find((s) => s.textContent!.startsWith('"xx'))!.textContent;
    expect(content()).toBe(`"${'x'.repeat(10)}…`);
    const more = box.querySelector<HTMLButtonElement>('.json-more-button')!;
    expect(more.textContent).toBe('40 more characters');
    await act(async () => more.click());
    expect(content()).toBe(`"${'x'.repeat(50)}"`);
    expect(more.textContent).toBe('show less');
  });

  it('cuts nothing without a clip', async () => {
    const box = await tree({ value });
    expect(box.querySelector('.json-more-button')).toBeNull();
  });
});
