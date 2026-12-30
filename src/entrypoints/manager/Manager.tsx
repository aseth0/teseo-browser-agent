// The agent manager (the Agents Panel), full screen in a tab: every session at one side, the chat of the
// one shown in the middle with its settings beside it (each chat: the side panel's app in an iframe,
// sidepanel.html?tab=…&manager, working on its own tab with its own agent and model).
// The list (manager/sessions) holds the page's rows and every other conversation of the history: a row
// goes on in its chat; a saved conversation opens in a new row, on a tab open on its site (else the one
// used last: its tab picker chooses another); one open in another chat now shows to read only (HeldPane).
// New session leads to Home's box (StartBox): what is written there starts a row with it sent, with no page. An agent
// picked in the search opens one with its chat empty instead. With none shown, the overview (Overview). The chats not shown stay loaded, hidden:
// removing a chat's iframe would stop or detach its run.
// A sidebar at the page's edge (Sidebar): New (a session, a project, a room), its menu (Projects, MCP, the
// History), Current (the sessions open here), a section of projects (projects/store) and one of rooms (rooms/store). A project picked shows only its
// sessions, in the list and on its page, and a session started then is of it. A room picked: its channel
// shows under the room's bar (RoomChannel: what its moderator, a row of its own with no page, and its agents say); its sessions
// are listed as a project's. With no session shown, Home (the overview), Projects, MCP or the History (its list or
// its calendar: HistoryPage). The done sessions that are no longer recent close by themselves (manager/tidy).
// Closing the page ends every chat; its rows come back stopped when it opens again (manager/saved), and
// one goes on once clicked: on its tab, or on another when that tab is gone or taken. The agent of a row
// may start others under it (agents/panel, usePanelRequests).
import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'react';
import { browser } from 'wxt/browser';
import { MANAGER_ANSWER, MANAGER_CHILD_ANSWER, MANAGER_CHILD_RUN, MANAGER_HIDDEN, MANAGER_IN_PROJECT, MANAGER_NEW_ROOM_CONVERSATION, MANAGER_RUN, MANAGER_SHOW, MANAGER_STATUS, MANAGER_STOP, MANAGER_STOPPED, MANAGER_TAKEN, chatUrl, type CardAnswer, type ChatToManager, type ManagerToChat, type ChosenModel } from '../../manager/protocol';
import { cardsOf } from '../sidepanel/started-under';
import type { Confirmation } from '../sidepanel/agent-state';
import { agentNameOf, isBusy, mustWarn, newSessionRow, rowOfConversation, rowOfSource, rowsReducer, runIdOf, startedRow, takenTabs, type Row } from '../../manager/rows';
import { canResumeOn } from '../../manager/saved';
import { buildSessions, canMoveToProject, inProject, isOpenSession, needingYou, unreadCount, withUnread, type ScriptEntry, type Session, type WatchEntry } from '../../manager/sessions';
import { deleteConversations, setProject } from '../../history/store';
import { canDelete, conversationOfRow, roomPartOf, settleDeletes } from '../../manager/deleting';
import { projectOf, setProjectActive } from '../../projects/store';
import { useProjects } from '../../ui/useProjects';
import { HistoryPage } from './HistoryPage';
import { McpPage } from './McpPage';
import { ScheduledPage, type ScheduledView } from './ScheduledPage';
import { useScheduled } from '../../ui/useScheduled';
import { waitingTasks } from '../../scheduled/store';
import { SCHEDULED_SHOW } from '../../scheduled/protocol';
import { watchKey } from '../../storage/watch';
import { RoomPanel } from './RoomPanel';
import { RoomChannel, ThreadsButton } from './RoomChannel';
import { createRuns } from '../../manager/runs';
import { ProjectPage } from './ProjectPage';
import { ProjectsPage } from './ProjectsPage';
import { RoomMemoryMenu, memoryOf, useMemoryItems } from './ScopeMemory';
import { ProjectBar, ProjectForm } from './ProjectParts';
import { Sidebar, type Picked } from './Sidebar';
import { RoomBar, RoomForm, StartOverBar } from './RoomParts';
import { RoomViewMenu } from './RoomView';
import { saveRoomView, viewOf } from '../../rooms/views';
import { useRoomViews } from '../../ui/useRoomViews';
import { changeBoard, deleteBoard, loadBoard, withSessionDeleted } from '../../rooms/board';
import { roomConversationOf, roomStartOver } from '../../manager/room-tasks';
import { useRooms } from '../../ui/useRooms';
import { clearRoomConversation, deleteRoom, setRoomConversation, type Room } from '../../rooms/store';
import { MODERATOR_ID, MODERATOR_NAME, roomAgents } from '../../rooms/moderator';
import { namesAgent, withUserAsk } from '../../rooms/ask';
import { listConversations } from '../../history/store';
import { agentChoices } from '../sidepanel/AgentPicker';
import { agentLabel, agentStore } from '../../agents/profiles';
import { DEFAULT_AGENT_ID } from '../../agents/builtins';
import { plainTitle } from '../../history/title-links';
import { useCollection } from '../../ui/useCollection';
import { errorText } from '../../core/errors';
import { agentsOf, DEFAULT_LIST_FILTER, filterSessions } from '../../manager/list-filter';
import { doneToClose } from '../../manager/tidy';
import { SessionsFilter, useListFilter } from './SideSessions';
import { SearchPalette } from './SearchPalette';
import { heldConversations } from '../../history/held';
import { freeTab, goToTab } from '../../manager/tabs';
import { SHOW_IN_MANAGER } from '../../core/protocol';
import { onRuntime } from '../../core/runtime';
import { isExtensionPage } from '../../core/sender';
import { useAppearance } from '../../ui/appearance';
import type { ChatView } from '../../storage/settings-types';
import type { Votes } from '../../core/types';
import { polledMessage } from '../../rooms/poll';
import { ROOM_POLL } from '../../core/protocol';
import { askRuntime } from '../../core/runtime';
import { SettingsContext } from '../../ui/settings-context';
import { useSettings } from '../../ui/useSettings';
import { ChatViewContext } from '../../ui/ChatMessages';
import { useConversations } from '../../ui/useConversations';
import { useKeepRead, usePageVisible, useReadMarks } from '../../ui/useReadMarks';
import { useShowsConversation } from '../../ui/useShowsConversation';
import { useHeldConversations } from '../../ui/useHeld';
import { watchCondition } from '../../watches/store';
import { useScriptRuns } from '../sidepanel/ScriptsMenu';
import { wakeSaid } from '../../script/run-text';
import { useWatches } from '../sidepanel/WatchesMenu';
import { isGoing, stepAt, stepsDone } from '../../script/runs';
import { SessionList } from './SessionList';
import { Overview } from './Overview';
import { useOpenTabs } from './useOpenTabs';
import type { StartTo } from './StartBox';
import { HeldPane } from './HeldPane';
import { useListShown, useSplit } from './useSplit';
import { useSavedRows } from './useSavedRows';
import { usePanelRequests } from './usePanelRequests';
import { moderatorKey, useBoards, useRoomTasks } from './useRoomTasks';
import { BoardPane, RoomStatus, type RoomView } from './RoomBoard';
import { limitFrom } from '../../core/limits';
import { useStableCallback } from '../../ui/useStableCallback';

