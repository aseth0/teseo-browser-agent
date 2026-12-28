// One tool call, run the same way wherever it comes from (the chat's, core/tool-exec; a page widget
// action's, widget/run): its arguments checked against the tool's schema and read as it declares
// them (core/tool-args) before anything runs; then the policy's decision; then the tool run with what
// it allowed (the site it judged the call by, the arguments the user edited on the card); and the call
// logged as it ends. What a caller refuses before it, and what it makes of how it ended, are its own.
import { checkArgs, coerceArgs, problemLine, wireArgsError, type ArgProblem } from './tool-args';
import type { Authorization, Tool, ToolCallLog, ToolContext, ToolResult } from './types';

// How a call ended: refused for its arguments (not JSON or none at all, `wire`; not fitting the
// schema, `invalid`, with the required ones left out first; only required ones left out, `missing`),
// refused by the policy, run, or failed as it ran (the policy asking may fail too).
export type CallEnd =
  | { kind: 'wire'; content: string; reason: string; missing: string[] }
  | { kind: 'invalid'; problems: ArgProblem[] }
  | { kind: 'missing'; missing: string[]; args: unknown }
  | { kind: 'refused'; auth: Authorization & { refused: string } }
  | { kind: 'ran'; result: ToolResult; auth: Authorization }
  | { kind: 'threw'; error: unknown; auth: Authorization };

export interface CallSteps<R> {
  // The context the policy and the tool get (the chat's: on the run's tab, opened now if needed).
  // `allowed`: asked again once the policy let a tabOnceAllowed call through, to open its tab then.
  context?(tool: Tool, allowed?: boolean): Promise<ToolContext>;
  // The policy's decision; none: the call runs as it came.
  authorize?(tool: Tool, args: unknown, ctx: ToolContext): Promise<Authorization>;
  // A step (the policy, the run) that may lack a permission the user can grant: run again once granted.
  withAccess?<T>(step: () => Promise<T>): Promise<T>;
  // What the caller makes of how it ended; a throw goes up, unlogged.
  answer(end: CallEnd): R | Promise<R>;
  // A call that ran (or failed as it ran), as logged: its error, or the size of its answer.
  outcome(answer: R): { error: string } | { size: number };
  log?(call: ToolCallLog): void;
  at?: number; // when the call began; none: now
}

// Why the arguments were refused, as logged.
const argsRefused = (end: Extract<CallEnd, { kind: 'wire' | 'invalid' | 'missing' }>) =>
  end.kind === 'wire' ? end.reason : end.kind === 'invalid' ? `invalid ${end.problems.map((p) => p.at).join(', ')}` : `missing ${end.missing.join(', ')}`;

// The arguments as the tool's schema declares them, or why they cannot be run.
export function checkedArgs(tool: Pick<Tool, 'inputSchema'>, given: unknown): { kind: 'fits'; args: unknown } | Extract<CallEnd, { kind: 'wire' | 'invalid' | 'missing' }> {
  // Arguments that are not JSON, or none where some are required: said as such, not as left out.
  const wire = wireArgsError(tool.inputSchema, given);
  if (wire) return { kind: 'wire', ...wire };
  // What is sent in another form ("5" for 5, JSON text for a list), read as its schema says; for the
  // policy's card too.
  const args = coerceArgs(tool.inputSchema, given);
  const { missing, invalid } = checkArgs(tool.inputSchema, args);
  if (invalid.length) return { kind: 'invalid', problems: [...missing.map((at) => ({ at, problem: 'required, left out' })), ...invalid] };
  if (missing.length) return { kind: 'missing', missing, args };
  return { kind: 'fits', args };
}

// A problem with the arguments, in one line: for a caller that says it to the user.
export const argsProblemText = (end: Extract<CallEnd, { kind: 'wire' | 'invalid' | 'missing' }>) =>
  end.kind === 'invalid' ? end.problems.map(problemLine).join('; ') : end.kind === 'missing' || end.missing.length ? `${end.missing.join(', ')}: required, left out` : end.reason;

export async function runToolCall<R>(tool: Tool, given: unknown, ctx: ToolContext, steps: CallSteps<R>): Promise<R> {
  const at = steps.at ?? Date.now();
  let auth: Authorization = {};
  const step = <T,>(run: () => Promise<T>) => (steps.withAccess ? steps.withAccess(run) : run());
  const done = async (end: CallEnd): Promise<R> => {
    const answer = await steps.answer(end);
    const how = end.kind === 'ran' || end.kind === 'threw' ? steps.outcome(answer) : { refused: end.kind === 'refused' ? end.auth.refused : argsRefused(end) };
    steps.log?.({ tool: tool.name, at, ms: Date.now() - at, seen: auth.seen, ...how });
    return answer;
  };
  const checked = checkedArgs(tool, given);
  if (checked.kind !== 'fits') return done(checked);
  const { args } = checked;
  let result: ToolResult;
  try {
    const on = steps.context ? await steps.context(tool) : ctx;
    const { authorize } = steps;
    // Every call goes through the policy.
    if (authorize) auth = await step(() => authorize(tool, args, on));
    if (auth.refused) return done({ kind: 'refused', auth: { ...auth, refused: auth.refused } });
    const at = steps.context && tool.tabOnceAllowed ? await steps.context(tool, true) : on;
    const allowed = auth.approvedHost || auth.onlySites ? { ...at, ...(auth.approvedHost && { approvedHost: auth.approvedHost }), ...(auth.onlySites && { onlySites: auth.onlySites }) } : at;
    result = await step(() => tool.run(auth.args ?? args, allowed));
  } catch (error) {
    return done({ kind: 'threw', error, auth });
  }
  return done({ kind: 'ran', result, auth });
}
