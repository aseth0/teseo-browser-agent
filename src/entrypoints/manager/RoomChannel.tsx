// A room as a channel (rooms/channel): one timeline of what the user and the agents say, each with its face and
// name. What is written in the box goes straight to the agents it names with @, else each agent is asked whether it
// would answer (rooms/poll) and the room's moderator (its chat, hidden, at work) coordinates them. Under the message, a
// chip for each (RoomChips): whether it wants to answer, then how it goes and what it does. A task is a thread: under its agent's answer,
// opened beside the timeline (or from the list of threads), where a reply reaches its agent (a comment on the
// board). What an agent did is behind its message's icons (RoomSteps), live while it works; what one asks the user
// is answered here. A message for it from Home's box is said here once it shows (`first`).
import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type FormEvent, type KeyboardEvent, type ReactNode } from 'react';
import type { AgentProfile } from '../../agents/profiles';
import type { Votes } from '../../core/types';
import { plural } from '../../core/util';
import type { CardAnswer } from '../../manager/protocol';
import type { Runs } from '../../manager/runs';
import { panelRowOf, type Row } from '../../manager/rows';
import { EMPTY_BOARD, MODERATOR, USER, isOpen, type Board, type RoomTask } from '../../rooms/board';
import { channelOf, threadOf, type ChannelPost } from '../../rooms/channel';
import { mentionsIn } from '../../rooms/board';
import { roomAgents } from '../../rooms/moderator';
import type { Room } from '../../rooms/store';
import { Icon } from '../../ui/chat-icons';
import { Markdown } from '../../ui/Markdown';
import { useStableCallback } from '../../ui/useStableCallback';
import type { Confirmation } from '../sidepanel/agent-state';
import { AskingCards } from '../sidepanel/started-under';
import { STATE_LABEL, boardActions, taskShown } from './RoomBoard';
import { RoomChips } from './RoomChips';
import { AgentFace } from './RoomParts';
import { MessageBar } from './RoomSteps';

const SHOWN_AT_FIRST = 60; // posts of the timeline drawn, the latest: the rest once asked for
const NEAR_END = 80; // px from the end at which the timeline follows what comes

