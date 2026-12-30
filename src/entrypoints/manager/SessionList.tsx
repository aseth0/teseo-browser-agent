// The agent manager's list of sessions (manager/sessions), by what each needs: those that wait for you or
// failed first, each a card with its button; then those at work; then the page's other sessions; then the
// history, folded (as last left, in this browser) and shown a page at a time. Searched by its title or
// agent, which shows the history unfolded. One part alone (`only`): the sidebar's Current is the open ones, the
// History's page (HistoryPage) the history, never folded there. A row shows its title and when on one line, and under it, for
// the one shown and those that need you, its agent and what it does now (or where it is open); the rows its
// agent started go under it, with its running tab watches and scripts. A row open in the page has ↗ (its tab) and ✕
// (remove it, asked first while it works or waits: removing stops it); one saved can be moved to a project, and
// deleted (manager/deleting), asked first. In the sidebar (`side`) every row has its second line, and its actions
// are the items of one ⋯ menu, laid over the row's right end while pointed at. An unread one (history/unread)
// has an accent dot, its title emphasised, its second line everywhere, and under it what happened; the menu marks
// it read, or a read one unread. Rename, first in it (a button in the big lists), turns the row's title into a field.
import { useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { Mail, MailOpen, Trash2 } from 'lucide';
import { LucideIcon } from '../../ui/LucideIcon';
import { canDelete, deleteQuestion, type RoomPart } from '../../manager/deleting';
import { webHostOf } from '../../core/util';
import { Icon } from '../../ui/chat-icons';
import { InlineConfirm } from '../../ui/InlineConfirm';
import type { Holder } from '../../history/held';
import { markRead, markUnread } from '../../history/read-marks';
import { renameConversation } from '../../history/store';
import { RenameInput } from '../../ui/RenameInput';
import { bestEffort } from '../../core/errors';
import { isBusy, nowText } from '../../manager/rows';
import { byState, canMoveToProject, type Session, type ScriptEntry, type SessionState, type WatchEntry } from '../../manager/sessions';
import { goToTab } from '../../manager/tabs';
import { plainTitle } from '../../history/title-links';
import { projectOf, type Project } from '../../projects/store';
import { Popover } from '../../ui/Popover';
import { goToLabel } from './GoToTabs';
import { ProjectMark } from './ProjectParts';

const HELD: Record<Exclude<Holder, 'manager'>, [mark: string, title: string]> = {
  chat: ['open', 'Open in the side panel (or a chat in a tab) now: it goes on there'],
  floating: ['on a page', 'Open in a chat floating on a page now: it goes on there'],
};

// What every row needs to draw itself and act.
interface RowProps {
  selected?: string; // the session shown
  now: number;
  projects: readonly Project[];
  marked: boolean; // each row says its project (the list shows those of every project)
  onOpen: (s: Session) => void;
  onRemove: (s: Session) => void;
  onMove: (s: Session, projectId: string | undefined) => void;
  onDelete: (s: Session) => void; // its saved conversation deleted (one open here closed first)
  roomPart?: (s: Session) => RoomPart | undefined; // what deleting it does to its room (manager/deleting roomPartOf)
  rooms?: ReadonlySet<string>; // the rooms' ids: a room's session is not moved to a project (its runs would lose the room)
  side?: boolean; // a row of the sidebar: always its second line, its actions in one ⋯ menu
}

// The conversation being renamed in its row: its title then, and what is typed so far (the row may be drawn anew in
// another group meanwhile, its turn ended).
interface Renaming {
  id: string;
  title: string;
  draft?: string;
}
interface TreeProps extends RowProps {
  renaming?: Renaming;
  setRenaming: (r: Renaming | undefined) => void;
}

export interface SessionListProps extends RowProps {
  sessions: Session[];
  query: string;
  oldest?: boolean; // the oldest first, in every group (else the latest)
  historyTool?: ReactNode; // on the History's head, beside its count (the sidebar's filter)
  body?: ReactNode; // the history's page: shown in place of its list (its calendar)
  only?: 'open' | 'history'; // one part alone: the page's sessions (the sidebar's Current), or the history (its page: never folded)
}

const NO_ROOMS: ReadonlySet<string> = new Set();
const HISTORY_PAGE = 30; // the history's conversations shown at a time
const HISTORY_KEY = 'manager:history';

function useHistoryShown(): [boolean, (on: boolean) => void] {
  const [shown, setShown] = useState(() => {
    try {
      return localStorage.getItem(HISTORY_KEY) === 'shown';
    } catch {
      return false;
    }
  });
  const set = (on: boolean) => {
    setShown(on);
    try {
      localStorage.setItem(HISTORY_KEY, on ? 'shown' : 'folded');
    } catch {
      // kept for this visit only
    }
  };
  return [shown, set];
}

// Sessions by what each needs (those that need you first), then their history, folded; what to say when
// there is none. `plain`: one list, latest first, with no groups (a room's moderator's conversations).
export function SessionList({ plain, ...props }: SessionListProps & { plain?: { empty: string } }) {
  const [renaming, setRenaming] = useState<Renaming>();
  const list = { ...props, renaming, setRenaming };
  return plain ? <PlainList empty={plain.empty} {...list} /> : <StateList {...list} />;
}

function PlainList({ sessions, query, empty, ...row }: SessionListProps & TreeProps & { empty: string }) {
  const q = query.trim().toLowerCase();
  const list = [...sessions].filter((s) => !q || plainTitle(s.title).toLowerCase().includes(q) || (s.agent ?? '').toLowerCase().includes(q)).sort((a, b) => b.at - a.at);
  if (!list.length) return <p className="empty">{q ? 'No session matches.' : empty}</p>;
  return <div role="list">{list.map((s) => <SessionTree key={s.id} session={s} {...row} />)}</div>;
}

function StateList({ sessions, query, oldest, historyTool, only, body, ...row }: SessionListProps & TreeProps) {
  const [historyShown, setHistoryShown] = useHistoryShown();
  const [limit, setLimit] = useState(HISTORY_PAGE);
  const looking = !!query.trim();
  const latest = byState(sessions, query, row.now);
  const back = <T,>(list: T[]) => (oldest ? [...list].reverse() : list);
  const { historyCount } = latest;
  const [needsYou, working, done] = [back(latest.needsYou), back(latest.working), back(latest.done)];
  const unread = back(latest.unread);
  const history = back(latest.history.map(([g, list]): [string, Session[]] => [g, back(list)]));
  const open = needsYou.length + unread.length + working.length + done.length;
  if (only === 'open' && !open) return <p className="empty session-none">{looking ? 'None open matches.' : 'Nothing open: start one from the box on Home, with New session.'}</p>;
  // The history alone keeps its head with none listed: its filter is there, and may be what leaves none.
  const emptyHead = only === 'history' && !!historyTool;
  if (!open && !historyCount && !emptyHead) return only ? null : <p className="empty">{looking ? 'No session matches.' : 'No sessions yet: start one with New.'}</p>;
  const unfolded = historyShown || looking || only === 'history';
  // The history's groups, cut to the first `limit` conversations.
  let left = limit;
  const page = history.map(([g, list]): [string, Session[]] => {
    const cut = list.slice(0, Math.max(0, left));
    left -= cut.length;
    return [g, cut];
  }).filter(([, list]) => list.length > 0);
  const tree = (s: Session, needs = false) => <SessionTree key={s.id} session={s} needs={needs} {...row} />;
  const group = (name: string, list: Session[], needs = false) => list.length > 0 && (
    <section className={`session-group${needs ? ' needs-you' : ''}${name === 'Done' ? ' done' : ''}`} aria-label={name}>
      <h2 className="session-group-head"><span>{name}</span><span>{list.length}</span></h2>
      <div role="list">{list.map((s) => tree(s, needs))}</div>
    </section>
  );
  return (
    <>
      {only !== 'history' && group('Needs you', needsYou, true)}
      {only !== 'history' && group('Unread', unread)}
      {only !== 'history' && group('Working', working)}
      {only !== 'history' && group('Done', done)}
      {!only && !open && <p className="empty session-none">{looking ? 'None open matches.' : 'None open: start one with New, or open one from the history.'}</p>}
      {only !== 'open' && (historyCount > 0 || emptyHead) && (
        <section className="session-history" aria-label="History">
          <div className="session-history-bar">
            {only === 'history' ? (
              <h2 className="session-history-head session-history-title"><Icon name="history" size={14} /><span>History</span><span className="session-history-count">{historyCount}</span></h2>
            ) : (
              <button className="session-history-head" aria-expanded={unfolded} disabled={looking} onClick={() => setHistoryShown(!historyShown)}>
                <Icon name="chevron" size={12} /><span>History</span><span className="session-history-count">{historyCount}</span>
              </button>
            )}
            {historyTool}
          </div>
          {body}
          {!body && unfolded && page.map(([name, list]) => (
            <div key={name} className="session-group" role="group" aria-label={name}>
              <h3 className="session-group-head session-subhead">{name}</h3>
              <div role="list">{list.map((s) => tree(s))}</div>
            </div>
          ))}
          {!body && only === 'history' && !historyCount && <p className="empty muted">{looking ? 'No conversation matches.' : 'No conversation here: those you close, and the done ones that leave Current, are kept here.'}</p>}
          {!body && unfolded && historyCount > limit && (
            <button className="session-more" onClick={() => setLimit(limit + HISTORY_PAGE)}>Show {Math.min(HISTORY_PAGE, historyCount - limit)} more</button>
          )}
        </section>
      )}
    </>
  );
}

function SessionTree({ session, child, needs, ...row }: TreeProps & { session: Session; child?: boolean; needs?: boolean }) {
  return (
    <>
      <SessionItem session={session} child={child} needs={needs} {...row} />
      {session.children.map((c) => (
        <SessionTree key={c.id} session={c} child {...row} />
      ))}
      {session.scripts.map((r) => <ScriptItem key={r.id} script={r} onOpen={() => row.onOpen(session)} />)}
      {session.watches.map((w) => <WatchItem key={w.id} watch={w} now={row.now} onOpen={() => row.onOpen(session)} />)}
    </>
  );
}

function SessionItem({ session: s, child, needs, selected: shown, now, projects, marked, onOpen, onRemove, onMove, onDelete, roomPart, rooms, side, renaming, setRenaming }: TreeProps & { session: Session; child?: boolean; needs?: boolean }) {
  const { row } = s;
  const selected = shown === s.id;
  const held = s.held && s.held !== 'manager' ? HELD[s.held] : undefined;
  const live = row && !row.stopped;
  const project = projectOf(s, projects);
  const detail = [s.agent, s.unread ? unreadDetail(s, now) : detailOf(s, now)].filter(Boolean).join(' · ');
  // Its second line: in the sidebar always, elsewhere for the one shown, one that needs you and an unread one; else in its tooltip.
  const full = side || selected || needs || !!s.unread;
  const movable = !child && canMoveToProject(s, projects.length, rooms ?? NO_ROOMS);
  // Only where it can be deleted: never a trash that does nothing.
  const saved = !!s.conversation && canDelete(s).ok;
  const conversation = s.conversation;
  const rename = conversation && (() => setRenaming({ id: conversation.id, title: s.title }));
  if (conversation && renaming?.id === conversation.id) {
    const done = () => setRenaming(undefined);
    return (
      <div className={`session-item renaming${selected ? ' selected' : ''}${child ? ' child' : ''}`} role="listitem">
        <RenameInput title={renaming.title} draft={renaming.draft} onDraft={(draft) => setRenaming({ ...renaming, draft })} onCancel={done}
          onSave={(title) => void bestEffort(renameConversation(conversation.id, title), 'rename').finally(done)} />
      </div>
    );
  }
  return (
    <div className={`session-item${selected ? ' selected' : ''}${child ? ' child' : ''}${needs ? ' needs' : ''}${s.unread ? ' unread' : ''}`} role="listitem">
      <button className="session-main" onClick={() => onOpen(s)} aria-current={selected || undefined}
        title={[!full && detail, row?.parent && `Started by ${row.parentName ?? 'another agent'}`, held?.[1], row?.stopped && 'Stopped: click to go on with it'].filter(Boolean).join('. ') || undefined}>
        <span className="session-title">
          {s.unread ? <UnreadDot /> : !full && <span className={`session-dot ${s.state}`} aria-hidden="true" />}
          {s.pinned && <span className="session-pin"><Icon name="pin" size={12} /></span>}
          <span className="session-title-text">{plainTitle(s.title)}</span>
        </span>
        <span className="session-when">
          {held && <span className="session-held">{held[0]}</span>}
          {marked && project && <span title={project.name}><ProjectMark project={project} small /></span>}
          {ago(s.at, now)}
        </span>
        {full && (
          <span className="session-sub">
            {!(s.unread && isOver(s)) && <span className={`session-dot ${s.state}`} aria-hidden="true" />}
            <span className="session-detail">{detail}</span>
          </span>
        )}
        {s.unread?.text && <span className="session-news" title={s.unread.text}>{s.unread.text}</span>}
        {/* One line: its agent and what it does are still read out (and in its tooltip). */}
        {!full && detail && <span className="session-detail-unseen">{detail}</span>}
        {needs && <span className="session-answer">{s.state === 'waiting' ? 'Answer' : 'Open'}</span>}
      </button>
      {side && (live || row?.stopped || rename || movable || saved || s.goTo) && (
        <span className="session-actions">
          <Popover className="session-more" menu title={`Actions for ${plainTitle(s.title)}`} label={<Icon name="more" />}>
            {(close) => (
              <RowMenu session={s} project={project} projects={projects} movable={movable} saved={saved} close={close}
                question={saved ? deleteQuestion(s, roomPart?.(s)) : ''} onRename={rename} onRemove={onRemove} onMove={onMove} onDelete={onDelete} />
            )}
          </Popover>
        </span>
      )}
      {!side && (live || row?.stopped || rename || movable || saved || s.goTo) && (
        <span className="session-actions">
          {rename && <button className="icon-button" onClick={rename} title="Rename" aria-label={`Rename ${plainTitle(s.title)}`}><Icon name="rename" /></button>}
          {movable && (
            <Popover className="session-move" title="Move to a project" label={<Icon name="folder" />}>
              {(close) => (
                <div className="menu" role="menu" aria-label="Move to">
                  {projects.map((p) => (
                    <button key={p.id} role="menuitemradio" aria-checked={project?.id === p.id} className="menu-option" onClick={() => { onMove(s, p.id); close(); }}>
                      <ProjectMark project={p} small /> {p.name}
                    </button>
                  ))}
                  <button role="menuitemradio" aria-checked={!project} className="menu-option" onClick={() => { onMove(s, undefined); close(); }}>No project</button>
                </div>
              )}
            </Popover>
          )}
          {s.goTo?.map((to, i) => <button key={i} className="icon-button" onClick={() => void goToTab(to.tabId)} title={goToLabel(to)} aria-label={goToLabel(to)}><Icon name="goTo" /></button>)}
          {live && (isBusy(row) ? (
            <InlineConfirm question="Stop this agent and close its session?" action="Close" onConfirm={() => onRemove(s)}>
              {(ask) => <CloseButton onClick={ask} disabled={row.removing} />}
            </InlineConfirm>
          ) : (
            <CloseButton onClick={() => onRemove(s)} disabled={row.removing} />
          ))}
          {row?.stopped && <CloseButton onClick={() => onRemove(s)} />}
          {saved && (
            <TrashButton title={plainTitle(s.title)} question={deleteQuestion(s, roomPart?.(s))} disabled={row?.removing} onDelete={() => onDelete(s)} />
          )}
        </span>
      )}
    </div>
  );
}

// Delete, the same button twice: the first click arms it (red, saying what deleting does), the second
// deletes. Leaving it, by pointer, focus or Escape, puts it back (closing its menu, too: it is gone).
function useArmed(onDelete: () => void) {
  const [armed, setArmed] = useState(false);
  const handlers = {
    onClick: () => {
      setArmed(!armed);
      if (armed) onDelete();
    },
    onBlur: () => setArmed(false),
    onMouseLeave: () => setArmed(false),
    onKeyDown: (e: KeyboardEvent<HTMLElement>) => {
      if (e.key !== 'Escape' || !armed) return;
      e.stopPropagation(); // not the panel or menu around it
      setArmed(false);
    },
  };
  return [armed, handlers] as const;
}

// A session's trash, in the big lists.
function TrashButton({ title, question, disabled, onDelete }: { title: string; question: string; disabled?: boolean; onDelete: () => void }) {
  const [armed, handlers] = useArmed(onDelete);
  const button = (
    <button className={`icon-button session-trash${armed ? ' armed' : ''}`} disabled={disabled}
      title={armed ? `${question} Click again to delete.` : 'Delete this session and its conversation from the history'}
      aria-label={armed ? `Confirm: delete ${title}` : `Delete ${title}`} {...handlers}>
      <LucideIcon node={Trash2} size={14} />
    </button>
  );
  // One box either way, so the button stays the same one: named by the question while armed.
  return <span role={armed ? 'group' : undefined} aria-label={armed ? question : undefined} style={{ display: 'contents' }}>{button}</span>;
}

// A sidebar row's ⋯ menu: the actions that apply to it, each named. Move to a project shows the projects in
// its place; Close asks first while the agent works or waits; Delete is armed by a first click.
function RowMenu({ session: s, project, projects, movable, saved, question, close, onRename, onRemove, onMove, onDelete }: {
  session: Session; project: Project | undefined; projects: readonly Project[]; movable: boolean; saved: boolean; question: string;
  close: () => void; onRename?: () => void; onRemove: (s: Session) => void; onMove: (s: Session, projectId: string | undefined) => void; onDelete: (s: Session) => void;
}) {
  const { row } = s;
  const live = row && !row.stopped;
  const title = plainTitle(s.title);
  const [moving, setMoving] = useState(false);
  const [armed, armedHandlers] = useArmed(() => {
    close();
    onDelete(s);
  });
  const menu = useRef<HTMLDivElement>(null);
  // Above its ⋯ when there is no room for it under it, in the sidebar's list; on the projects, their first.
  useLayoutEffect(() => {
    if (moving) menu.current?.querySelector<HTMLElement>('[role^="menuitem"]')?.focus();
    const panel = menu.current?.closest<HTMLElement>('.popover-panel');
    const list = panel?.closest<HTMLElement>('.manager-list');
    if (!panel?.parentElement || !list) return;
    panel.classList.remove('above');
    const at = panel.getBoundingClientRect();
    const box = list.getBoundingClientRect();
    if (at.bottom > box.bottom && panel.parentElement.getBoundingClientRect().top - box.top > at.height) panel.classList.add('above');
  }, [moving]);
  if (moving) {
    return (
      <div className="menu" role="menu" aria-label="Move to" ref={menu}>
        {projects.map((p) => (
          <button key={p.id} role="menuitemradio" aria-checked={project?.id === p.id} className="menu-option" onClick={() => { onMove(s, p.id); close(); }}>
            <ProjectMark project={p} small /> {p.name}
          </button>
        ))}
        <button role="menuitemradio" aria-checked={!project} className="menu-option" onClick={() => { onMove(s, undefined); close(); }}>No project</button>
      </div>
    );
  }
  const remove = () => {
    close();
    onRemove(s);
  };
  const conversation = s.conversation?.id;
  const closeItem = (onClick: () => void) => (
    <button role="menuitem" className="menu-option" onClick={onClick} disabled={row?.removing} title="Close this session here (its conversation stays in the history)">
      <Icon name="close" /> Close
    </button>
  );
  return (
    <div className="menu session-menu" role="menu" aria-label={`Actions for ${title}`} ref={menu}>
      {onRename && (
        <button role="menuitem" className="menu-option" onClick={() => { close(); onRename(); }}>
          <Icon name="rename" /> Rename
        </button>
      )}
      {movable && (
        <button role="menuitem" className="menu-option" aria-haspopup="menu" onClick={() => setMoving(true)}>
          <Icon name="folder" /> Move to a project
        </button>
      )}
      {s.goTo?.map((to, i) => (
        <button key={i} role="menuitem" className="menu-option" onClick={() => { close(); void goToTab(to.tabId); }}>
          <Icon name="goTo" /> {goToLabel(to)}
        </button>
      ))}
      {conversation !== undefined && (
        <button role="menuitem" className="menu-option" onClick={() => { close(); void bestEffort((s.unread ? markRead : markUnread)(conversation), 'read-marks'); }}>
          <LucideIcon node={s.unread ? MailOpen : Mail} size={14} /> {s.unread ? 'Mark as read' : 'Mark as unread'}
        </button>
      )}
      {live && (isBusy(row) ? (
        <InlineConfirm question="Stop this agent and close its session?" action="Close" onConfirm={remove}>
          {(ask) => closeItem(ask)}
        </InlineConfirm>
      ) : closeItem(remove))}
      {row?.stopped && closeItem(remove)}
      {saved && (
        // Named by the question while armed, as the trash of the big lists.
        <div role={armed ? 'group' : undefined} aria-label={armed ? question : undefined} style={{ display: 'contents' }}>
          <button role="menuitem" className={`menu-option session-trash-item${armed ? ' armed' : ''}`} disabled={row?.removing}
            aria-label={armed ? `Confirm: delete ${title}` : `Delete ${title}`}
            title={armed ? undefined : 'Delete this session and its conversation from the history'} {...armedHandlers}>
            <LucideIcon node={Trash2} size={14} />
            {armed ? <span className="session-trash-ask">{question} <strong>Click again to delete.</strong></span> : 'Delete'}
          </button>
        </div>
      )}
    </div>
  );
}

const CloseButton = ({ onClick, disabled }: { onClick: () => void; disabled?: boolean }) => (
  <button className="icon-button" onClick={onClick} disabled={disabled} title="Close this session here (its conversation stays in the history)" aria-label="Close">
    <Icon name="close" />
  </button>
);

function ScriptItem({ script: r, onOpen }: { script: ScriptEntry; onOpen: () => void }) {
  return (
    <div className="session-item child watch" role="listitem">
      <button className="session-main" onClick={onOpen} title={r.asks ? `The script of ${r.tool} waits for you: open its session to answer` : `The script of ${r.tool} runs in the background and ${r.wake}`}>
        <span className="session-title"><Icon name="watch" size={12} /> Script: {r.tool}</span>
        <span className="session-when" />
        <span className="session-sub">
          <span className={`session-dot ${r.asks ? 'waiting' : 'script'}`} aria-hidden="true" />
          <span className="session-detail">{[r.asks ? 'Waiting for you' : !r.at && 'Running', r.at, !r.asks && r.wake].filter(Boolean).join(' · ')}</span>
        </span>
      </button>
    </div>
  );
}

function WatchItem({ watch, now, onOpen }: { watch: WatchEntry; now: number; onOpen: () => void }) {
  return (
    <div className="session-item child watch" role="listitem">
      <button className="session-main" onClick={onOpen} title={`Watching "${watch.title}" until ${watch.condition}`}>
        <span className="session-title"><Icon name="watch" size={12} /> Watch: {watch.condition}</span>
        <span className="session-when" />
        <span className="session-sub">
          <span className="session-dot watching" aria-hidden="true" />
          <span className="session-detail">{`${left(watch.expiresAt - now)} left · ${watch.title}`}</span>
        </span>
      </button>
    </div>
  );
}

const STATE_TEXT: Partial<Record<SessionState, string>> = { new: 'New', saved: 'Saved', script: 'Running a script', watching: 'Watching a tab', stopped: 'Stopped' };

export const UnreadDot = () => <span className="session-dot unread" role="img" aria-label="Unread" />;

// Nothing goes on in it: what happened is the state it is in.
const isOver = (s: Session) => (s.state === 'done' || s.state === 'saved' || s.state === 'stopped') && !s.row?.status?.stepLimit;

// The same of an unread one: that it finished, or failed; at work again (or at its step limit), what it does now.
export function unreadDetail(s: Session, now: number): string {
  if (!isOver(s)) return detailOf(s, now);
  return [s.unread?.failed ? 'Failed' : 'Finished · unread', hostOfSession(s)].filter(Boolean).join(' · ');
}

// The site it works on, as far as known.
function hostOfSession({ row, conversation }: Session): string | undefined {
  if (row && !row.stopped && row.tabId === undefined) return 'no page'; // an agent started with none, until it opens a tab
  return webHostOf((row && !row.stopped ? row.status?.url : undefined) ?? row?.url ?? conversation?.site);
}

// What the session does now (its chat's status), or what it is.
export function detailOf(s: Session, now: number): string {
  const { row } = s;
  // Its turn is over: what waits is a script of it.
  if (s.state === 'waiting' && row?.status?.state !== 'waiting') return 'A script waits for you';
  if (row && !row.stopped && row.status) {
    const said = s.state === 'script' ? '' : nowText(row.status, now);
    const host = row.tabId === undefined ? 'no page' : webHostOf(row.status.url); // an agent started with none, until it opens a tab
    if (s.state === 'working' || s.state === 'waiting' || s.state === 'failed') return said;
    return [said || STATE_TEXT[s.state], host].filter(Boolean).join(' · ');
  }
  const host = row && !row.stopped && row.tabId === undefined ? 'no page' : webHostOf(row?.url ?? s.conversation?.site);
  return [STATE_TEXT[s.state], host].filter(Boolean).join(' · ');
}

// When it was last touched: "now", minutes or hours ago, "Yesterday", else the date.
export function ago(at: number, now: number): string {
  const m = Math.floor((now - at) / 60_000);
  if (m < 1) return 'now';
  if (m < 60) return `${m} min`;
  if (m < 24 * 60 && new Date(at).getDate() === new Date(now).getDate()) return `${Math.floor(m / 60)} h`;
  const day = new Date(now).setHours(0, 0, 0, 0);
  if (at >= day - 86_400_000) return 'Yesterday';
  return new Date(at).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

const left = (ms: number) => {
  const m = Math.max(0, Math.ceil(ms / 60_000));
  return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${m % 60} min`;
};
