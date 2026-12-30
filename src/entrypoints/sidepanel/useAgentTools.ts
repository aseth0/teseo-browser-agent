// The tools of the chat: those the tab is offered (with the page's own and the MCP servers'), and
// what the tools menus show and change, which with an agent are the agent's tools.
import type { AutoInjectKind } from '../../context/auto-inject';
import { sessionToolListed } from '../../session-store/offer';
import { SESSION_TOOLS } from '../../session-store/names';
import { useEffect, useMemo } from 'react';
import { withAsk } from '../../agents/ask';
import { withPanel } from '../../agents/panel';
import { STARTS_AGENTS } from '../../ui/floating-frame';
import { agentOffers, agentStore, agentToolsFrom, callableAgents, type AgentProfile } from '../../agents/profiles';
import { hasCreateGroup, isEmptyAgent } from '../../agents/builtins';
import type { Settings } from '../../storage/settings';
import { isOfferedGroup, useToolCatalog } from '../../ui/Tools';
import { toolGroup } from '../../core/tool-groups';
import type { SettingsUpdate } from '../../ui/useSettings';
import type { PageTarget } from './usePageTarget';
import { MCP_CONNECT, type ToolInfo } from '../../core/protocol';
import type { Message } from '../../core/types';
import { onDemandGroups, onDemandNames } from '../../tools/load';
import { groupsFor } from '../../tools/match';
import { sendRuntime } from '../../core/runtime';
import { bestEffort } from '../../core/errors';

// `fresh`: the conversation's id while it has no message yet. `skip`: what the chat's ✨ menu left out.
export function useAgentTools(settings: Settings, onChange: SettingsUpdate, page: PageTarget, profile: AgentProfile | undefined, agents: AgentProfile[], { fresh, skip }: { fresh?: string; skip?: readonly AutoInjectKind[] } = {}) {
  const readable = page.access === 'ok';
  // A conversation starts: the MCP servers are connected before its first message, so that it waits for none.
  useEffect(() => {
    if (fresh) void bestEffort(sendRuntime({ type: MCP_CONNECT }), 'mcp-connect');
  }, [fresh]);
  // Again when the page or the MCP servers change (Settings → MCP servers).
  const servers = useMemo(() => JSON.stringify(settings.mcpServers ?? []), [settings.mcpServers]);
  const everyTool = useToolCatalog(readable ? page.tabId : undefined, `${readable ? page.url : ''}|${servers}`);
  // The session tools only as the run offers them (session-store/offer): while the session store is on
  // for this conversation; with session.read switched off, only it, to switch it on again.
  const listed = SESSION_TOOLS.map((n) => sessionToolListed(n, settings, skip)).join();
  const toolCatalog = useMemo(() => everyTool.filter((t) => sessionToolListed(t.name, settings, skip)), [everyTool, listed]); // eslint-disable-line react-hooks/exhaustive-deps -- by what it lists
  const pageToolNames = useMemo(() => toolCatalog.filter((t) => t.source === 'webmcp').map((t) => t.name), [toolCatalog]);
  // Groups of tools that pages and servers offer, remembered once seen so they can be hidden from
  // the tools menu beforehand (Settings → Appearance → Chat).
  const newGroups = [...new Set(toolCatalog.map(toolGroup))].filter((g) => isOfferedGroup(g) && !(settings.chatView?.seenToolGroups ?? []).includes(g));
  const newGroupsKey = newGroups.join('\n');
  useEffect(() => {
    if (!newGroupsKey) return;
    onChange((s) => {
      const seen = s.chatView?.seenToolGroups ?? [];
      const unseen = newGroupsKey.split('\n').filter((g) => !seen.includes(g));
      return unseen.length ? { ...s, chatView: { ...s.chatView, seenToolGroups: [...seen, ...unseen] } } : s;
    });
  }, [newGroupsKey, onChange]);
  const { menuTools, toolSettings, onToolSettings } = useToolMenus({ settings, onChange, toolCatalog, profile, agents, starts: STARTS_AGENTS });
  return { toolCatalog, pageToolNames, menuTools, toolSettings, onToolSettings };
}

interface ToolMenus {
  settings: Settings;
  onChange: SettingsUpdate;
  toolCatalog: ToolInfo[];
  profile: AgentProfile | undefined; // none: Browser
  agents: AgentProfile[];
  starts: boolean | 'chat'; // where the agents its agent starts work (floating-frame STARTS_AGENTS)
}

// What the tools menus (ui/Tools ToolsButton, McpButton) show and change: in a chat, and in the Agents Panel's
// box that starts one (manager/StartBox), as that chat will show it.
export function useToolMenus({ settings, onChange, toolCatalog, profile, agents, starts }: ToolMenus) {
  // With an agent, the tools menus show and change its tools; the rest of what they change (what
  // they hide) is the chat's.
  // agent.ask is listed only with someone to ask, as it is offered, and so are the tools that start agents:
  // in a chat of the Agents Panel the user started in its place, in any other chat beside it (agents/panel); Default's, without the creating
  // tools while Builder has them.
  // EmptyAgent has none, nor can it be given any.
  // Made again only when what they come from changes, not on every render of the chat.
  const { menuTools, catalogNames, toolSettings } = useMemo(() => {
    const callable = callableAgents(profile, agents, settings);
    const listed = withAsk(profile ? toolCatalog : agentOffers(undefined, toolCatalog, agents), callable);
    const menuTools = isEmptyAgent(profile) ? [] : withPanel(listed, callable.length > 0 && starts);
    const catalogNames = menuTools.map((t) => t.name);
    const offeredNames = new Set(agentOffers(profile, menuTools, agents).map((t) => t.name));
    const toolSettings = profile ? { ...settings, disabledTools: catalogNames.filter((n) => !offeredNames.has(n)) } : settings;
    return { menuTools, catalogNames, toolSettings };
  }, [profile, toolCatalog, agents, settings, starts]);
  const onToolSettings = (patch: Partial<Settings>) => {
    if (!profile) return onChange(patch);
    if (isEmptyAgent(profile)) return;
    const { disabledTools, ...rest } = patch;
    if (disabledTools) void agentStore.update(profile.id, (a) => ({ ...a, tools: agentToolsFrom(a, catalogNames, disabledTools) }));
    if (Object.keys(rest).length) onChange(rest);
  };
  return { menuTools, toolSettings, onToolSettings };
}

// The tools of the menus offered once the model loads them, until this conversation does (tools/load): Default's
// that create things (none while Builder has them: not in its menus), those of the servers set so, and
// the groups your last message did not match (Settings → Tools → Matching, tools/match).
export function menuOnDemand(settings: Settings, menuTools: ToolInfo[], profile: AgentProfile | undefined, history: Message[]): string[] {
  const groups = onDemandGroups(settings, menuTools, { create: hasCreateGroup(profile) });
  return onDemandNames(groupsFor(history, menuTools, groups, settings), history);
}