const timeOf = (at: number) => (at ? new Date(at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : '');
const dayOf = (at: number) => new Date(at).toLocaleDateString([], { weekday: 'long', day: 'numeric', month: 'long' });

const EVENT_TEXT: Record<NonNullable<ChannelPost['event']>, string> = {
  declined: 'This is not mine to do.',
  blocked: 'I cannot go on without you.',
  failed: 'My run ended in an error.',
  stopped: 'was stopped by you',
  hung: 'has taken no step for a while',
  unmet: 'was not started: none of those it waited for answered',
  handovers: 'was named but not started: agents have handed over as many times as this room allows. Name it yourself to go on.',
};

// `bar`: its icons (RoomSteps), told whether the pointer or the focus is on it.
function Post({ face, name, at, bar, children }: { face: ReactNode; name: string; at?: number; bar?: (near: boolean) => ReactNode; children: ReactNode }) {
  const [near, setNear] = useState(false);
  return (
    <article className="channel-post" aria-label={`${name}${at ? `, ${timeOf(at)}` : ''}`} onPointerEnter={() => setNear(true)} onPointerLeave={() => setNear(false)} onFocus={() => setNear(true)}>
      {face}
      <div className="channel-post-main">
        <div className="channel-post-head"><b>{name}</b>{!!at && <time className="muted" dateTime={new Date(at).toISOString()}>{timeOf(at)}</time>}</div>
        {children}
      </div>
      {bar?.(near)}
    </article>
  );
}

// The agent being named where the caret is: what is typed after its @, and where that starts.
function naming(text: string, caret: number): { at: number; typed: string } | undefined {
  const m = /(?:^|[^\w@])@([^@\n]{0,40})$/.exec(text.slice(0, caret));
  return m ? { at: caret - m[1]!.length, typed: m[1]!.toLowerCase() } : undefined;
}

// A box to write in: Enter sends, Shift+Enter starts a line, @ offers the room's agents. `foot` is told the text.
function Composer({ label, foot, members, disabled, onSend }: { label: string; foot: (text: string) => ReactNode; members: AgentProfile[]; disabled?: (text: string) => boolean; onSend: (text: string) => void }) {
  const [text, setText] = useState('');
  const [caret, setCaret] = useState(0);
  const [picked, setPicked] = useState(0);
  const [closed, setClosed] = useState(false); // Escape: until the text changes
  const box = useRef<HTMLTextAreaElement>(null);
  const goTo = useRef<number>(undefined); // where the caret goes once a name was taken
  const id = useId();
  const name = closed ? undefined : naming(text, caret);
  const offered = name ? members.filter((a) => a.name.toLowerCase().startsWith(name.typed)).slice(0, 8) : [];
  const on = Math.min(picked, offered.length - 1);
  const off = !text.trim() || !!disabled?.(text);
  const send = (e: FormEvent) => {
    e.preventDefault();
    if (off) return;
    onSend(text.trim());
    setText('');
    setCaret(0);
  };
  const pick = (a: AgentProfile) => {
    if (!name) return;
    const before = `${text.slice(0, name.at)}${a.name} `;
    setText(before + text.slice(caret).trimStart());
    setCaret(before.length);
    setClosed(true);
    goTo.current = before.length;
  };
  // After the name taken, before another key is read: placed any later, it would mix up what is typed meanwhile.
  useLayoutEffect(() => {
    if (goTo.current === undefined) return;
    box.current?.focus();
    box.current?.setSelectionRange(goTo.current, goTo.current);
    goTo.current = undefined;
  }, [text]);
  const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.nativeEvent.isComposing) return;
    if (offered.length) {
      const step = e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0;
      if (step) setPicked((on + step + offered.length) % offered.length);
      else if (e.key === 'Escape') setClosed(true);
      // A name typed whole is sent as it is.
      else if (e.key === 'Tab' || (e.key === 'Enter' && !e.shiftKey && offered[on]!.name.toLowerCase() !== name!.typed)) pick(offered[on]!);
      if (step || e.key === 'Escape' || e.key === 'Tab' || (e.key === 'Enter' && !e.shiftKey && offered[on]!.name.toLowerCase() !== name!.typed)) {
        e.preventDefault();
        e.stopPropagation();
        return;
      }
    }
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      e.currentTarget.form?.requestSubmit();
    }
  };
  return (
    <form className="channel-box" onSubmit={send}>
      {offered.length > 0 && (
        <ul className="channel-names" role="listbox" id={id} aria-label="Agents of the room">
          {offered.map((a, i) => (
            <li key={a.id} id={`${id}-${i}`} role="option" aria-selected={i === on} onMouseDown={(e) => { e.preventDefault(); pick(a); }} onMouseEnter={() => setPicked(i)}>
              <AgentFace agent={a} size={20} /><b>{a.name}</b><span className="muted">{a.description}</span>
            </li>
          ))}
        </ul>
      )}
      <textarea ref={box} rows={2} value={text} aria-label={label} placeholder={label} aria-controls={offered.length ? id : undefined} aria-activedescendant={offered.length ? `${id}-${on}` : undefined}
        onChange={(e) => { setText(e.target.value); setCaret(e.target.selectionStart); setPicked(0); setClosed(false); }}
        onSelect={(e) => setCaret(e.currentTarget.selectionStart)} onKeyDown={onKeyDown} />
      <div className="channel-box-foot"><span className="muted">{foot(text)}</span><button className="primary" type="submit" disabled={off}>Send</button></div>
    </form>
  );
}

const namesOf = (agents: AgentProfile[]) => agents.map((a, i) => <span key={a.id}>{i > 0 && (i === agents.length - 1 ? ' and ' : ', ')}<b>{a.name}</b></span>);

// Keeps a scrolled list at its end while the user is there: what comes shows, and who reads further up stays.
function useFollow(sig: string) {
  const ref = useRef<HTMLDivElement>(null);
  const atEnd = useRef(true);
  useEffect(() => {
    if (atEnd.current && ref.current) ref.current.scrollTop = ref.current.scrollHeight;
  }, [sig]);
  const onScroll = () => {
    const el = ref.current;
    if (el) atEnd.current = el.scrollHeight - el.scrollTop - el.clientHeight < NEAR_END;
  };
  return { ref, onScroll, toEnd: () => { atEnd.current = true; } };
}

