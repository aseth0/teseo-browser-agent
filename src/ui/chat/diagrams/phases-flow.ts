// A turn's phases (core/phases) as a flowchart, top to bottom: Layers' Phases of the turn, drawn as a
// Flow (TurnPhases) with pele. Your message first; setting up as one node; the sources that attached
// something to your message as a group; each model call as a node with its parts summed up; the tool
// calls between two model calls as one node, or several as a group; an agent asked as a group of its own
// phases, by the same rules; the answer last. No React.
// Labels and details can carry text from the page: each goes through labelOf (one line, cut, Mermaid's
// syntax as entity codes), and the box draws it with SAFE_RENDER.
import { currentPhase, MAX_KEPT_PHASES, phaseTime, phaseTree, type PhaseNode, type TurnPhase } from '../../../core/phases';
import { labelOf } from '../turn-steps';

export interface PhasesFlowInput {
  phases: TurnPhase[];
  typed?: string; // the text you typed, for the first node
  running: boolean; // the turn goes on: the phase going on is marked; else one not ended says so
  now?: number; // for the time of what goes on
}

// The classes of a node or group: the phase going on, one a stopped turn left unended. The panel's
// stylesheet colors them (.phase-going); these only set what does not depend on the theme.
export const GOING_CLASS = 'phase-going';
export const UNENDED_CLASS = 'phase-unended';

const LABEL_MAX = 34;
const DETAIL_MAX = 40;

// Folded into one Setup node; summed up on their model call; drawn together between two model calls.
const SETUP = new Set(['start', 'setup', 'tools']);
const CALL_PARTS: [string, string][] = [['wait', 'first token'], ['reasoning', 'reasoning'], ['answer', 'answer']];
const PART_KINDS = new Set(CALL_PARTS.map(([k]) => k));
const TOOLS = new Set(['tool', 'agent']);

