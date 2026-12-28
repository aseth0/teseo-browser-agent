// The background runs a custom tool's script itself, in the script engine (script/quickjs): its requests
// are done with the tool's access (script/request), its tool() and note() by the caller (steps).
import { limit } from '../core/limits';
import { scriptRequest, type ScriptAccess } from './request';
import { runScript, type ScriptJob, type ScriptRun, type ScriptSteps } from './quickjs';

// Of one that runs in the background: whom it tells how far it is, its own limit of requests, and how long it waited for the user.
export type ScriptExtras = Pick<ScriptJob, 'progress' | 'maxRequests' | 'waited'>;

export function runScriptAway(access: ScriptAccess, code: string, input: Record<string, unknown>, signal: AbortSignal, steps?: ScriptSteps, timeMs?: number, more?: ScriptExtras): Promise<ScriptRun> {
  const request = (method: string, path: string, body: unknown) => {
    if (!access.url) return Promise.reject(new Error('This script has no site: it can only call its tools.'));
    return scriptRequest(access, method, path, body, signal);
  };
  // Its time: the tool's own, else Settings → Limits (one that calls tools, its steps' own).
  return runScript({ code, input, request, signal, timeMs: timeMs ?? limit('scriptTime') * 1000, maxRequests: limit('scriptRequests'), ...(steps && { steps }), ...more });
}
