// The agent manager's list of sessions: its rows (the chats open in the page, live or stopped) and every
// other conversation of the history, each once, in two parts. Its sessions: the rows, and a saved one a
// tab watch or a script in the background runs for, by what each needs (waiting for you or failed first, then working) and then by
// when it was last touched. Its history: the rest, pinned first, then by day. A row another row's agent
// started goes under that one, and a running tab watch or script under the conversation that set it. The unread
// ones (history/unread) come right after those that need you.
// Pure: the page (entrypoints/manager) reads the rows, the history, who holds what, the watches and the scripts.
import type { Holder } from '../history/held';
import { hasOwnTitle, type ConversationMeta } from '../history/store';
import { unreadOf, type ReadMarks, type Unread } from '../history/unread';
import { agentNameOf, type Row } from './rows';

export type SessionState = 'waiting' | 'failed' | 'working' | 'script' | 'watching' | 'done' | 'new' | 'stopped' | 'saved';

export interface WatchEntry {
  id: string;
  conversationId: string;
  title: string; // the tab's
  condition: string; // what it waits for, in words
  expiresAt: number;
}

// A script tool running in the background (script/runs).
export interface ScriptEntry {
  id: string;
  conversationId: string;
  tool: string;
  at?: string; // the step it is at, of how many: "1/3 · Check each one"
  asks: boolean; // waits for you, on a card in its chat
  wake: string; // when it wakes its chat, in words: "wakes the chat at each step"
  tabId?: number; // the tab it last worked on
}

// A tab "Go to its tab" goes to; `of`: the background task it is of, with several.
export interface TabLink {
  tabId: number;
  of?: string;
}

export interface Session {
  id: string; // its row's key, else its conversation's id
  row?: Row; // open in the page (a stopped one has no chat until it goes on)
  conversation?: ConversationMeta; // saved in the history
  conversationId?: string;
  title: string;
  agent?: string; // its agent's name
  state: SessionState;
  held?: Holder; // open now in another chat ('chat': the side panel or a tab, 'floating': on a page), not in this page
  projectId?: string; // the project it is of: its saved conversation's, else the one its row was started in
  pinned: boolean;
  unread?: Unread; // what happened in it since the user last had it on screen (none: read)
  at: number; // when it was last touched (a row not saved yet: now)
  children: Session[]; // the rows its agent started
  watches: WatchEntry[];
  scripts: ScriptEntry[];
  goTo?: TabLink[]; // the tabs to go to (none: none, or gone)
}

export type HistoryGroup = 'Pinned' | 'Today' | 'Yesterday' | 'Earlier';
const HISTORY_GROUPS: readonly HistoryGroup[] = ['Pinned', 'Today', 'Yesterday', 'Earlier'];

export type SessionFilter = 'all' | 'needs-you' | 'working' | 'pinned' | 'here' | 'elsewhere';

const DAY = 86_400_000;

// A row's state: what its chat says (a stopped one, stopped; one with nothing said yet, new).
export function rowState(row: Row): SessionState {
  if (row.stopped) return 'stopped';
  const s = row.status;
  if (s?.state === 'waiting') return 'waiting';
  if (s?.state === 'working') return 'working';
  if (s?.failed) return 'failed';
  // A row going on with a conversation is done until its chat tells otherwise (it keeps its place in
  // the list while that chat loads); one with none is new until it says something.
  return s?.said || row.conversationId ? 'done' : 'new';
}

// With what its conversation left running once its turn ended: a script that waits for you, a script, a watch.
function withRunning(state: SessionState, watches: WatchEntry[], scripts: ScriptEntry[]): SessionState {
  if (state !== 'done' && state !== 'saved' && state !== 'stopped') return state;
  if (scripts.some((s) => s.asks)) return 'waiting';
  if (state === 'stopped') return state;
  return scripts.length ? 'script' : watches.length ? 'watching' : state;
}

const rowConversation = (row: Row) => (row.status?.said ? row.status.conversationId : row.conversationId);

