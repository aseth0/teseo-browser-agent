// Tab watches the agent sets (browser.watch) and cancels: each is confirmed by the user every time,
// runs without keeping the turn waiting, and ends as watches/run says; and the log it keeps, read.
import { browser } from 'wxt/browser';
import { addWatch, endWatch } from '../../watches/run';
import { text } from '../../core/model-texts';
import { LIMIT_FILLS } from '../../core/tool-registry';
import type { Tool } from '../../core/types';
import type { WatchSpec } from '../../content/watch';
import { loadEndedWatches, loadWatches, takeNews, unreadOf, WAKES, watchCondition, type Wake } from '../../watches/store';
import { logForModel } from '../../watches/log-text';
import { argsWithEdits, argumentDetails } from '../../core/argument-details';
import { cutAndKeep } from '../../core/kept-results';
import { wrappedResultMax } from '../../core/limits';
import { fields, optBoolean, optFinite, optString } from '../define';
import { tabIdProp, tabOfArgs, targetTab } from './tab-target';

interface WatchArgs extends WatchSpec {
  tabId: unknown; // as given: targetTab reads it
  minutes?: number;
  notify?: boolean;
  wake: Wake;
  wakeMinutes: number;
}

const WAKE_MINUTES = 10;
const isWake = (v: unknown): v is Wake => WAKES.some((w) => w === v);

const watchArgs = (raw: unknown): WatchArgs => {
  const a = fields(raw);
  return {
    tabId: a.tabId,
    gone: optString(a.gone),
    appears: optString(a.appears),
    changes: optString(a.changes),
    css: optBoolean(a.css),
    stableMs: optFinite(a.stableMs),
    minutes: optFinite(a.minutes),
    notify: optBoolean(a.notify),
    wake: isWake(a.wake) ? a.wake : 'end',
    wakeMinutes: Math.max(1, optFinite(a.wakeMinutes) ?? WAKE_MINUTES),
  };
};

const specOf = ({ gone, appears, changes, css, stableMs }: WatchArgs): WatchSpec => ({
  ...(gone && { gone }),
  ...(appears && { appears }),
  ...(changes && { changes }),
  ...(css && { css }),
  ...(stableMs !== undefined && { stableMs }),
});

const WATCH_SCHEMA = {
  type: 'object',
  properties: {
    ...tabIdProp,
    gone: { type: 'string', description: 'The element that must be gone, e.g. "button Stop generating"' },
    appears: { type: 'string', description: 'The element that must appear' },
    changes: { type: 'string', description: 'The element whose text is logged each time it changes. Without another condition, the watch runs until its time is up.' },
    css: { type: 'boolean', description: 'gone, appears and changes are CSS selectors' },
    stableMs: { type: 'number', description: 'And the page has not changed for this long' },
    minutes: { type: 'number', description: 'How long it runs' },
    notify: { type: 'boolean', description: 'The user gets a system notification once it ends. Defaults to true' },
    wake: {
      type: 'string',
      enum: [...WAKES],
      description: 'When this conversation goes on by itself: "end" (default), "change", "interval" (every wakeMinutes, if there is news) or "never". Each one is a turn: use "change" only when each change matters.',
    },
    wakeMinutes: { type: 'number', description: `Minutes between wakes, with wake "interval". Defaults to ${WAKE_MINUTES}` },
  },
};

const AFTER: Record<Wake, (minutes: number) => string> = {
  end: () => text('watch.after_continue'),
  change: () => text('watch.after_change'),
  interval: (minutes) => text('watch.after_interval', { minutes: String(minutes) }),
  never: () => text('watch.after_notify'),
};

// The arguments with when it wakes the chat, said or not: the card shows it, to change it before allowing.
const withWake = (args: unknown): Record<string, unknown> => {
  const { wake, wakeMinutes } = watchArgs(args);
  return { ...fields(args), wake, ...(wake === 'interval' && { wakeMinutes }) };
};

