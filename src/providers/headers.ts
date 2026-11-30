// Request headers: Bearer auth plus user-defined extra headers, where "{{apiKey}}" is replaced by the
// key and "{{conversationId}}" by the id of the conversation the request belongs to. If an extra header
// uses the key, Bearer auth is skipped (gateways that expect e.g. "api-key: <key>"). A request of no
// conversation (the model list, the connection test, embeddings) leaves out a header that names it.
import { API_KEY_PLACEHOLDER, CONVERSATION_ID_PLACEHOLDER, fillApiKey, isObject } from '../core/util';

// Extra headers as typed in Settings (a JSON object): its texts, and its numbers and yes/no as text,
// as they would be sent; anything else (an object, a list, null) is no header.
export const headerValues = (v: Record<string, unknown>): Record<string, string> =>
  Object.fromEntries(Object.entries(v).flatMap(([k, x]) => (typeof x === 'string' || typeof x === 'number' || typeof x === 'boolean' ? [[k, String(x)]] : [])));

// A text with the conversation's id in place of "{{conversationId}}"; undefined when it names it and
// there is no conversation (what holds it is then left out, never sent empty or as written).
export const fillConversationId = (value: string, conversationId: string | undefined): string | undefined =>
  !value.includes(CONVERSATION_ID_PLACEHOLDER) ? value : conversationId ? value.replaceAll(CONVERSATION_ID_PLACEHOLDER, conversationId) : undefined;

export function buildHeaders(apiKey: string | undefined, extra: Record<string, unknown> | undefined, conversationId?: string): Record<string, string> {
  const entries = Object.entries(headerValues(extra ?? {}));
  const usesKey = entries.some(([, v]) => v.includes(API_KEY_PLACEHOLDER));
  return {
    'Content-Type': 'application/json',
    ...(apiKey && !usesKey && { Authorization: `Bearer ${apiKey}` }),
    ...Object.fromEntries(entries.flatMap(([k, v]) => {
      const filled = fillConversationId(v, conversationId);
      return filled === undefined ? [] : [[k, fillApiKey(filled, apiKey)]];
    })),
  };
}

// A provider's extra body as a request sends it: "{{conversationId}}" replaced in its texts at any depth
// (in objects and lists); with no conversation, a field or list item whose text names it is left out.
export function buildExtraBody(extra: Record<string, unknown> | undefined, conversationId?: string): Record<string, unknown> {
  const fill = (v: unknown): { value: unknown } | undefined => {
    if (typeof v === 'string') {
      const filled = fillConversationId(v, conversationId);
      return filled === undefined ? undefined : { value: filled };
    }
    if (Array.isArray(v)) return { value: v.flatMap((x) => { const f = fill(x); return f ? [f.value] : []; }) };
    if (isObject(v)) return { value: fillObject(v) };
    return { value: v };
  };
  const fillObject = (o: Record<string, unknown>) =>
    Object.fromEntries(Object.entries(o).flatMap(([k, x]) => { const f = fill(x); return f ? [[k, f.value]] : []; }));
  return extra ? fillObject(extra) : {};
}
