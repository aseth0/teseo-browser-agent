// "{{conversationId}}" in what goes besides the chat requests: MCP servers' headers (per call), embeddings
// and dictation. Filled inside a conversation, the header left out otherwise.
import { describe, expect, it, vi } from 'vitest';
import type { McpServerConfig } from '../src/mcp/config';
import type { ProviderConfig } from '../src/storage/settings';
import { mockFetch } from './fakes/browser';
import { TOOL_SETTINGS } from './helpers';

// What each connection was made with, and each call's params.
const connections: { headers: Record<string, string>; perCall?: Record<string, string> }[] = [];
const calls: Record<string, unknown>[] = [];
vi.mock('../src/mcp/connect', async (original) => ({
  ...(await original<typeof import('../src/mcp/connect')>()),
  connectMcp: async (_url: string, headers: Record<string, string>, _auth: unknown, perCall?: Record<string, string>) => {
    connections.push({ headers, perCall });
    return {
      transport: 'streamable-http',
      client: {
        close: async () => undefined,
        listTools: async () => ({ tools: [{ name: 'search', inputSchema: { type: 'object' } }] }),
        callTool: async (params: Record<string, unknown>) => (calls.push(params), { content: [{ type: 'text', text: 'ok' }] }),
      },
    };
  },
}));

const { CALL_CONVERSATION, callFetch } = await import('../src/mcp/connect');
const { exportServers, serverHeaders } = await import('../src/mcp/config');
const { McpManager } = await import('../src/mcp/manager');
const { embedTexts } = await import('../src/providers/embeddings');
const { embedQuery } = await import('../src/memory/query-meaning');
const { transcriptionRequest } = await import('../src/voice/transcribe');

const gateway: ProviderConfig = { id: 'p', name: 'Gateway', baseURL: 'https://llm.test/v1', apiKey: 'sk-1', defaultModel: '', extraHeaders: { 'x-session': '{{conversationId}}', 'x-team': 't1' } };
const onGateway: McpServerConfig = { id: 'g', name: 'gw', url: 'https://llm.test/mcp/', enabled: true, providerId: 'p', headers: { 'x-litellm-api-key': 'Bearer {{apiKey}}' } };
const elsewhere: McpServerConfig = { ...onGateway, id: 'e', name: 'other', url: 'https://mcp.example.com/mcp' };

describe("an MCP server's headers", () => {
  it("take its provider's extra headers when it is on the provider's own site, its own winning; never on another site", () => {
    expect(serverHeaders(onGateway, [gateway])).toEqual({ 'x-session': '{{conversationId}}', 'x-team': 't1', 'x-litellm-api-key': 'Bearer sk-1' });
    expect(serverHeaders({ ...onGateway, headers: { 'x-team': 'mine' } }, [gateway])).toMatchObject({ 'x-team': 'mine' });
    expect(serverHeaders(elsewhere, [gateway])).toEqual({ 'x-litellm-api-key': 'Bearer sk-1' });
  });

  it('connect without the headers that name the conversation, which go with each call made in one', async () => {
    connections.length = 0;
    calls.length = 0;
    const own: McpServerConfig = { id: 'o', name: 'notes', url: 'https://mcp.example.com/mcp', enabled: true, headers: { 'x-conv': 'c={{conversationId}}', 'x-org': 'o1' } };
    const [tool] = (await new McpManager().tools([own], [])).tools;
    expect(connections[0]).toEqual({ headers: { 'x-org': 'o1' }, perCall: { 'x-conv': 'c={{conversationId}}' } });
    const ctx = { settings: TOOL_SETTINGS, signal: new AbortController().signal };
    await tool!.run({}, { ...ctx, idForRequests: 'conv-1' });
    await tool!.run({}, ctx);
    expect(calls[0]).toEqual({ name: 'search', arguments: {}, _meta: { [CALL_CONVERSATION]: 'conv-1' } });
    expect(calls[1]).toEqual({ name: 'search', arguments: {} });
  });

  it('mark no call of a server whose headers do not name the conversation', async () => {
    calls.length = 0;
    const [tool] = (await new McpManager().tools([{ id: 'n', name: 'plain', url: 'https://plain.example.com/mcp', enabled: true, headers: { 'x-org': 'o1' } }], [])).tools;
    await tool!.run({}, { settings: TOOL_SETTINGS, signal: new AbortController().signal, idForRequests: 'conv-1' });
    expect(calls[0]).toEqual({ name: 'search', arguments: {} });
  });

  it('go filled with the call, its mark taken out; a message with no mark goes as it came', async () => {
    const base = vi.fn(async (_url: string | URL, _init?: RequestInit) => new Response('{}'));
    const send = callFetch({ 'x-conv': 'c={{conversationId}}' }, base);
    const call = { jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'search', arguments: {}, _meta: { [CALL_CONVERSATION]: 'conv-9', progressToken: 1 } } };
    await send('https://mcp.example.com/mcp', { method: 'POST', headers: { 'x-org': 'o1' }, body: JSON.stringify(call) });
    const init = base.mock.calls[0]![1]!;
    expect(new Headers(init.headers).get('x-conv')).toBe('c=conv-9');
    expect(new Headers(init.headers).get('x-org')).toBe('o1');
    expect(JSON.parse(init.body as string).params).toEqual({ name: 'search', arguments: {}, _meta: { progressToken: 1 } });
    const list = JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' });
    await send('https://mcp.example.com/mcp', { method: 'POST', headers: { 'x-org': 'o1' }, body: list });
    expect(base.mock.calls[1]![1]!.body).toBe(list);
    expect(new Headers(base.mock.calls[1]![1]!.headers).has('x-conv')).toBe(false);
  });

  it('keep {{conversationId}} as written when exported', () => {
    const json = JSON.parse(exportServers([{ ...elsewhere, headers: { 'x-conv': '{{conversationId}}', 'x-key': 'secret' } }]));
    expect(json.mcpServers.other.headers).toEqual({ 'x-conv': '{{conversationId}}', 'x-key': '' });
  });
});

describe('embeddings and dictation', () => {
  const vectors = () => new Response(JSON.stringify({ data: [{ index: 0, embedding: [1, 0] }] }));

  it("send the conversation's id when they are made for one, and leave its header out otherwise", async () => {
    const fetchMock = mockFetch(vectors());
    await embedTexts(gateway, 'e', ['a'], undefined, 'conv-1');
    expect(fetchMock.mock.calls[0]![1].headers).toMatchObject({ 'x-session': 'conv-1', 'x-team': 't1' });
    fetchMock.mockResolvedValueOnce(vectors());
    await embedTexts(gateway, 'e', ['a']);
    expect(fetchMock.mock.calls[1]![1].headers).not.toHaveProperty('x-session');
  });

  it("a message's vector goes with its turn's conversation", async () => {
    const fetchMock = mockFetch(vectors());
    await embedQuery(gateway, 'e', 'hello', { conversationId: 'conv-2' });
    expect(fetchMock.mock.calls[0]![1].headers).toMatchObject({ 'x-session': 'conv-2' });
  });

  it("a dictation's chunk goes with the conversation it is typed in", () => {
    const audio = new Blob(['x']);
    expect(transcriptionRequest(gateway, audio, { model: 'w', conversationId: 'conv-3' }).init.headers).toMatchObject({ 'x-session': 'conv-3' });
    expect(transcriptionRequest(gateway, audio, { model: 'w' }).init.headers).not.toHaveProperty('x-session');
  });
});
