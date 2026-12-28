// A room's moderator: built in, not stored, never in Settings → Agents nor the agent picker. It does no page
// work: no page, no site, no tool of its own but those of the room (added with the board). Its instructions
// are the room's: its name, what it is about and its agents (TEXT_DEFS room.moderator), then what the room
// says for it.
import { text } from '../core/model-texts';
import type { AgentProfile } from '../agents/profiles';
import type { Room } from './store';

export const MODERATOR_ID = 'room-moderator';
export const MODERATOR_NAME = 'Moderator';
export const MODERATOR_ICON = '🧭';

// What the chat shows and agentById gives: the room's own instructions come with moderatorFor.
export const MODERATOR_AGENT: AgentProfile = {
  id: MODERATOR_ID,
  enabled: true,
  name: MODERATOR_NAME,
  icon: MODERATOR_ICON,
  description: 'Picks who answers in a room when you name nobody. No page work.',
  instructions: '',
  tools: ['user.ask'],
  skills: [],
  templates: [],
  sites: {},
  onlyItsSites: true,
  canAsk: false,
  canBeAsked: false,
};
export const isModerator = (a: { id?: string } | undefined) => a?.id === MODERATOR_ID;

// Its agents as the moderator reads them: one per line, its name and what it is for. One no longer there,
// switched off or that cannot be asked any more is left out.
export const roomAgents = (room: Pick<Room, 'members'>, agents: readonly AgentProfile[]): AgentProfile[] =>
  room.members.flatMap((id) => agents.filter((a) => a.id === id && a.enabled && a.canBeAsked));
export const agentLine = (a: AgentProfile) => `- ${a.name}${a.description.trim() ? `: ${a.description.trim()}` : ''}`;

// The moderator of that room. `agents`: every agent (agentStore), of which the room's are read.
export function moderatorFor(room: Room, agents: readonly AgentProfile[]): AgentProfile {
  const listed = roomAgents(room, agents);
  const own = text('room.moderator', {
    room: room.name,
    description: room.description?.trim() || text('room.no_description'),
    agent_list: listed.length ? listed.map(agentLine).join('\n') : text('room.no_agents'),
  });
  return { ...MODERATOR_AGENT, instructions: [own, room.moderatorInstructions?.trim()].filter(Boolean).join('\n\n'), ...(room.memory && { memory: room.memory }) };
}