export function watchTools(): Tool[] {
  return [
    {
      name: 'browser.watch',
      description:
        'Watches a tab in the background and returns at once, so this turn can end. It ends once an element is gone or appears (matched like browser__find, or CSS selectors with css=true) and/or the page has not changed for stableMs. With changes, it also logs the text of that element each time it changes; read the log with browser__watch_log. The user can see and cancel it. At most {watches} watches at once, up to {minutes} minutes each.',
      fillDescription: LIMIT_FILLS['browser.watch'],
      inputSchema: WATCH_SCHEMA,
      source: 'browser',
      effect: 'read',
      alwaysAsk: true,
      tabOf: tabOfArgs,
      describe: async (args, ctx) => {
        const a = watchArgs(args);
        const tab = await browser.tabs.get(targetTab(a, ctx)).catch(() => undefined);
        return { summary: `Watch the tab "${tab?.title || tab?.url || 'this tab'}" until ${watchCondition(specOf(a))}`, details: [
          ...argumentDetails(withWake(args), WATCH_SCHEMA),
          ...(a.changes || a.wake === 'change' || a.wake === 'interval' ? [{ label: 'cost', value: 'Each time it wakes the chat is a turn of the model' }] : []),
        ] };
      },
      editsArguments: true,
      withEdits: async (args, edits) => argsWithEdits(WATCH_SCHEMA, withWake(args), edits),
      run: async (args, ctx) => {
        const a = watchArgs(args);
        const wake = ctx.conversationId === undefined ? 'never' : a.wake;
        const w = await addWatch({
          tabId: targetTab(a, ctx),
          spec: specOf(a),
          ...(a.minutes !== undefined && { minutes: a.minutes }),
          notify: a.notify ?? true,
          wake,
          ...(wake === 'interval' && { wakeMinutes: a.wakeMinutes }),
          ...(ctx.conversationId && { conversationId: ctx.conversationId }),
          setBy: 'agent',
        });
        const tab = await browser.tabs.get(w.tabId).catch(() => undefined);
        return {
          type: 'text',
          text: text('result.watch_started', {
            id: w.id,
            tab_id: String(w.tabId),
            url: tab?.url ?? w.origin,
            condition: watchCondition(w.spec),
            minutes: String(Math.round((w.expiresAt - w.createdAt) / 60_000)),
            after: AFTER[wake](a.wakeMinutes),
          }) + (w.log?.length ? text('watch.starts_as', { lines: logForModel(w.log) }) : ''),
        };
      },
    },
    {
      name: 'browser.watch_log',
      description: 'Reads the log of a tab watch set in this conversation: what is new since you last got it, or all of it with all=true.',
      inputSchema: { type: 'object', properties: { id: { type: 'string' }, all: { type: 'boolean' } }, required: ['id'] },
      source: 'browser',
      effect: 'read',
      siteless: true, // it reads what this conversation's watch kept, on no page
      run: async (args, ctx) => {
        const id = String(fields(args).id);
        const running = (await loadWatches()).find((x) => x.id === id);
        const w = running ?? (await loadEndedWatches()).find((x) => x.watch.id === id)?.watch;
        if (!w || w.setBy !== 'agent' || w.conversationId !== ctx.conversationId) throw new Error(`This conversation has no tab watch ${id} with a log.`);
        const was = await takeNews(id);
        const news = was && unreadOf(was);
        const { lines, dropped } = optBoolean(fields(args).all) ? { lines: was?.log ?? [], dropped: (was?.lines ?? 0) - (was?.log?.length ?? 0) } : news ?? { lines: [], dropped: 0 };
        if (!lines.length) return { type: 'text', text: text('result.watch_log_empty', { id }) };
        const kept = cutAndKeep(logForModel(lines, dropped), 'toolResult', { conversationId: ctx.conversationId, source: 'browser.watch_log', max: wrappedResultMax(ctx) });
        return { type: 'text', text: text('result.watch_log', { id, state: running ? 'running' : 'ended', lines: kept }) };
      },
    },
    {
      name: 'browser.unwatch',
      description: 'Cancels a tab watch started with browser__watch, by its id.',
      inputSchema: { type: 'object', properties: { id: { type: 'string' } }, required: ['id'] },
      source: 'browser',
      effect: 'read',
      // Only one this conversation started: never the user's, nor another conversation's.
      run: async (args, ctx) => {
        const id = String(fields(args).id);
        const w = (await loadWatches()).find((x) => x.id === id);
        if (!w) return { type: 'text', text: text('error.watch_not_running', { id }), isError: true };
        if (w.setBy !== 'agent' || w.conversationId !== ctx.conversationId) return { type: 'text', text: text('error.watch_not_ours', { id }), isError: true };
        await endWatch(id, { kind: 'cancelled' });
        return { type: 'text', text: text('result.watch_cancelled', { id }) };
      },
    },
  ];
}
