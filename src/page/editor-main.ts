// The page world's half of content/code-editor: injected beside page-agent (scripting.executeScript, world
// MAIN), it finds a code editor's own instance from its element and reads or changes its text. A change
// replaces only the part that differs, through the editor's API, so the editor keeps its undo and tells the
// page as it does for typing. It only answers requests about editors: what the page could already do itself.
import { browser } from 'wxt/browser';
import { bestEffort } from '../core/errors';
import { EDITOR_EVENTS, EDITOR_ROOTS } from '../content/code-editor';

// Runs in the page: self-contained (serialized by executeScript), its names given as arguments.
export function installEditorBridge(request: string, answerName: string, frames: string, roots: string): void {
  const KEY = '__browserAgentEditors';
  const w = window as unknown as Record<string, unknown>;
  if (typeof w[KEY] === 'function') return; // already here (a second injection)

  type Any = any;
  type Instance = { lib: string; get: () => string; replace: (from: number, to: number, text: string) => void };

  const instanceOf = (root: Any): Instance | undefined => {
    if (root.matches('.CodeMirror') && typeof root.CodeMirror?.getValue === 'function') {
      const cm = root.CodeMirror;
      return {
        lib: 'CodeMirror 5',
        get: () => cm.getValue(),
        replace: (from, to, text) => {
          if (typeof cm.replaceRange === 'function' && typeof cm.posFromIndex === 'function') cm.replaceRange(text, cm.posFromIndex(from), cm.posFromIndex(to));
          else { const v: string = cm.getValue(); cm.setValue(v.slice(0, from) + text + v.slice(to)); }
        },
      };
    }
    if (root.matches('.cm-editor')) {
      const content = root.querySelector('.cm-content');
      const view = content?.cmTile?.root?.view ?? content?.cmView?.rootView?.view ?? content?.cmView?.view;
      if (view?.state?.doc && typeof view.dispatch === 'function')
        return { lib: 'CodeMirror 6', get: () => view.state.doc.toString(), replace: (from, to, text) => view.dispatch({ changes: { from, to, insert: text } }) };
    }
    if (root.matches('.monaco-editor')) {
      const editors: Any[] = root.ownerDocument.defaultView?.monaco?.editor?.getEditors?.() ?? [];
      const editor = editors.find((e) => { const dom = e.getDomNode?.(); return dom && (dom === root || root.contains(dom)); });
      const model = editor?.getModel?.();
      if (model && typeof model.getValue === 'function')
        return {
          lib: 'Monaco',
          get: () => model.getValue(),
          replace: (from, to, text) => {
            if (typeof model.getPositionAt === 'function' && typeof editor.executeEdits === 'function') {
              const a = model.getPositionAt(from);
              const b = model.getPositionAt(to);
              editor.executeEdits('browser-agent', [{ range: { startLineNumber: a.lineNumber, startColumn: a.column, endLineNumber: b.lineNumber, endColumn: b.column }, text }]);
            } else { const v: string = model.getValue(); model.setValue(v.slice(0, from) + text + v.slice(to)); }
          },
        };
    }
    if (root.matches('.ace_editor') && typeof root.env?.editor?.getValue === 'function') {
      const ed = root.env.editor;
      return {
        lib: 'Ace',
        get: () => ed.getValue(),
        replace: (from, to, text) => {
          const doc = ed.session?.doc;
          if (doc && typeof doc.indexToPosition === 'function') ed.session.replace({ start: doc.indexToPosition(from), end: doc.indexToPosition(to) }, text);
          else { const v: string = ed.getValue(); ed.setValue(v.slice(0, from) + text + v.slice(to), 1); }
        },
      };
    }
    return undefined;
  };

  // Only the part that differs: the longest common start and end left as they are.
  const set = (inst: Instance, next: string) => {
    const now = inst.get();
    if (now === next) return;
    let start = 0;
    while (start < now.length && start < next.length && now[start] === next[start]) start++;
    let end = 0;
    while (end < now.length - start && end < next.length - start && now[now.length - 1 - end] === next[next.length - 1 - end]) end++;
    inst.replace(start, now.length - end, next.slice(start, next.length - end));
  };

  const onRequest = (e: Event) => {
    // Not by instanceof: an element of a frame is of that frame's Element, and the event may be another world's.
    const target = e.composedPath()[0] as Element | undefined;
    const detail = (e as CustomEvent).detail as unknown;
    if (typeof target?.closest !== 'function' || typeof detail !== 'string') return;
    const answer = (value: unknown) => target.dispatchEvent(new CustomEvent(answerName, { detail: JSON.stringify(value) }));
    let req: { op?: string; text?: unknown };
    try {
      req = JSON.parse(detail);
    } catch {
      return;
    }
    const root = target.closest(roots);
    const inst = root ? instanceOf(root) : undefined;
    if (!inst) return void answer({});
    try {
      if (req.op === 'set') set(inst, String(req.text ?? ''));
      const text = inst.get();
      answer(req.op === 'info' ? { lib: inst.lib, lines: text.split('\n').length } : { lib: inst.lib, text });
    } catch (err) {
      answer({ error: String((err as Error)?.message ?? err) });
    }
  };

  // This window and its same-origin frames', as far down as they go (an editor's events stay in its document).
  const watched = new WeakSet<Window>();
  const watch = (win: Window) => {
    try {
      if (!watched.has(win)) {
        watched.add(win);
        win.addEventListener(request, onRequest, true);
      }
      for (const f of win.document.querySelectorAll('iframe, frame')) {
        const inner = (f as HTMLIFrameElement).contentWindow;
        try {
          if (inner?.document) watch(inner);
        } catch {
          // another site's frame
        }
      }
    } catch {
      // a frame gone meanwhile
    }
  };
  watch(window);
  window.addEventListener(frames, () => watch(window), true);
  w[KEY] = () => watch(window);
}

// Into the tab's top frame, beside page-agent; best effort: without it a code editor says it cannot be reached.
export const injectEditorBridge = (tabId: number) =>
  bestEffort(
    browser.scripting.executeScript({ target: { tabId }, world: 'MAIN', func: installEditorBridge, args: [EDITOR_EVENTS.request, EDITOR_EVENTS.answer, EDITOR_EVENTS.frames, EDITOR_ROOTS] }),
    'editor-bridge',
  );
