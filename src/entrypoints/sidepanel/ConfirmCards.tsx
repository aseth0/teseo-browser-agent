// The cards that ask you in the chat: allow an action, allow reading a site, what a user tool asks, or
// whether a sub-agent out of steps goes on. The Allow and Deny of the first two are marked (data-decide):
// the Agents Panel's keys press them (manager/NeedsYou).
import { useLayoutEffect, useRef, useState } from 'react';
import type { AccessRequest, ActionDetail } from '../../core/types';
import type { Decision } from '../../policy/engine';
import { MenuButton } from '../../ui/MenuButton';
import { useSeen } from '../../ui/useSeen';
import type { Agent, Confirmation } from './useAgent';
import { UserCard } from './UserCards';
import { askOrigins } from '../../ui/ask-permission';
import { isEnter } from '../../look/enter';
import { ADDED, REMOVED } from '../../tools/line-diff';
import { editProblem } from '../../core/argument-details';
import { plural } from '../../core/util';

// The questions waiting for you, each as its card.
export type Asked = Pick<Agent, 'confirmations' | 'respond' | 'respondAccess' | 'respondUser' | 'respondMore'>;
export function ConfirmationCards({ agent }: { agent: Asked }) {
  const { confirmations, respond, respondAccess, respondUser, respondMore } = agent;
  return (
    <>
      {confirmations.map((c) =>
        c.kind === 'action' ? (
          <ConfirmCard key={c.id} confirmation={c} onDecide={(d, comment, edits) => respond(c.id, d, comment, edits)} />
        ) : c.kind === 'access' ? (
          <AccessCard key={c.id} request={c} onDecide={(granted) => respondAccess(c.id, granted)} />
        ) : c.kind === 'more-steps' ? (
          <MoreStepsCard key={c.id} request={c} onDecide={(more) => respondMore(c.id, more)} />
        ) : (
          <UserCard key={c.id} request={c.request} onReply={(reply) => respondUser(c.id, reply)} />
        ),
      )}
    </>
  );
}

// A field longer than this goes in a box of its own, under its label: where it starts and ends shows.
const BOXED_FROM = 20;
// The card of a plain action on a site (a click, a key) is one line (the tool, what it does, where) over
// its buttons: More unfolds its fields, the comment and the editing. One with something to read before
// allowing shows unfolded: code, a diff, a long or many-line value, a field you can edit, a call that
// is not a site's (confirmed every time), or one asked again after your edits.
const READ_FROM = 80;
export const opensUnfolded = (c: Pick<Extract<Confirmation, { kind: 'action' }>, 'details' | 'host' | 'problem' | 'edited'>): boolean =>
  !c.host || Boolean(c.problem || c.edited) || (c.details ?? []).some((d) => !d.editOnly && (d.code || d.diff || d.edit || d.value.length > READ_FROM || d.value.includes('\n')));

