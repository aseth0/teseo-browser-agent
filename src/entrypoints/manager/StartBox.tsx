// The box that starts a session at once, its first message written there with the agent it starts with: on
// the Agents Panel's Home (`large`: roomier) and on a project's page. The text, which grows, with the mic (sidepanel/useDictation) and Send
// beside it; under the box, what it goes with. It is the chat's message box (sidepanel/MentionComposer), with its mentions: $ the
// tools of the agent picked, / the skills, @ the agents it may ask, :: the sites, # the saved conversations;
// they are read from the text once its chat sends it. Enter sends, Shift+Enter makes a new line; blank text does
// not send. Beside the agent, the model it starts with (the agent's, until one is picked for this session; another
// agent drops it), how much that model thinks (kept for the model, as in the chat), and the tools and MCP servers
// the model is offered: the chat's own menus, which change the agent's tools, or with Browser the settings'. On Home it also says where it goes (`projects`, `rooms`): no project, a project (its agent, unless
// another was picked), or a room, whose agents @ names and which picks who answers, each with its own model.
import { useContext, useEffect, useMemo, useRef, useState } from 'react';
import { DEFAULT_AGENT_ID } from '../../agents/builtins';
import { agentLabel, type AgentProfile } from '../../agents/profiles';
import { agentNamed } from '../../context/inline-mentions';
import { bestEffort } from '../../core/errors';
import { MCP_CONNECT, type ToolInfo } from '../../core/protocol';
import { sendRuntime } from '../../core/runtime';
import type { Message } from '../../core/types';
import type { ChosenModel } from '../../manager/protocol';
import type { Project } from '../../projects/store';
import { roomAgents } from '../../rooms/moderator';
import type { Room } from '../../rooms/store';
import { sessionToolListed } from '../../session-store/offer';
import { activeTarget } from '../../storage/settings-select';
import type { Mentions } from '../../storage/settings-types';
import { SettingsContext, type SettingsValue } from '../../ui/settings-context';
import { McpButton, ToolsButton, useToolCatalog } from '../../ui/Tools';
import { useStableCallback } from '../../ui/useStableCallback';
import { boxOffers } from '../sidepanel/composer/offers';
import { DictateButton, DictationLines } from '../sidepanel/Dictation';
import { DictationStrip } from '../sidepanel/DictationStrip';
import { MentionComposer, type ComposerHandle } from '../sidepanel/MentionComposer';
import { ModelPicker } from '../sidepanel/ModelPicker';
import { ThinkingSelector } from '../sidepanel/ThinkingSelector';
import { menuOnDemand, useToolMenus } from '../sidepanel/useAgentTools';
import { useDictation, useWhenDictated } from '../sidepanel/useDictation';

// Where the message goes, with the agent picked (a room picks its own).
export interface StartTo {
  agentId: string;
  model?: ChosenModel; // picked for it (none: the agent's, or the settings')
  projectId?: string;
  roomId?: string;
}

// What the box offers, the same wherever it is.
export interface StartFrom {
  agents: AgentProfile[]; // those a session can start with
  profiles: AgentProfile[]; // the agents of Settings → Agents, on or off
}

interface Props extends StartFrom {
  label: string; // what the box is, for a screen reader
  placeholder: string;
  agentId: string; // the one it starts with, until another is picked (or when the one picked is gone)
  projects?: readonly Project[];
  rooms?: readonly Room[];
  large?: boolean;
  onStart: (text: string, to: StartTo) => void;
  focus?: boolean; // asked for the caret: taken once the box is there, at the end of its text, then told (`onFocused`)
  onFocused?: () => void;
}

const NONE: never[] = [];
const AGENTS_ONLY: Mentions = { templates: false, skills: false, tools: false, agents: true, history: false, bookmarks: false }; // in a room, as its channel's box

// The room's agents named as its channel names them (rooms/board mentionsIn): "@research-bot" is "@Research Bot".
const withRoomNames = (text: string, members: AgentProfile[]) => {
  const named = agentNamed(members);
  return text.replace(/(^|\s)@([A-Za-z0-9-]+)/g, (all, before: string, written: string) => {
    const name = named(written);
    return name ? `${before}@${name}` : all;
  });
};

// Once the settings are read: what it offers comes from them.
export function StartBox(props: Props) {
  const context = useContext(SettingsContext);
  return context && <Box {...props} context={context} />;
}

