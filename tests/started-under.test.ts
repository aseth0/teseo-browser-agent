// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { childRunOf } from '../src/entrypoints/sidepanel/started-under';
import { MANAGER_CHILD_RUN } from '../src/manager/protocol';
import { restoredOf, savedOf } from '../src/manager/saved';

describe('a started row run, as the Agents Panel tells it to the chat that started it', () => {
  const told = { type: MANAGER_CHILD_RUN, callId: 'c1', agent: 'worker', messages: [{ role: 'assistant', parts: [{ type: 'text', text: 'Hi' }] }], live: [{ kind: 'text', text: 'wor' }], working: true };
  it('is read', () => {
    expect(childRunOf(told)).toEqual({ callId: 'c1', agent: 'worker', messages: told.messages, live: told.live, working: true, confirmations: [] });
  });
  it('is left out when it is not one', () => {
    expect(childRunOf({ ...told, type: 'other' })).toBeUndefined();
    expect(childRunOf({ ...told, callId: '' })).toBeUndefined();
    expect(childRunOf({ ...told, messages: 'x' })).toBeUndefined();
    expect(childRunOf({ ...told, working: 'yes' })).toBeUndefined();
    expect(childRunOf(null)).toBeUndefined();
  });
});

describe('a row started by agent.start, kept', () => {
  it('keeps its call, and reads rows with none', () => {
    const kept = savedOf([{ key: 'k', conversationId: 'c', parent: 'p', callId: 'call-1' }]);
    expect(kept[0]).toMatchObject({ callId: 'call-1' });
    expect(restoredOf(kept, new Set(['c']))[0]).toMatchObject({ callId: 'call-1', parent: 'p' });
    expect(restoredOf([{ key: 'k', conversationId: 'c', parent: 'p' }], new Set(['c']))[0]!.callId).toBeUndefined();
  });
});

describe('the cards of a started row, as told to the chat that started it', () => {
  it('keeps those that are cards, and none when none are told', () => {
    const base = { type: MANAGER_CHILD_RUN, callId: 'c1', agent: 'worker', messages: [], live: [], working: true };
    expect(childRunOf(base)!.confirmations).toEqual([]);
    const card = { kind: 'action', id: 'q1', summary: 'Go to example.com', host: 'example.com' };
    expect(childRunOf({ ...base, confirmations: [card, { id: 2 }, 'x'] })!.confirmations).toEqual([card]);
  });
});

describe('what a started row is known by in the chat that started it', async () => {
  const { runIdOf } = await import('../src/manager/rows');
  it('its agent.start call, else its task of the room', () => {
    expect(runIdOf({ callId: 'c1' })).toBe('c1');
    expect(runIdOf({ task: 3 })).toBe('task-3');
    expect(runIdOf({})).toBeUndefined();
  });
});

describe('the cards a chat told the page', async () => {
  const { cardsOf } = await import('../src/entrypoints/sidepanel/started-under');
  it('keeps only cards', () => {
    const card = { kind: 'user', id: 'u1', request: {} };
    expect(cardsOf([card, { kind: 'x' }, null])).toEqual([card]);
    expect(cardsOf(undefined)).toEqual([]);
  });
});
