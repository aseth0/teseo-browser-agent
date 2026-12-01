// The id of an action's latest run on a tab ("{{conversationId}}" in its requests, background/widget-run),
// for what its card reads aloud later (background/speech-host): the page names only the action. Kept by
// this worker alone: one that started again has none, and a reading then leaves the header out.
const latest = new Map<string, string>();
const keyOf = (tabId: number, actionId: string) => `${tabId}\n${actionId}`;
const MAX_KEPT = 200;

export function rememberActionRun(tabId: number, actionId: string, runId: string): void {
  const key = keyOf(tabId, actionId);
  latest.delete(key); // to the end: the oldest go first
  latest.set(key, runId);
  if (latest.size > MAX_KEPT) latest.delete(latest.keys().next().value!);
}

export const actionRunId = (tabId: number, actionId: string): string | undefined => latest.get(keyOf(tabId, actionId));
