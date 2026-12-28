// The agents this chat's agent started in the background (agent.start: background/started-agents), behind a
// button at the left of the top bar: off while the chat has started none, lit with how many once it has, and
// marked with how many need you (an action to allow, or a question). Its panel lists them, a row per agent:
// clicking a row opens its session (StartedChat), the row of the one shown marked; a row stops its agent while
// it works (asked first, in the row) or takes it out of the list.
// Under a row's dot, its info button: pointing at it (or its focus) shows a card at the top of the panel with
// what that agent is doing (what it waits for, how far it is, its last tool and its task); a click keeps the
// card there until the next one.
// One that asks to allow an action says so in its row ("Asks you"), and each action it asks shows under its
// row folded to one line (StartedAskLine): the tool, what it does, where. A click on the line unfolds it into
// the chat's card for it, whole: each field, the comment, the editing, the answers that last. A plain action
// on a site is answered on the line too (Allow, Deny); one with something to read first (opensUnfolded) only
// unfolds. In the chat the same lines show, each led by who asks (StartedAsks), apart from the chat's own
// cards (cardsBesideStarted). Anything else it asks shows with the chat's cards.
import { useEffect, useRef, useState } from 'react';
import type { Decision } from '../../policy/engine';
import { shortTokens } from '../../ui/Usage';
import type { Confirmation } from './agent-state';
import type { PanelRowState, StartedAgent } from '../../manager/protocol';
import { elapsed } from '../../manager/rows';
import { Icon } from '../../ui/chat-icons';
import { useDismiss } from '../../ui/MenuButton';
import { useSeen } from '../../ui/useSeen';
import { ConfirmCard, opensUnfolded } from './ConfirmCards';

const STATES: PanelRowState[] = ['waiting', 'working', 'failed', 'done', 'stopped'];
const NAMES: Record<PanelRowState, string> = { waiting: 'waiting for you', working: 'working', failed: 'failed', done: 'done', stopped: 'stopped' };

// What a row says its agent is doing: e.g. "browser.click · 7/15 · 1m" while it works.
export function startedText(a: StartedAgent, now: number): string {
  if (a.state === 'waiting') return 'Waiting for you';
  if (a.state === 'failed') return a.error ? `Failed: ${a.error}` : 'Failed';
  if (a.state === 'stopped') return 'Stopped';
  if (a.state === 'done') return 'Done';
  return [a.lastTool?.replaceAll('__', '.'), `${a.step ?? 0}/${a.maxSteps ?? 0}`, elapsed(now - a.since)].filter(Boolean).join(' · ');
}

// What it waits for while it works, and since when: "waiting for the model · 35s".
export const waitingText = (a: StartedAgent, now: number): string =>
  a.state === 'working' && a.stepAt !== undefined ? `${a.on === 'tool' ? 'running its tool' : 'waiting for the model'} · ${elapsed(Math.max(0, now - a.stepAt))}` : '';

// How many of each state, those that need you first.
export const startedCounts = (agents: StartedAgent[]) => STATES.map((state) => ({ state, count: agents.filter((a) => a.state === state).length })).filter((c) => c.count > 0);

type Ask = Extract<Confirmation, { kind: 'action' }>;
const asksOf = (row: string, confirmations: Confirmation[]) => confirmations.filter((c): c is Ask => c.kind === 'action' && c.row === row);
const toolName = (ask: Ask) => ask.tool?.replaceAll('__', '.');

// The chat's own cards: without a listed agent's action to allow, shown as a line under who asks (StartedAsks).
export const cardsBesideStarted = (confirmations: Confirmation[], agents: StartedAgent[]): Confirmation[] =>
  confirmations.filter((c) => !(c.kind === 'action' && c.row !== undefined && agents.some((a) => a.row === c.row)));

// Those that need you: waiting for you, or asking to allow an action.
export const needingYou = (agents: StartedAgent[], confirmations: Confirmation[]): number =>
  agents.filter((a) => a.state === 'waiting' || confirmations.some((c) => c.row === a.row)).length;

// What the button says, pointed at: how many of each state.
export const startedSummary = (agents: StartedAgent[]): string =>
  agents.length ? `Agents started: ${startedCounts(agents).map((c) => `${c.count} ${NAMES[c.state]}`).join(', ')}` : 'Agents started: none in this conversation';

