// What looks sensitive in a recorded call (the review's ⚠): a secret-looking key, a card number, an
// email, a phone number, a long token, in what it sent, its query or its answer; as notes (ⓘ, never
// blocking), an IP address there and the headers it sent that carry the user's sign-in (by name only:
// their values are never kept).
import { reasonOf } from '../content/value-kind';
import type { RecordedCall } from './recording';
import { jsonLeaves, queryLeaves } from './variables';

// What one value looks like, shared with the page script's recorded steps (content/steps): from there, as the
// page script may import nothing of recording/ (eslint.config.mjs, layers).
export { reasonOf };

export type Reason =
  | { kind: 'secret-key' | 'card' | 'email' | 'phone' | 'token' | 'unread'; where: string; value: string } // unread: a body with named parts the review cannot read (its value: the whole body)
  | { kind: 'ip' | 'auth-header' | 'cookie-header'; where: string };

export function reasonsOf(call: RecordedCall, headerNames: string[] = []): Reason[] {
  const out: Reason[] = [];
  const add = (place: string, leaves: { path: string; value: string }[]) => {
    for (const { path, value } of leaves) {
      const kind = reasonOf(path, value);
      const where = `${place}: ${path}`;
      if (kind === 'ip') out.push({ kind, where });
      else if (kind) out.push({ kind, where, value });
    }
  };
  add('query', queryLeaves(call.url));
  add('sent', jsonLeaves(call.requestBody));
  add('answer', jsonLeaves(call.responseBody));
  for (const name of headerNames) {
    if (/^authorization$/i.test(name)) out.push({ kind: 'auth-header', where: `header: ${name}` });
    else if (/^cookie$/i.test(name)) out.push({ kind: 'cookie-header', where: `header: ${name}` });
  }
  return out;
}

// The reasons as the review lists them: the same kind under the same key (array items alike) once,
// with how many. Every value still counts for `resolved`.
export function grouped(reasons: Reason[]): { kind: Reason['kind']; where: string; count: number }[] {
  const out = new Map<string, { kind: Reason['kind']; where: string; count: number }>();
  for (const r of reasons) {
    const where = r.where.replace(/\[\d+\]/g, '[]');
    const seen = out.get(`${r.kind} ${where}`);
    if (seen) seen.count++;
    else out.set(`${r.kind} ${where}`, { kind: r.kind, where, count: 1 });
  }
  return [...out.values()];
}

// Every value behind a ⚠ hidden: the call may go. Notes (an IP, the headers) never block.
export const resolved = (reasons: Reason[], hidden: string[]) => reasons.every((r) => !('value' in r) || hidden.includes(r.value));
