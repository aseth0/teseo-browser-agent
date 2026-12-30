// What the message box offers with an agent (sidepanel/Chat, and the Agents Panel's box that starts a session:
// manager/StartBox): the tools $ suggests, those of them switched off, the agents @ suggests, or why it has none.
import { isEmptyAgent } from '../../../agents/builtins';
import { agentLabel, agentOffers, browserAgentLabel, callableAgents, type AgentProfile } from '../../../agents/profiles';
import type { ToolInfo } from '../../../core/protocol';
import type { Settings } from '../../../storage/settings';

// `profile`: none, Browser. Not said for EmptyAgent, which gets no mentions.
export function whyNoAgents(profile: AgentProfile | undefined, askable: readonly AgentProfile[], settings: Settings): string | undefined {
  if (askable.length || isEmptyAgent(profile)) return undefined;
  return !(profile ? profile.canAsk : settings.defaultCanAsk) ? `${profile ? agentLabel(profile) : browserAgentLabel(settings)} cannot ask other agents: switch on its Can ask in Settings → Agents.`
    : 'No agent can be asked: switch on Can be asked on one in Settings → Agents.';
}

export function boxOffers(profile: AgentProfile | undefined, catalog: ToolInfo[], agents: AgentProfile[], settings: Settings) {
  const askable = callableAgents(profile, agents, settings);
  return { tools: agentOffers(profile, catalog, agents), disabledTools: profile ? undefined : settings.disabledTools, agents: askable, noAgents: whyNoAgents(profile, askable, settings) };
}
