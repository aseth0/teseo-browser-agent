// The tab a background task works on (background/scripts), told as each of its calls uses one, so that the
// Agents Panel can go to it: the tab a call names, else, for a tool that works on a page, its session's; and the
// one browser.navigate opened or loaded for it, which its session does not move to (background/agent-tab).
import type { LoopOptions } from '../core/agent-loop';
import { opensTab } from './sub-agent';

export function notingTab(options: LoopOptions, onTab: (tabId: number) => void): LoopOptions {
  const { authorize, context } = options.tools;
  const { agentTab } = context;
  return {
    ...options,
    tools: {
      ...options.tools,
      context: {
        ...context,
        ...(agentTab && {
          agentTab: async (...call: Parameters<typeof agentTab>) => {
            const into = await agentTab(...call);
            onTab(into.tabId);
            return into;
          },
        }),
      },
      // Where every call passes, with the tab it is to run on: noted once allowed.
      authorize: async (tool, args, ctx) => {
        const auth = (await authorize?.(tool, args, ctx)) ?? {};
        const tab = tool.tabOf?.(args) ?? (opensTab(tool) && !tool.tabOnceAllowed ? ctx.tabId : undefined);
        if (!auth.refused && tab !== undefined) onTab(tab);
        return auth;
      },
    },
  };
}