interface Props {
  agents: StartedAgent[];
  current?: string; // the row whose session the chat shows
  onOpen: (agent: StartedAgent) => void;
  onStop: (row: string) => void;
  confirmations: Confirmation[]; // the chat's cards: the actions a row asks show under it
  onRespond: Respond;
}

type Respond = (id: string, decision: Decision, comment?: string, edits?: Record<string, string>) => void;

const CARD_LEAVE_MS = 180; // the pointer may cross from the row to its card

export function StartedButton(props: Props) {
  const { agents, confirmations } = props;
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  useDismiss(ref, open, (by) => {
    setOpen(false);
    if (by === 'escape') button.current?.focus();
  });
  const needs = needingYou(agents, confirmations);
  const shown = open && agents.length > 0; // the last one removed, the panel goes
  const state = needs ? ' needs' : agents.length ? ' lit' : '';
  const title = `${startedSummary(agents)}${needs ? ` (${needs} ${needs === 1 ? 'needs' : 'need'} you)` : ''}`;
  return (
    <div className="popover started-button" ref={ref}>
      <button ref={button} className={`icon-button${state}`} disabled={!agents.length} title={title} aria-label={title} aria-expanded={shown} onClick={() => setOpen(!open)}>
        <Icon name="agent" size={16} />
        {agents.length > 0 && <span className="started-button-count">{agents.length}</span>}
        {needs > 0 && <span className="started-button-mark" aria-hidden="true">{needs}</span>}
      </button>
      {shown && (
        <div className="popover-panel started-pop" role="group" aria-label="Agents started in the background">
          <div className="started-pop-head">
            <span className="started-label">Agents started</span>
            {startedCounts(agents).map((c) => (
              <span key={c.state} className="started-count" title={`${c.count} ${NAMES[c.state]}`}>
                <span className={`session-dot ${c.state}`} />
                {c.count}
              </span>
            ))}
          </div>
          {/* Opening a session closes the panel: the chat shows it. */}
          <StartedList {...props} onOpen={(a) => { setOpen(false); props.onOpen(a); }} />
          <div className="started-pop-foot muted small">Click a row to open its session</div>
        </div>
      )}
    </div>
  );
}