interface Props {
  room: Room;
  board?: Board;
  rows: Row[];
  agents: AgentProfile[];
  runs: Runs;
  moderatorRow: string; // its row's key
  polling: number; // the messages its agents are being asked about: who would answer
  cards: Record<string, Confirmation[]>;
  onAnswer: (row: string, answer: CardAnswer) => void;
  onOpenRow: (key: string) => void;
  onStopRow: (key: string) => void;
  onSay: (text: string, voted: (votes: Votes) => void) => Promise<string | undefined>; // what went wrong, if it did
  first?: string; // written on Home's box for this room: said here once it shows, as if written here
  onFirst?: () => void; // it was
  threads: boolean; // the list of threads shows
  onThreads: (on: boolean) => void;
  onModeratorChat: () => void;
  onNewConversation: () => void;
}

export function RoomChannel({ room, board = EMPTY_BOARD, rows, agents, runs, moderatorRow, polling, cards, onAnswer, onOpenRow, onStopRow, onSay, first, onFirst, threads, onThreads, onModeratorChat, onNewConversation }: Props) {
  const [all, setAll] = useState(false);
  const [thread, setThread] = useState<number>();
  // What was written here and its chat has not sent yet: by how many messages it will have sent once it has.
  const [sent, setSent] = useState<{ text: string; by: number; votes?: Votes }[]>([]);
  const [error, setError] = useState<string>();
  const run = useSyncExternalStore(runs.subscribe, () => runs.get(moderatorRow));
  const moderator = rows.find((r) => r.key === moderatorRow && !r.stopped);
  const status = moderator?.status;
  const mod = moderator && panelRowOf(moderator);
  const messages = run?.messages;
  const posts = useMemo(() => channelOf(board, messages ?? [], status?.turnStartedAt, run?.working), [board, messages, status?.turnStartedAt, run?.working]);
  const shownPosts = all ? posts : posts.slice(-SHOWN_AT_FIRST);
  const told = status?.given ?? 0;
  const waiting = sent.filter((s) => s.by > told);
  const asking = board.tasks.filter((t) => t.row && taskShown(t, rows) === 'waiting');
  const modAsks = status?.state === 'waiting' ? cards[moderatorRow] ?? [] : [];
  const working = board.tasks.filter((t) => taskShown(t, rows) === 'working');
  const queued = board.tasks.filter((t) => t.state === 'pending');
  const members = roomAgents(room, agents);
  const namedIn = (text: string) => members.filter((a) => mentionsIn(text, members).includes(a.id));
  // At work on its first answer: a message to come in the channel. On a later one, in its thread.
  const coming = working.filter((t) => !posts.some((p) => p.task === t.n && p.answer !== undefined));
  const [opened, setOpened] = useState<{ post: string; who: string }>(); // the chip whose steps show
  const lastAsked = waiting.length ? undefined : posts.findLast((p) => p.by === USER);
  // Its chip may be far up: one of an earlier message, or none.
  const chipFar = (t: RoomTask) => !lastAsked?.tasks?.includes(t.n);
  const log = useFollow(`${posts.length}|${waiting.length}|${working.length}|${asking.length}|${modAsks.length}|${opened?.post}${opened?.who}`);
  const act = boardActions(room, agents);
  const taskOf = (n: number | undefined) => board.tasks.find((t) => t.n === n);
  const live = (t: RoomTask) => !!t.row && rows.some((r) => r.key === t.row && !r.stopped);
  const faceOf = (by: string, name: string, size: number) =>
    by === USER ? <span className="channel-you" style={{ width: size, height: size }} aria-hidden="true">You</span>
      : <AgentFace agent={by === MODERATOR ? { name: room.name, icon: room.mark } : agents.find((a) => a.id === by) ?? { name }} size={size} />;

  const say = (text: string) => {
    const by = (moderator?.handed ?? 0) + (moderator?.pending?.length ?? 0) + polling + 1;
    if (!namedIn(text).length) setSent((s) => [...s.filter((x) => x.by > told), { text, by }]);
    log.toEnd();
    void onSay(text, (votes) => setSent((s) => s.map((x) => (x.by === by ? { ...x, votes } : x)))).then(setError);
  };
  const sayFirst = useStableCallback((text: string) => {
    onFirst?.();
    say(text);
  });
  useEffect(() => {
    if (first !== undefined) sayFirst(first);
  }, [first, sayFirst]);
  const stop = (t: RoomTask) => {
    if (live(t)) onStopRow(t.row!);
    void act.stop(t.n).then(setError);
  };
  const openOf = (t: RoomTask) => (live(t) ? () => onOpenRow(t.row!) : undefined);

  const threadButton = (n: number, className: string, children: ReactNode) => (
    <button className={`${className}${thread === n ? ' on' : ''}`} title="Its thread" aria-expanded={thread === n} onClick={() => openThread(thread === n ? undefined : n)}>{children}</button>
  );
  // A post's thread, once something was said in it: how much. Until then its bar starts it.
  const threadLink = (t: RoomTask) => {
    const said = threadOf(t);
    return said.length > 0 && threadButton(t.n, 'channel-replies', <><b>{plural(said.length, 'reply', 'replies')}</b> <span className="muted">last at {timeOf(said.at(-1)!.at)}</span></>);
  };
  const toolsOf = (t: RoomTask, p: ChannelPost, inThread: boolean) => (near: boolean) => (
    <MessageBar task={p.answer === undefined ? { ...t, row: undefined, conversationId: undefined } : t} runs={runs} answer={p.answer ?? 0} near={near} text={p.text} onOpen={inThread ? undefined : openOf(t)}>
      {!inThread && !threadOf(t).length && threadButton(t.n, 'icon-button', <><Icon name="comment" /> Reply</>)}
    </MessageBar>
  );
  // An agent at work, as a message still to come in its thread: what it does now, in its bar.
  const livePost = (t: RoomTask) => {
    const tool = rows.find((r) => r.key === t.row)?.status?.lastTool;
    return (
      <Post key={`now${t.n}`} face={faceOf(t.agentId, t.agentName, 24)} name={t.agentName} bar={(near) => <MessageBar task={t} runs={runs} near={near} onOpen={openOf(t)} />}>
        <p className="muted channel-live"><i className="channel-pulse" aria-hidden="true" />Working{tool && <> · <code>{tool}</code></>} <button className="link-button" onClick={() => stop(t)} aria-label={`Stop ${t.agentName}`}>Stop</button></p>
      </Post>
    );
  };
  const openThread = (n: number | undefined) => {
    setThread(n);
    if (n !== undefined) onThreads(false);
  };
  const chipsProps = (post: string) => ({
    board, agents, rows, runs, open: opened?.post === post ? opened.who : undefined, onToggle: (who: string) => setOpened((o) => (o?.post === post && o.who === who ? undefined : { post, who })),
    onStop: stop, onThread: openThread, onOpenRow: openOf, onModeratorChat,
  });
  const chipsOfPost = (p: ChannelPost) => {
    // A message to the moderator: on it while it is its last.
    const mine = p.turn && p.turn.to === messages?.length;
    const deciding = !!mine && !!run?.working;
    return <RoomChips key={`c${p.id}`} {...chipsProps(p.id)} tasks={p.tasks!.flatMap((n) => taskOf(n) ?? [])} votes={p.votes} moderator={p.turn && { turn: p.turn, run, state: !deciding ? 'done' : modAsks.length ? 'waiting' : 'working' }} />;
  };
  const postOf = (p: ChannelPost, inThread = false) => {
    if (p.event === 'stopped' || p.event === 'hung' || p.event === 'handovers' || p.event === 'unmet') return <p key={p.id} className="channel-line muted">{p.name} {EVENT_TEXT[p.event]}</p>;
    const t = taskOf(p.task);
    return (
      <Post key={p.id} face={faceOf(p.by, p.name, inThread ? 24 : 32)} name={p.by === MODERATOR ? room.name : p.name} at={p.at} bar={t && p.by !== USER ? toolsOf(t, p, inThread) : undefined}>
        {p.event && <p>{EVENT_TEXT[p.event]}</p>}
        {p.text && <Markdown text={p.text} />}
        {!inThread && t && threadLink(t)}
      </Post>
    );
  };

  const inThread = taskOf(thread);
  let day = '';
  return (
    <section className={`room-channel${inThread || threads ? ' with-thread' : ''}`} aria-label="Channel">
      <div className="channel-main">
        <div className="channel-log" ref={log.ref} onScroll={log.onScroll}>
          {shownPosts.length < posts.length && <button className="link-button channel-earlier" onClick={() => setAll(true)}>Show {posts.length - shownPosts.length} earlier</button>}
          {!posts.length && !waiting.length && <p className="channel-empty muted">{!moderator || (moderator.conversationId && !run) ? 'Opening…' : members.length ? 'Write what you need: to an agent, naming it with @, or to the room, which picks who answers.' : 'No agent in the room yet: add some in its settings.'}</p>}
          {shownPosts.map((p) => {
            const was = day;
            day = p.at ? dayOf(p.at) : day;
            return [day !== was && <div key={`d${p.id}`} className="channel-day muted">{day}</div>, postOf(p), !!p.tasks && (!!p.turn || p.tasks.length > 0) && chipsOfPost(p)];
          })}
          {waiting.map((s, i) => [
            <Post key={s.by} face={faceOf(USER, 'You', 32)} name="You">
              <Markdown text={s.text} />
              {(i > 0 || (!s.votes && (status?.state === 'working' || status?.state === 'waiting'))) && <p className="muted channel-note">The room picks who answers once it is done with the message before.</p>}
            </Post>,
            // Asked now, or already: until its chat has it.
            (s.votes || (members.length > 1 && i >= waiting.length - polling)) && <RoomChips key={`c${s.by}`} {...chipsProps(`w${s.by}`)} tasks={[]} votes={s.votes} asking={s.votes ? undefined : members} />,
          ])}
          {modAsks.length > 0 && <Post face={faceOf(MODERATOR, room.name, 32)} name={room.name}><AskingCards agent={room.name} confirmations={modAsks} send={(a) => onAnswer(moderatorRow, a)} head={false} /></Post>}
          {asking.map((t) => (
            <Post key={`ask${t.n}`} face={faceOf(t.agentId, t.agentName, 32)} name={t.agentName} bar={(near) => <MessageBar task={t} runs={runs} near={near} onOpen={openOf(t)} />}>
              <p className="muted channel-note">Needs you for: {t.title}</p>
              {cards[t.row!]?.length ? <AskingCards agent={t.agentName} confirmations={cards[t.row!]!} send={(a) => onAnswer(t.row!, a)} head={false} />
                : <button className="link-button" onClick={() => onOpenRow(t.row!)}>Answer in its session</button>}
            </Post>
          ))}
        </div>
        <div className="channel-now" role="status">
          {(mod?.state === 'failed' || (mod?.state === 'waiting' && !modAsks.length)) && <span className="channel-failed">{mod.state === 'failed' ? 'Picking who answers ended in an error.' : 'Picking who answers stopped at its step limit.'} <button className="link-button" onClick={onModeratorChat}>See its chat</button></span>}
          {working.filter((t) => !coming.includes(t) || chipFar(t)).map((t) => (
            <span key={t.n}><i className="channel-pulse" aria-hidden="true" /><b>{t.agentName}</b> {coming.includes(t) ? 'is at work' : <>is answering in <button className="link-button" onClick={() => openThread(t.n)}>its thread</button></>} <button className="link-button" onClick={() => stop(t)} aria-label={`Stop ${t.agentName}`}>Stop</button></span>
          ))}
          {queued.filter(chipFar).map((t) => <span key={t.n}><b>{t.agentName}</b> has yet to start <button className="link-button" onClick={() => stop(t)} aria-label={`Take it back from ${t.agentName}`}>Take back</button></span>)}
          {error && <span className="channel-failed" role="alert">{error}</span>}
        </div>
        <Composer label={`Message ${room.name}`} members={members} disabled={(text) => !moderator && !namedIn(text).length} onSend={say}
          foot={(text) => <>{namedIn(text).length ? <>Goes straight to {namesOf(namedIn(text))}</> : <>No name: <b>the room picks</b> who answers</>} · <button type="button" className="link-button" onClick={onNewConversation}>New conversation</button></>} />
      </div>
      {threads && <ThreadList board={board} rows={rows} face={(t) => faceOf(t.agentId, t.agentName, 24)} onPick={openThread} onClose={() => onThreads(false)} />}
      {!threads && inThread && <Thread key={inThread.n} task={inThread} members={members} post={postOf} shown={STATE_LABEL[taskShown(inThread, rows)]} root={posts.find((p) => p.task === inThread.n && !p.event)} now={working.includes(inThread) ? livePost(inThread) : undefined}
        onReply={(text) => act.comment(inThread.n, text)} onOpen={openOf(inThread)} onStop={isOpen(inThread) ? () => stop(inThread) : undefined} onClose={() => setThread(undefined)} />}
    </section>
  );
}

