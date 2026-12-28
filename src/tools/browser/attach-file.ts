// browser.attach_file: gives an element of the page files of this session (session-files/store), as if
// the user chose, dropped or pasted them (content/give-files): the files you attached, as they came, and
// a text file the model writes in the call (kept for the session too). Confirmed every time, wherever
// the site lets the agent act (Tool.asksEachTime): the card says which files, their type, size and
// where they come from, and where they go.
import type { ActionDetail, Tool, ToolContext } from '../../core/types';
import { actOnPage } from '../../page/bridge';
import type { GiveHow, GivenFile } from '../../page/protocol';
import { fileLine } from '../../session-files/kept';
import { getSessionFile, keepSessionFiles, listSessionFiles, type SessionFile } from '../../session-files/store';
import { defineTool, fields, optNumber, optString } from '../define';
import { tabIdProp, tabOfArgs, targetTab } from './tab-target';
import { afterAction, describeRef, refMissing, refProp } from './write-tools';
import { toBase64 } from '../../core/util';

export const ATTACH_FILE = 'browser.attach_file';
const MAX_GIVEN_BYTES = 30 * 1024 * 1024; // what one call gives, its base64 within a message to the page (64 MiB)
const HOWS = ['auto', 'input', 'drop', 'paste'] as const;

interface TextFile {
  name: string;
  text: string;
}
interface AttachArgs {
  tabId?: number;
  ref: string;
  files: string[];
  textFile?: TextFile;
  how: GiveHow | 'auto';
}

const TEXT_TYPES: Record<string, string> = { md: 'text/markdown', markdown: 'text/markdown', csv: 'text/csv', tsv: 'text/tab-separated-values', json: 'application/json', html: 'text/html', htm: 'text/html', xml: 'application/xml', yaml: 'application/yaml', yml: 'application/yaml' };
export const textTypeOf = (name: string) => TEXT_TYPES[name.toLowerCase().split('.').pop() ?? ''] ?? 'text/plain';

function attachArgs(raw: unknown): AttachArgs {
  const a = fields(raw);
  const files = Array.isArray(a.files) ? a.files.map(String) : typeof a.files === 'string' ? [a.files] : [];
  const t = fields(a.text_file);
  const textFile = optString(t.name) !== undefined && optString(t.text) !== undefined ? { name: String(t.name).trim(), text: String(t.text) } : undefined;
  const how = HOWS.find((h) => h === a.how) ?? 'auto';
  return { tabId: optNumber(a.tabId), ref: String(a.ref ?? ''), files, ...(textFile && { textFile }), how };
}

const HOW_SAID: Record<AttachArgs['how'], string> = { auto: '', input: ' (in its file input)', drop: ' (dropped)', paste: ' (pasted)' };
const ORIGIN_SAID = { attached: 'attached by you', created: 'written by the model', screenshot: 'a screenshot the model took' } as const;

// The session's files the call names, and the names it gives that the session has none of.
async function named(conversationId: string | undefined, names: string[]): Promise<{ found: SessionFile[]; missing: string[] }> {
  if (!conversationId) return { found: [], missing: names };
  const got = await Promise.all(names.map((n) => getSessionFile(conversationId, n)));
  return { found: got.filter((f): f is SessionFile => !!f), missing: names.filter((_, i) => !got[i]) };
}

export function attachFileTool(): Tool {
  return defineTool<AttachArgs>({
    name: ATTACH_FILE,
    description:
      'What: Gives the page files from this conversation, as if the user chose, dropped or pasted them: into a file input, a drop zone or an editor (ref).\n' +
      'When: To upload or attach a file the user gave you (by the name it is kept under), or a text file you write (text_file: name and text).\n' +
      'How: The user confirms every time. The page gets the events of a choice, drop or paste, not real ones: a page that ignores them gets nothing, and the reply says so. how=auto picks the file input the ref stands for (itself, its label, its upload button), else a paste into an editable field, else a drop.',
    inputSchema: {
      type: 'object',
      properties: {
        ...tabIdProp,
        ...refProp,
        files: { type: 'array', items: { type: 'string' }, description: 'Names of files kept for this session, as given when they were attached' },
        text_file: {
          type: 'object',
          properties: { name: { type: 'string', description: 'File name with its extension, e.g. "notes.md"' }, text: { type: 'string' } },
          required: ['name', 'text'],
          description: 'A text file you write, given with the others and kept for the session',
        },
        how: { type: 'string', enum: [...HOWS], description: 'auto (default), input, drop or paste' },
      },
      required: ['ref'],
    },
    ...refMissing(['ref']),
    source: 'browser',
    effect: 'write',
    asksEachTime: true,
    args: attachArgs,
    tabOf: (a) => tabOfArgs(a),
    describe: async (a, ctx: ToolContext) => {
      const target = await describeRef({ tabId: a.tabId, ref: a.ref }, ctx);
      const { found, missing } = await named(ctx.conversationId, a.files);
      const count = found.length + (a.textFile ? 1 : 0);
      const details: ActionDetail[] = [
        ...found.map((f) => ({ label: `File · ${ORIGIN_SAID[f.origin]}`, value: fileLine(f) })),
        ...(a.textFile ? [{ label: `Text file "${a.textFile.name}" · written by the model · ${[...a.textFile.text].length} chars`, value: a.textFile.text, code: true }] : []),
        ...(missing.length ? [{ label: 'Not in this session (the call will fail)', value: missing.join('\n') }] : []),
      ];
      return { summary: `Give ${count === 1 ? 'a file' : `${count} files`} to ${target}${HOW_SAID[a.how]}`, details };
    },
    run: async (a, ctx) => {
      const conversationId = ctx.conversationId;
      if (!conversationId) throw new Error('Files are kept only in a conversation of the chat: there are none here.');
      if (!a.files.length && !a.textFile) throw new Error('Name the files to give (files) or write one (text_file).');
      const { found, missing } = await named(conversationId, a.files);
      if (missing.length) {
        const all = await listSessionFiles(conversationId);
        throw new Error(`Not among this session's files: ${missing.map((m) => `"${m}"`).join(', ')}. Its files: ${all.length ? all.map(fileLine).join('; ') : 'none (what the user attaches to a message and the screenshots you take are kept; they last until the browser restarts)'}.`);
      }
      if (a.textFile) {
        const [name] = await keepSessionFiles(conversationId, [{ name: a.textFile.name, blob: new Blob([a.textFile.text], { type: textTypeOf(a.textFile.name) }), origin: 'created' }], { replace: true });
        const made = await getSessionFile(conversationId, name!);
        if (made) found.push(made);
      }
      const total = found.reduce((n, f) => n + f.size, 0);
      if (total > MAX_GIVEN_BYTES) throw new Error(`Too big to give at once: ${Math.round(total / 1024 / 1024)} MB (at most ${MAX_GIVEN_BYTES / 1024 / 1024} MB). Give fewer files per call.`);
      const files: GivenFile[] = await Promise.all(found.map(async (f) => ({ name: f.name, type: f.type, data: toBase64(new Uint8Array(await f.blob.arrayBuffer())) })));
      const tabId = targetTab(a, ctx);
      return afterAction(tabId, await actOnPage(tabId, { kind: 'files', ref: a.ref, files, how: a.how }, ctx.approvedHost));
    },
  });
}