// The rows, and the card of the one pointed at over them.
function StartedList({ agents, current, onOpen, onStop, confirmations, onRespond }: Props) {
  // The row whose card shows: its info button pointed at or focused, and for a moment after (to reach the
  // card); or kept by a click on that button (`pinned`), until the next click on it.
  const [carded, setCarded] = useState<string>();
  const [pinned, setPinned] = useState<string>();
  const leaving = useRef<ReturnType<typeof setTimeout>>(undefined);
  const card = (row: string | undefined) => {
    clearTimeout(leaving.current);
    if (row !== undefined) setCarded(row);
    else leaving.current = setTimeout(() => setCarded(undefined), CARD_LEAVE_MS);
  };
  useEffect(() => () => clearTimeout(leaving.current), []);
  const [stopping, setStopping] = useState<string>();
  const [now, setNow] = useState(() => Date.now());
  const working = agents.some((a) => a.state === 'working');
  useEffect(() => {
    if (!(working || carded || pinned)) return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [working, carded, pinned]);
  const shown = carded ?? pinned;
  return (
    <>
      {agents.filter((a) => a.row === shown).map((a) => (
        <StartedCard key={a.row} agent={a} now={now} asks={confirmations.filter((c) => c.row === a.row)}
          onStop={() => (a.state === 'working' || a.state === 'waiting' ? setStopping(a.row) : onStop(a.row))} onEnter={() => card(a.row)} onLeave={() => card(undefined)} />
      ))}
      <ul className="started-list">
        {agents.map((a) => {
          const asks = asksOf(a.row, confirmations);
          return (
          <li key={a.row} className={`started-row${a.row === current ? ' here' : ''}${a.conversation && a.row !== current ? ' opens' : ''}${asks.length ? ' asking' : ''}`} aria-current={a.row === current || undefined}
            onClick={() => a.conversation && a.row !== current && onOpen(a)}>
            <span className={`session-dot ${a.state}`} aria-hidden="true" />
            {/* The row's own button, for the keyboard: its click is the row's. */}
            <button className="started-title started-open" disabled={!a.conversation} aria-label={a.row === current ? `${a.agent}: ${a.title} (its session is the one shown)` : `Open the session of ${a.agent}: ${a.title}`}>
              <span className="started-agent">{a.agent}</span> · {a.title}
            </button>
            <button className={`started-info${pinned === a.row ? ' on' : ''}`} aria-label={`What ${a.agent} is doing: ${a.title}`} aria-pressed={pinned === a.row} title={pinned === a.row ? 'Hide its card' : 'What it is doing (click to keep it shown)'}
              onMouseEnter={() => card(a.row)} onMouseLeave={() => card(undefined)} onFocus={() => card(a.row)} onBlur={() => card(undefined)}
              onClick={(e) => { e.stopPropagation(); setPinned(pinned === a.row ? undefined : a.row); if (pinned === a.row) setCarded(undefined); }}>
              <Icon name="info" size={12} />
            </button>
            {asks.length
              ? <span className="started-now"><span className="started-asks">Asks you</span>{asks.length > 1 && ` · ${asks.length} actions`}</span>
              : <span className={`started-now ${a.state}`}>{startedText(a, now)}</span>}
            <span className="started-actions" onClick={(e) => e.stopPropagation()}>
              {a.state === 'working' || a.state === 'waiting'
                ? <button className="icon-button" aria-label={`Stop ${a.agent}: ${a.title}`} title="Stop this agent" onClick={() => setStopping(a.row)}>■</button>
                : <button className="icon-button" aria-label={`Remove ${a.agent}: ${a.title}`} title="Remove from this list (its session stays in the history)" onClick={() => onStop(a.row)}>✕</button>}
            </span>
            {stopping === a.row && (a.state === 'working' || a.state === 'waiting') && (
              <span className="started-confirm" role="group" aria-label="Stop this agent?" onClick={(e) => e.stopPropagation()}>
                Stop this agent?
                <button className="danger" onClick={() => { onStop(a.row); setStopping(undefined); }}>Stop</button>
                <button onClick={() => setStopping(undefined)}>Keep</button>
              </span>
            )}
            {asks.length > 0 && (
              <div className="started-row-asks" onClick={(e) => e.stopPropagation()}>
                {asks.map((ask) => <StartedAskLine key={ask.id} agent={a.agent} ask={ask} onRespond={onRespond} />)}
              </div>
            )}
          </li>
          );
        })}
      </ul>
    </>
  );
}

// In the chat itself, the actions its started agents ask to allow: one line each, led by who asks, at the
// end of the chat; the same as under the panel's rows, answered in either.
export function StartedAsks({ agents, confirmations, onRespond }: { agents: StartedAgent[]; confirmations: Confirmation[]; onRespond: Respond }) {
  const lines = agents.flatMap((a) => asksOf(a.row, confirmations).map((ask) => ({ a, ask })));
  if (!lines.length) return null;
  return (
    <div className="started-asks-chat" role="group" aria-label="Agents you started ask you">
      {lines.map(({ a, ask }) => <StartedAskLine key={ask.id} agent={a.agent} ask={ask} onRespond={onRespond} who />)}
    </div>
  );
}

// An action a started agent asks to allow, folded to one line: (who,) the tool, what it does, where. A click on
// it unfolds the chat's card for it, whole. A plain action on a site is answered on the line too; one with
// something to read first (opensUnfolded: code, a long text, a field to edit, a call not a site's) only
// unfolds (Review), so that it is never allowed unread.
export function StartedAskLine({ agent, ask, onRespond, who }: { agent: string; ask: Ask; onRespond: Respond; who?: boolean }) {
  const [open, setOpen] = useState(false);
  const seen = useSeen(); // allowing counts only while the chat is in full view (floating on a page)
  const quick = !opensUnfolded(ask);
  const tool = toolName(ask);
  const what = `${tool ? `${tool} ` : ''}${ask.summary}${ask.host ? ` on ${ask.host}` : ''}`;
  return (
    <div className={`started-ask${open ? ' open' : ''}`} role="group" aria-label={`${agent} asks you`}>
      <div className="started-ask-line">
        <button type="button" className="started-ask-fold" aria-expanded={open} title={what} onClick={() => setOpen(!open)}>
          <span className="started-ask-chev" aria-hidden="true">▸</span>
          {who && <span className="started-ask-who">↳ {agent}</span>}
          {tool && <code className="started-ask-tool">{tool}</code>}
          <span className="started-ask-what">{ask.summary}</span>
          {ask.host && <span className="started-ask-where">· {ask.host}</span>}
        </button>
        {!open && (
          <span className="started-ask-quick">
            {quick ? (
              <>
                <button className="started-answer allow" disabled={!seen} title={seen ? 'Allow it this once' : 'Allowing works only while the chat is in full view'} aria-label={`Allow ${agent}: ${ask.summary}`} onClick={() => onRespond(ask.id, 'allow')}>Allow</button>
                <button className="started-answer" aria-label={`Deny ${agent}: ${ask.summary}`} onClick={() => onRespond(ask.id, 'deny')}>Deny</button>
              </>
            ) : (
              <button className="started-answer review" title="Read it before answering" aria-label={`Review ${agent}: ${ask.summary}`} onClick={() => setOpen(true)}>Review</button>
            )}
          </span>
        )}
      </div>
      {open && <ConfirmCard confirmation={ask} bare onDecide={(d, comment, edits) => onRespond(ask.id, d, comment, edits)} />}
    </div>
  );
}

// What one of them is doing, over the rows: first what it waits for, in words; then how far it is; its last
// tool; its task. What it asks is answered under its row (an action to allow) or in its session (anything
// else: a click on its row).
function StartedCard({ agent: a, now, asks, onStop, onEnter, onLeave }: { agent: StartedAgent; now: number; asks: Confirmation[]; onStop: () => void; onEnter: () => void; onLeave: () => void }) {
  const going = a.state === 'working' || a.state === 'waiting';
  const ask = asks[0];
  const lead = a.state === 'working' ? (waitingText(a, now) || 'working')
    : a.state === 'waiting' ? `waiting for you · ${elapsed(Math.max(0, now - a.since))}`
    : a.state === 'failed' ? (a.error ? `failed: ${a.error}` : 'failed')
    : `${a.state} · ${elapsed(Math.max(0, now - a.since))} ago`;
  const figures = [
    a.state === 'working' && `Step ${a.step ?? 0}/${a.maxSteps ?? 0}`,
    a.state === 'working' && elapsed(Math.max(0, now - a.since)),
    a.calls !== undefined && `${a.calls} tool ${a.calls === 1 ? 'call' : 'calls'}`,
    a.tokens !== undefined && `↑ ${shortTokens(a.tokens)} tokens`,
  ].filter(Boolean).join(' · ');
  return (
    <div className="started-card" role="group" aria-label={`${a.agent}: ${a.title}`} onMouseEnter={onEnter} onMouseLeave={onLeave} onFocus={onEnter} onBlur={onLeave}>
      <div className="started-card-head">
        <span className="started-card-tag">SUB-AGENT</span>
        <span className={`session-dot ${a.state}`} aria-hidden="true" />
        <strong className="started-title">{a.agent} · {a.title}</strong>
        <span className="muted small">#{a.row}</span>
      </div>
      <div className={`started-card-lead ${a.state}`}>{lead.charAt(0).toUpperCase() + lead.slice(1)}</div>
      {ask?.kind === 'action' && <div className="started-card-line">It asks you to allow {asks.length > 1 ? `${asks.length} actions` : <code>{toolName(ask) ?? ask.summary}</code>}: answer under its row.</div>}
      {ask && ask.kind !== 'action' && <div className="started-card-line">It asks you something: open its session to answer.</div>}
      {figures && <div className="started-card-line">{figures}</div>}
      {a.lastTool && <div className="started-card-line">Last: <code>{a.lastTool.replaceAll('__', '.')}</code></div>}
      <div className="started-card-task">Task: {a.title}</div>
      <div className="started-card-actions">
        <button className={going ? 'danger' : undefined} onClick={onStop} title={going ? 'Stop its turn (asked first); written to again, it goes on' : 'Take it out of the list and close its tab (its session stays in the history)'}>{going ? 'Stop' : 'Remove'}</button>
      </div>
    </div>
  );
}
