// What an agent did for a message of the channel, behind icons: a small bar on the message under the pointer (or
// with the focus), with its thoughts, its tools and what the message can do. What it did opens floating over the
// channel, which stays as it is. Of its run while its chat is here, else of its saved conversation, read once the
// message is pointed at.
import { useContext, useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import { bestEffort } from '../../core/errors';
import type { Message } from '../../core/types';
import { plural } from '../../core/util';
import { loadConversation } from '../../history/store';
import type { Runs, ToldRun } from '../../manager/runs';
import { answersOf } from '../../rooms/answers';
import { isAtWork, type RoomTask } from '../../rooms/board';
import { messagesOf } from '../../rooms/channel';
import { lastTurn, stepsIn, type Step } from '../../rooms/steps';
import { Icon } from '../../ui/chat-icons';
import { ChatViewContext } from '../../ui/ChatMessages';
import { ToolCall } from '../../ui/chat/ToolCallView';
import { CopyIconButton } from '../../ui/icons';
import { useDismiss } from '../../ui/MenuButton';

const GAP = 10; // px kept between the floating steps and the list's edge
const ROOM_WANTED = 220; // px: with less than this below, it opens above when there is more there
const HEIGHT = { min: 120, max: 380 };

type Kind = 'thought' | 'tool';

interface Props {
  task: RoomTask;
  runs: Runs;
  answer?: number; // which of the task's answers (rooms/answers); none: what it does now
  near: boolean; // its message is pointed at, or has the focus
  text?: string; // the message's, to copy
  onOpen?: () => void; // its session
  children?: ReactNode; // more buttons
}

// The conversation as saved, read once `wanted`.
function useSaved(conversationId: string | undefined, updatedAt: number | undefined, wanted: boolean): Message[] | undefined {
  const [saved, setSaved] = useState<Message[]>();
  useEffect(() => {
    if (!wanted || !conversationId) return undefined;
    let current = true;
    void bestEffort(loadConversation(conversationId), 'room-channel').then((c) => { if (current) setSaved(c?.history ?? []); });
    return () => { current = false; };
  }, [wanted, conversationId, updatedAt]);
  return saved;
}

function StepList({ steps, running }: { steps?: Step[]; running: boolean }) {
  if (!steps) return <p className="muted">Reading…</p>;
  if (!steps.length) return <p className="muted">{running ? 'Nothing yet.' : 'Nothing kept of it.'}</p>;
  return steps.map((s) => (s.kind === 'thought' ? <div key={s.id} className="channel-thought"><Icon name="thought" size={12} /><span>{s.text}</span></div>
    : <ToolCall key={s.id} id={s.id} name={s.call.name} args={s.call.args} result={s.result} running={running && !s.result} />));
}

// What an agent did for a message of the user's, all it was asked for it: as it goes, or once done.
export function AgentSteps({ tasks, runs }: { tasks: RoomTask[]; runs: Runs }) {
  const last = tasks.at(-1)!;
  const run = useSyncExternalStore(runs.subscribe, () => (last.row ? runs.get(last.row) : undefined));
  const saved = useSaved(last.conversationId, last.updatedAt, !run);
  const hidden = useContext(ChatViewContext).reasoning === 'hidden';
  const all = run?.messages ?? (last.conversationId ? saved : []);
  const steps = all && tasks.flatMap((t) => {
    const live = isAtWork(t) && run?.working ? run.live : [];
    const own = stepsIn(messagesOf(t, all), live.length && !answersOf(t).length ? live : []);
    // Taken up again after it answered: the turn it is on too.
    const again = isAtWork(t) && run?.working && answersOf(t).length ? stepsIn(lastTurn(all), live) : [];
    return [...own.map((s) => ({ ...s, id: `${t.n}-${s.id}` })), ...again.map((s) => ({ ...s, id: `${t.n}+${s.id}` }))];
  });
  return <StepList steps={steps?.filter((s) => !hidden || s.kind !== 'thought')} running={tasks.some(isAtWork)} />;
}

// What the moderator thought and did for one: its turns there in its conversation.
export function ModeratorSteps({ run, turn, working }: { run?: ToldRun; turn: { from: number; to: number }; working: boolean }) {
  const hidden = useContext(ChatViewContext).reasoning === 'hidden';
  const steps = run && stepsIn(run.messages.slice(turn.from, turn.to), working ? run.live : []);
  return <StepList steps={steps?.filter((s) => !hidden || s.kind !== 'thought')} running={working} />;
}

export function MessageBar({ task, runs, answer, near, text, onOpen, children }: Props) {
  const run = useSyncExternalStore(runs.subscribe, () => (task.row ? runs.get(task.row) : undefined));
  const [shown, setShown] = useState<Record<Kind, boolean>>({ thought: false, tool: false });
  const [place, setPlace] = useState({ up: false, height: HEIGHT.max });
  const box = useRef<HTMLDivElement>(null);
  const thoughtsHidden = useContext(ChatViewContext).reasoning === 'hidden';
  const { conversationId, updatedAt } = task;
  const open = shown.thought || shown.tool;
  const now = answer === undefined;
  const saved = useSaved(conversationId, updatedAt, (near || open) && !now && !run);
  const steps = useMemo(() => {
    if (now) return run?.working ? stepsIn(lastTurn(run.messages), run.live) : [];
    const all = run?.messages ?? saved;
    return all && stepsIn(messagesOf(task, all, answer));
  }, [now, run, saved, task, answer]);
  const close = () => setShown({ thought: false, tool: false });
  useDismiss(box, open, (by) => {
    if (by === 'escape') box.current?.querySelector<HTMLElement>('[aria-expanded="true"]')?.focus();
    close();
  });

  const has = !!run || !!conversationId;
  const kinds: Kind[] = !has ? [] : thoughtsHidden ? ['tool'] : ['thought', 'tool'];
  const countOf = (kind: Kind) => steps?.filter((s) => s.kind === kind).length;
  const toggle = (kind: Kind) => {
    const list = box.current?.closest('.channel-log')?.getBoundingClientRect();
    const bar = box.current?.firstElementChild?.getBoundingClientRect();
    if (!open && list && bar) {
      const below = list.bottom - bar.bottom - GAP;
      const above = bar.top - list.top - GAP;
      const up = below < ROOM_WANTED && above > below;
      setPlace({ up, height: Math.max(HEIGHT.min, Math.min(HEIGHT.max, up ? above : below)) });
    }
    setShown((s) => ({ ...s, [kind]: !s[kind] }));
  };
  const listed = steps?.filter((s) => shown[s.kind]);
  return (
    <div className={`channel-tools${open ? ' open' : ''}`} ref={box}>
      <div className="channel-bar" role="group" aria-label={`Message of ${task.agentName}`}>
        {kinds.map((kind) => {
          const n = countOf(kind);
          if (n === 0) return null;
          const label = `${n === undefined ? (kind === 'thought' ? 'Thoughts' : 'Tools') : plural(n, kind)} of ${task.agentName}`;
          return <button key={kind} className="icon-button" aria-expanded={shown[kind]} title={label} aria-label={label} onClick={() => toggle(kind)}><Icon name={kind} />{n}</button>;
        })}
        {children}
        {text && <CopyIconButton text={text} label="Copy the message" />}
        {onOpen && <button className="icon-button" onClick={onOpen} title="Open its session" aria-label="Open its session"><Icon name="goTo" /></button>}
      </div>
      {open && (
        <div className={`channel-steps${place.up ? ' up' : ''}`} style={{ maxHeight: place.height }} role="region" aria-label={`What ${task.agentName} did`} tabIndex={0}>
          <StepList steps={listed} running={now} />
        </div>
      )}
    </div>
  );
}
