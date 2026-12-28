// browser.read_page on a field's ref and browser.type with edits or on a code editor (tools/browser/field-edit),
// the page faked: what the field holds, and what a set does to it.
import { beforeEach, describe, expect, it, vi } from 'vitest';

let held: { kind: string; text: string } | { problem: string };
let takes = true; // whether a set changes what the field holds
const actions: { kind: string; text?: string }[] = [];
vi.mock('../src/page/bridge', () => ({
  callPage: vi.fn(async (_tabId: number, req: { op: string }) => {
    if (req.op === 'field-read') return held;
    if (req.op === 'context') return { meta: { url: 'https://example.com/edit', title: 'Edit' }, snapshot: { text: 'textbox [ref_abc_1]', truncated: false } };
    return null;
  }),
  actOnPage: vi.fn(async (_tabId: number, action: { kind: string; text?: string }) => {
    actions.push(action);
    if (action.kind === 'set-field' && takes && 'text' in held) held = { ...held, text: action.text! };
    return 'typed';
  }),
  waitForLoad: vi.fn(async () => undefined),
}));

const { readTools } = await import('../src/tools/browser/read-tools');
const { writeTools } = await import('../src/tools/browser/write-tools');
const tool = (list: { name: string }[], name: string) => list.find((t) => t.name === name) as unknown as { run: (a: unknown, ctx: unknown) => Promise<{ text: string }> };
const ctx = { tabId: 3, settings: {} };
const SOURCE = '<page>\n  <param name="colour">Yellow</param>\n</page>';

beforeEach(() => {
  held = { kind: 'CodeMirror 5', text: SOURCE };
  takes = true;
  actions.length = 0;
});

describe('browser.read_page on a field', () => {
  it('gives its whole text, with what it is and its size', async () => {
    const res = await tool(readTools(), 'browser.read_page').run({ ref: 'ref_abc_1' }, ctx);
    expect(res.text).toContain('CodeMirror 5, 3 lines, 52 characters:\n<page>');
    expect(res.text).toContain('Yellow');
  });

  it('says why when a code editor is out of reach', async () => {
    held = { problem: 'unreachable' };
    await expect(tool(readTools(), 'browser.read_page').run({ ref: 'ref_abc_1' }, ctx)).rejects.toThrow(/cannot reach it.*tell the user/);
  });
});

describe('browser.type through the field', () => {
  it('applies edits to the whole text and shows the lines that changed', async () => {
    const res = await tool(writeTools(), 'browser.type').run({ ref: 'ref_abc_1', edits: [{ old: 'Yellow', new: 'Green' }] }, ctx);
    expect(actions).toEqual([{ kind: 'set-field', ref: 'ref_abc_1', text: SOURCE.replace('Yellow', 'Green') }]);
    expect(res.text).toMatch(/typed \(CodeMirror 5\); lines changed:\n[\s\S]*Yellow[\s\S]*Green/);
  });

  it('replaces a code editor\'s text through it rather than typing at its caret', async () => {
    await tool(writeTools(), 'browser.type').run({ ref: 'ref_abc_1', text: 'new' }, ctx);
    expect(actions).toEqual([{ kind: 'set-field', ref: 'ref_abc_1', text: 'new' }]);
  });

  it('types into a plain field as before', async () => {
    held = { kind: 'text field', text: 'old' };
    await tool(writeTools(), 'browser.type').run({ ref: 'ref_abc_1', text: 'new' }, ctx);
    expect(actions).toEqual([{ kind: 'type', ref: 'ref_abc_1', text: 'new', clear: undefined, submit: undefined }]);
  });

  it('refuses text and edits together, and an edit that is not in the text', async () => {
    await expect(tool(writeTools(), 'browser.type').run({ ref: 'ref_abc_1', text: 'x', edits: [] }, ctx)).rejects.toThrow('Give either "text" or "edits", not both.');
    await expect(tool(writeTools(), 'browser.type').run({ ref: 'ref_abc_1', edits: [{ old: 'Purple', new: 'Green' }] }, ctx)).rejects.toThrow(/^Not changed/);
    expect(actions).toEqual([]);
  });

  it('says so when the editor did not take the change', async () => {
    takes = false;
    await expect(tool(writeTools(), 'browser.type').run({ ref: 'ref_abc_1', edits: [{ old: 'Yellow', new: 'Green' }] }, ctx)).rejects.toThrow(/did not take the change/);
  });
});
