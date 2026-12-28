// Who would answer what the user writes to a room naming nobody: each of its agents is asked apart, one short
// request with no tools that its session does not keep (background/room-poll), and the moderator is given the message
// with who said yes and who said no, to coordinate them.
import { text } from '../core/model-texts';
import type { Votes } from '../core/types';
import type { AgentProfile } from '../agents/profiles';
import type { PanelMessage } from '../manager/protocol';
import { channelSaid } from './ask';
import type { Board } from './board';
import { agentLine } from './moderator';
import type { Room } from './store';

export const POLL_MS = 20_000; // one that has not answered by then does not want to

// What an agent is asked: its own instructions as the system prompt, and the question.
export function turnQuestion(room: Pick<Room, 'name'>, board: Board, agent: AgentProfile, members: readonly AgentProfile[], message: string): { system: string; user: string } {
  const others = members.filter((a) => a.id !== agent.id).map(agentLine).join('\n');
  return {
    system: text('system.agent', { name: agent.name, instructions: agent.instructions.trim() }).trim(),
    user: text('room.ask_turn', { agent: agent.name, room: room.name, agent_list: others || text('room.board_none'), channel: channelSaid(board), message }),
  };
}

// Whether that is a yes: its first word, whatever goes around it (**Yes.**), in Spanish too.
export const saysYes = (reply: string): boolean => /^[^\p{L}\p{N}]*(yes|s[ií])(?![\p{L}\p{N}])/iu.test(reply);

// The user's message as the moderator gets it; the chat shows the message alone. No poll (one agent, or none could be
// asked): as it was written.
export function polledMessage(said: string, poll?: Votes): PanelMessage {
  const names = (of: string[]) => of.join(', ') || text('room.board_none');
  return { text: poll ? text('room.asked', { message: said, yes: names(poll.yes), no: names(poll.no) }) : said, shown: said, ...(poll && { votes: { yes: poll.yes, no: poll.no } }) };
}
