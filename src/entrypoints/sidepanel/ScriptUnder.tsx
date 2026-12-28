// Under the call that started a script in the background (or under its block of steps), the script's log as
// it writes it: only to see, no turn of the model runs for it. While it runs, open; once it ended, one line,
// until dismissed in the watches menu (WatchesMenu), which has its steps and what it returned.
import { createContext, useContext, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { SCRIPT_STOP } from '../../core/protocol';
import { sendRuntime } from '../../core/runtime';
import { isGoing, stepAt, stepsDone, type ScriptRunning } from '../../script/runs';
import { endSaid } from '../../script/run-text';
import { CallsLine, ScriptLog, useScriptRuns } from './ScriptsMenu';

interface Here {
  runs: ScriptRunning[]; // this conversation's
  onGrow?: () => void; // the log got longer: the chat keeps its end in view, if it was
}
const ScriptsHere = createContext<Here>({ runs: [] });

// The scripts read once for the whole chat: what each writes re-renders only its own log, not the messages.
export function ScriptsHereProvider({ conversationId, onGrow, children }: { conversationId: string; onGrow?: () => void; children: ReactNode }) {
  const all = useScriptRuns();
  const here = useMemo(() => ({ runs: all.filter((r) => r.conversationId === conversationId), onGrow }), [all, conversationId, onGrow]);
  return <ScriptsHere.Provider value={here}>{children}</ScriptsHere.Provider>;
}

export function ScriptsUnder({ callIds }: { callIds: string[] }) {
  const { runs, onGrow } = useContext(ScriptsHere);
  const started = runs.filter((r) => r.callId !== undefined && callIds.includes(r.callId));
  return <>{started.map((r) => <ScriptUnder key={r.id} run={r} onGrow={onGrow} />)}</>;
}

// How far it is: "2/3 · Check each one · 12 of 40"; ended, how.
function whereSaid(r: ScriptRunning): string {
  if (r.asks?.length) return 'waiting for you';
  if (!isGoing(r)) return r.state === 'done' ? 'ended' : endSaid(r);
  const at = stepAt(r);
  if (at === undefined) return 'running in the background';
  const step = r.steps![at - 1]!;
  return [`${stepsDone(r)}/${r.steps!.length}`, step.title, ...(step.detail ? [step.detail] : [])].join(' · ');
}

function ScriptUnder({ run: r, onGrow }: { run: ScriptRunning; onGrow?: () => void }) {
  const [picked, setPicked] = useState<boolean>();
  const going = isGoing(r);
  const open = picked ?? going;
  const where = whereSaid(r);
  // The log's own end stays in view as it grows, unless you scrolled up in it.
  const box = useRef<HTMLDivElement>(null);
  const atEnd = useRef(true);
  useLayoutEffect(() => {
    const list = box.current?.querySelector('ol');
    if (list && atEnd.current) list.scrollTop = list.scrollHeight;
    if (going) onGrow?.();
  }, [r.lines, open, going, onGrow]);
  return (
    <div className="script-under" role="group" aria-label={`Script ${r.tool}`} ref={box}>
      <div className="script-under-head">
        <span className={`session-dot ${r.asks?.length ? 'waiting' : r.state === 'cut' ? 'failed' : r.state}`} aria-hidden="true" />
        <strong>{r.tool}</strong>
        <span className="script-under-where" title={where}>{where}</span>
        <button type="button" className="link-button" aria-expanded={open} onClick={() => setPicked(!open)}>{open ? 'Hide log' : 'Show log'}</button>
        {going && <button type="button" className="menu-option" aria-label={`Stop ${r.tool}`} onClick={() => void sendRuntime({ type: SCRIPT_STOP, id: r.id })}>Stop</button>}
      </div>
      {open && <ScriptLog run={r} onScroll={(e) => { atEnd.current = e.currentTarget.scrollHeight - e.currentTarget.scrollTop - e.currentTarget.clientHeight < 20; }} />}
      {open && <CallsLine run={r} />}
    </div>
  );
}