const NO_CHAT_VIEW: ChatView = {};
const TICK_MS = 1000; // a working row's time, and a watch's, goes on by this
const STOP_WAIT_MS = 3000; // a chat that does not answer MANAGER_STOP (its turn saved first) is removed anyway
const SETTLE_MS = 250; // a chat ready is shown after this: its first frames lay out its bars
const SHOW_WAIT_MS = 5000; // a conversation asked for from outside that is not in the lists by then is let go
const READY_WAIT_MS = 2000; // a chat loaded that has not said it is ready is shown anyway after this

// A row whose chat is still empty: its project's New session shows it again instead of adding another.
const emptyRow = (r: Row) => !r.stopped && !r.removing && !r.parent && !r.conversationId && !r.status?.said;
const toChat = (frame: HTMLIFrameElement | undefined, message: ManagerToChat) => frame?.contentWindow?.postMessage(message, location.origin);

export function Manager() {
  const [settings, update, settingsError, save] = useSettings();
  const settingsValue = useMemo(() => (settings ? { settings, update, save } : null), [settings, update, save]); // for the start box's pickers
  useAppearance(settings?.appearance);
  const [{ rows, selected }, dispatch] = useReducer(rowsReducer, { rows: [] });
  const [heldShown, setHeldShown] = useState<string>(); // a conversation open in another chat, shown to read
  const [query, setQuery] = useState('');
  const [searching, setSearching] = useState(false);
  const [finding, setFinding] = useState(false); // the search box over the page
  const projects = useProjects();
  const [scopeId, setScopeId] = useScope();
  const scope = projectOf({ projectId: scopeId }, projects); // the project picked (none: every session)
  const rooms = useRooms();
  const roomViews = useRoomViews(); // how each room is shown (its View menu)
  const memoryItems = useMemoryItems(); // a project's and a room's own, listed on its page and its bar
  const room = rooms.find((r) => r.id === scopeId); // the room picked (none: a project, or every session)
  const [editing, setEditing] = useState<'new' | string>(); // the project form shown: a new one, or that one's
  const [editingRoom, setEditingRoom] = useState<'new' | string>(); // the room form shown, the same way
  const [page, setPage] = usePage(); // with no session shown: Home, Projects, MCP or the History
  const [note, setNote] = useState(''); // why a session could not open
  const scheduled = useScheduled();
  const [scheduledView, setScheduledView] = useState<ScheduledView>({ kind: 'list' });
  const scheduledNeed = useMemo(() => waitingTasks(scheduled.tasks, scheduled.runs).length, [scheduled.tasks, scheduled.runs]);
  // A scheduled task's notification clicked (background/scheduled-show): its page, as this page opens or then.
  const latestShowScheduled = useRef<(v?: ScheduledView) => void>(undefined);
  useEffect(() => {
    const take = (v: unknown) => {
      const taskId = (v as { taskId?: unknown } | undefined)?.taskId;
      if (typeof taskId !== 'string') return;
      void browser.storage.session.remove(SCHEDULED_SHOW).catch(() => undefined);
      latestShowScheduled.current?.({ kind: 'task', id: taskId });
    };
    void browser.storage.session.get(SCHEDULED_SHOW).then((got) => take(got[SCHEDULED_SHOW]), () => undefined);
    return watchKey('session', SCHEDULED_SHOW, ({ newValue }) => take(newValue));
  }, []);
  const frames = useRef(new Map<string, HTMLIFrameElement>());
  // Each chat's address, as it was first loaded: its tab picker moves its row to another tab, and a new
  // address would load the chat again (its run stopped).
  const srcs = useRef(new Map<string, string>());
  const srcOf = (row: Row) => {
    let src = srcs.current.get(row.key);
    if (!src) srcs.current.set(row.key, (src = chatUrl(row.tabId, row.agentId, row.conversationId, { key: row.key, parent: row.parent, project: row.projectId, room: row.task === undefined ? row.roomId : undefined, task: row.task, model: row.model })));
    return src;
  };
  const [listShown, setListShown] = useListShown();
  const agents = useCollection(agentStore);
  const choices = useMemo(() => (settings ? agentChoices(agents, settings) : []), [agents, settings]);
  const foldList = useCallback(() => setListShown(false), [setListShown]);
  const split = useSplit(foldList);
  const conversations = useConversations();
  const held = useHeldConversations();
  const marks = useReadMarks(); // which are unread
  const { running } = useWatches();
  const watches = useMemo<WatchEntry[]>(
    () => running.flatMap((w) => (w.conversationId ? [{ id: w.id, conversationId: w.conversationId, title: w.title, condition: watchCondition(w.spec), expiresAt: w.expiresAt }] : [])),
    [running],
  );
  const scriptRuns = useScriptRuns();
  const scripts = useMemo<ScriptEntry[]>(
    () => scriptRuns.filter(isGoing).map((r) => {
      const at = stepAt(r);
      return { id: r.id, conversationId: r.conversationId, tool: r.tool, asks: !!r.asks?.length, wake: wakeSaid(r), ...(r.tabId !== undefined && { tabId: r.tabId }), ...(r.steps && { at: `${stepsDone(r)}/${r.steps.length}${at === undefined ? '' : ` · ${r.steps[at - 1]!.title}`}` }) };
    }),
    [scriptRuns],
  );
  const now = useNow(rows.some((r) => r.status?.state === 'working') || watches.length > 0 || page === 'scheduled');
  const openTabs = useOpenTabs();
  const sessions = useMemo(() => withUnread(buildSessions(rows, conversations, held, watches, now, scripts, openTabs), marks), [rows, conversations, held, watches, now, scripts, openTabs, marks]);
  const listed = useMemo(() => inProject(sessions, scope?.id ?? room?.id), [sessions, scope?.id, room?.id]);
  // In the sidebar, over the projects: Current, the sessions open in the page (those of no project or room, and
  // a project's). The History has its page (the menu's More): what its filter lists (as left: that of no project
  // or room).
  const [listFilter, setListFilter] = useListFilter();
  const roomIds = useMemo(() => new Set(rooms.map((r) => r.id)), [rooms]);
  const projectIds = useMemo(() => new Set(projects.map((p) => p.id)), [projects]);
  const sideListed = useMemo(() => filterSessions(sessions, listFilter, projectIds, roomIds), [sessions, listFilter, projectIds, roomIds]);
  const sideCurrent = useMemo(() => filterSessions(sessions, DEFAULT_LIST_FILTER, projectIds, roomIds), [sessions, projectIds, roomIds]);
  const sideAgents = useMemo(() => agentsOf(sessions, listFilter.kind, projectIds, roomIds), [sessions, listFilter.kind, projectIds, roomIds]);
  // Under a room: its moderator's conversations alone (the one open here, and those saved), its tasks'
  // sessions under the one open.
  const roomListed = useMemo(() => (room ? listed.filter((s) => s.row?.key === moderatorKey(room.id) || (!s.row && s.conversation?.agentId === MODERATOR_ID)) : []), [room, listed]);

  // Each chat knows the tabs the others work on: its tab picker does not offer them. Told again as they
  // change, and as a chat tells how it is (it may have loaded after it was first told).
  const latestRows = useRef(rows);
  useEffect(() => {
    latestRows.current = rows;
  });
  const tellTaken = useStableCallback((key: string) => {
    const tabs = takenTabs(latestRows.current.filter((r) => r.key !== key));
    toChat(frames.current.get(key), { type: MANAGER_TAKEN, tabs });
  });

  // A chat loading is not shown until it is ready (its conversation read): what was shown stays until
  // then, so opening a session does not flash an empty chat. One that never says so is shown after a while.
  const [ready, setReady] = useState<ReadonlySet<string>>(() => new Set());
  const markReady = useStableCallback((key: string) => setReady((r) => (r.has(key) ? r : new Set(r).add(key))));
  const liveKeys = rows.filter((r) => !r.stopped).map((r) => r.key).join(',');
  useEffect(() => {
    const live = new Set(liveKeys.split(','));
    setReady((r) => ([...r].every((k) => live.has(k)) ? r : new Set([...r].filter((k) => live.has(k)))));
  }, [liveKeys]);

  // A row moved to a project (none: out of any), with the rows its agent started: the rows, their saved
  // conversations (one not saved yet is saved with it) and their chats, told of it. `tellIt`: its own chat
  // too (moved from its row: chosen in its chat, the chat knows).
  const moveRow = useStableCallback((key: string, projectId: string | undefined, tellIt: boolean) => {
    dispatch({ type: 'project', key, projectId });
    for (const r of latestRows.current.filter((o) => o.key === key || o.parent === key)) {
      const conversationId = r.status?.said ? r.status.conversationId : r.conversationId;
      if (conversationId) void setProject(conversationId, projectId).catch((e: unknown) => setNote(`Could not move it: ${errorText(e)}`));
      if (tellIt || r.key !== key) toChat(frames.current.get(r.key), { type: MANAGER_IN_PROJECT, ...(projectId && { projectId }) });
    }
  });

  // A working one is stopped first (removed while it runs, its run would go on away for a while).
  const stopRow = useStableCallback((key: string) => {
    const row = latestRows.current.find((r) => r.key === key);
    if (!row) return;
    if (!isBusy(row)) return dispatch({ type: 'remove', key });
    dispatch({ type: 'removing', key });
    toChat(frames.current.get(key), { type: MANAGER_STOP });
    setTimeout(() => dispatch({ type: 'remove', key }), STOP_WAIT_MS);
  });

  // A room's moderator, once its conversation is saved: the room goes on with it when opened again.
  const latestRooms = useRef(rooms);
  useEffect(() => {
    latestRooms.current = rooms;
  });
  const keepRoomConversation = useStableCallback((key: string, status: { said: boolean; saved?: boolean; conversationId: string }) => {
    const kept = roomConversationOf(latestRows.current.find((r) => r.key === key), status, latestRooms.current);
    if (kept) void setRoomConversation(kept.roomId, kept.conversationId).catch((e: unknown) => setNote(`Could not keep the room's conversation: ${errorText(e)}`));
  });

  // The runs of the rows started by agent.start, as their chats told them last (by row): given to the chat
  // that started each, and again to that chat once it is loaded anew (its window not told yet).
  const childRuns = useRef(new Map<string, ManagerToChat>());
  const runsTold = useRef(new WeakSet<Window>());
  const tellRuns = useStableCallback((parent: string) => {
    const frame = frames.current.get(parent)?.contentWindow;
    if (!frame || runsTold.current.has(frame)) return;
    runsTold.current.add(frame);
    for (const r of latestRows.current) {
      const run = r.parent === parent ? childRuns.current.get(r.key) : undefined;
      if (run) toChat(frames.current.get(parent), run);
    }
  });
  // What each row's chat asks the user (its cards), as it told last: a room's board shows its tasks' and
  // answers them there (answerRow), as the moderator's chat does (sidepanel/started-under ChildCards).
  const [rowCards, setRowCards] = useState<Record<string, Confirmation[]>>({});
  const [runs] = useState(createRuns); // what the rooms' chats said, for their channel
  const answerRow = useStableCallback((key: string, answer: CardAnswer) => toChat(frames.current.get(key), { type: MANAGER_ANSWER, answer }));
  useEffect(() => {
    for (const key of [...childRuns.current.keys()]) if (!rows.some((r) => r.key === key)) childRuns.current.delete(key);
    runs.keep(new Set(rows.filter((r) => !r.stopped).map((r) => r.key)));
    setRowCards((all) => (Object.keys(all).every((k) => rows.some((r) => r.key === k && !r.stopped)) ? all : Object.fromEntries(Object.entries(all).filter(([k]) => rows.some((r) => r.key === k && !r.stopped)))));
  }, [rows, runs]);

  // What the chats tell: only from this page's own iframes.
  useEffect(() => {
    const onMessage = (e: MessageEvent) => {
      if (e.origin !== location.origin) return;
      const key = rowOfSource(new Map([...frames.current].map(([k, f]) => [k, f.contentWindow])), e.source);
      const data = e.data as ChatToManager | undefined;
      if (!key || !data) return;
      if (data.type === MANAGER_STATUS) {
        dispatch({ type: 'status', key, status: data.status });
        keepRoomConversation(key, data.status);
        tellTaken(key); // a chat just loaded may not have been listening yet
        // Ready to show once it has its conversation and its agent (a new one: once it tells anything);
        // shown a moment later, as its bars fit their buttons to their width in the next frames.
        const row = latestRows.current.find((r) => r.key === key);
        const st = data.status;
        const hasConversation = !row?.conversationId || (st.conversationId === row.conversationId && st.said);
        const hasAgent = !row?.agentId || st.agentId === row.agentId;
        if (hasConversation && hasAgent) setTimeout(() => markReady(key), SETTLE_MS);
      }
      if (data.type === MANAGER_STATUS) tellRuns(key);
      if (data.type === MANAGER_RUN) {
        const row = latestRows.current.find((r) => r.key === key);
        const cards = cardsOf(data.confirmations);
        setRowCards((all) => (JSON.stringify(all[key] ?? []) === JSON.stringify(cards) ? all : { ...all, [key]: cards }));
        const id = row && runIdOf(row);
        if (row?.roomId && Array.isArray(data.messages) && Array.isArray(data.live)) runs.set(key, { messages: data.messages, live: data.live, working: data.working === true });
        if (row?.parent && id && Array.isArray(data.messages) && Array.isArray(data.live)) {
          const run: ManagerToChat = { type: MANAGER_CHILD_RUN, callId: id, agent: agentNameOf(row) ?? '', messages: data.messages, live: data.live, working: data.working === true, ...(Array.isArray(data.confirmations) && { confirmations: data.confirmations }) };
          childRuns.current.set(key, run);
          const parent = frames.current.get(row.parent);
          // One not told the runs yet is told them all once it says it is there (tellRuns).
          if (parent?.contentWindow && runsTold.current.has(parent.contentWindow)) toChat(parent, run);
        }
      }
      // A card of a row it started, answered in this one: to that row's chat.
      if (data.type === MANAGER_CHILD_ANSWER && typeof data.callId === 'string') {
        const child = latestRows.current.find((r) => r.parent === key && runIdOf(r) === data.callId);
        if (child && data.answer && typeof data.answer.id === 'string') toChat(frames.current.get(child.key), { type: MANAGER_ANSWER, answer: data.answer });
      }
      if (data.type === MANAGER_STOPPED) dispatch({ type: 'remove', key });
      // A room's moderator asked for a new conversation: the user confirms it over its chat (StartOverBar).
      if (data.type === MANAGER_NEW_ROOM_CONVERSATION) {
        const row = latestRows.current.find((r) => r.key === key);
        if (row?.roomId && row.task === undefined) setStartingOver(row.roomId);
      }
      // Its project chosen in the chat: its row's, and its saved conversation's (one not saved yet is saved with it).
      if (data.type === MANAGER_IN_PROJECT) {
        const projectId = typeof data.projectId === 'string' && data.projectId ? data.projectId : undefined;
        moveRow(key, projectId, false);
      }
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [tellTaken, markReady, moveRow, keepRoomConversation, tellRuns, runs]);

  // Closing the page stops every agent in it: the browser asks first while one works or waits.
  useEffect(() => {
    const onUnload = (e: BeforeUnloadEvent) => {
      if (mustWarn(latestRows.current)) e.preventDefault();
    };
    window.addEventListener('beforeunload', onUnload);
    return () => window.removeEventListener('beforeunload', onUnload);
  }, []);

  const rowsRestored = useSavedRows(rows, dispatch);
  usePanelRequests(rows, dispatch, frames);
  // The rooms open here: their boards, and each task's agent in a row under the moderator's.
  const boards = useBoards(rows);
  useRoomTasks(rows, boards, rooms, agents, dispatch, limitFrom('panelAgents', settings?.limits?.panelAgents), stopRow);
  const [roomView, setRoomView] = useState<RoomView>('channel');
  const boardOpen = roomView === 'board' || roomView === 'both';
  const [threadsOpen, setThreadsOpen] = useState(false); // the channel's list of threads
  const [polls, setPolls] = useState<Record<string, number>>({}); // messages whose room's agents are being asked, by room
  const pollsInOrder = useRef(new Map<string, Promise<void>>());
  // What the user writes to a room: to the agents it names, on its board; else to its moderator, that picks who
  // answers. What went wrong, if it did.
  const sayInRoom = (r: Room, text: string, voted?: (votes: Votes) => void): Promise<string | undefined> => {
    const members = roomAgents(r, agents);
    if (!namesAgent(text, members)) {
      const give = (poll?: Votes) => dispatch({ type: 'give', key: moderatorKey(r.id), message: polledMessage(text, poll) });
      if (members.length < 2 && !polls[r.id]) {
        give();
        return Promise.resolve(undefined);
      }
      // Its agents are asked first who would answer; the moderator gets the messages in the order they were written.
      const count = (by: number) => setPolls((all) => ({ ...all, [r.id]: (all[r.id] ?? 0) + by }));
      count(1);
      const asked = members.length < 2 ? Promise.resolve(undefined) : askRuntime({ type: ROOM_POLL, roomId: r.id, message: text }, 'room-poll');
      const before = pollsInOrder.current.get(r.id) ?? Promise.resolve();
      pollsInOrder.current.set(r.id, before.then(() => asked).then((poll) => {
        if (poll && 'error' in poll) console.warn('[room-poll]', poll.error);
        const votes = poll && 'yes' in poll ? poll : undefined;
        if (votes) voted?.(votes);
        give(votes);
        count(-1);
      }));
      return Promise.resolve(undefined);
    }
    return changeBoard(r.id, (b) => ({ board: withUserAsk(b, text, members) ?? b, result: undefined })).catch((e: unknown) => errorText(e));
  };

  // A room deleted: its rows in the page stopped and gone first (nothing would sync them with its board any
  // more, and a task's agent at work could write its board back), then the room and its board.
  const deleteRoomNow = async (r: Room) => {
    await closeRows(latestRows.current.filter((o) => o.roomId === r.id).map((o) => o.key));
    await deleteRoom(r.id);
  };
  // Those rows stopped and out of the page (a working one saves its turn as it stops): once gone, or a while.
  const closeRows = async (keys: string[]) => {
    keys.forEach((k) => stopRow(k));
    const until = Date.now() + STOP_WAIT_MS + 1000;
    while (latestRows.current.some((o) => keys.includes(o.key)) && Date.now() < until) await new Promise((done) => setTimeout(done, 100));
  };

  // A room starting over (its moderator's New conversation, confirmed): its board cleared, its tasks' rows
  // taken out and its moderator's chat opened anew with no conversation. Their conversations stay in the
  // history. Not while one of its tasks still works, waits to start or waits for the user.
  const [startingOver, setStartingOver] = useState<string>();
  const startOver = useStableCallback((r: Room) => {
    setStartingOver(undefined);
    const key = moderatorKey(r.id);
    const moderator = latestRows.current.find((o) => o.key === key);
    const { open, rows: tasks } = roomStartOver(boards[r.id], latestRows.current, r.id);
    if (!moderator || moderator.stopped || isBusy(moderator) || open || polls[r.id]) return setNote('Could not start the room over: stop what still works in it first.');
    const tabId = moderator.tabId; // none: it works with no page
    setNote('');
    // Out of the page first: its chat loads anew once the row is made again (same key, a new frame).
    for (const k of tasks) dispatch({ type: 'remove', key: k });
    dispatch({ type: 'remove', key });
    srcs.current.delete(key);
    void (async () => {
      await deleteBoard(r.id);
      await clearRoomConversation(r.id);
      dispatch({ type: 'add', row: { key, ...(tabId !== undefined && { tabId }), agentId: MODERATOR_ID, agentName: MODERATOR_NAME, projectId: r.id, roomId: r.id, title: r.name } });
    })().catch((e: unknown) => setNote(`Could not start the room over: ${errorText(e)}`));
  });

  const takenKey = rows.filter((r) => !r.stopped).map((r) => `${r.key}:${r.tabId}`).join(',');
  useEffect(() => {
    for (const key of frames.current.keys()) tellTaken(key);
    // The addresses of chats gone (a row removed) are forgotten.
    const live = new Set(latestRows.current.filter((r) => !r.stopped).map((r) => r.key));
    for (const key of srcs.current.keys()) if (!live.has(key)) srcs.current.delete(key);
  }, [takenKey, tellTaken]);

  const show = (key: string) => {
    setHeldShown(undefined);
    setEditing(undefined);
    setNote('');
    dispatch({ type: 'select', key });
  };

  // A stopped row goes on: on its tab while it is open on the same site and no live row works on it,
  // else on another (one open on its site first). One an agent started (or a room's task) goes on with no
  // page instead: its agent opens a tab of its own when it needs one. Not while another chat has its
  // conversation open.
  const goOn = async (row: Row) => {
    setNote('');
    const id = row.conversationId;
    if (id && (await heldConversations()).has(id)) return setNote('Its conversation is open in another chat: go on with it there.');
    const taken = takenTabs(latestRows.current);
    const tab = row.tabId === undefined ? undefined : await browser.tabs.get(row.tabId).catch(() => undefined);
    const tabId = canResumeOn(row, tab, taken) || (!id && row.tabId !== undefined) ? row.tabId : startedRow(row) ? undefined : await freeTab(row.url, taken);
    setHeldShown(undefined);
    dispatch({ type: 'resume', key: row.key, tabId, agentId: row.agentId });
  };

  // A saved conversation: in a new row (on a tab free and open on its site, if one is), with its agent;
  // one open in another chat now, to read here.
  const openSaved = async (s: Session) => {
    const conv = s.conversation;
    if (!conv) return;
    const holder = (await heldConversations()).get(conv.id);
    if (holder === 'manager') return; // a row here has it: listed as that row
    setEditing(undefined);
    if (holder) {
      dispatch({ type: 'overview' });
      return setHeldShown(conv.id);
    }
    const tabId = await freeTab(conv.site, takenTabs(latestRows.current));
    setHeldShown(undefined);
    dispatch({ type: 'add', row: { key: crypto.randomUUID(), tabId, conversationId: conv.id, title: conv.title, ...(conv.agentId && { agentId: conv.agentId }), ...(conv.agent && { agentName: conv.agent }), ...(conv.projectId && { projectId: conv.projectId }) } });
  };

  const open = (s: Session) => {
    setNote('');
    // A room's conversation, opened from its Panel or the sidebar: its channel, not the Panel over it (for now:
    // what the room opens on stays what its View menu says).
    const ofModerator = s.row ? s.row.roomId !== undefined && s.row.task === undefined : s.conversation?.agentId === MODERATOR_ID;
    if (ofModerator && latestRoomView.current === 'panel') setRoomView('channel');
    const attempt = s.row ? (s.row.stopped ? goOn(s.row) : Promise.resolve(show(s.row.key))) : openSaved(s);
    void attempt.catch((e: unknown) => setNote(`Could not open it: ${errorText(e)}`));
  };

  // A session in the project picked, with no page (rows newSessionRow). `first`: its first message, from the
  // project's page, with the agent chosen there.
  const startInProject = (projectId: string, agentId: string | undefined, first?: string, model?: ChosenModel) => {
    setNote('');
    setHeldShown(undefined);
    setEditing(undefined);
    dispatch({ type: 'add', row: newSessionRow(crypto.randomUUID(), { projectId, agentId, first, model }) });
  };
  const startIn = (text: string, { agentId, model }: StartTo) => scope && startInProject(scope.id, agentId, text, model);
  // The project's New session: its row whose chat is still empty, if there is one; else a new one of it,
  // starting with its agent while that one can still be picked.
  const newInProject = () => {
    if (!scope) return;
    const empty = rows.find((r) => emptyRow(r) && r.projectId === scope.id);
    if (empty) return show(empty.key);
    startInProject(scope.id, scope.agentId && choices.some((a) => a.id === scope.agentId) ? scope.agentId : undefined);
  };
  // A session of no project and no room, whichever is picked, and with no page (a tab of its own only when a page
  // tool needs one, or a page is given in its chat), with the agent picked in the search or in Home's box.
  // `first`: its first message, from Home's box, with the model picked there (`model`); none: its chat is empty.
  const newSession = (agentId: string, first?: string, model?: ChosenModel) => {
    setNote('');
    setHeldShown(undefined);
    setEditing(undefined);
    setEditingRoom(undefined);
    setScopeId(undefined);
    dispatch({ type: 'add', row: newSessionRow(crypto.randomUUID(), { agentId, first, model }) });
  };

  // Home's box: a plain session, one of the project chosen (picked, as its page's box does), or the room chosen
  // opened on its channel, which says it (RoomChannel `first`).
  const [roomFirst, setRoomFirst] = useState<{ roomId: string; text: string }>();
  const startFromHome = (text: string, { agentId, model, projectId, roomId }: StartTo) => {
    const r = rooms.find((o) => o.id === roomId);
    if (!r && !projectId) return newSession(agentId, text, model);
    setEditingRoom(undefined);
    setScopeId(r ? r.id : projectId);
    if (!r) return startInProject(projectId!, agentId, text, model);
    setRoomFirst({ roomId: r.id, text });
    openRoom(r);
    setRoomView((v) => (v === 'both' ? v : 'channel')); // not its Panel or its board, where it would not show
  };

  // A conversation asked for from outside (a click on what the model notified of it: background/user-notices), as
  // this page opens or then: opened once the rows kept and the history are read. One not there is let go.
  const [toShow, setToShow] = useState<string>();
  useEffect(() => {
    const take = (v: unknown) => {
      const id = (v as { conversationId?: unknown } | undefined)?.conversationId;
      if (typeof id !== 'string') return;
      void browser.storage.session.remove(MANAGER_SHOW).catch(() => undefined);
      setToShow(id);
    };
    void browser.storage.session.get(MANAGER_SHOW).then((got) => take(got[MANAGER_SHOW]), () => undefined);
    return watchKey('session', MANAGER_SHOW, ({ newValue }) => take(newValue));
  }, []);
  const openAsked = useStableCallback(open);
  useEffect(() => {
    if (!toShow || !rowsRestored) return;
    const asked = sessions.flatMap((s) => [s, ...s.children]).find((s) => s.conversationId === toShow);
    if (!asked) return;
    setToShow(undefined);
    openAsked(asked);
  }, [toShow, rowsRestored, sessions, openAsked]);
  useEffect(() => {
    if (!toShow || !rowsRestored) return;
    const t = setTimeout(() => setToShow(undefined), SHOW_WAIT_MS);
    return () => clearTimeout(t);
  }, [toShow, rowsRestored]);

  const overview = () => {
    setHeldShown(undefined);
    setEditing(undefined);
    setNote('');
    dispatch({ type: 'overview' });
  };

  // A room's moderator: its row (key room:<id>), on this page's tab, going on with the room's conversation
  // while the history has it. Shown at once when it is there; made, or resumed, else.
  const openRoom = (r: Room) => {
    setHeldShown(undefined);
    setEditing(undefined);
    setEditingRoom(undefined);
    setNote('');
    setRoomView(viewOf(roomViews, r.id).shows); // as it was last left
    const key = moderatorKey(r.id);
    const row = latestRows.current.find((o) => o.key === key);
    if (row && !row.stopped) return show(key);
    // With no page, as an agent started by another: a tab of its own only if a page tool needs one.
    if (row) return dispatch({ type: 'resume', key, tabId: undefined, agentId: MODERATOR_ID });
    void listConversations().then(
      (list) => {
        if (latestRows.current.some((o) => o.key === key)) return show(key);
        const conversationId = r.conversationId && list.some((c) => c.id === r.conversationId) ? r.conversationId : undefined;
        dispatch({ type: 'add', row: { key, agentId: MODERATOR_ID, agentName: MODERATOR_NAME, projectId: r.id, roomId: r.id, title: r.name, ...(conversationId && { conversationId }) } });
      },
      (e: unknown) => {
        setRoomFirst(undefined);
        setNote(`Could not open the room: ${errorText(e)}`);
      },
    );
  };

  // A project's box (none: every session): its sessions listed; the chat shown stays if it is one of them.
  const pick = (projectId: string | undefined) => {
    setScopeId(projectId);
    setEditing(undefined);
    setEditingRoom(undefined);
    const shown = sessions.find((s) => s.id === (heldShown ?? selected) || s.children.some((c) => c.id === selected));
    if (projectId === undefined ? !shown : shown?.projectId !== projectId) overview();
  };

  // A saved conversation moved to a project, or out of any.
  // A room's session stays the room's: moved, its runs would lose the room (the moderator its tools, a task's
  // agent its brief), so it is not offered.
  const move = (s: Session, projectId: string | undefined) => {
    if (!s.conversation || !canMoveToProject(s, projects.length, roomIds)) return;
    setNote('');
    // Open in the page: its row and its chat are told, for what the chat says and its next runs.
    if (s.row) moveRow(s.row.key, projectId, true);
    else void setProject(s.conversation.id, projectId).catch((e: unknown) => setNote(`Could not move it: ${errorText(e)}`));
  };

  // Its row shown, for a conversation open in it (another chat's history asks).
  const showRow = useStableCallback((conversationId: string): boolean => {
    const row = rowOfConversation(rows, conversationId);
    if (!row) return false;
    show(row.key);
    return true;
  });
  useEffect(
    () =>
      onRuntime(SHOW_IN_MANAGER, (msg, sender) => {
        if (!isExtensionPage(sender) || !showRow(msg.conversationId)) return; // another page of the Agents Panel may have it
        return browser.tabs.getCurrent().then(async (own) => {
          if (own?.id !== undefined) await goToTab(own.id);
          return { shown: true };
        });
      }),
    [showRow],
  );

  // The chats another row's selection hides stop dictating (they stay loaded).
  useEffect(() => {
    for (const [key, frame] of frames.current) if (key !== selected) toChat(frame, { type: MANAGER_HIDDEN });
  }, [selected]);

  const remove = (s: Session) => {
    if (s.row) stopRow(s.row.key);
  };

  // The done sessions that are no longer recent leave by themselves, as their ✕ closes them (manager/tidy): they
  // are in the History. Looked at again each minute; a session counts from when it was last shown here.
  const lastShownAt = useRef(new Map<string, number>());
  useEffect(() => {
    if (!selected) return;
    const at = lastShownAt.current;
    at.set(selected, Date.now());
    return () => void at.set(selected, Date.now());
  }, [selected]);
  const [minute, setMinute] = useState(0);
  useEffect(() => {
    const t = setInterval(() => setMinute((m) => m + 1), 60_000);
    return () => clearInterval(t);
  }, []);
  useEffect(() => {
    for (const key of doneToClose(sessions, (k) => lastShownAt.current.get(k), Date.now(), selected)) stopRow(key);
  }, [sessions, selected, minute, stopRow]);

  // Deleted (its saved conversation, as Settings → History deletes one): one open here is closed first, as
  // its ✕ does, and its conversation deleted once its row has gone (a working one saves its turn as it stops).
  const deleting = useRef(new Map<string, string>()); // row key → its conversation, to delete once the row has gone
  const erase = useStableCallback((ids: string[]) => {
    if (!ids.length) return;
    if (heldShown && ids.includes(heldShown)) setHeldShown(undefined);
    void deleteConversations(ids).catch((e: unknown) => setNote(`Could not delete it: ${errorText(e)}`));
  });
  useEffect(() => {
    if (!deleting.current.size) return;
    const { due, pending } = settleDeletes(deleting.current, rows);
    deleting.current = pending;
    erase(due);
  }, [rows, erase]);
  const partOf = (s: Session) => roomPartOf(s, rooms, boards);
  const deleteSession = (s: Session) => {
    if (!s.conversationId || !canDelete(s).ok) return;
    setNote('');
    const part = partOf(s);
    if (part && 'moderator' in part) return void deleteRoomConversation(part.room, s.conversationId).catch((e: unknown) => setNote(`Could not delete it: ${errorText(e)}`));
    // A room's session: off its board first (its task, if it is one, stopped there and left with no session),
    // so that nothing brings it back to the task while its row stops.
    const roomId = s.row?.roomId ?? s.conversation?.projectId;
    const conversationId = s.row ? (conversationOfRow(s.row) ?? s.conversationId) : s.conversationId;
    const task = part && 'task' in part ? part.task : undefined;
    const offBoard = roomId && rooms.some((r) => r.id === roomId) ? changeBoard(roomId, (b) => ({ board: withSessionDeleted(b, task, conversationId), result: undefined })) : Promise.resolve();
    void offBoard.then(
      () => {
        if (!s.row) return erase([conversationId]);
        deleting.current.set(s.row.key, conversationId);
        remove(s);
      },
      (e: unknown) => setNote(`Could not delete it: ${errorText(e)}`),
    );
  };
  // A room's conversation now deleted: the room starts over, as its New conversation does (its rows stopped and
  // gone first, its board emptied), and its moderator's conversation and its tasks' sessions are deleted.
  const deleteRoomConversation = async (r: Room, conversationId: string) => {
    const own = latestRows.current.filter((o) => o.roomId === r.id);
    const moderatorOpen = own.some((o) => o.key === moderatorKey(r.id) && !o.stopped);
    const tabId = own.find((o) => o.key === moderatorKey(r.id))?.tabId;
    const board = await loadBoard(r.id);
    const ids = new Set([conversationId, ...own.flatMap((o) => conversationOfRow(o) ?? []), ...board.tasks.flatMap((t) => t.conversationId ?? [])]);
    await closeRows(own.map((o) => o.key));
    for (const o of latestRows.current) if (o.roomId === r.id) ids.add(conversationOfRow(o) ?? ''); // any not gone yet
    ids.delete('');
    await deleteBoard(r.id);
    await clearRoomConversation(r.id);
    erase([...ids]);
    if (moderatorOpen) dispatch({ type: 'add', row: { key: moderatorKey(r.id), ...(tabId !== undefined && { tabId }), agentId: MODERATOR_ID, agentName: MODERATOR_NAME, projectId: r.id, roomId: r.id, title: r.name } });
  };

  const chatShown = !heldShown && rows.some((r) => r.key === selected && !r.stopped);
  // The chat on screen: the one chosen once ready; while it loads, the one shown before (if still there),
  // else the overview.
  const [lastShown, setLastShown] = useState<string>();
  const loading = chatShown && !ready.has(selected!);
  const onScreen = !chatShown ? undefined : !loading ? selected : lastShown && ready.has(lastShown) ? lastShown : undefined;
  useEffect(() => {
    if (!loading) setLastShown(chatShown ? selected : undefined);
  }, [loading, chatShown, selected]);
  const heldBy = heldShown ? held.get(heldShown) : undefined;
  const need = needingYou(sessions) + scheduledNeed; // a scheduled task that waits counts on Home too
  const formShown = editing !== undefined || editingRoom !== undefined;
  // The room whose chat is shown, its moderator's or one of its tasks' agents': its bar over it, and its board.
  const shownRow = chatShown ? rows.find((r) => r.key === selected) : undefined;
  const shownRoom = shownRow?.roomId ? rooms.find((r) => r.id === shownRow.roomId) : undefined;
  const roomRowShown = !!shownRoom && !formShown; // its bar shows at once, its chat once ready
  const boardShown = roomRowShown && boardOpen && shownRow?.task === undefined;
  const channelShown = roomRowShown && (roomView === 'channel' || roomView === 'both') && shownRow?.task === undefined;
  // A room's channel shows its moderator's conversation in its chat's place (hidden meanwhile): read there.
  const pageVisible = usePageVisible();
  const inChannel = channelShown && shownRow ? conversationOfRow(shownRow) : undefined;
  useKeepRead(inChannel, pageVisible);
  useShowsConversation(inChannel, pageVisible);
  const roomPanelShown = roomRowShown && roomView === 'panel' && shownRow?.task === undefined;
  // Home, Projects or MCP: with nothing else in their place (a room shows its own while its moderator's chat loads).
  const pageShown = !formShown && !onScreen && !heldShown && !channelShown && !roomPanelShown && !boardShown;
  // A tab picked on the room's bar (or B, or the board closed): shown, and what this room opens on next.
  const latestViews = useRef(roomViews);
  latestViews.current = roomViews;
  const pickRoomView = useCallback((roomId: string, v: RoomView) => {
    setRoomView(v);
    const was = viewOf(latestViews.current, roomId);
    if (was.shows !== v) saveRoomView(roomId, { ...was, shows: v }).catch(() => undefined); // only how it opens: shown anyway
  }, []);
  // B shows or hides the board beside a room's channel (not while typing in this page).
  const boardKeyOn = roomRowShown && shownRow?.task === undefined;
  const boardKeyRoom = boardKeyOn ? shownRoom?.id : undefined;
  const latestRoomView = useRef(roomView);
  latestRoomView.current = roomView;
  useEffect(() => {
    if (!boardKeyOn) return;
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (e.key.toLowerCase() !== 'b' || e.ctrlKey || e.metaKey || e.altKey || t?.closest('input, textarea, select, [contenteditable]')) return;
      if (boardKeyRoom) pickRoomView(boardKeyRoom, latestRoomView.current === 'both' ? 'channel' : 'both');
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [boardKeyOn, boardKeyRoom, pickRoomView]);
  const shownId = heldShown ?? selected;
  // A project picked: its bar over its panel (with nothing shown, Home's page in any view) and over its
  // sessions' chats.
  const projectBarShown = !!scope && !formShown && !roomRowShown && (!!onScreen || !!heldShown); // its page has its own head
  // What the sidebar marks: the form's project or room; the room or project of what is shown; else the page.
  const picked: Picked = editingRoom !== undefined ? (editingRoom === 'new' ? undefined : { kind: 'room', id: editingRoom })
    : editing !== undefined ? (editing === 'new' ? undefined : { kind: 'project', id: editing })
    : shownRoom ? { kind: 'room', id: shownRoom.id }
    : scope ? { kind: 'project', id: scope.id }
    : !onScreen && !heldShown ? { kind: page } : undefined;
  // Home, or a project: Home's page, not Projects or MCP.
  const homeView = () => setPage('home');
  const goHome = () => { pick(undefined); overview(); homeView(); };
  // The sidebar's New session: Home, the caret in its box, also when Home was shown already.
  const [boxAsked, setBoxAsked] = useState(false);
  const toStartBox = () => { goHome(); setBoxAsked(true); };
  const placePage = (to: 'projects' | 'mcp' | 'history' | 'scheduled') => { pick(undefined); overview(); setPage(to); };
  const showScheduled = (v: ScheduledView = { kind: 'list' }) => { setScheduledView(v); placePage('scheduled'); };
  latestShowScheduled.current = showScheduled;
  // A run's session (Answer, Open): as the list opens it; one not listed yet (just saved), in a row of its own.
  const openConversation = (id: string) => {
    const s = sessions.find((x) => x.conversationId === id || x.conversation?.id === id || x.children.some((c) => c.conversationId === id));
    if (s) return open(s.conversationId === id || s.conversation?.id === id ? s : s.children.find((c) => c.conversationId === id)!);
    setNote('Its session is not saved yet: try again in a moment.');
  };
  // One top row: the page's title and buttons over the list, the chat's own top bar beside them (the
  // chat goes up to the top, so its menus open from its own bar).
  return (
    <div className="manager">
      <Sidebar width={split.width} shown={listShown} onShown={setListShown} picked={picked} need={need} scheduledNeed={scheduledNeed} onScheduled={() => showScheduled()}
        projects={projects.filter((p) => !p.inactive || p.id === scope?.id)} projectNeeds={(id) => needingYou(inProject(sessions, id))} projectCount={(id) => inProject(sessions, id).length}
        rooms={rooms} boards={boards} rows={rows} open={scope?.id ?? room?.id}
        searching={searching} query={query} onSearching={(on) => { setSearching(on); if (!on) setQuery(''); }} onQuery={setQuery}
        note={<>{settingsError && <div className="msg error" role="alert">{settingsError}</div>}{note && <div className="msg" role="status">{note}</div>}</>}
        onHome={goHome} onProjects={() => placePage('projects')} onMcp={() => placePage('mcp')} onHistory={() => placePage('history')}
        onProject={(id) => { pick(id); overview(); homeView(); }} onRoom={(r) => { setScopeId(r.id); openRoom(r); }}
        onEditProject={(id) => { setEditingRoom(undefined); setEditing(id); }} onEditRoom={(id) => { setEditing(undefined); setEditingRoom(id); }}
        current={<SessionList only="open" sessions={sideCurrent} marked query={query} selected={chatShown || heldShown ? shownId : undefined} now={now} projects={projects} onOpen={open} onRemove={remove} onMove={move} onDelete={deleteSession} roomPart={partOf} rooms={roomIds} side />}
        currentCount={sideCurrent.filter(isOpenSession).length} currentUnread={unreadCount(sideCurrent.filter(isOpenSession))}
        onSearch={() => setFinding(true)}
        onNewSession={toStartBox} onNewProject={() => { setEditingRoom(undefined); setEditing('new'); }} onNewRoom={() => { setEditing(undefined); setEditingRoom('new'); }}>
        {(scope || room) && <SessionList sessions={room ? (viewOf(roomViews, room.id).sidebar ? roomListed : roomListed.map((s) => ({ ...s, children: [] }))) : listed} plain={room ? { empty: 'No conversation yet: write to the room.' } : undefined} marked={false} query={query} selected={chatShown || heldShown ? shownId : undefined} now={now} projects={projects} onOpen={open} onRemove={remove} onMove={move} onDelete={deleteSession} roomPart={partOf} rooms={roomIds} side />}
      </Sidebar>
      {finding && (
        <SearchPalette sessions={sessions} projects={projects} rooms={rooms} agents={choices} onAgent={(id) => newSession(id)} now={now} onClose={() => setFinding(false)} onSession={open}
          onProject={(id) => { pick(id); overview(); homeView(); }}
          onRoom={(id) => { const r = rooms.find((o) => o.id === id); if (r) { setScopeId(r.id); openRoom(r); } }} />
      )}
      {listShown && <div className="manager-divider" role="separator" aria-orientation="vertical" title="Drag to resize the sidebar; far to the left folds it" onPointerDown={split.onPointerDown} />}
      <div className={`manager-chats${roomRowShown || projectBarShown ? ' in-room' : ''}${boardShown ? ` board-open${roomView === 'board' ? ' board-only' : ''}` : ''}`}>
        {projectBarShown && scope && (
          <ProjectBar project={scope} agent={agentLabel(choices.find((a) => a.id === (scope.agentId ?? DEFAULT_AGENT_ID)) ?? choices[0] ?? { name: 'Browser' })}
            session={onScreen || heldShown ? plainTitle(sessions.flatMap((s) => [s, ...s.children]).find((s) => s.id === shownId)?.title ?? '') : undefined}
            onBack={overview} onNew={newInProject} onEdit={() => setEditing(scope.id)} />
        )}
        {roomRowShown && (
          <RoomBar room={shownRoom} agents={agents} onEdit={() => setEditingRoom(shownRoom.id)} view={shownRow?.task === undefined && <>{channelShown && <ThreadsButton board={boards[shownRoom.id]} on={threadsOpen} onToggle={() => setThreadsOpen(!threadsOpen)} />}{!roomPanelShown && <RoomMemoryMenu name={shownRoom.name} items={memoryOf(memoryItems, shownRoom.id)} internal={shownRoom.memory === 'internal'} />}<RoomViewMenu room={shownRoom} views={roomViews} shown={roomView} onShow={(v) => pickRoomView(shownRoom.id, v)} /></>}
            back={shownRow?.task !== undefined ? { label: `${shownRow.agentName ?? 'Agent'}'s session`, onBack: () => show(moderatorKey(shownRoom.id)) } : undefined}>
            {shownRow?.task === undefined && <RoomStatus board={boards[shownRoom.id]} rows={rows} />}
          </RoomBar>
        )}
        {roomRowShown && shownRow?.task === undefined && startingOver === shownRoom.id && (
          <StartOverBar room={shownRoom} open={roomStartOver(boards[shownRoom.id], rows, shownRoom.id).open} onStart={() => startOver(shownRoom)} onCancel={() => setStartingOver(undefined)} />
        )}
        {roomPanelShown && shownRoom && (
          <RoomPanel room={shownRoom} board={boards[shownRoom.id]} rows={rows} agents={agents} moderator={rows.find((r) => r.key === moderatorKey(shownRoom.id) && !r.stopped)}
            sessions={roomListed} now={now} memory={memoryOf(memoryItems, shownRoom.id)} projects={projects}
            cards={rowCards} onAnswer={answerRow} onOpenRow={show} onOpen={open} onEdit={() => setEditingRoom(shownRoom.id)}
            onSay={(text) => void sayInRoom(shownRoom, text).then((e) => e && setNote(e))} />
        )}
        {channelShown && shownRoom && (
          <ChatViewContext.Provider value={settings?.chatView ?? NO_CHAT_VIEW}><RoomChannel key={shownRoom.id} room={shownRoom} board={boards[shownRoom.id]} rows={rows} agents={agents} runs={runs} moderatorRow={moderatorKey(shownRoom.id)} polling={polls[shownRoom.id] ?? 0}
            cards={rowCards} onAnswer={answerRow} onOpenRow={show} onStopRow={stopRow}
            onSay={(text, voted) => sayInRoom(shownRoom, text, voted)} first={roomFirst?.roomId === shownRoom.id ? roomFirst.text : undefined} onFirst={() => setRoomFirst(undefined)} threads={threadsOpen} onThreads={setThreadsOpen}
            onModeratorChat={() => pickRoomView(shownRoom.id, 'conversation')} onNewConversation={() => setStartingOver(shownRoom.id)} /></ChatViewContext.Provider>
        )}
        {boardShown && <BoardPane room={shownRoom} board={boards[shownRoom.id]} rows={rows} agents={agents} cards={rowCards} view={viewOf(roomViews, shownRoom.id)} onAnswer={answerRow} onClose={() => pickRoomView(shownRoom.id, 'channel')} onOpenRow={show} onStopRow={stopRow} />}
        {editingRoom !== undefined && (
          <RoomForm key={editingRoom} agents={agents} room={editingRoom === 'new' ? undefined : rooms.find((r) => r.id === editingRoom)}
            working={rows.filter((r) => r.roomId === editingRoom && isBusy(r)).length} onDelete={deleteRoomNow}
            onDone={(saved, deleted) => {
              setEditingRoom(undefined);
              if (saved) {
                setScopeId(saved.id);
                openRoom(saved);
              }
              if (deleted) {
                setScopeId(undefined);
                overview();
              }
            }} />
        )}
        {editing !== undefined && (
          <ProjectForm key={editing} agents={choices} project={editing === 'new' ? undefined : projects.find((p) => p.id === editing)}
            onDone={(saved, deleted) => {
              setEditing(undefined);
              // Saved: its own page (a new one has no session yet to show), from the Calendar or MCP too.
              if (saved) { setScopeId(saved.id); if (editing === 'new') { overview(); homeView(); } }
              if (deleted) setScopeId(undefined);
            }} />
        )}
        {pageShown && page === 'projects' && (
          <ProjectsPage projects={projects} count={(id) => inProject(sessions, id).length} needs={(id) => needingYou(inProject(sessions, id))}
            onOpen={(id) => { pick(id); overview(); setPage('home'); }} onEdit={(id) => { setEditingRoom(undefined); setEditing(id); }} onNew={() => { setEditingRoom(undefined); setEditing('new'); }}
            onActive={(id, active) => setProjectActive(id, active).catch((e: unknown) => setNote(errorText(e)))} />
        )}
        {pageShown && page === 'mcp' && <McpPage servers={settings?.mcpServers ?? []} />}
        {pageShown && page === 'history' && (
          <HistoryPage sessions={sideListed} oldest={listFilter.oldest} marked query={query} selected={chatShown || heldShown ? shownId : undefined} now={now} projects={projects} onOpen={open} onRemove={remove} onMove={move} onDelete={deleteSession} roomPart={partOf} rooms={roomIds}
            filter={<SessionsFilter filter={listFilter} agents={sideAgents} onFilter={setListFilter} />} calendar={{ sessions: sideListed, projects, marked: true, onOpen: open }} />
        )}
        {pageShown && page === 'scheduled' && (
          <ScheduledPage view={scheduledView} onView={setScheduledView} tasks={scheduled.tasks} runs={scheduled.runs} states={scheduled.states} now={now}
            agents={choices} projects={projects} disabledTools={settings?.disabledTools ?? []} onOpenSession={openConversation} />
        )}
        {pageShown && page === 'home' && (
          <SettingsContext.Provider value={settingsValue}>
          {scope && (
            <ProjectPage key={scope.id} project={scope} sessions={listed} now={now} agents={choices} profiles={agents} agentId={scope.agentId && choices.some((a) => a.id === scope.agentId) ? scope.agentId : DEFAULT_AGENT_ID}
              memory={memoryOf(memoryItems, scope.id)} cards={rowCards} onAnswer={answerRow} onStart={startIn} onOpen={open}
              onEdit={() => setEditing(scope.id)} projects={projects} />
          )}
          {!scope && <Overview sessions={listed} now={now} onOpen={open} agents={choices} profiles={agents} projects={projects} onStart={startFromHome} focusBox={boxAsked} onBoxFocused={() => setBoxAsked(false)}
            cards={rowCards} onAnswer={answerRow} rooms={rooms} boards={boards} onRoom={(r) => { setScopeId(r.id); openRoom(r); }} />}
          </SettingsContext.Provider>
        )}
        {!formShown && heldShown && <HeldPane conversationId={heldShown} holder={heldBy ?? 'chat'} />}
        {rows.filter((row) => !row.stopped).map((row) => (
          <iframe key={row.key} className="manager-frame" src={srcOf(row)} hidden={formShown || channelShown || row.key !== onScreen} allow="microphone"
            onLoad={() => setTimeout(() => markReady(row.key), READY_WAIT_MS)}
            ref={(f) => {
              if (f) frames.current.set(row.key, f);
              else frames.current.delete(row.key);
            }} />
        ))}
      </div>
    </div>
  );
}

// The project picked, as last left in this browser (none: every session).
const SCOPE_KEY = 'manager:project';
function useScope(): [string | undefined, (id: string | undefined) => void] {
  const [id, setId] = useState<string | undefined>(() => {
    try {
      return localStorage.getItem(SCOPE_KEY) || undefined;
    } catch {
      return undefined;
    }
  });
  const set = (to: string | undefined) => {
    setId(to);
    try {
      if (to) localStorage.setItem(SCOPE_KEY, to);
      else localStorage.removeItem(SCOPE_KEY);
    } catch {
      // kept for this visit only
    }
  };
  return [id, set];
}

// With no session shown: Home (with its calendar), Projects, MCP or the History, as last left in this browser
// (`manager:page`; 'calendar', which builds before kept for the calendar's own page, is Home now).
type Page = 'home' | 'projects' | 'mcp' | 'history' | 'scheduled';
const PAGE_KEY = 'manager:page';
function usePage(): [Page, (p: Page) => void] {
  const [page, setPage] = useState<Page>(() => {
    try {
      const was = localStorage.getItem(PAGE_KEY);
      return was === 'projects' || was === 'mcp' || was === 'history' || was === 'scheduled' ? was : 'home';
    } catch {
      return 'home';
    }
  });
  const set = (to: Page) => {
    setPage(to);
    try {
      localStorage.setItem(PAGE_KEY, to);
    } catch {
      // kept for this visit only
    }
  };
  return [page, set];
}

// The time now, again each second while `ticking` (a working row's time, a watch's, goes on).
function useNow(ticking: boolean): number {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    if (!ticking) return;
    const t = setInterval(() => setNow(Date.now()), TICK_MS);
    return () => clearInterval(t);
  }, [ticking]);
  return now;
}
