import { describe, expect, it } from 'vitest';
import { agentChangeItem } from '../src/context/agent-change';
import type { Message } from '../src/core/types';

// The note a message gets when the chat's agent is another one than at the user's last message.
const user = (text: string, agent?: string): Message => ({ role: 'user', parts: [{ type: 'text', text }], ...(agent && { agent }) });
const answer = (text: string): Message => ({ role: 'assistant', parts: [{ type: 'text', text }] });
const names: Record<string, string> = { jira: 'Tickets', docs: 'Docs' };
const nameOf = (id: string | undefined) => (id === undefined ? 'Browser' : names[id]);
const CHANGED = "The user now talks to you, Docs. Until here this conversation was with the agent Tickets: the answers above are Tickets's, not yours.";

describe('the agent changed', () => {
  it('is said on the first message to the new agent, naming the one before', () => {
    const item = agentChangeItem([user('Open it', 'jira'), answer('Done'), user('Now you', 'docs')], { id: 'docs', name: 'Docs' }, nameOf);
    expect(item).toEqual({ kind: 'tool', source: 'agent-changed', text: CHANGED });
  });

  it('adds that an answer of its own quoted above is from another session, when the one before asked it', () => {
    const asked: Message = { role: 'assistant', parts: [{ type: 'tool_call', id: 'c1', name: 'agent.ask', args: { agent: 'docs', task: 'Write it' } }] };
    const item = agentChangeItem([user('Ask Docs', 'jira'), asked, answer('It did'), user('Not like that', 'docs')], { id: 'docs', name: 'Docs' }, nameOf);
    expect(item?.text).toBe(`${CHANGED} An answer of Docs quoted above came from another session of yours, which you do not remember.`);
  });

  it('names Browser, to it and from it', () => {
    expect(agentChangeItem([user('Hi'), answer('Hello'), user('Now you', 'docs')], { id: 'docs', name: 'Docs' }, nameOf)?.text).toContain('with the agent Browser');
    expect(agentChangeItem([user('Hi', 'docs'), answer('Hello'), user('Back')], { name: 'Browser' }, nameOf)?.text).toContain('talks to you, Browser');
  });

  it('nothing with the same agent, with no answer above, or after an agent that is gone', () => {
    expect(agentChangeItem([user('Hi', 'docs'), answer('Hello'), user('More', 'docs')], { id: 'docs', name: 'Docs' }, nameOf)).toBeUndefined();
    expect(agentChangeItem([user('Hi', 'jira'), user('Now you', 'docs')], { id: 'docs', name: 'Docs' }, nameOf)).toBeUndefined();
    expect(agentChangeItem([user('Now you', 'docs')], { id: 'docs', name: 'Docs' }, nameOf)).toBeUndefined();
    expect(agentChangeItem([user('Hi', 'gone'), answer('Hello'), user('Now you', 'docs')], { id: 'docs', name: 'Docs' }, nameOf)).toBeUndefined();
  });

  it('only once: not on the messages that follow', () => {
    const h = [user('Open it', 'jira'), answer('Done'), user('Now you', 'docs'), answer('Here'), user('More', 'docs')];
    expect(agentChangeItem(h, { id: 'docs', name: 'Docs' }, nameOf)).toBeUndefined();
  });

  it("a notice from an agent of the panel is not the user's last message", () => {
    const notice: Message = { role: 'user', parts: [{ type: 'text', text: 'Row 1 finished', from: 'panel' }] };
    const h = [user('Start it', 'jira'), answer('Started'), notice, answer('It finished'), user('Now you', 'docs')];
    expect(agentChangeItem(h, { id: 'docs', name: 'Docs' }, nameOf)?.text).toContain('with the agent Tickets');
  });
});