// A text as a label: labelOf, and a backtick, which pele reads as the start of a Markdown string.
const text = (s: string, max: number) => labelOf(s, max).replace(/`/g, '#96;');

// Each phase under it, itself included.
const allOf = (n: PhaseNode): TurnPhase[] => [n.phase, ...n.children.flatMap(allOf)];

// The phases of a turn as flowchart source; none when there are none.
export function phasesFlowOf({ phases, typed, running, now = Date.now() }: PhasesFlowInput): string | undefined {
  if (!phases.length) return undefined;
  const lines = ['flowchart TD'];
  const known = new Set(phases.map((p) => p.id));
  const drawnAs = new Map<string, string>(); // a phase, by the node or group that shows it
  const unended: string[] = [];
  let ids = 0;

  // From the first start to the last end of `ps`; with "…" while one goes, "not ended" once stopped.
  const span = (ps: TurnPhase[]) => {
    const start = Math.min(...ps.map((p) => p.at));
    const end = Math.max(...ps.map((p) => p.at + (p.ms ?? Math.max(0, now - p.at))));
    return end - start;
  };
  const open = (ps: TurnPhase[]) => ps.some((p) => p.ms === undefined);
  const timeOf = (ps: TurnPhase[]) => (!open(ps) ? phaseTime(span(ps)) : running ? `${phaseTime(span(ps))}…` : 'not ended');
  const lineOf = (...parts: (string | undefined)[]) => parts.filter(Boolean).join(' · ');

  // A node or group showing `covers`: marked unended when one of them was left so.
  const shows = (id: string, covers: TurnPhase[]) => {
    for (const p of covers) drawnAs.set(p.id, id);
    if (!running && open(covers)) unended.push(id);
  };
  const node = (shape: [string, string], rows: (string | undefined)[], covers: TurnPhase[]) => {
    const id = `n${++ids}`;
    lines.push(`${id}${shape[0]}"${rows.filter(Boolean).join('<br/>')}"${shape[1]}`);
    shows(id, covers);
    return id;
  };
  const group = (title: string, covers: TurnPhase[], inner: () => void) => {
    const id = `g${++ids}`;
    lines.push(`subgraph ${id} ["${title}"]`);
    inner();
    lines.push('end');
    shows(id, covers);
    return id;
  };
  const BOX: [string, string] = ['[', ']'];
  const SUB: [string, string] = ['[[', ']]'];
  const ROUND: [string, string] = ['([', '])'];

  // A phase on its own: its label, and its detail with its time.
  const plain = (n: PhaseNode, shape = BOX) => node(shape, [text(n.phase.label, LABEL_MAX), lineOf(n.phase.detail && text(n.phase.detail, DETAIL_MAX), timeOf([n.phase]))], allOf(n));

  // A model call: its model, and the time of its parts (each kind summed).
  const call = (n: PhaseNode) => {
    const parts = CALL_PARTS.flatMap(([kind, name]) => {
      const of = n.children.filter((c) => c.phase.kind === kind).map((c) => c.phase);
      return of.length ? [`${name} ${timeOf(of)}`] : [];
    });
    return node(BOX, [lineOf(text(n.phase.label, LABEL_MAX), timeOf([n.phase])), n.phase.detail && text(n.phase.detail, DETAIL_MAX), parts.join(' · ')], allOf(n));
  };

  // A tool call: whether it waited for you.
  const tool = (n: PhaseNode) => {
    const asked = n.children.filter((c) => c.phase.kind === 'confirm').map((c) => c.phase);
    return node(SUB, [text(n.phase.label, LABEL_MAX), lineOf(n.phase.detail && text(n.phase.detail, DETAIL_MAX), timeOf([n.phase])), asked.length ? `waited for your confirmation ${timeOf(asked)}` : undefined], allOf(n));
  };

  // An agent asked or started: a group of its own phases (none yet: a node).
  const agent = (n: PhaseNode) => {
    const title = lineOf(`🤖 ${text(n.phase.label, LABEL_MAX)}`, n.phase.detail && text(n.phase.detail, DETAIL_MAX), timeOf([n.phase]));
    if (!n.children.length) return node(SUB, [title], [n.phase]);
    return group(title, [n.phase], () => chain(n.children));
  };

  // Ids one under the other, with no arrow: what is drawn together, not in turn.
  const stack = (members: string[]) => {
    if (members.length > 1) lines.push(members.join(' ~~~ '));
  };

  // Preparing your message: a group with each source that attached something.
  const context = (n: PhaseNode) => {
    if (!n.children.length) return plain(n);
    return group(lineOf(text(n.phase.label, LABEL_MAX), timeOf([n.phase])), [n.phase], () => stack(n.children.map((c) => plain(c))));
  };

  // The phases of one level (the turn's, or an agent's), each linked to the one before.
  const chain = (level: PhaseNode[], first?: string) => {
    let prev = first;
    const link = (id: string) => {
      if (prev) lines.push(`${prev} --> ${id}`);
      prev = id;
    };
    const orphan = (n: PhaseNode) => !!n.phase.parent && !known.has(n.phase.parent);
    for (let i = 0; i < level.length; ) {
      const n = level[i]!;
      const kind = n.phase.kind;
      // Several in a row, drawn as one: setting up, a call's parts whose call is no longer kept, tool calls.
      const run = (fits: (m: PhaseNode) => boolean) => {
        let j = i;
        while (j < level.length && fits(level[j]!)) j++;
        return level.slice(i, j);
      };
      if (SETUP.has(kind) && !orphan(n)) {
        const these = run((m) => SETUP.has(m.phase.kind) && !orphan(m));
        const covers = these.flatMap(allOf);
        link(node(BOX, [lineOf('Setup', timeOf(these.map((m) => m.phase)))], covers));
        i += these.length;
      } else if (PART_KINDS.has(kind) && orphan(n)) {
        const these = run((m) => PART_KINDS.has(m.phase.kind) && orphan(m));
        const parts = these.map((m) => m.phase);
        link(call({ phase: { id: `${n.phase.parent}`, kind: 'call', label: 'Model call (its start not kept)', at: n.phase.at, ms: span(parts) }, children: these }));
        i += these.length;
      } else if (TOOLS.has(kind)) {
        const these = run((m) => TOOLS.has(m.phase.kind));
        const one = (m: PhaseNode) => (m.phase.kind === 'agent' ? agent(m) : tool(m));
        if (these.length === 1) link(one(n));
        else link(group(lineOf(`${these.length} tool calls`, timeOf(these.map((m) => m.phase))), [], () => stack(these.map(one))));
        i += these.length;
      } else {
        link(kind === 'call' ? call(n) : kind === 'context' ? context(n) : plain(n));
        i++;
      }
    }
    return prev;
  };

  let first: string | undefined;
  if (typed !== undefined) first = node(ROUND, [`You: ${text(typed, LABEL_MAX)}`], []);
  // A message keeps its latest phases only: the earliest may be gone.
  if (phases.length >= MAX_KEPT_PHASES) {
    const id = node(ROUND, ['… earlier phases not kept'], []);
    if (first) lines.push(`${first} --> ${id}`);
    first = id;
  }
  const roots = phaseTree(phases);
  const last = chain(roots, first);
  // The answer, when the turn ended on a model call (or the parts of one) with nothing left unended.
  const end = roots.at(-1)?.phase;
  const onCall = !!end && (end.kind === 'call' || (PART_KINDS.has(end.kind) && !!end.parent && !known.has(end.parent)));
  if (!running && onCall && !phases.some((p) => p.ms === undefined)) {
    const id = node(ROUND, ['Answer'], []);
    if (last) lines.push(`${last} --> ${id}`);
  }

  // The phase going on, as the node or group that shows it (its own, or the one of a phase it is part of).
  const byId = new Map(phases.map((p) => [p.id, p]));
  let marked: string | undefined;
  for (let p = running ? currentPhase(phases) : undefined; p && !marked; p = p.parent === undefined ? undefined : byId.get(p.parent)) marked = drawnAs.get(p.id);
  if (marked) lines.push(`class ${marked} ${GOING_CLASS}`, `classDef ${GOING_CLASS} stroke-width:2.5px`);
  if (unended.length) lines.push(`class ${unended.join(',')} ${UNENDED_CLASS}`, `classDef ${UNENDED_CLASS} stroke-dasharray:4 3`);
  return lines.join('\n');
}
