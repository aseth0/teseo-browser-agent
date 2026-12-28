// What you attach to a message, kept as files for the session (session-files/store) as it goes: the
// names they are kept under (a name the conversation has already gets one of its own) and the part
// that tells the model those names, for browser.attach_file.
import { bestEffort } from '../core/errors';
import { text } from '../core/model-texts';
import { SESSION_FILES_SOURCE } from '../core/sources';
import type { Part } from '../core/types';
import { blobOf } from '../core/image';
import { keepSessionFiles } from './store';

// 1536 → "1.5 KB".
export function sizeText(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  const units = ['KB', 'MB', 'GB'];
  let n = bytes / 1024;
  let u = 0;
  for (; n >= 1024 && u < units.length - 1; u++) n /= 1024;
  return `${n < 10 ? n.toFixed(1) : Math.round(n)} ${units[u]}`;
}

export const fileLine = (f: { name: string; type: string; size: number }) => `"${f.name}" (${f.type || 'application/octet-stream'}, ${sizeText(f.size)})`;

// A screenshot the model took (browser.screenshot, devtools.screenshot), as captured (sensitive fields
// masked), kept as "screenshot.jpg" (or "screenshot (2).jpg"…): the note that says its name, for its
// result; none when it was not kept (no conversation, or the store failed).
export async function keepScreenshot(conversationId: string | undefined, shot: { mediaType: string; data: string }): Promise<string | undefined> {
  if (!conversationId) return undefined;
  const ext = shot.mediaType === 'image/png' ? 'png' : 'jpg';
  const kept = await bestEffort(keepSessionFiles(conversationId, [{ name: `screenshot.${ext}`, blob: blobOf(shot), origin: 'screenshot' }]), 'session files');
  return kept?.[0] && text('screenshot.kept', { name: kept[0] });
}

// The originals, by the id of what was attached; the names they got, by the same id, and the part
// for the model (none when nothing was kept: no conversation, or the store failed).
export async function keepAttached(conversationId: string | undefined, originals: { id: string; name: string; blob: Blob }[]): Promise<{ names: Map<string, string>; part?: Part }> {
  const names = new Map<string, string>();
  if (!conversationId || !originals.length) return { names };
  const kept = await bestEffort(keepSessionFiles(conversationId, originals.map((o) => ({ name: o.name, blob: o.blob, origin: 'attached' as const }))), 'session files');
  if (!kept) return { names };
  originals.forEach((o, i) => names.set(o.id, kept[i]!));
  const files = originals.map((o, i) => fileLine({ name: kept[i]!, type: o.blob.type, size: o.blob.size })).join('; ');
  return { names, part: { type: 'text', context: 'tool', source: SESSION_FILES_SOURCE, text: text('files.kept', { files }) } };
}
