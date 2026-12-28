import { describe, expect, it, vi } from 'vitest';
import { CODE_COLORS_KEPT, lowlight, markdownTree, type HastNode } from '../src/markdown/tree';

const tags = (n: HastNode): string[] => [...(n.tagName ? [n.tagName] : []), ...(n.children ?? []).flatMap(tags)];
const text = (n: HastNode): string => n.value ?? (n.children ?? []).map(text).join('');

describe('markdownTree', () => {
  it('parses GFM, colors code, and never keeps raw HTML', () => {
    const tree = markdownTree('**Bold** and ~~gone~~\n\n| a |\n|---|\n| 1 |\n\n```js\nconst x = 1;\n```\n\n<b onclick="x()">raw</b>');
    expect(tags(tree)).toEqual(expect.arrayContaining(['strong', 'del', 'table', 'pre', 'code', 'span']));
    expect(tags(tree)).not.toContain('b');
    expect(JSON.stringify(tree)).not.toContain('position');
    expect(text(tree)).toContain('raw');
  });

  it('colors a code block once while it stays the same, as an answer streams in', () => {
    const auto = vi.spyOn(lowlight, 'highlightAuto');
    const block = '```\nfunction colorOnce(a) {\n  return a + 1;\n}\n```';
    const first = markdownTree(`${block}\n\nMore`);
    const second = markdownTree(`${block}\n\nMore text, then`);
    expect(auto).toHaveBeenCalledTimes(1);
    const code = (t: HastNode) => t.children!.find((c) => c.tagName === 'pre')!.children![0]!;
    expect(code(second)).toEqual(code(first));
    expect(tags(code(first))).toContain('span');
    // Each tree its own copy: changing one changes no other.
    code(first).children!.length = 0;
    expect(text(code(markdownTree(block)))).toContain('colorOnce');
    auto.mockRestore();
  });

  it('keeps the colors of a few hundred blocks, the oldest going first', () => {
    const highlight = vi.spyOn(lowlight, 'highlight');
    const block = (i: number) => `\`\`\`js\nconst kept${i} = ${i};\n\`\`\``;
    for (let i = 0; i <= CODE_COLORS_KEPT; i++) markdownTree(block(i));
    highlight.mockClear();
    markdownTree(block(CODE_COLORS_KEPT));
    expect(highlight).not.toHaveBeenCalled();
    markdownTree(block(0));
    expect(highlight).toHaveBeenCalledTimes(1);
    highlight.mockRestore();
  });
});
