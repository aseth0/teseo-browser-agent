// Generic tools that act on the page through refs. Every one except scroll is a
// "write" tool, so it runs only after the site policy or the user allows it.
import { type Browser, browser } from 'wxt/browser';
import { limit } from '../../core/limits';
import type { ActionDetail, Tool, ToolContext, ToolResult } from '../../core/types';
import { sleep } from '../../core/util';
import { text, withMarker } from '../../core/model-texts';
import { actOnPage, callPage, waitForLoad } from '../../page/bridge';
import type { PageAction } from '../../page/protocol';
import { defineTool, fields, optBoolean, optNumber, optString } from '../define';
import { tabIdProp, tabOfArgs, targetTab } from './tab-target';
import { editsSchema } from '../text-edits';
import { editsDetails, typeThroughField, type TypeArgs } from './field-edit';

export const refProp = { ref: { type: 'string', description: 'Element reference from the page snapshot, e.g. "ref_k3x_12"' } };
// A call that left out its element's ref: where to get one.
export const refMissing = (required: string[]) =>
  required.includes('ref')
    ? { missingHints: { ref: 'the element\'s ref ("ref_k3x_12") comes from the page as it is now: read it (browser__read_page) or find the field (browser__find) first; after a navigation, the refs from before are gone.' } }
    : {};

export async function describeRef(args: { tabId?: number; ref: string }, ctx: ToolContext): Promise<string> {
  return callPage(targetTab(args, ctx), { op: 'describe', ref: args.ref });
}

// browser.click's watch on what the click changes: the page's (content/change, from right before the
// press) and a tab opened from it. end() in every case, the action failed too.
export interface ClickWatch {
  changed: () => Promise<boolean>;
  end: () => void;
}
export async function watchClick(tabId: number, ref: string): Promise<ClickWatch> {
  let opened = false;
  const onCreated = (tab: Browser.tabs.Tab) => {
    if (tab.openerTabId === tabId) opened = true;
  };
  browser.tabs.onCreated.addListener(onCreated);
  // null: a click the page does not show (a native picker, a download), or the watch could not start.
  const token = await callPage(tabId, { op: 'change-start', ref }).catch(() => null);
  return {
    // A page that went away (it navigated) changed.
    changed: async () => opened || token === null || (await callPage(tabId, { op: 'change-end', token }).catch(() => true)),
    end: () => browser.tabs.onCreated.removeListener(onCreated),
  };
}

// After acting: let the page react (navigation, re-render), then show the model the result. With a
// click's watch, a click that changed nothing says so.
export async function afterAction(tabId: number, note: string, watch?: ClickWatch): Promise<ToolResult> {
  await sleep(300);
  await waitForLoad(tabId);
  await callPage(tabId, { op: 'settle' }).catch(() => undefined);
  // A covered click's note already says it may not have been taken.
  const done = watch && note === text('action.click') && !(await watch.changed()) ? text('action.click_no_change') : note;
  // Text too (filter 'all'): confirmations, errors and toasts are usually plain text.
  const ctx = await callPage(tabId, { op: 'context', maxNodes: limit('pageElements'), filter: 'all' }, 'tool');
  const visible = withMarker(ctx.snapshot, 'pageElements', 'result.snapshot_truncated');
  // The elements named too: later requests of the turn may send only the latest (context/in-run).
  return { type: 'text', text: text('result.after_action', { action_note: done, url: ctx.meta.url, tab_id: String(tabId), title: ctx.meta.title, visible_elements: visible }), elements: visible };
}

// The arguments every action takes: the tab (none: the panel's) and the element.
type Target = { tabId?: number; ref?: string };

function actionTool<A extends Target>(spec: {
  name: string;
  description: string;
  properties: Record<string, unknown>;
  required: string[];
  effect?: Tool['effect'];
  args: (a: Record<string, unknown>) => A;
  toAction: (a: A) => PageAction;
  summary?: (a: A, target: string) => string;
  details?: (a: A) => ActionDetail[]; // what the summary leaves out, such as a long text
  watch?: boolean; // a click: the reply says when it changed nothing
  // Done instead of the page action when it gives a note (browser.type through a code editor).
  instead?: (a: A, tabId: number, ctx: ToolContext) => Promise<string | undefined>;
}): Tool {
  return defineTool({
    name: spec.name,
    description: spec.description,
    inputSchema: { type: 'object', properties: { ...tabIdProp, ...spec.properties }, required: spec.required },
    ...refMissing(spec.required),
    source: 'browser',
    effect: spec.effect ?? 'write',
    args: (raw) => ({ ...spec.args(fields(raw)), tabId: optNumber(fields(raw).tabId) }),
    tabOf: (a) => tabOfArgs(a), // the policy judges the call by that tab's site
    describe: async (a, ctx) => {
      const target = a.ref ? await describeRef({ tabId: a.tabId, ref: a.ref }, ctx) : 'the page';
      return { summary: spec.summary?.(a, target) ?? `${spec.name} on ${target}`, details: spec.details?.(a) };
    },
    run: async (a, ctx) => {
      const tabId = targetTab(a, ctx);
      const done = await spec.instead?.(a, tabId, ctx);
      if (done !== undefined) return afterAction(tabId, done);
      const watch = spec.watch && a.ref ? await watchClick(tabId, a.ref) : undefined;
      try {
        return await afterAction(tabId, await actOnPage(tabId, spec.toAction(a), ctx.approvedHost), watch);
      } finally {
        watch?.end();
      }
    },
  });
}

