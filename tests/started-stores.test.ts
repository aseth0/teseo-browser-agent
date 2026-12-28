// @vitest-environment jsdom
import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { describe, expect, it } from 'vitest';
import type { Message } from '../src/core/types';

// The state of each agent started in the background, as the background tells it: what its session shows.
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const { isStartedEvent, keepStarted, startedEvent, useStartedSession } = await import('../src/entrypoints/sidepanel/started-stores');

const user = (text: string): Message => ({ role: 'user', parts: [{ type: 'text', text }] });
const said = (text: string): Message => ({ role: 'assistant', parts: [{ type: 'text', text }] });

async function seen(row: string) {
  const at: { state?: ReturnType<typeof useStartedSession>['state']; live: () => string } = { live: () => '' };
  const Probe = () => {
    const { state, live } = useStartedSession(row);
    at.state = state;
    at.live = () => live?.get().segments.map((s) => s.text).join('') ?? '';
    return null;
  };
  const root = createRoot(document.createElement('div'));
  await act(async () => root.render(createElement(Probe)));
  return { at, tell: (event: Parameters<typeof startedEvent>[0]) => act(async () => startedEvent(event)) };
}

describe("a started agent's session", () => {
  it('follows its turn: its conversation, what streams, its messages, its end', async () => {
    const { at, tell } = await seen('r1');
    expect(at.state).toBeUndefined();
    await tell({ type: 'agent-event', row: 'r1', event: { type: 'text-delta', text: 'lost' } }); // nothing known of it yet
    expect(at.state).toBeUndefined();
    await tell({ type: 'agent-session', row: 'r1', conversation: 'conv-1', history: [user('Compare the prices')], working: true });
    expect(at.state).toMatchObject({ conversationId: 'conv-1', busy: true, history: [user('Compare the prices')] });
    await tell({ type: 'agent-event', row: 'r1', event: { type: 'text-delta', text: 'The blue' } });
    expect(at.live()).toBe('The blue');
    await tell({ type: 'agent-event', row: 'r1', event: { type: 'message', message: said('The blue one.') } });
    expect(at.state!.history).toHaveLength(2);
    expect(at.live()).toBe('');
    await tell({ type: 'agent-end', row: 'r1' });
    expect(at.state!.busy).toBe(false);
    // An error ends its turn saying why; a chat that takes the session over is told it whole again.
    await tell({ type: 'agent-session', row: 'r1', conversation: 'conv-1', history: [user('a'), said('b'), user('c')], working: true });
    await tell({ type: 'agent-event', row: 'r1', event: { type: 'error', error: 'The model did not answer.' } });
    expect(at.state).toMatchObject({ busy: false, error: 'The model did not answer.' });
    expect(at.state!.history).toHaveLength(3);
  });

  it('is dropped once the chat no longer lists its agent', async () => {
    const { at, tell } = await seen('r2');
    await tell({ type: 'agent-session', row: 'r2', conversation: 'conv-2', history: [user('x')], working: false });
    expect(at.state!.busy).toBe(false);
    keepStarted(['other']);
    await tell({ type: 'agent-event', row: 'r2', event: { type: 'message', message: said('late') } });
    expect(at.state!.history).toHaveLength(1);
  });

  it('knows its own events among the chat\'s', () => {
    expect(isStartedEvent({ type: 'agent-end', row: 'r' })).toBe(true);
    expect(isStartedEvent({ type: 'agents', agents: [] })).toBe(false);
  });
});
