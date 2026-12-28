// A turn's phases (core/phases) as Layers shows them under your message: each with what it did, how
// long it took and a bar of its share of the turn, those of a model call or an agent asked under it.
// Settings → Appearance → Layers → Phases of the turn: folded into one line (the default; while the turn
// goes the line names the phase going on and counts up), open, or not shown at all. A click opens or
// folds one. Open, it shows them as a List (the rows) or as a Flow (a diagram drawn by pele, top to
// bottom: diagrams/phases-flow); the view last picked is the next ones' (Settings: chatView.phasesView).
// PhaseNow: the one going on, for the chat's line while the agent works.
import { useContext, useEffect, useId, useMemo, useState, type ReactNode } from 'react';
import { render } from 'pele/core';
import { ChatActionsContext, ChatViewContext } from './contexts';
import { currentPhase, phaseSummary, phaseTime, phaseTree, type PhaseNode, type TurnPhase } from '../../core/phases';
import type { PhasesView } from '../../storage/settings-types';
import { DiagramSvg, drawSvg, SAFE_RENDER, useDiagramType, useZoom, ZoomControls } from '../DiagramView';
import { Segmented } from '../Segmented';
import { phasesFlowOf } from './diagrams/phases-flow';

const TICK_MS = 200;
// How often the flow of a running turn is drawn again (its times, the phase going on): not on every tick.
const FLOW_EVERY_MS = 1000;

const VIEWS = [
  { value: 'list', label: 'List', title: 'Each phase as a row, with its time and a bar of its share of the turn' },
  { value: 'flow', label: 'Flow', title: 'The phases as a flow, top to bottom' },
] as const;

// The view saved, or the list for one this build does not know (saved by a newer build).
export const phasesViewOf = (saved: string | undefined): PhasesView => VIEWS.find((v) => v.value === saved)?.value ?? 'list';

const FLOW_RENDER = { ...SAFE_RENDER, maxWidth: 360, fontSize: 12 };

// Now, again every TICK_MS while `on`.
function useNow(on: boolean): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!on) return;
    setNow(Date.now());
    const t = setInterval(() => setNow(Date.now()), TICK_MS);
    return () => clearInterval(t);
  }, [on]);
  return on ? now : Date.now();
}

const elapsed = (p: TurnPhase, now: number) => p.ms ?? Math.max(0, now - p.at);

// The phase going on, and for how long; none: `fallback`.
export function PhaseNow({ phases, fallback }: { phases: TurnPhase[]; fallback: ReactNode }) {
  const p = currentPhase(phases);
  const now = useNow(!!p);
  if (!p) return <>{fallback}</>;
  return <span className="phase-now">{p.label}… <span className="phase-time">{phaseTime(elapsed(p, now))}</span></span>;
}

// The phases as a Flow, with its zoom; `tools`: the List / Flow switch, on the same line.
function PhasesFlow({ phases, typed, running, now, tools }: { phases: TurnPhase[]; typed?: string; running: boolean; now: number; tools: ReactNode }) {
  const id = `phases-${useId().replace(/[^\w-]/g, '')}`;
  const loading = useDiagramType('flowchart');
  const zoom = useZoom();
  // While the turn runs, drawn again each FLOW_EVERY_MS at most (and as phases come); once ended, once.
  const at = running ? now - (now % FLOW_EVERY_MS) : 0;
  const source = useMemo(() => phasesFlowOf({ phases, typed: typed === undefined ? undefined : typed || 'Your message', running, now: at }), [phases, typed, running, at]);
  const drawn = useMemo(() => (source && loading.ready ? drawSvg(() => render(source, { ...FLOW_RENDER, idPrefix: id })) : undefined), [source, loading.ready, id]);
  return (
    <>
      <div className="turn-phases-tools">
        {tools}
        {drawn && 'svg' in drawn && <ZoomControls zoom={zoom} />}
      </div>
      {loading.error ? (
        <div className="turn-diagram-error muted small">The flow could not be loaded: {loading.error}</div>
      ) : !drawn ? (
        <div className="turn-diagram-loading muted small">Loading…</div>
      ) : 'svg' in drawn ? (
        <DiagramSvg className="turn-phases-flow diagram-svg" svg={drawn.svg} zoom={zoom}
          label={`Flow of the ${phases.length} phases of this turn. As text: List.`} />
      ) : (
        <div className="turn-diagram-error muted small">The flow could not be drawn: {drawn.error}</div>
      )}
    </>
  );
}

export function TurnPhases({ phases, running, typed }: { phases: TurnPhase[]; running: boolean; typed?: string }) {
  const now = useNow(running);
  const settings = useContext(ChatViewContext);
  const { pickPhasesView } = useContext(ChatActionsContext);
  const mode = settings.phases ?? 'collapsed';
  const [open, setOpen] = useState<boolean | undefined>(undefined); // none: as the setting says
  // Each block its own view, starting with the one last picked.
  const [view, setView] = useState<PhasesView>(() => phasesViewOf(settings.phasesView));
  if (!phases.length || mode === 'hidden') return null;
  const shown = open ?? mode === 'expanded';
  const going = running && !shown ? currentPhase(phases) : undefined;
  const { count, ms, slowest } = phaseSummary(phases, now);
  const start = Math.min(...phases.map((p) => p.at));
  const total = Math.max(ms, 1);
  const row = (n: PhaseNode, depth: number) => {
    const p = n.phase;
    const took = elapsed(p, now);
    const going = p.ms === undefined;
    const unfinished = going && !running;
    return (
      <li key={p.id} className={`phase phase-${p.kind}${going && running ? ' going' : ''}`}>
        <div className="phase-row" style={{ paddingLeft: depth * 12 }}>
          <span className="phase-label">{p.label}</span>
          {p.detail && <span className="phase-detail" title={p.detail}>{p.detail}</span>}
          <span className="phase-time">{unfinished ? 'not ended' : phaseTime(took)}</span>
        </div>
        <div className="phase-bar" aria-hidden="true">
          <span style={{ marginLeft: `${((p.at - start) / total) * 100}%`, width: `${Math.max(0.5, (took / total) * 100)}%` }} />
        </div>
        {n.children.length > 0 && <ul>{n.children.map((c) => row(c, depth + 1))}</ul>}
      </li>
    );
  };
  const pick = (next: PhasesView) => {
    setView(next);
    pickPhasesView?.(next);
  };
  const switcher = <Segmented className="compact" label="Show the phases as" value={view} onChange={pick} options={VIEWS} />;
  return (
    <div className="turn-phases">
      <button type="button" className="turn-phases-head" aria-expanded={shown} onClick={() => setOpen(!shown)}>
        <span aria-hidden="true">{shown ? '▾' : '▸'}</span> Phases of the turn · {count} · {phaseTime(ms)}
        {going && <span className="muted"> · {going.label}…</span>}
        {slowest && !running && <span className="muted"> · slowest: {slowest.label} {phaseTime(slowest.ms!)}</span>}
      </button>
      {shown && (view === 'flow' ? (
        <PhasesFlow phases={phases} typed={typed} running={running} now={now} tools={switcher} />
      ) : (
        <>
          <div className="turn-phases-tools">{switcher}</div>
          <ul>{phaseTree(phases).map((n) => row(n, 0))}</ul>
        </>
      ))}
    </div>
  );
}
