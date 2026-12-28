// The chat shown as JSON (Show the chat as → JSON): the conversation exactly as the next request would send
// it, OpenAI messages with the system prompt and the hidden context (page blocks, site skills), without the
// model's reasoning; as a JSON tree in the code blocks' colors, each object and array folding, with copy and
// download. Each request already sent has its own in Layers (its Sent layer, JSON).
import { memo, useMemo } from 'react';
import { buildSystemPrompt } from '../../context/request';
import type { Message } from '../../core/types';
import type { AutoInjectKind } from '../../context/auto-inject';
import { modelView } from '../../context/compaction';
import { toOpenAIMessages } from '../../providers/wire';
import { Icon } from '../../ui/chat-icons';
import { CopyIconButton, IconButton } from '../../ui/icons';
import { downloadText, fileStamp } from '../../ui/download';
import { JsonTree } from '../../ui/JsonTree';
import { useRequestAs } from '../../ui/useRequestAs';
import { useActiveAgent } from './AgentPicker';
import { useSettingsContext } from '../../ui/settings-context';
import { plural } from '../../core/util';

const CLIP = 300; // characters of a long text shown before "more"
const OPEN_DEPTH = 2; // the list and each message open; what is in a message folded

export const ConversationJson = memo(function ConversationJson({ history, skip }: { history: Message[]; skip?: readonly AutoInjectKind[] }) {
  const { settings } = useSettingsContext();
  const { agent } = useActiveAgent(settings);
  const { settings: seen, skills, templates, asks, memory, heldSkills, sessionStore } = useRequestAs(agent, settings, history, skip);
  const messages = useMemo(() => {
    const view = modelView(buildSystemPrompt({ settings: seen, skills, templates, agent, asksAgents: asks, memory, heldSkills, sessionStore }), history);
    return toOpenAIMessages(view.system, view.messages);
  }, [seen, skills, templates, agent, asks, memory, heldSkills, sessionStore, history]);
  const json = () => JSON.stringify(messages, null, 2);
  return (
    <div className="chat-json">
      <div className="chat-json-head" role="toolbar" aria-label="The conversation as JSON">
        <span className="chat-json-title" title="The messages the next request carries, as the model receives them (tool definitions not shown)">Sent to the model</span>
        <span className="muted">{plural(messages.length, 'message')}</span>
        <span className="spacer" />
        <CopyIconButton text={json} label="Copy the JSON" />
        <IconButton label="Download the JSON" icon={<Icon name="save" size={14} />} onClick={() => downloadText(`teseo-conversation-${fileStamp()}.json`, json())} />
      </div>
      <JsonTree value={messages} openDepth={OPEN_DEPTH} clip={CLIP} />
    </div>
  );
});
