import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ChatEvent, Message } from '../src/core/types';
import { ToolRegistry } from '../src/core/tool-registry';
import { collect, loop, scripted, sseResponse } from './helpers';
import { mockFetch } from './fakes/browser';

vi.mock('wxt/browser', async () => (await import('./fakes/browser')).emptyBrowser());
const { OpenAICompatProvider, STREAM_CLOSED } = await import('../src/providers/openai-compat');
const { parseSSE } = await import('../src/providers/sse');
const { Watchdog } = await import('../src/providers/watchdog');
const { cutShort, runAgentLoop } = await import('../src/core/agent-loop');

afterEach(() => vi.unstubAllGlobals());

const d = (o: unknown) => `data: ${JSON.stringify(o)}\n\n`;
const delta = (x: Record<string, unknown>, finish?: string) => d({ choices: [{ delta: x, ...(finish && { finish_reason: finish }) }] });
const ask: Message = { role: 'user', parts: [{ type: 'text', text: 'hi' }] };
const request = { model: 'm', messages: [ask] };
const live = () => new AbortController().signal;

// How an answer's stream ended, and what is said of one that did not end on its own.
describe('how a streamed answer ended', () => {
  const stopOf = async (events: string[]) => {
    mockFetch(sseResponse(events));
    const all = await collect(new OpenAICompatProvider({ baseURL: 'https://gw.test/v1', apiKey: 'k' }).chat(request, live()));
    const done = all.at(-1) as Extract<ChatEvent, { type: 'done' }>;
    return done.stopReason;
  };

  it('is the reason the server gives', async () => {
    expect(await stopOf([delta({ content: 'ok' }, 'stop'), 'data: [DONE]\n\n'])).toBe('stop');
    expect(await stopOf([delta({ content: 'half an ans' }, 'length'), 'data: [DONE]\n\n'])).toBe('length');
    expect(await stopOf([delta({ content: '' }, 'content_filter')])).toBe('content_filter');
  });

  it('is a plain stop when the server only says the stream is over', async () => {
    expect(await stopOf([delta({ content: 'ok' }), 'data: [DONE]\n\n'])).toBe('stop');
  });

  it('is a closed stream when it ends with neither a reason nor its "[DONE]"', async () => {
    expect(await stopOf([delta({ content: 'half an ans' })])).toBe(STREAM_CLOSED);
    expect(await stopOf([])).toBe(STREAM_CLOSED);
  });
});

describe('an answer that did not end on its own', () => {
  const noticesOf = async (stopReason: string, more: ChatEvent[] = []) => {
    const provider = scripted([[{ type: 'text-delta', text: 'half an ans' }, ...more, { type: 'done', stopReason }]]);
    const events = await collect(runAgentLoop([ask], loop(provider, new ToolRegistry()), live()));
    return events.flatMap((e) => (e.type === 'notice' ? [e.text] : []));
  };

  it('is said so in the chat: out of output, filtered, or its stream closed', async () => {
    for (const stop of ['length', 'content_filter', STREAM_CLOSED]) {
      expect(cutShort(stop), stop).toBeTruthy();
      expect(await noticesOf(stop), stop).toEqual([cutShort(stop)]);
    }
  });

  it('nothing is said of one that stopped by itself, or with a reason not known', async () => {
    for (const stop of ['stop', 'tool_calls', 'end_turn', '']) expect(await noticesOf(stop), stop).toEqual([]);
  });
});

// An answer left midway (the model cut for a loop, a reader that stops) is given up at the server too.
describe('a request left before its end', () => {
  it('the watchdog gives its request up once disposed', () => {
    const wd = new Watchdog(live());
    expect(wd.signal.aborted).toBe(false);
    wd.dispose();
    expect(wd.signal.aborted).toBe(true);
  });

  it('the parser cancels the body it stops reading', async () => {
    let cancelled = false;
    const enc = new TextEncoder();
    const body = new ReadableStream<Uint8Array>({
      pull: (c) => c.enqueue(enc.encode('data: x\n\n')),
      cancel: () => void (cancelled = true),
    });
    for await (const evt of parseSSE(body)) {
      expect(evt.data).toBe('x');
      break;
    }
    await Promise.resolve();
    expect(cancelled).toBe(true);
  });

  it('a chat left midway aborts its fetch and cancels the answer', async () => {
    let cancelled = false;
    const enc = new TextEncoder();
    const body = new ReadableStream<Uint8Array>({
      pull: (c) => c.enqueue(enc.encode(delta({ content: 'la ' }))),
      cancel: () => void (cancelled = true),
    });
    // As made, not a copy: a copy's twin would keep the body open.
    const fetchMock = mockFetch(() => new Response(body, { status: 200, headers: { 'Content-Type': 'text/event-stream' } }));
    const chat = new OpenAICompatProvider({ baseURL: 'https://gw.test/v1', apiKey: 'k' }).chat(request, live());
    let seen = 0;
    for await (const evt of chat) if (evt.type === 'text-delta' && ++seen === 3) break;
    await vi.waitFor(() => expect(cancelled).toBe(true)); // through the watched body, to the server's
    const sent = fetchMock.mock.calls.at(-1)![1] as RequestInit;
    expect(sent.signal?.aborted).toBe(true);
    expect(cancelled).toBe(true);
  });
});