export const DIRECTIONS = ['up', 'down', 'left', 'right'] as const;
export const direction = (v: unknown): (typeof DIRECTIONS)[number] => {
  const d = DIRECTIONS.find((x) => x === v);
  if (!d) throw new Error(`direction must be one of ${DIRECTIONS.join(', ')}`);
  return d;
};

// browser.type's card, here and on the engine: the text in a block of its own (a long one buried in
// the summary was hard to review).
export const typeSummary = (a: { clear?: boolean; submit?: boolean; edits?: unknown }, target: string) =>
  a.edits !== undefined
    ? `Change the text of ${target}${a.submit ? ', then press Enter' : ''}`
    : `Type into ${target}${a.clear === false ? ', after its current text' : ''}${a.submit ? ', then press Enter' : ''}`;
export const typeDetails = (a: { text?: string; edits?: unknown }): ActionDetail[] =>
  a.edits !== undefined ? editsDetails(a.edits) : [{ label: `Text · ${[...(a.text ?? '')].length} chars`, value: a.text ?? '', code: true }];

// browser.type's and devtools.type's arguments: text or edits.
export const typeArgs = (a: Record<string, unknown>): TypeArgs => ({
  ref: String(a.ref),
  text: a.text === undefined || a.text === null ? undefined : String(a.text),
  edits: a.edits === null ? undefined : a.edits,
  clear: optBoolean(a.clear),
  submit: optBoolean(a.submit),
});
export const typeProps = { ...refProp, text: { type: 'string' }, edits: editsSchema("the field's text"), clear: { type: 'boolean' }, submit: { type: 'boolean' } };
// How browser.type and devtools.type take edits, the same in both descriptions.
export const TYPE_EDITS_HOW = "To change only parts of a long text (a page's source, code), give edits instead of text: read it first with browser__read_page on its ref.";