const byLatest = (board: Board) => [...board.tasks].sort((a, b) => Number(isOpen(b)) - Number(isOpen(a)) || b.updatedAt - a.updatedAt);

// On the room's bar: shows the list of its threads.
export function ThreadsButton({ board = EMPTY_BOARD, on, onToggle }: { board?: Board; on: boolean; onToggle: () => void }) {
  const open = board.tasks.filter(isOpen).length;
  return <button className="room-threads" aria-pressed={on} onClick={onToggle}>Threads{open > 0 && `, ${open} open`}</button>;
}

// Every thread of the room, those still open first.
function ThreadList({ board, rows, face, onPick, onClose }: { board: Board; rows: Row[]; face: (t: RoomTask) => ReactNode; onPick: (n: number) => void; onClose: () => void }) {
  return (
    <aside className="channel-thread" aria-label="Threads">
      <header className="channel-thread-head"><span><b>Threads</b></span><button className="icon-button" onClick={onClose} title="Close the list" aria-label="Close the list"><Icon name="close" size={15} /></button></header>
      <div className="channel-log">
        {!board.tasks.length && <p className="channel-empty muted">No thread yet: each thing an agent is asked starts one.</p>}
        {byLatest(board).map((t) => {
          const shown = taskShown(t, rows);
          const said = threadOf(t).length;
          return (
            <button key={t.n} className="channel-thread-item" onClick={() => onPick(t.n)}>
              {face(t)}
              <span><span className="channel-task-title">{t.title}</span><span className="muted">{t.agentName} · <span className={`room-dot is-${shown}`} aria-hidden="true" /> {STATE_LABEL[shown]}{said > 0 && ` · ${plural(said, 'reply', 'replies')}`}</span></span>
            </button>
          );
        })}
      </div>
    </aside>
  );
}