// The comment, if any, goes to the model with whichever answer: why it was denied, or what to do next.
// A save's main fields can be edited first (ActionDetail.edit): Allow sends the values changed. Asked
// again because they could not be saved, it opens editing them, saying why.
// A call's own arguments (edit.kind) are each edited on their own, opened by their pencil: a text, a
// choice, a yes/no, a number, or JSON for an object. One that is not its kind keeps Allow off.
// `bare`: unfolded, without its first line, which the line it unfolds from already shows (a started agent's
// request, StartedAgents).
export function ConfirmCard({ confirmation, onDecide, bare }: { confirmation: Extract<Confirmation, { kind: 'action' }>; onDecide: (d: Decision, comment: string, edits?: Record<string, string>) => void; bare?: boolean }) {
  const { summary, details = [], host, once, reads, agent, problem, edited, tool } = confirmation;
  const [more, setMore] = useState(() => bare || opensUnfolded(confirmation));
  const [comment, setComment] = useState('');
  const editable = details.some((d) => d.edit && !d.edit.kind);
  const [editing, setEditing] = useState(Boolean(edited));
  const [opened, setOpened] = useState<string[]>(Object.keys(edited ?? {})); // the arguments being edited, by field
  const [values, setValues] = useState<Record<string, string>>(edited ?? {});
  const seen = useSeen();
  const isOpen = (edit: ActionDetail['edit']) => Boolean(edit && (edit.kind ? opened.includes(edit.field) : editing));
  const isChanged = (edit: NonNullable<ActionDetail['edit']>) => isOpen(edit) && values[edit.field] !== undefined && values[edit.field] !== edit.value;
  const changed = () => {
    const edits = Object.fromEntries(details.flatMap(({ edit }) => (edit && isChanged(edit) ? [[edit.field, values[edit.field]!]] : [])));
    return Object.keys(edits).length ? edits : undefined;
  };
  const problemOf = (edit: NonNullable<ActionDetail['edit']>) => (edit.kind && isChanged(edit) ? editProblem(edit, values[edit.field]!) : undefined);
  const invalid = details.some((d) => d.edit && problemOf(d.edit));
  const argumentEdits = details.filter((d) => d.edit?.kind && isChanged(d.edit)).length;
  const decide = (d: Decision) => (d === 'deny' || (seen && !invalid)) && onDecide(d, comment.trim(), d !== 'deny' ? changed() : undefined);
  const cancelEditing = () => {
    setValues(Object.fromEntries(Object.entries(values).filter(([field]) => opened.includes(field))));
    setEditing(false);
  };
  // An argument back to the model's value, closed.
  const undo = (field: string) => {
    setOpened(opened.filter((f) => f !== field));
    setValues(Object.fromEntries(Object.entries(values).filter(([f]) => f !== field)));
  };
  const shown = editing ? details : details.filter((d) => !d.editOnly);
  const allowLabel = argumentEdits ? `Allow with ${plural(argumentEdits, 'edit')}` : 'Allow';
  return (
    <div className={`confirm slim${bare ? ' bare' : ''}`} role="alertdialog" aria-label="Confirm action">
      {!bare && (
        <div className={`confirm-head${more ? '' : ' folded'}`}>
          <div className="confirm-line">
            {tool && <code className="confirm-tool">{tool.replaceAll('__', '.')}</code>}
            <span className="confirm-what">{agent && <span className="confirm-agent">{agent}: </span>}<strong>{summary}</strong>{host && <span className="confirm-where"> · {host}</span>}</span>
            <button type="button" className="link-button" aria-expanded={more} onClick={() => setMore(!more)}>{more ? 'Less' : 'More'}</button>
          </div>
        </div>
      )}
      {/* One field per row; code (a text, a template) and long values in a block of their own. */}
      {more && shown.length > 0 && (
      <dl className="confirm-details">
        {shown.map((d, i) => {
          const edit = isOpen(d.edit) && d.edit;
          const boxed = edit ? Boolean(edit.lines) : d.code || d.diff || d.value.length > BOXED_FROM;
          const own = d.edit?.kind ? d.edit : undefined; // an argument, edited on its own
          const problem = edit ? problemOf(edit) : undefined;
          const state = edit && own ? (problem ? ' invalid' : isChanged(edit) ? ' changed' : '') : '';
          return (
            <div key={i} className={boxed ? 'code' : undefined}>
              <dt>
                {d.label}
                {own && !edit && <button type="button" className="confirm-pencil" aria-label={`Edit ${d.label}`} title="Edit" onClick={() => setOpened([...opened, own.field])}>✎</button>}
                {own && edit && isChanged(edit) && <span className="confirm-edited">edited</span>}
                {own && edit && <button type="button" className="link-button confirm-undo" onClick={() => undo(own.field)}>{isChanged(edit) ? 'Undo' : 'Close'}</button>}
              </dt>
              <dd className={state.trim() || undefined}>
                {edit ? (
                  <FieldInput label={d.label} edit={edit} code={d.code || edit.kind === 'json'} value={values[edit.field] ?? edit.value} onChange={(v) => setValues({ ...values, [edit.field]: v })} />
                ) : boxed ? <FieldBox value={d.value} code={d.code} diff={d.diff} /> : d.value}
                {edit && own && isChanged(edit) && !edit.lines && <div className="confirm-was">{edit.value}</div>}
                {problem && <div className="confirm-problem" role="alert">{problem}</div>}
              </dd>
            </div>
          );
        })}
      </dl>
      )}
      {problem && <div className="confirm-problem" role="alert">{problem}</div>}
      {more && (
        <input className="confirm-comment" value={comment} placeholder="Comment for the model (optional)…" aria-label="Comment for the model"
          onChange={(e) => setComment(e.target.value)} onKeyDown={(e) => isEnter(e) && e.preventDefault()} />
      )}
      <div className="row">
        <button className="primary" data-decide="allow" disabled={!seen || invalid} onClick={() => decide('allow')}>{allowLabel}</button>
        {/* A read on another tab, or a call confirmed every time (asksEachTime), is allowed for that call alone: no site policy to choose here. */}
        {host && !once && (
          <MenuButton label="On this site" title={`Allow on ${host}`} disabled={!seen || invalid} items={[
            { label: 'In this conversation', onSelect: () => decide('session') },
            { label: 'Always (site policy)', onSelect: () => decide('always') },
          ]} />
        )}
        {/* A read on another tab: the site can be let read freely (its policy "read-freely"), acting still asks. */}
        {host && reads && (
          <button disabled={!seen || invalid} title={`Read ${host} without asking, in any tab; acting there still asks`} onClick={() => decide('reads')}>Always allow reading</button>
        )}
        {editable && (editing ? <button onClick={cancelEditing}>Cancel editing</button> : <button onClick={() => (setMore(true), setEditing(true))}>Edit</button>)}
        <button className="danger confirm-deny" data-decide="deny" onClick={() => decide('deny')}>Deny</button>
      </div>
      {!seen && <NotSeen />}
    </div>
  );
}

