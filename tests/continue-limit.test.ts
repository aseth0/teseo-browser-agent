// Continue ▾ at the step limit: the choices it offers, counted from the default, and the one picked
// reaching the loop as that run's step limit only (the panel's run message, then the background's run).
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ChatEvent, LLMProvider, Message } from '../src/core/types';
import { fakeBrowser, fakeSecretDb, fakeStorage } from './fakes/browser';

const storage = fakeStorage();
const secrets = fakeSecretDb();
vi.mock('../src/storage/secret-db', () => secrets);
vi.mock('wxt/browser', () => ({ browser: fakeBrowser(storage) }));
vi.mock('../src/providers/provider-access', () => ({ reachOrAsk: async () => true }));
// A model that never answers: each request calls a tool (another each time, so none is blocked as repeated).
let requests = 0;
vi.mock('../src/providers/registry', () => ({
  createProvider: (): LLMProvider => ({
    listModels: async () => [],
    async *chat(): AsyncGenerator<ChatEvent> {
      const n = ++requests;
      yield { type: 'tool-call', id: `c${n}`, name: 'nothing_here', args: { n } };
      yield { type: 'done', stopReason: 'tool' };
    },
  }),
}));

const { continueStepOptions, DEFAULT_MAX_STEPS, stepsAllowed } = await import('../src/core/limits');
const { runAgent } = await import('../src/background/agent-run');
const { ToolRegistry } = await import('../src/core/tool-registry');
const { SETTINGS_KEY } = await import('../src/storage/settings-types');
const { agentActions } = await import('../src/entrypoints/sidepanel/agent-actions');
const { createAgentStore } = await import('../src/entrypoints/sidepanel/agent-store');
const { initialAgentState } = await import('../src/entrypoints/sidepanel/agent-state');

describe('Continue ▾ choices', () => {
  it('are the default limit, then 5, 10 and 15 more', () => {
    expect(continueStepOptions()).toEqual([DEFAULT_MAX_STEPS, DEFAULT_MAX_STEPS + 5, DEFAULT_MAX_STEPS + 10, DEFAULT_MAX_STEPS + 15]);
    expect(continueStepOptions(25)).toEqual([25, 30, 35, 40]);
  });

  it('a run asks for a whole number of steps, up to the most offered; anything else is the default', () => {
    const most = continueStepOptions().at(-1)!;
    expect(stepsAllowed(20)).toBe(20);
    expect(stepsAllowed(20.4)).toBe(20);
    expect(stepsAllowed(0)).toBe(1);
    expect(stepsAllowed(999)).toBe(most);
    for (const bad of [undefined, null, '20', Number.NaN, Infinity]) expect(stepsAllowed(bad)).toBeUndefined();
  });
});

const user: Message = { role: 'user', parts: [{ type: 'text', text: 'go on for a while' }] };

describe("the step limit picked for a run", () => {
  beforeEach(async () => {
    storage.reset();
    requests = 0;
    await storage.local.set({ [SETTINGS_KEY]: { providers: [{ id: 'p', name: 'P', baseURL: 'https://llm.test/v1', apiKey: '', defaultModel: 'm' }], systemPrompt: '' } });
  });
  const runOnce = async (maxSteps?: number) => {
    const sent: { type: string; steps?: number }[] = [];
    await runAgent({ type: 'run', history: [user], providerId: 'p', model: 'm', includePage: false, ...(maxSteps !== undefined && { maxSteps }) }, {
      toolsFor: async () => ({ registry: new ToolRegistry(), mcpErrors: [] }),
      signal: new AbortController().signal,
      send: (m: unknown) => void sent.push(m as never),
      questions: { ask: async () => false } as never,
      interact: async () => ({}) as never,
      startedAt: Date.now(),
      dismissedPlans: new Set(),
    } as never);
    return sent.find((m) => m.type === 'step-limit')?.steps;
  };

  it('reaches the loop: it goes on past the default, and stops there', async () => {
    expect(await runOnce(25)).toBe(25);
    expect(requests).toBe(25);
  });

  it('is for that run only: one without it has the default', async () => {
    expect(await runOnce()).toBe(DEFAULT_MAX_STEPS);
    expect(requests).toBe(DEFAULT_MAX_STEPS);
  });
});

describe("the chat's Continue", () => {
  const chat = () => {
    const posted: { type: string; maxSteps?: number }[] = [];
    const store = createAgentStore({ ...initialAgentState('c1'), history: [user], stepLimit: DEFAULT_MAX_STEPS });
    let run = 0;
    const actions = agentActions(store, { post: () => true, connectAndPost: (m: never) => void posted.push(m), setStopped: () => undefined, newRun: () => ++run } as never);
    return { posted, actions };
  };

  it('sends the step limit picked with the run, and none without a pick', () => {
    const picked = chat();
    picked.actions.resume({ providerId: 'p', model: 'm', includePage: false, maxSteps: 30 });
    expect(picked.posted).toMatchObject([{ type: 'run', history: [user], maxSteps: 30 }]);
    const plain = chat();
    plain.actions.resume({ providerId: 'p', model: 'm', includePage: false });
    expect(plain.posted[0]).not.toHaveProperty('maxSteps');
  });
});
