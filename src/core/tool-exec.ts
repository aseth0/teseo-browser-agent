// One tool call of the model's, run: the policy first, a permission asked for when the tool lacks one,
// and its result as the model gets it; every call logged as it ends (LoopHooks.log).
import type { LoopOptions } from './agent-loop';
import { errorText } from './errors';
import { cutAndKeep } from './kept-results';
import { text } from './model-texts';
import { closestNames } from './similar';
import { problemLine } from './tool-args';
import { runToolCall, type CallEnd } from './tool-call';
import { isObject } from './util';
import { toWireName, type ToolRegistry } from './tool-registry';
import { AccessRequiredError, type Authorization, type EditedValue, type ImagePayload, type SubTrace, type Tool, type ToolContext, type ToolResult } from './types';

type Serialized = { content: string; isError?: boolean; images?: ImagePayload[]; userComment?: string; trace?: SubTrace; data?: unknown; elements?: string; devtools?: true; loaded?: string[] }; // data: for tool() only, elements: for the view, never kept; loaded: kept (tools/load-names)

export async function execute(opts: LoopOptions, tools: ToolRegistry, written: string, called: unknown, ctx: ToolContext): Promise<Serialized> {
  const at = Date.now();
  // Through tools.call: the tool it names, with its arguments, as if called itself.
  const { name, given } = throughCall(opts, written, called);
  const offered = tools.get(name);
  // One listed by name and not offered (tools/load-names): run all the same, and loaded.
  const heldTool = offered || name === opts.tools.held?.call ? undefined : opts.tools.held?.tools.get(name);
  const tool = offered ?? heldTool;
  if (!tool) {
    const unknown = (result: Serialized, refused: string): Serialized => {
      opts.hooks?.log?.({ tool: name, at, ms: Date.now() - at, seen: undefined, refused });
      return result;
    };
    // One this build lacks (LoopTools.lacking): said so, not that it is unknown.
    const lacks = opts.tools.lacking?.(name);
    if (lacks) {
      // No tool belongs to a feature Firefox's build leaves out by choice (core/build FIREFOX_LEAVES_OUT: only
      // the sources of custom tools, not a tool): one that does would need a text of its own here.
      const id = lacks.reason === 'store' ? 'result.tool_not_in_store_build' : 'result.tool_not_in_browser';
      return unknown({ content: text(id, { name, feature: lacks.name }), isError: true }, 'not in this version');
    }
    return unknown({ content: text('result.unknown_tool', { name }) + offeredLike(tools, name), isError: true }, 'unknown tool');
  }
  // What to do for each required argument left out that the tool has a hint for (browser.type's ref).
  const hintsFor = (names: string[]) => names.flatMap((n) => (tool.missingHints?.[n] ? [`\n- ${n}: ${tool.missingHints[n]}`] : [])).join('');
  const devtools = tool.via === 'devtools' && { devtools: true as const };
  const failed = (e: unknown): Serialized => ({ content: errorText(e), isError: true, ...devtools });
  // The arguments' check, the policy and the run are the widget's too (core/tool-call); what the model
  // reads of each is the chat's.
  const answer = (end: CallEnd): Serialized => {
    switch (end.kind) {
      case 'wire':
        return { content: end.content + hintsFor(end.missing), isError: true };
      case 'invalid':
        // What does not fit its schema, said with what to fix, before anything runs.
        return { content: text('result.invalid_args', { problems: end.problems.map((p) => `- ${problemLine(p)}`).join('\n') }), isError: true };
      case 'missing': {
        // What it came with, by name: a call with its arguments under another name or one level down is seen at once.
        const came = isObject(end.args) ? Object.keys(end.args) : [];
        const given = came.length ? text('result.missing_args_given', { given: came.join(', ') }) : '';
        return { content: text('result.missing_args', { names: end.missing.join(', ') }) + given + hintsFor(end.missing), isError: true };
      }
      case 'refused':
        return { content: text('result.not_executed', { reason: end.auth.refused }), isError: true, userComment: end.auth.comment };
      case 'threw':
        return failed(end.error);
      case 'ran':
        try {
          return withLoaded(ranResult(end.result, end.auth));
        } catch (e) {
          return failed(e);
        }
    }
  };
  // What it answered, as the model gets it.
  const ranResult = (r: ToolResult, auth: Authorization): Serialized => {
    // Cut at Settings → Limits, the whole kept for tools.read_more.
    const cut = (s: string) => cutAndKeep(s, 'toolResult', { conversationId: ctx.conversationId, source: tool.name, max: ctx.resultMax });
    // Run on the DevTools engine: said with its result, for the chat (refused calls never ran).
    const ran = { ...serialize(r, cut), ...devtools };
    // What the user edited, then their comment, go first, so a long result does not bury them.
    const result = auth.edited?.length ? { ...ran, content: text(tool.editsArguments ? 'result.user_edited_args' : 'result.user_edited', { changes: editedText(auth.edited), result: ran.content }) } : ran;
    return auth.comment ? { ...result, content: text('result.user_comment', { comment: auth.comment, result: result.content }), userComment: auth.comment } : result;
  };
  // A tool listed by name that ran: loaded from now on, as tools.load would have.
  const withLoaded = (result: Serialized): Serialized => {
    if (!heldTool || result.isError) return result;
    opts.tools.held!.used(heldTool.name);
    return { ...result, loaded: [heldTool.name] };
  };
  const { authorize, tabFor } = opts.tools;
  return runToolCall(tool, given, ctx, {
    at,
    // On the run's tab, opened now if this is the first call that needs it (LoopTools.tabFor).
    ...(tabFor && { context: async (t: Tool, allowed?: boolean) => ({ ...ctx, tabId: await tabFor(t, allowed) }) }),
    // Every call goes through the policy: write tools, and reads on a tab other than the panel's.
    ...(authorize && { authorize }),
    withAccess: (step) => withAccess(opts, step),
    answer,
    outcome: (result) => (result.isError ? { error: result.content } : { size: result.content.length }),
    log: (call) => opts.hooks?.log?.(call),
  });
}

