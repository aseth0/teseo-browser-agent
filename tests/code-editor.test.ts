// @vitest-environment jsdom
// A code editor's text through its own instance: the page world's half (page/editor-main) installed in the
// same window, the page script's half (content/code-editor), and the outline's notes on fields.
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { RefStore, snapshot } from '../src/content/a11y';
import { EDITOR_EVENTS, EDITOR_ROOTS, readField, writeField } from '../src/content/code-editor';
import { installEditorBridge } from '../src/page/editor-main';
import { withFieldNotes } from '../src/page/field-notes';

const SOURCE = ['<page>', '  <param name="colour">Yellow</param>', '</page>'].join('\n');

// An editor the way CodeMirror 5 keeps it: the text in its instance on the wrapper, a hidden empty textarea.
function cm5(text: string) {
  const root = document.createElement('div');
  root.className = 'CodeMirror';
  root.innerHTML = '<div><textarea></textarea></div><pre class="CodeMirror-line" role="presentation">&lt;page&gt;</pre>';
  let value = text;
  const index = (n: number) => n;
  const cm = {
    getValue: () => value,
    setValue: vi.fn((v: string) => (value = v)),
    posFromIndex: index,
    replaceRange: vi.fn((t: string, from: number, to: number) => (value = value.slice(0, from) + t + value.slice(to))),
  };
  Object.assign(root, { CodeMirror: cm });
  document.body.append(root);
  return { root, cm, input: root.querySelector('textarea')! };
}

// CodeMirror 6: its view reached from its content element (cmTile in 6.4x).
function cm6(text: string) {
  const root = document.createElement('div');
  root.className = 'cm-editor';
  root.innerHTML = '<div class="cm-content" contenteditable="true" role="textbox"><div class="cm-line">&lt;page&gt;</div></div>';
  const view = {
    state: { doc: { toString: () => text } },
    dispatch: vi.fn(({ changes }: { changes: { from: number; to: number; insert: string } }) => {
      text = text.slice(0, changes.from) + changes.insert + text.slice(changes.to);
    }),
  };
  Object.assign(root.querySelector('.cm-content')!, { cmTile: { root: { view } } });
  document.body.append(root);
  return { root, view, input: root.querySelector('.cm-content')! };
}

beforeAll(() => installEditorBridge(EDITOR_EVENTS.request, EDITOR_EVENTS.answer, EDITOR_EVENTS.frames, EDITOR_ROOTS));
beforeEach(() => {
  document.body.innerHTML = '';
});

describe('reading and writing a field', () => {
  it('reads a code editor whole from its instance, not its empty input', () => {
    const { input } = cm5(SOURCE);
    expect(input.value).toBe('');
    expect(readField(input)).toEqual({ kind: 'CodeMirror 5', text: SOURCE });
  });

  it('changes only the part that differs, through the editor', async () => {
    const { input, cm } = cm5(SOURCE);
    await writeField(input, SOURCE.replace('Yellow', 'Green'));
    expect(cm.replaceRange).toHaveBeenCalledTimes(1);
    expect(cm.replaceRange.mock.calls[0]![0]).toBe('Green');
    expect(cm.setValue).not.toHaveBeenCalled();
    expect(cm.getValue()).toBe(SOURCE.replace('Yellow', 'Green'));
  });

  it('reaches CodeMirror 6 by its view', async () => {
    const { input, view } = cm6(SOURCE);
    expect(readField(input)).toEqual({ kind: 'CodeMirror 6', text: SOURCE });
    await writeField(input, SOURCE.replace('Yellow', 'Green'));
    expect(view.dispatch).toHaveBeenCalledWith({ changes: { from: SOURCE.indexOf('Yellow'), to: SOURCE.indexOf('Yellow') + 6, insert: 'Green' } });
  });

  it('says an editor it cannot reach is so, rather than reading its input', () => {
    const root = document.createElement('div');
    root.className = 'monaco-editor';
    root.innerHTML = '<textarea class="inputarea">&lt;page&gt;</textarea>';
    document.body.append(root);
    expect(readField(root.querySelector('textarea')!)).toEqual({ problem: 'unreachable' });
  });

  it('reads a textarea whole, never a secret field, and nothing from an element without text', () => {
    document.body.innerHTML = '<textarea id="t"></textarea><input id="p" type="password" value="hunter2"><button id="b">OK</button>';
    (document.getElementById('t') as HTMLTextAreaElement).value = SOURCE;
    expect(readField(document.getElementById('t')!)).toEqual({ kind: 'text field', text: SOURCE });
    expect(readField(document.getElementById('p')!)).toEqual({ problem: 'secret' });
    expect(readField(document.getElementById('b')!)).toEqual({ problem: 'not-text' });
  });
});

describe('the outline', () => {
  it('names a code editor with its library and size instead of its empty value, in the model\'s words', () => {
    cm5(SOURCE);
    const { text } = snapshot(document, new RefStore());
    expect(text).not.toContain('value=""');
    expect(withFieldNotes(text)).toMatch(/textbox \[ref_\w+\] code editor \(CodeMirror 5\), 3 lines, not all on screen: read it whole with browser__read_page on its ref/);
  });

  it('says how long a textarea is when its value is cut', () => {
    document.body.innerHTML = '<textarea aria-label="Source"></textarea>';
    document.querySelector('textarea')!.value = SOURCE;
    const text = withFieldNotes(snapshot(document, new RefStore()).text);
    expect(text).toMatch(/textbox "Source" \[ref_\w+\] value=".*" \(3 lines, \d+ characters: read it whole with browser__read_page on its ref\)/);
  });

  it('drops note characters a page wrote itself', () => {
    expect(withFieldNotes('a\uE018b\uE019c')).toBe('abc');
  });
});

describe('a code editor in a same-origin frame', () => {
  it('is reached through the frame, its elements being the frame\'s own', async () => {
    const frame = document.createElement('iframe');
    document.body.append(frame);
    const inner = frame.contentDocument!;
    const root = inner.createElement('div');
    root.className = 'CodeMirror';
    root.innerHTML = '<textarea></textarea>';
    let value = SOURCE;
    Object.assign(root, { CodeMirror: { getValue: () => value, setValue: (v: string) => (value = v) } });
    inner.body.append(root);
    expect(readField(frame)).toEqual({ kind: 'CodeMirror 5', text: SOURCE });
    await writeField(root.querySelector('textarea')!, 'changed');
    expect(value).toBe('changed');
  });
});
