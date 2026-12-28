// A provider's key and the values of its extra headers are for the server the user gave them to
// (scheme, host and port): they stay while its address changes on that server (its path), and are
// typed again once it points at another one, in Settings → Providers as in an imported file.
import { API_KEY_PLACEHOLDER, CONVERSATION_ID_PLACEHOLDER } from '../core/util';
import type { ProviderConfig } from '../storage/settings-types';

// The server of an address; none while it is not a web address.
export function serverOf(baseURL: string): string | undefined {
  try {
    const u = new URL(baseURL.trim());
    return u.protocol === 'https:' || u.protocol === 'http:' ? u.origin.toLowerCase() : undefined;
  } catch {
    return undefined;
  }
}

// Whether both addresses are on one server.
export const sameServer = (a: string, b: string) => serverOf(a) !== undefined && serverOf(a) === serverOf(b);

// Whether an address typed over `from` is off the server `from` was on (an address that was none yet
// had no server to leave).
export const leftServer = (from: string, to: string) => serverOf(from) !== undefined && !sameServer(from, to);

// A header's value as it may go anywhere: one naming the key ("{{apiKey}}") or the conversation's id
// ("{{conversationId}}") holds no secret; any other is emptied.
export const openHeader = (value: string) => (value.includes(API_KEY_PLACEHOLDER) || value.includes(CONVERSATION_ID_PLACEHOLDER) ? value : '');

type Secrets = Pick<ProviderConfig, 'apiKey' | 'extraHeaders'>;

// Whether a provider holds a key or a header's value of its own.
export const holdsSecrets = (p: Secrets) => Boolean(p.apiKey || Object.values(p.extraHeaders ?? {}).some((v) => v && !openHeader(v)));

// Its key and its headers' values, emptied (the headers' names stay).
export const withoutSecrets = (p: Secrets): Secrets => ({
  apiKey: '',
  ...(p.extraHeaders && { extraHeaders: Object.fromEntries(Object.entries(p.extraHeaders).map(([k, v]) => [k, openHeader(v)])) }),
});