// browser.navigate. The chat's agent (ToolContext.agentTab) opens the page in a new tab in the background, or
// in one it opened before, and stays on its tab: only browser.switch_to_tab moves it. An agent with a tab of its
// own (background/sub-agent; `ownTab`) loads it there: its tab is closed when it ends, and it may ask for it to
// stay; the chat's agent leaves the tabs it opens open, and is not offered that.
export function navigateTool(ownTab = false): Tool {
  const keepProp = {
    keep_tab: {
      type: 'boolean',
      description: 'Optional. true: your tab stays open when you end, for the user to see or go on with what you leave there (a form filled in, a page you found). Leave it out when only your answer matters.',
    },
  };
  const intoProp = { tabId: { type: 'number', description: 'Optional: a tab you opened with browser__navigate, to load the URL there.' } };
  return defineTool({
    name: 'browser.navigate',
    description: ownTab
      ? 'What: Takes the tab you work on to a URL (http/https), replacing the page that was there. In the user\'s chat that tab is the page they ' +
        'are looking at: they lose what they had on it (a form half filled in, their place on the page).\n' +
        'When: The task is to go to that page and act on it, or the user asked to open it there. To only look something up on another page, use ' +
        'web__read, which leaves the user\'s tabs alone; to show them a page without losing this one, web__show_user.\n' +
        'How: Returns the new page as it looks.'
      : 'What: Opens a URL (http/https) in a new tab, in the background. The tab the user is looking at, and the one you work on, stay as they are.\n' +
        'When: The task is to go to that page and act on it. To only look something up, use web__read; to only show the user a page, web__show_user.\n' +
        'How: Returns the new page and its tabId. You still work on your tab (workingOn): to work on the new one, pass its tabId to your tools, ' +
        'or move to it with browser__switch_to_tab. Given the tabId of a tab you opened, it loads the URL there instead of opening another.',
    inputSchema: { type: 'object', properties: { url: { type: 'string' }, ...(ownTab ? keepProp : intoProp) }, required: ['url'] },
    source: 'browser',
    effect: 'write',
    args: (raw) => ({ url: String(fields(raw).url), into: ownTab ? undefined : optNumber(fields(raw).tabId), keep: ownTab ? optBoolean(fields(raw).keep_tab) : undefined }),
    describe: async (a) => ({ summary: `Open ${a.url}`, url: a.url, ...(a.keep && { details: [{ label: 'When it ends', value: 'Keeps its tab open' }] }) }),
    tabOnceAllowed: true,
    run: async (a, ctx) => {
      if (!/^https?:\/\//i.test(a.url)) throw new Error(text('error.navigate_not_web'));
      // A run on a tab of its own: in that tab.
      if (!ctx.agentTab) {
        const tabId = targetTab({}, ctx);
        await browser.tabs.update(tabId, { url: a.url });
        if (a.keep !== undefined) ctx.keepTab?.(a.keep); // left out: as it was
        return afterAction(tabId, text('action.navigate_own', { url: a.url }));
      }
      const into = await ctx.agentTab(a.url, a.into);
      if (!into.opened) await browser.tabs.update(into.tabId, { url: a.url });
      return afterAction(into.tabId, text('action.navigate', { url: a.url, tab_id: String(into.tabId) }));
    },
  });
}

export function writeTools(): Tool[] {
  return [
    actionTool({
      name: 'browser.click',
      description:
        'What: Clicks an element by ref (buttons, links, checkboxes, menu items...) with the page\'s own events.\n' +
        'When: First, for any click; it also reaches inside frames and tabs behind.\n' +
        'How: Returns the page afterwards, or says the click changed nothing.',
      properties: refProp,
      required: ['ref'],
      args: (a) => ({ ref: String(a.ref) }),
      toAction: (a) => ({ kind: 'click', ref: a.ref }),
      summary: (_a, target) => `Click ${target}`,
      watch: true,
    }),
    actionTool({
      name: 'browser.type',
      description:
        "What: Types text into a text field by ref, replacing its value; a code editor's text is replaced through the editor itself.\n" +
        'When: First, for any field.\n' +
        `How: clear=false adds to the value; submit=true presses Enter after. ${TYPE_EDITS_HOW}`,
      properties: typeProps,
      required: ['ref'],
      args: (a) => typeArgs(a),
      instead: (a, tabId, ctx) => typeThroughField(tabId, a, ctx.approvedHost),
      toAction: (a) => ({ kind: 'type', ref: a.ref, text: a.text ?? '', clear: a.clear, submit: a.submit }),
      summary: (a, target) => typeSummary(a, target),
      details: (a) => typeDetails(a),
    }),
    actionTool({
      name: 'browser.select',
      description: 'Chooses an option of a <select> (combobox) by its visible text or value.',
      properties: { ...refProp, value: { type: 'string' } },
      required: ['ref', 'value'],
      args: (a) => ({ ref: String(a.ref), value: String(a.value) }),
      toAction: (a) => ({ kind: 'select', ref: a.ref, value: a.value }),
      summary: (a, target) => `Select "${a.value}" in ${target}`,
    }),
    actionTool({
      name: 'browser.press_key',
      description:
        'What: Presses a key (Enter, Escape, Tab, ArrowDown...) on an element by ref, or on the focused one.\n' +
        'When: Keys without modifiers.\n' +
        'How: The page gets the key\'s events; the browser\'s own action for it may not happen.',
      properties: { ...refProp, key: { type: 'string' } },
      required: ['key'],
      args: (a) => ({ key: String(a.key), ref: optString(a.ref) }),
      toAction: (a) => ({ kind: 'key', key: a.key, ref: a.ref }),
      summary: (a, target) => `Press ${a.key} on ${target}`,
    }),
    actionTool({
      name: 'browser.scroll',
      description:
        'What: Scrolls the page, or a scrollable element by ref.\n' +
        'When: To reveal more content.\n' +
        'How: direction: up, down, left or right.',
      properties: { ...refProp, direction: { type: 'string', enum: [...DIRECTIONS] } },
      required: ['direction'],
      effect: 'read',
      args: (a) => ({ direction: a.direction, ref: optString(a.ref) }),
      toAction: (a) => ({ kind: 'scroll', direction: direction(a.direction), ref: a.ref }), // checked when it runs only
    }),
    navigateTool(),
    defineTool({
      name: 'browser.switch_to_tab',
      description:
        'What: Moves you to a tab (tabId, from browser__navigate or browser__list_tabs) and shows it to the user: from then on your tools act on ' +
        'it (workingOn), and it comes to the front of its window. The window itself is not focused: a tab in another window stays behind the one ' +
        'the user is in.\n' +
        'When: You go on working on that page, or the user asked to see it, or the result is a page for them to look at or act on themselves (a ' +
        'form filled in for them to send).\n' +
        'How: Returns that page as it looks.',
      inputSchema: { type: 'object', properties: { tabId: { type: 'number' } }, required: ['tabId'] },
      source: 'browser',
      effect: 'write',
      args: (raw) => ({ tabId: optNumber(fields(raw).tabId) }),
      tabOf: (a) => tabOfArgs(a),
      describe: async (a, ctx) => {
        const tab = await browser.tabs.get(targetTab(a, ctx)).catch(() => undefined);
        return { summary: `Switch to ${tab?.title || tab?.url || `tab ${a.tabId}`}` };
      },
      run: async (a, ctx) => {
        const tabId = targetTab(a, ctx);
        // The tab only, in its window: the window itself is not focused.
        await browser.tabs.update(tabId, { active: true });
        ctx.workOn?.(tabId);
        const note = text('action.switch_to_tab');
        // A page the extension cannot read (the browser's own) is still in front.
        return afterAction(tabId, note).catch(() => ({ type: 'text' as const, text: `${note}.` }));
      },
    }),
  ];
}
