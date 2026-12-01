// "{{conversationId}}" in a reading's requests: the voice provider's headers get the id of the conversation
// the text belongs to; a text of none (a page's selection, Settings' try-out) leaves that header out.
import { describe, expect, it, vi } from 'vitest';
import type { ProviderConfig } from '../src/storage/settings';
import { speechRequest } from '../src/speech/request';
import { speechTools } from '../src/speech/tool';
import { actionRunId, rememberActionRun } from '../src/widget/run-ids';
import { TOOL_SETTINGS } from './helpers';

const provider: ProviderConfig = { id: 'p', name: 'Voices', baseURL: 'https://tts.example.test/v1', apiKey: 'k', defaultModel: '', extraHeaders: { 'x-session': '{{conversationId}}', 'x-team': 't1' } };
const target = { provider, model: 'tts-1', voice: 'nova_a', speed: 1 };

describe('a piece read aloud', () => {
  it("goes with its conversation's id, and without that header when it has none", () => {
    expect(speechRequest({ ...target, conversationId: 'conv-1' }, 'Hi.').init.headers).toMatchObject({ 'x-session': 'conv-1', 'x-team': 't1' });
    const none = speechRequest(target, 'Hi.').init.headers as Record<string, string>;
    expect(none).not.toHaveProperty('x-session');
    expect(none['x-team']).toBe('t1');
  });

  it("from speech.say goes with the run's id", async () => {
    const say = vi.fn(async (..._a: unknown[]) => ({ started: true as const }));
    const [tool] = speechTools(say);
    await tool!.run({ text: 'Hello' }, { settings: TOOL_SETTINGS, signal: new AbortController().signal, agentId: 'a', tabId: 3, idForRequests: 'conv-2' });
    expect(say).toHaveBeenCalledWith('Hello', 'a', 3, 'conv-2');
  });
});

describe("an action's latest run on a tab", () => {
  it('is kept by tab and action, the latest winning', () => {
    rememberActionRun(1, 'a', 'r1');
    rememberActionRun(1, 'a', 'r2');
    rememberActionRun(2, 'a', 'r3');
    expect([actionRunId(1, 'a'), actionRunId(2, 'a'), actionRunId(1, 'b')]).toEqual(['r2', 'r3', undefined]);
  });
});