// The tabs a session works on: its background tasks', each named with several (those of one name numbered), else its
// row's (a stopped one's id may be another tab's by now). Only those open (`open`; none: not known yet).
function goToOf(row: Row | undefined, scripts: ScriptEntry[], open: ReadonlySet<number> | undefined): Pick<Session, 'goTo'> {
  const isOpen = (id: number | undefined): id is number => id !== undefined && (!open || open.has(id));
  const tasks = scripts.filter((s) => isOpen(s.tabId));
  if (!tasks.length) return row && !row.stopped && isOpen(row.tabId) ? { goTo: [{ tabId: row.tabId }] } : {};
  if (tasks.length === 1) return { goTo: [{ tabId: tasks[0]!.tabId! }] };
  return {
    goTo: tasks.map((t) => {
      const same = tasks.filter((x) => x.tool === t.tool);
      return { tabId: t.tabId!, of: same.length > 1 ? `${t.tool} (${same.indexOf(t) + 1})` : t.tool };
    }),
  };
}

// `open`: the tabs open now, for those to go to.
export function buildSessions(rows: Row[], conversations: ConversationMeta[], held: ReadonlyMap<string, Holder>, watches: WatchEntry[], now: number, scripts: ScriptEntry[] = [], open?: ReadonlySet<number>): Session[] {
  const byId = new Map(conversations.map((c) => [c.id, c]));
  const watchesOf = (id?: string) => (id ? watches.filter((w) => w.conversationId === id) : []);
  const scriptsOf = (id?: string) => (id ? scripts.filter((s) => s.conversationId === id) : []);
  const fromRow = (row: Row): Session => {
    const conversationId = rowConversation(row);
    const conversation = conversationId ? byId.get(conversationId) : undefined;
    const own = watchesOf(conversationId);
    const ownScripts = scriptsOf(conversationId);
    return {
      id: row.key,
      row,
      conversation,
      conversationId,
      // Its saved title, once the user or the model gave it one. Else its chat's title once it says something (or works: its first message is its title), else what it was given.
      // A room's task: its title, never the brief its chat begins with.
      title: (conversation && hasOwnTitle(conversation) ? conversation.title : undefined) ?? (row.task !== undefined ? row.title : undefined) ?? (row.status && (row.status.said || row.status.state !== 'idle') ? row.status.title : undefined) ?? row.title ?? conversation?.title ?? 'New session',
      agent: agentNameOf(row) ?? conversation?.agent,
      state: withRunning(rowState(row), own, ownScripts),
      ...((conversation ? conversation.projectId : row.projectId) && { projectId: conversation ? conversation.projectId : row.projectId }),
      pinned: !!conversation?.pinned,
      at: conversation?.updatedAt ?? now,
      children: [],
      watches: own,
      scripts: ownScripts,
      ...goToOf(row, ownScripts, open),
    };
  };
  const rowSessions = rows.map(fromRow); // one being closed too, until its chat has stopped
  // Under their parent, while it is listed; else on their own.
  const top: Session[] = [];
  for (const s of rowSessions) {
    const parent = s.row?.parent && rowSessions.find((p) => p.id === s.row!.parent);
    if (parent) parent.children.push(s);
    else top.push(s);
  }
  const inRows = new Set(rowSessions.map((s) => s.conversationId).filter(Boolean));
  for (const c of conversations) {
    if (inRows.has(c.id)) continue;
    const own = watchesOf(c.id);
    const ownScripts = scriptsOf(c.id);
    const holder = held.get(c.id);
    top.push({
      id: c.id,
      conversation: c,
      conversationId: c.id,
      title: c.title,
      agent: c.agent,
      state: withRunning('saved', own, ownScripts),
      ...(holder && holder !== 'manager' && { held: holder }),
      ...(c.projectId && { projectId: c.projectId }),
      pinned: !!c.pinned,
      at: c.updatedAt,
      children: [],
      watches: own,
      scripts: ownScripts,
      ...goToOf(undefined, ownScripts, open),
    });
  }
  return top;
}

// With what each has unread, by its saved conversation's mark; those under it too.
export const withUnread = (sessions: Session[], marks: ReadMarks): Session[] =>
  sessions.map((s) => {
    const unread = s.conversation && unreadOf(marks[s.conversation.id]);
    return { ...s, children: withUnread(s.children, marks), ...(unread && { unread }) };
  });
// It, or one its agent started, is unread.
export const isUnread = (s: Session): boolean => !!s.unread || s.children.some(isUnread);
export const unreadCount = (sessions: Session[]): number => sessions.reduce((n, s) => n + (s.unread ? 1 : 0) + unreadCount(s.children), 0);

