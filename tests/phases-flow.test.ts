import { register, render } from 'pele/core';
import { describe, expect, it } from 'vitest';
import { MAX_KEPT_PHASES, type TurnPhase } from '../src/core/phases';
import { GOING_CLASS, phasesFlowOf, UNENDED_CLASS, type PhasesFlowInput } from '../src/ui/chat/diagrams/phases-flow';

register((await import('pele/diagrams/flowchart')).default);

// A phase: `ms` none while it goes.
let clock = 0;
const ph = (id: string, kind: string, label: string, extra: Partial<TurnPhase> = {}): TurnPhase =>
  ({ id, kind, label, at: (clock += 10), ms: 5, ...extra }) as TurnPhase;

// The source, checked to draw.
function flow(input: PhasesFlowInput): string {
  const source = phasesFlowOf({ now: 100_000, ...input })!;
  expect(() => render(source, { padding: 8, links: false, images: false })).not.toThrow();
  return source;
}
const nodes = (source: string) => source.split('\n').filter((l) => /^n\d+[[(]/.test(l));
const groups = (source: string) => source.split('\n').filter((l) => l.startsWith('subgraph '));

const call = (n: number, extra: Partial<TurnPhase> = {}) => ph(`c${n}`, 'call', `Model call ${n}`, { detail: 'model-a', ...extra });

describe('phasesFlowOf', () => {
  it('draws nothing for no phases', () => {
    expect(phasesFlowOf({ phases: [], running: false })).toBeUndefined();
  });

  it('starts with your message, folds setting up into one node and ends with the answer', () => {
    const source = flow({
      typed: 'Find the price',
      running: false,
      phases: [ph('s', 'start', 'Starting the agent', { ms: 3 }), ph('u', 'setup', 'Setting up'), ph('t', 'tools', 'Listing the tools'), call(1)],
    });
    const drawn = nodes(source);
    expect(drawn[0]).toContain('You: Find the price');
    expect(drawn.filter((l) => l.includes('Setup'))).toHaveLength(1);
    expect(source).not.toContain('Listing the tools');
    expect(drawn.at(-1)).toContain('Answer');
    expect(drawn).toHaveLength(4);
  });

  it('keeps compacting as a node of its own', () => {
    const source = flow({ running: false, phases: [ph('k', 'compact', 'Compacting the earlier turns', { detail: '3 turns' }), ph('u', 'setup', 'Setting up'), call(1)] });
    expect(nodes(source)[0]).toContain('Compacting the earlier turns');
    expect(nodes(source)[1]).toContain('Setup');
  });

  it('draws Preparing your message as a group with each source that attached something', () => {
    const source = flow({
      running: false,
      phases: [
        ph('p', 'context', 'Preparing your message'),
        ph('m', 'context', 'Memory by meaning', { parent: 'p', detail: '2 attached' }),
        ph('b', 'context', 'Bookmarks', { parent: 'p', detail: '1 attached' }),
        ph('mt', 'tools', 'Matching the tools', { parent: 'p', detail: '3 groups' }),
        call(1),
      ],
    });
    expect(groups(source)).toEqual([expect.stringContaining('Preparing your message')]);
    expect(source).toContain('Memory by meaning<br/>2 attached');
    expect(source).toContain('Bookmarks<br/>1 attached');
    expect(source).toContain('Matching the tools');
    expect(source).not.toContain('Setup'); // a tool matched under Preparing is a source, not setting up
  });

  it('sums up a model call\'s parts on its node', () => {
    const source = flow({
      running: false,
      phases: [call(1, { ms: 3000 }), ph('w', 'wait', 'Waiting for the first token', { parent: 'c1', ms: 1000 }), ph('r', 'reasoning', 'Reasoning', { parent: 'c1', ms: 1500 }), ph('a', 'answer', 'Answer', { parent: 'c1', ms: 500 })],
    });
    const [drawn] = nodes(source);
    expect(drawn).toContain('Model call 1 · 3.0 s<br/>model-a<br/>first token 1.0 s · reasoning 1.5 s · answer 500 ms');
    expect(source).not.toContain('Waiting for the first token');
  });

  it('draws one tool call between two model calls as a single node, saying it waited for you', () => {
    const source = flow({
      running: false,
      phases: [call(1), ph('t1', 'tool', 'browser.click'), ph('cf', 'confirm', 'Waiting for your confirmation', { parent: 't1', ms: 2000 }), call(2)],
    });
    expect(groups(source)).toHaveLength(0);
    expect(nodes(source).filter((l) => l.includes('browser.click'))).toHaveLength(1);
    expect(source).toContain('waited for your confirmation 2.0 s');
  });

  it('draws several tool calls between the same two model calls in one group', () => {
    const source = flow({
      running: false,
      phases: [call(1), ph('t1', 'tool', 'browser.find'), ph('t2', 'tool', 'browser.read'), ph('t3', 'tool', 'web.search'), call(2), ph('t4', 'tool', 'browser.click'), call(3)],
    });
    expect(groups(source)).toEqual([expect.stringContaining('3 tool calls')]);
    expect(source).toContain(' ~~~ ');
    expect(nodes(source).filter((l) => l.includes('browser.click'))).toHaveLength(1);
  });

  it('draws an agent asked as a group of its own phases, by the same rules', () => {
    const source = flow({
      running: false,
      phases: [
        call(1),
        ph('ag', 'agent', 'agent.ask', { detail: '2 model calls, 2 tool calls' }),
        ph('ac1', 'call', 'Model call 1', { parent: 'ag' }),
        ph('at1', 'tool', 'browser.find', { parent: 'ag' }),
        ph('at2', 'tool', 'browser.read', { parent: 'ag' }),
        ph('ac2', 'call', 'Model call 2', { parent: 'ag' }),
        call(2),
      ],
    });
    const titles = groups(source);
    expect(titles[0]).toContain('🤖 agent.ask · 2 model calls, 2 tool calls');
    expect(titles[1]).toContain('2 tool calls');
  });

  it('draws attached after the results as a node of its own', () => {
    const source = flow({ running: false, phases: [call(1), ph('t1', 'tool', 'browser.find'), ph('x', 'attach', 'Attached after the results', { detail: '1 memory' }), call(2)] });
    expect(nodes(source).some((l) => l.includes('Attached after the results<br/>1 memory'))).toBe(true);
  });

  it('marks the phase going on while the turn runs, and draws no answer yet', () => {
    const source = flow({ running: true, phases: [call(1), ph('w', 'wait', 'Waiting for the first token', { parent: 'c1' }), ph('r', 'reasoning', 'Reasoning', { parent: 'c1', ms: undefined })].map((p) => (p.id === 'c1' ? { ...p, ms: undefined } : p)) });
    const marked = source.match(new RegExp(`^class (\\S+) ${GOING_CLASS}$`, 'm'))?.[1];
    expect(nodes(source).find((l) => l.startsWith(`${marked}[`))).toContain('Model call 1');
    expect(source).not.toContain('Answer');
    expect(source).toContain('…');
  });

  it('says not ended of what a stopped turn left unfinished', () => {
    const source = flow({ running: false, phases: [call(1), ph('t1', 'tool', 'browser.find', { ms: undefined })] });
    expect(source).toContain('not ended');
    expect(source).toMatch(new RegExp(`^class n\\d+ ${UNENDED_CLASS}$`, 'm'));
    expect(source).not.toContain('Answer');
  });

  it('draws a phase of an unknown kind as a plain node', () => {
    const source = flow({ running: false, phases: [ph('z', 'teleport' as TurnPhase['kind'], 'Something new', { detail: 'from a newer build' }), ph('o', 'other', 'Other')] });
    expect(source).toContain('Something new<br/>from a newer build');
    expect(source).toContain('Other');
  });

  it('draws the parts of a model call whose start is no longer kept under one node', () => {
    const phases = [ph('w', 'wait', 'Waiting for the first token', { parent: 'gone' }), ph('a', 'answer', 'Answer', { parent: 'gone' })];
    const source = flow({ running: false, phases });
    expect(nodes(source)).toHaveLength(2); // the call, and the answer
    expect(source).toContain('Model call (its start not kept)');
  });

  it('says when the earliest phases are no longer kept', () => {
    const phases = Array.from({ length: MAX_KEPT_PHASES }, (_, i) => ph(`t${i}`, i % 2 ? 'call' : 'tool', `step ${i}`));
    expect(flow({ running: false, phases })).toContain('earlier phases not kept');
  });

  it('escapes the diagram syntax in labels, details and your message', () => {
    const nasty = 'a"] --> x[["b`c`|d|(e)";{f}%<br/>#';
    const source = flow({
      typed: nasty,
      running: false,
      phases: [ph('p', 'context', 'Preparing your message'), ph('m', 'context', nasty, { parent: 'p', detail: nasty }), call(1, { detail: nasty }), ph('t', 'tool', nasty, { detail: nasty }), call(2)],
    });
    for (const line of source.split('\n')) expect(line).not.toMatch(/"[^"]*"[^"]*"/); // one quoted label a line at most
    expect(source).not.toContain('`');
    expect(source).not.toContain('<br/>#');
    expect(source).not.toMatch(/%<br/);
  });
});
