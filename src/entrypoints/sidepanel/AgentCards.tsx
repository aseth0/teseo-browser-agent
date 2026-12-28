// The agent manager's empty chat: the agents to start the session with, as cards (each its icon, name
// and description), the one chosen marked. A click chooses it as the chat's agent picker does; the
// session starts with the first message, as any chat.
import { agentLabel, type AgentProfile } from '../../agents/profiles';
import { browserAsAgent, DEFAULT_AGENT_ID } from '../../agents/builtins';
import { useSettingsContext } from '../../ui/settings-context';
import { agentChoices } from './AgentPicker';

export function AgentCards({ agents, agent, disabled }: { agents: AgentProfile[]; agent?: AgentProfile; disabled?: boolean }) {
  const { settings, update } = useSettingsContext();
  const chosen = agent ?? browserAsAgent(settings);
  return (
    <div className="agent-cards" role="radiogroup" aria-label="Start with the agent">
      {agentChoices(agents, settings).map((a) => (
        <button key={a.id} role="radio" aria-checked={a.id === chosen.id} className="agent-card" disabled={disabled}
          onClick={() => update({ activeAgentId: a.id === DEFAULT_AGENT_ID ? undefined : a.id })}>
          <span className="agent-card-name">{agentLabel(a)}</span>
          {a.description && <span className="agent-card-text">{a.description}</span>}
        </button>
      ))}
    </div>
  );
}