// A field being edited: one line in an input, a list (one per line) or a long text in a box that grows with it;
// an argument that is a choice in a select, a yes/no in a checkbox.
function FieldInput({ label, edit, code, value, onChange }: { label: string; edit: NonNullable<ActionDetail['edit']>; code?: boolean; value: string; onChange: (v: string) => void }) {
  if (edit.kind === 'choice') {
    return (
      <select className="confirm-input" aria-label={label} value={value} onChange={(e) => onChange(e.target.value)}>
        {(edit.options ?? []).map((o) => <option key={o} value={o}>{o}</option>)}
      </select>
    );
  }
  if (edit.kind === 'flag') {
    return (
      <label className="confirm-flag">
        <input type="checkbox" aria-label={label} checked={value === 'true'} onChange={(e) => onChange(String(e.target.checked))} /> {value === 'true' ? 'Yes' : 'No'}
      </label>
    );
  }
  if (!edit.lines) return <input className="confirm-input" aria-label={label} value={value} onChange={(e) => onChange(e.target.value)} onKeyDown={(e) => isEnter(e) && e.preventDefault()} />;
  return (
    <textarea className={`confirm-input${code ? ' code' : ''}`} aria-label={label} value={value} spellCheck={!code}
      placeholder={edit.lines === 'list' ? 'One per line' : undefined} onChange={(e) => onChange(e.target.value)} />
  );
}

// A diff's lines (tools/line-diff) colored by their mark: added, removed, or kept.
const diffLines = (value: string) =>
  value.split('\n').map((line, i) => (
    <div key={i} className={line.startsWith(ADDED) ? 'diff-added' : line.startsWith(REMOVED) ? 'diff-removed' : undefined}>{line}</div>
  ));

// A long field in its box: past about six lines it is collapsed, with a button to show it all (no
// scrolling inside the card). Measured, not counted: lines depend on the panel's width.
function FieldBox({ value, code, diff }: { value: string; code?: boolean; diff?: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  const [overflows, setOverflows] = useState(false);
  const [open, setOpen] = useState(false);
  useLayoutEffect(() => {
    const box = ref.current;
    if (!box || open) return;
    const measure = () => setOverflows(box.scrollHeight > box.clientHeight + 1);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(box);
    return () => observer.disconnect();
  }, [value, open]);
  return (
    <>
      <div ref={ref} className={`confirm-box${code || diff ? ' code' : ''}${open ? '' : ' collapsed'}${overflows && !open ? ' clipped' : ''}`}>{diff ? diffLines(value) : value}</div>
      {(overflows || open) && (
        <button type="button" className="link-button confirm-box-toggle" aria-expanded={open} onClick={() => setOpen(!open)}>
          {open ? 'Show less' : 'Show all'}
        </button>
      )}
    </>
  );
}

// The agent needs to read a site the extension has no access to. "Allow" opens the browser's
// permission prompt, which only a click in an extension page can do.
function AccessCard({ request, onDecide }: { request: AccessRequest; onDecide: (granted: boolean) => void }) {
  const seen = useSeen();
  const allow = () =>
    seen && void askOrigins(request.origin).then(onDecide);
  return (
    <div className="confirm" role="alertdialog" aria-label="Allow reading a site">
      <div className="confirm-title">Allow reading {request.site}?</div>
      <div className="confirm-summary">{request.reason ?? `The agent wants to read the tab “${request.title}”.`}</div>
      <div className="row">
        <button className="primary" data-decide="allow" disabled={!seen} onClick={allow}>Allow reading {request.site}</button>
        <button className="danger" data-decide="deny" onClick={() => onDecide(false)}>Deny</button>
      </div>
      {!seen && <NotSeen />}
    </div>
  );
}

// A sub-agent stopped at its step limit, unfinished: Continue runs it on where it was, with as many
// steps again; Stop gives its caller what it has (also what stopping the chat does).
function MoreStepsCard({ request, onDecide }: { request: Extract<Confirmation, { kind: 'more-steps' }>; onDecide: (more: boolean) => void }) {
  return (
    <div className="confirm" role="alertdialog" aria-label="Continue the agent">
      <div className="confirm-title"><span className="confirm-agent">{request.agent}: </span>stopped after {request.steps} rounds of tool calls without finishing.</div>
      <div className="confirm-summary">Continue lets it go on for {request.steps} more; Stop gives what it has to the agent that asked it.</div>
      <div className="row">
        <button className="primary" onClick={() => onDecide(true)}>Continue</button>
        <button onClick={() => onDecide(false)}>Stop</button>
      </div>
    </div>
  );
}

const NotSeen = () => <div className="confirm-note">Allowing works only while the chat is in full view: nothing over it, not see-through.</div>;
