// The tabs the chat's agent works with. Its tab is the one the chat was opened on, and only
// browser.switch_to_tab moves it to another (ToolContext.workOn). browser.navigate never loads a page in a tab
// of the user's: it opens a new one in the background (ToolContext.agentTab), or loads it again in one the agent
// opened so; the agent's tab stays as it is. Those it opened are kept by conversation in the session storage,
// so that a later turn may load a page in them too.
import { browser } from 'wxt/browser';
import type { ToolContext } from '../core/types';
import type { WebSearchSettings } from '../storage/settings-types';
import { createBackgroundTab } from '../page/background-tab';
import { storageRecord } from '../storage/area';
import { serialized } from '../storage/serial';

// Conversation id → the tabs its agent opened. A key of its own: older builds never read it.
export const AGENT_TABS = 'agentTabs';
const writing = serialized(AGENT_TABS);

const isOpen = (tabId: number) => browser.tabs.get(tabId).then(() => true, () => false);

// The tabs the conversation's agent opened (some may be closed since).
export async function openedTabs(conversationId: string | undefined): Promise<number[]> {
  if (!conversationId) return [];
  const kept = (await storageRecord<unknown>('session', AGENT_TABS))[conversationId];
  return Array.isArray(kept) ? kept.filter((id): id is number => typeof id === 'number') : [];
}

const keepOpened = (conversationId: string, tabId: number) =>
  writing(async () => {
    const kept = await storageRecord<unknown>('session', AGENT_TABS);
    const was = kept[conversationId];
    const ids = Array.isArray(was) ? was.filter((id): id is number => typeof id === 'number') : [];
    await browser.storage.session.set({ [AGENT_TABS]: { ...kept, [conversationId]: [...new Set([...ids, tabId])] } });
  });

// The tab a run works on (`id`), from `start`, the turn's. `open` is browser.navigate's (ToolContext.agentTab);
// `workOn`, browser.switch_to_tab's (ToolContext.workOn): `moved` is told each time the run moves to another
// tab (the panel binds the chat to it). `adopt`: a tab the run opened to work on (a row of the Agents Panel with
// no page), which it moves to: blank, its first navigation loads there.
export interface WorkingTab {
  readonly id: number | undefined;
  open: NonNullable<ToolContext['agentTab']>;
  workOn: NonNullable<ToolContext['workOn']>;
  adopt: (tabId: number) => Promise<void>;
}
export function workingTab(start: number | undefined, opts: { conversationId?: string; web?: WebSearchSettings; moved: (tabId: number) => void }): WorkingTab {
  let id = start;
  const mine = new Set<number>(); // this run's, for a conversation with no id
  let blank: number | undefined; // adopted, nothing loaded in it yet
  const keep = async (tabId: number) => {
    mine.add(tabId);
    if (opts.conversationId) await keepOpened(opts.conversationId, tabId);
  };
  const workOn = (tabId: number) => {
    if (id === tabId) return;
    id = tabId;
    opts.moved(tabId);
  };
  return {
    get id() {
      return id;
    },
    open: async (url, into) => {
      if (blank !== undefined && blank === id && (into === undefined || into === blank)) {
        blank = undefined;
        return { tabId: id, opened: false };
      }
      // Again in a tab it opened, while open; never in another (the user's, the one it works on).
      if (into !== undefined && into !== id && (mine.has(into) || (await openedTabs(opts.conversationId)).includes(into)) && (await isOpen(into))) {
        return { tabId: into, opened: false };
      }
      // Not muted: a page for the user to see, once shown.
      const made = await createBackgroundTab(url, { web: { ...opts.web, muteTabs: false }, agentTab: id });
      await keep(made);
      return { tabId: made, opened: true };
    },
    workOn,
    adopt: async (tabId) => {
      await keep(tabId);
      blank = tabId;
      workOn(tabId);
    },
  };
}
