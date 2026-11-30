// A connection to a remote MCP server with the official SDK: Streamable HTTP, or the older SSE
// transport when the server only speaks that.
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { SSEClientTransport } from '@modelcontextprotocol/sdk/client/sse.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import type { OAuthClientProvider } from '@modelcontextprotocol/sdk/client/auth.js';
import type { jsonSchemaValidator } from '@modelcontextprotocol/sdk/validation/types.js';
import { browser } from 'wxt/browser';
import { withoutOrigin } from './origin';
import { fillConversationId } from '../providers/headers';
import { isObject } from '../core/util';

type FetchLike = (url: string | URL, init?: RequestInit) => Promise<Response>;

// Where a call names the conversation it is made for (mcp/manager): in its params' _meta, under this key,
// which callFetch takes out before the message goes.
export const CALL_CONVERSATION = 'browser-agent/conversationId';

// The connection's fetch when the server's headers name "{{conversationId}}" (`perCall`, as written):
// each message that names its conversation (CALL_CONVERSATION) goes without that mark and with those
// headers filled with its id; any other (the connection's own, a list of tools) without them.
export function callFetch(perCall: Record<string, string>, base: FetchLike = (url, init) => fetch(url, init)): FetchLike {
  return (url, init) => {
    if (typeof init?.body !== 'string') return base(url, init);
    let message: unknown;
    try {
      message = JSON.parse(init.body);
    } catch {
      return base(url, init);
    }
    const meta = isObject(message) && isObject(message.params) && isObject(message.params._meta) ? message.params._meta : undefined;
    if (!meta || !(CALL_CONVERSATION in meta)) return base(url, init);
    const id = typeof meta[CALL_CONVERSATION] === 'string' ? meta[CALL_CONVERSATION] : undefined;
    delete meta[CALL_CONVERSATION];
    if (!Object.keys(meta).length) delete (message as { params: Record<string, unknown> }).params._meta;
    const headers = new Headers(init.headers);
    for (const [k, v] of Object.entries(perCall)) {
      const filled = fillConversationId(v, id);
      if (filled !== undefined) headers.set(k, filled);
    }
    return base(url, { ...init, headers, body: JSON.stringify(message) });
  };
}

// The SDK checks tool outputs against their schema with Ajv by default, which compiles code with
// new Function: not allowed in an extension (CSP). The model reads the output either way.
const noValidation: jsonSchemaValidator = {
  getValidator: () => (input) => ({ valid: true, data: input as never, errorMessage: undefined }),
};

interface McpConnection {
  client: Client;
  transport: 'streamable-http' | 'sse';
}

const newClient = () => new Client({ name: 'browser-agent', version: browser.runtime.getManifest().version }, { jsonSchemaValidator: noValidation });

// authProvider: a server signed in to with OAuth (mcp/oauth). `perCall`: headers that name the
// conversation's id, sent only with the calls made in one (callFetch).
export async function connectMcp(url: string, headers: Record<string, string>, authProvider?: OAuthClientProvider, perCall: Record<string, string> = {}): Promise<McpConnection> {
  const endpoint = new URL(url);
  await withoutOrigin(url);
  const requestInit = { headers };
  const own = Object.keys(perCall).length ? { fetch: callFetch(perCall) } : {};
  const streamable = newClient();
  try {
    await streamable.connect(new StreamableHTTPClientTransport(endpoint, { requestInit, authProvider, ...own }));
    return { client: streamable, transport: 'streamable-http' };
  } catch (first) {
    // Older servers: SSE. The SDK sends `requestInit`'s headers on the event stream too, with its own
    // (the OAuth token, the protocol version).
    const sse = newClient();
    try {
      await sse.connect(new SSEClientTransport(endpoint, { requestInit, authProvider, ...own }));
      return { client: sse, transport: 'sse' };
    } catch {
      throw first; // the Streamable HTTP error says more
    }
  }
}