// A session that needs you: waiting for you on a card, or its last turn failed.
const needsYou = (s: Session) => s.state === 'waiting' || s.state === 'failed';
const atWork = (s: Session) => s.state === 'working' || s.state === 'script' || s.state === 'watching';

// One of the page's sessions (a row here, or a saved one a watch or a script runs for), not only in the history.
export const isOpenSession = (s: Session): boolean => !!s.row || s.state === 'watching' || s.scripts.length > 0;

// Its order among the sessions: those that need you, then the unread, then those at work (or one under them), then the rest.
const rank = (s: Session) => (needsYou(s) || s.children.some(needsYou) ? 0 : isUnread(s) ? 1 : atWork(s) || s.children.some(atWork) ? 2 : 3);

// The day group of a conversation in the history.
export function historyGroupOf(s: Session, now: number): HistoryGroup {
  if (s.pinned) return 'Pinned';
  const today = new Date(now).setHours(0, 0, 0, 0);
  if (s.at >= today) return 'Today';
  if (s.at >= today - DAY) return 'Yesterday';
  return 'Earlier';
}

// Whether a session (or one under it) passes the filter and the words searched for (in its title or its
// agent's name, any case).
export function passes(s: Session, filter: SessionFilter, query: string): boolean {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  const self = (x: Session) => {
    const text = `${x.title} ${x.agent ?? ''}`.toLowerCase();
    if (!words.every((w) => text.includes(w))) return false;
    switch (filter) {
      case 'needs-you': return needsYou(x);
      case 'working': return atWork(x);
      case 'pinned': return x.pinned;
      case 'here': return !!x.row && !x.row.stopped;
      case 'elsewhere': return !!x.held;
      default: return true;
    }
  };
  return self(s) || s.children.some(self);
}

export interface Sections {
  open: Session[]; // the page's sessions, by what they need, then latest first
  history: [HistoryGroup, Session[]][]; // the rest, by group (empty ones left out), latest first in each
  historyCount: number;
}

// The sessions shown, those that pass the filter and the words searched for, in their two parts.
export function sections(sessions: Session[], filter: SessionFilter, query: string, now: number): Sections {
  const shown = sessions.filter((s) => passes(s, filter, query));
  const latest = (a: Session, b: Session) => b.at - a.at;
  const open = shown.filter(isOpenSession).sort((a, b) => rank(a) - rank(b) || latest(a, b));
  const rest = shown.filter((s) => !isOpenSession(s));
  const history = HISTORY_GROUPS.map((g): [HistoryGroup, Session[]] => [g, rest.filter((s) => historyGroupOf(s, now) === g).sort(latest)]).filter(([, list]) => list.length > 0);
  return { open, history, historyCount: rest.length };
}

// Those of a project (with what their agents started under them); none given: every one.
export const inProject = (sessions: Session[], projectId: string | undefined): Session[] =>
  projectId === undefined ? sessions : sessions.filter((s) => s.projectId === projectId);

export interface StateSections {
  needsYou: Session[]; // waiting for you or failed (or one under them is), latest first
  unread: Session[]; // the others with something unread (or one under them has)
  working: Session[]; // at work, running a script or watching a tab
  done: Session[]; // the page's other sessions: done, new, stopped
  history: [HistoryGroup, Session[]][];
  historyCount: number;
}

// The sessions by what each needs, those that match the words searched for, and the history after them.
export function byState(sessions: Session[], query: string, now: number): StateSections {
  const { open, history, historyCount } = sections(sessions, 'all', query, now);
  return { needsYou: open.filter((s) => rank(s) === 0), unread: open.filter((s) => rank(s) === 1), working: open.filter((s) => rank(s) === 2), done: open.filter((s) => rank(s) === 3), history, historyCount };
}

// How many wait for you (a card) or failed, their rows' and those under them.
export const needingYou = (sessions: Session[]): number => sessions.reduce((n, s) => n + (needsYou(s) ? 1 : 0) + needingYou(s.children), 0);

// Whether it can be moved to a project: saved, with projects to move it to, and not a room's (its row's, or
// its conversation's projectId a room's id): moved, its runs would lose the room.
export const canMoveToProject = (s: Pick<Session, 'conversation' | 'row'>, projects: number, rooms: ReadonlySet<string>): boolean =>
  !!s.conversation && projects > 0 && !s.row?.roomId && !(s.conversation.projectId && rooms.has(s.conversation.projectId));
