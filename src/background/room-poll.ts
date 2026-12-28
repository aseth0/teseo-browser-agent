// The agents of a room asked whether they would answer a message that names nobody (rooms/poll), all at once, each
// with its own model. Only the extension's own pages may ask (the Agents Panel's).
import { agentStore, type AgentProfile } from '../agents/profiles';
import { errorText } from '../core/errors';
import { ROOM_POLL, type RoomPollReply } from '../core/protocol';
import { onRuntime } from '../core/runtime';
import { isExtensionPage } from '../core/sender';
import { gatedProvider, unreachable } from '../providers/provider-access';
import { loadBoard } from '../rooms/board';
import { roomAgents } from '../rooms/moderator';
import { POLL_MS, saysYes, turnQuestion } from '../rooms/poll';
import { listRooms } from '../rooms/store';
import { activeTarget } from '../storage/settings-select';
import type { Settings } from '../storage/settings-types';
import { settingsNow } from './settings';

// One that cannot be asked, or does not answer in time, does not want to: the moderator goes on with the others.
async function wouldAnswer(settings: Settings, agent: AgentProfile, asked: { system: string; user: string }): Promise<boolean> {
  let reply = '';
  try {
    const { provider, model } = activeTarget(settings, agent);
    if (!provider || !model || (await unreachable(provider))) return false;
    const llm = await gatedProvider(provider, {});
    const request = { model, system: asked.system, messages: [{ role: 'user' as const, parts: [{ type: 'text' as const, text: asked.user }] }], thinking: 'off' as const, conversationId: crypto.randomUUID() };
    for await (const e of llm.chat(request, AbortSignal.timeout(POLL_MS))) if (e.type === 'text-delta') reply += e.text;
  } catch (e) {
    console.warn('[room-poll]', agent.name, errorText(e));
  }
  return saysYes(reply);
}

export async function pollRoom(roomId: string, message: string): Promise<RoomPollReply> {
  const [settings, rooms, agents, board] = await Promise.all([settingsNow(), listRooms(), agentStore.load(), loadBoard(roomId)]);
  const room = rooms.find((r) => r.id === roomId);
  if (!room) return { error: 'The room is gone.' };
  const members = roomAgents(room, agents);
  const said = await Promise.all(members.map((a) => wouldAnswer(settings, a, turnQuestion(room, board, a, members, message))));
  const names = (yes: boolean) => members.flatMap((a, i) => (said[i] === yes ? [a.name] : []));
  return { yes: names(true), no: names(false) };
}

export function listenRoomPoll() {
  onRuntime(ROOM_POLL, (msg, sender) => {
    if (!isExtensionPage(sender)) return;
    return pollRoom(msg.roomId, msg.message).catch((e: unknown): RoomPollReply => ({ error: errorText(e) }));
  });
}
