// The headers that name "{{conversationId}}", through the real SDK client: the connection goes without
// them, a call marked with its conversation goes with them filled, and the server never sees the mark.
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('wxt/browser', () => ({ browser: { runtime: { getManifest: () => ({ version: '0' }) } } }));
vi.mock('../src/mcp/origin', () => ({ withoutOrigin: async () => undefined }));
const { CALL_CONVERSATION, connectMcp } = await import('../src/mcp/connect');

afterEach(() => vi.unstubAllGlobals());

describe('a Streamable HTTP server', () => {
  it("gets the conversation's id only with the calls made in one", async () => {
    const seen: { method: string; conv: string | null; org: string | null; params?: Record<string, unknown> }[] = [];
    vi.stubGlobal('fetch', vi.fn(async (_url: string | URL, init?: RequestInit) => {
      if (init?.method !== 'POST') return new Response('', { status: 405 });
      const msg = JSON.parse(String(init.body)) as { id?: number; method: string; params?: Record<string, unknown> };
      const h = new Headers(init.headers);
      seen.push({ method: msg.method, conv: h.get('x-conv'), org: h.get('x-org'), params: msg.params });
      if (msg.id === undefined) return new Response(null, { status: 202 });
      const result = msg.method === 'initialize'
        ? { protocolVersion: '2025-06-18', capabilities: { tools: {} }, serverInfo: { name: 'test', version: '1' } }
        : { content: [{ type: 'text', text: 'ok' }] };
      return new Response(JSON.stringify({ jsonrpc: '2.0', id: msg.id, result }), { headers: { 'content-type': 'application/json' } });
    }));
    const { client } = await connectMcp('https://mcp.example.com/mcp', { 'x-org': 'o1' }, undefined, { 'x-conv': 'c-{{conversationId}}' });
    await client.callTool({ name: 'search', arguments: {}, _meta: { [CALL_CONVERSATION]: 'conv-1' } });
    await client.callTool({ name: 'search', arguments: {} });
    const init = seen.find((s) => s.method === 'initialize')!;
    expect([init.conv, init.org]).toEqual([null, 'o1']);
    const [marked, plain] = seen.filter((s) => s.method === 'tools/call');
    expect([marked!.conv, marked!.org]).toEqual(['c-conv-1', 'o1']);
    expect(JSON.stringify(marked!.params)).not.toContain(CALL_CONVERSATION);
    expect(plain!.conv).toBeNull();
  });
});