function Box({ context, label, placeholder, agents, profiles, agentId, projects = NONE, rooms = NONE, large, onStart, focus, onFocused }: Props & { context: SettingsValue }) {
  const [text, setText] = useState('');
  const [chosen, setChosen] = useState<string>(); // the agent picked by hand
  const [where, setWhere] = useState(''); // "project:<id>" or "room:<id>"; else none
  const [own, setOwn] = useState<{ of: string; model: ChosenModel }>(); // the model picked, with the agent it was picked for
  const { settings } = context;
  const composer = useRef<ComposerHandle>(null);
  useEffect(() => {
    if (!focus) return;
    composer.current?.focusEnd();
    onFocused?.();
  }, [focus, onFocused]);
  const project = projects.find((p) => where === `project:${p.id}`);
  const room = rooms.find((r) => where === `room:${r.id}`);
  const has = (id: string | undefined) => id !== undefined && agents.some((a) => a.id === id);
  const picked = has(chosen) ? chosen! : has(project?.agentId) ? project!.agentId! : agentId;

  const profile = picked === DEFAULT_AGENT_ID ? undefined : agents.find((a) => a.id === picked);
  const model = own?.of === picked ? own.model : undefined;
  const target = activeTarget(settings, model ?? profile); // as its chat works it out (manager-chat useChatTarget)

  // As a chat does when its conversation starts: the servers' tools are there to mention, and its first message waits for none.
  useEffect(() => void bestEffort(sendRuntime({ type: MCP_CONNECT }), 'mcp-connect'), []);
  const everyTool = useToolCatalog(undefined, JSON.stringify(settings.mcpServers ?? NONE));
  const catalog = useMemo(() => everyTool.filter((t) => sessionToolListed(t.name, settings)), [everyTool, settings]);
  const members = useMemo(() => (room ? roomAgents(room, profiles) : undefined), [room, profiles]);
  const offers = useMemo(() => {
    if (members) return { tools: NONE, disabledTools: undefined, agents: members, noAgents: undefined };
    return boxOffers(profile, catalog, profiles, settings);
  }, [settings, members, profile, profiles, catalog]);
  const mentions = room ? AGENTS_ONLY : settings.mentions;

  const dictation = useDictation({ composer, setInput: setText, chat: { providerId: target.provider?.id, model: target.model } });
  const whenDictated = useWhenDictated(dictation);
  const start = useStableCallback(() => {
    const said = text.trim();
    if (!said) return;
    onStart(members ? withRoomNames(said, members) : said, { agentId: picked, ...(model && !room && { model }), ...(project && { projectId: project.id }), ...(room && { roomId: room.id }) });
    setText('');
  });
  const send = () => whenDictated(start); // dictating: it stops, and goes once the last words are in
  // Not a form: Enter in the model's filter, or a click on a picker, would send it.
  return (
    <div className={`start-session${large ? ' large' : ''}`} role="group" aria-label={label}>
      <div className={`start-box${dictation.state === 'recording' || dictation.state === 'finishing' ? ` dictation-${dictation.state}` : ''}`}>
        <DictationStrip dictation={dictation} />
        <MentionComposer ref={composer} value={text} onChange={setText} onSend={send} placeholder={placeholder} label="Its first message" tools={offers.tools} disabledTools={offers.disabledTools}
          agents={offers.agents} noAgents={offers.noAgents} mentions={mentions} bookmarksRoot={settings.bookmarks?.rootId} />
        <DictateButton dictation={dictation} />
        <button className="primary" onClick={send} disabled={!text.trim() && dictation.state === 'idle'}>Send</button>
      </div>
      <DictationLines dictation={dictation} />
      <div className="start-session-controls">
        {(projects.length > 0 || rooms.length > 0) && (
          <select value={project || room ? where : ''} onChange={(e) => setWhere(e.target.value)} aria-label="Where it goes" title="The project it starts in, or the room it is written to">
            <option value="">No project</option>
            {projects.length > 0 && <optgroup label="Projects">{projects.map((p) => <option key={p.id} value={`project:${p.id}`}>{p.name}</option>)}</optgroup>}
            {rooms.length > 0 && <optgroup label="Rooms">{rooms.map((r) => <option key={r.id} value={`room:${r.id}`}>{r.name}</option>)}</optgroup>}
          </select>
        )}
        {!room && (
          <select value={picked} onChange={(e) => setChosen(e.target.value)} aria-label="Its agent" title="The agent it starts with">
            {agents.map((a) => <option key={a.id} value={a.id}>{agentLabel(a)}</option>)}
          </select>
        )}
        <span className="spacer" />
        {!room && <ToolMenus context={context} catalog={catalog} profile={profile} profiles={profiles} />}
        {!room && target.provider && <ThinkingSelector provider={target.provider} model={target.model} />}
        {!room && <ModelPicker named providerId={target.provider?.id} model={target.model} onPick={(providerId, id) => setOwn({ of: picked, model: { providerId, model: id } })} />}
      </div>
    </div>
  );
}

const NO_HISTORY: Message[] = [];

// The chat's tools and MCP menus, as the session's own chat will show them: in a row of its own, which starts agents
// in rows (agents/panel).
function ToolMenus({ context: { settings, update }, catalog, profile, profiles }: { context: SettingsValue; catalog: ToolInfo[]; profile?: AgentProfile; profiles: AgentProfile[] }) {
  const { menuTools, toolSettings, onToolSettings } = useToolMenus({ settings, onChange: update, toolCatalog: catalog, profile, agents: profiles, starts: true });
  const onDemand = useMemo(() => menuOnDemand(settings, menuTools, profile, NO_HISTORY), [settings, menuTools, profile]);
  const menu = { tools: menuTools, settings: toolSettings, onChange: onToolSettings, onDemand };
  return <><ToolsButton {...menu} /><McpButton {...menu} /></>;
}