// tools.call's own arguments, read: the name it gives and that tool's arguments (an object, or JSON text of one).
function throughCall(opts: LoopOptions, written: string, called: unknown): { name: string; given: unknown } {
  if (!opts.tools.held?.call || written !== opts.tools.held.call || !isObject(called) || typeof called.name !== 'string') return { name: written, given: called };
  const args = called.arguments;
  let given: unknown = args ?? {};
  if (typeof args === 'string') {
    try {
      given = JSON.parse(args);
    } catch {
      given = args; // said as arguments that are not JSON (core/tool-args wireArgsError)
    }
  }
  return { name: toWireName(called.name), given };
}

const SHOWN = 5; // tool names an unknown tool's reply lists

// After an unknown tool's reply: the offered tools most like it, as the model calls them, else a few
// of those offered.
function offeredLike(tools: ToolRegistry, written: string): string {
  const names = tools.wireNames();
  if (!names.length) return '\nNo tools are offered: answer without them.';
  const listed = (list: string[], rest: string) => list.slice(0, SHOWN).join(', ') + (list.length > SHOWN ? `, and ${list.length - SHOWN} more ${rest}` : '');
  const like = closestNames(names, written, Infinity);
  return like.length ? `\nDid you mean: ${listed(like, 'like it')}?` : `\nTools offered include: ${listed(names, 'in your tool list')}.`;
}

// Each field the user edited: its label, then its line diff.
const editedText = (edited: EditedValue[]) => edited.map((e) => `${e.label}:\n${e.diff}`).join('\n');

// A tool that lacks a permission the user can grant runs again once it is granted; so does the
// description of a call that tries it first (actions.save).
async function withAccess<T>(opts: LoopOptions, step: () => Promise<T>): Promise<T> {
  try {
    return await step();
  } catch (e) {
    const { requestAccess } = opts.tools;
    if (e instanceof AccessRequiredError && requestAccess && (await requestAccess(e.access))) return step();
    throw e;
  }
}

function serialize(r: ToolResult, cut: (s: string) => string): Serialized {
  switch (r.type) {
    case 'text':
      return { content: cut(r.text), isError: r.isError, userComment: r.userComment, ...(r.trace && { trace: r.trace }), ...(r.data !== undefined && { data: r.data }), ...(r.elements && { elements: r.elements }), ...(r.loaded && { loaded: r.loaded }) };
    case 'json':
      return { content: cut(JSON.stringify(r.value, null, 2)), data: r.value };
    case 'image':
      return { content: r.note ? `${text('result.screenshot')} ${r.note}` : text('result.screenshot'), images: [{ mediaType: r.mediaType, data: r.data }] };
  }
}