function Thread({ task, members, root, now, shown, post, onReply, onOpen, onStop, onClose }: { task: RoomTask; members: AgentProfile[]; root?: ChannelPost; now?: ReactNode; shown: string; post: (p: ChannelPost, inThread: boolean) => ReactNode; onReply: (text: string) => Promise<string | undefined>; onOpen?: () => void; onStop?: () => void; onClose: () => void }) {
  const [error, setError] = useState<string>();
  const said = threadOf(task);
  const log = useFollow(`${said.length}|${!!now}`);
  return (
    <aside className="channel-thread" aria-label={`Thread: ${task.title}`}>
      <header className="channel-thread-head">
        <span><b>{task.title}</b><span className="muted">{task.agentName} · {shown}</span></span>
        {onStop && <button onClick={onStop}>Stop</button>}
        {onOpen && <button className="icon-button" onClick={onOpen} title="Open its session" aria-label="Open its session"><Icon name="goTo" size={15} /></button>}
        <button className="icon-button" onClick={onClose} title="Close the thread" aria-label="Close the thread"><Icon name="close" size={15} /></button>
      </header>
      <div className="channel-log" ref={log.ref} onScroll={log.onScroll}>
        {/* In the order it was said: a comment made before its answer comes before it. */}
        {[...(root ? [root] : []), ...said].sort((a, b) => a.at - b.at).map((p) => post(p, true))}
        {now}
        {!root && !said.length && !now && <p className="channel-empty muted">No answer yet.</p>}
      </div>
      {error && <p className="room-action-error" role="alert">{error}</p>}
      <Composer label={`Reply to ${task.agentName}`} members={members} foot={() => (isOpen(task) ? 'It reads it between two of its steps' : 'It takes this up again')} onSend={(text) => { log.toEnd(); void onReply(text).then(setError); }} />
    </aside>
  );
}
