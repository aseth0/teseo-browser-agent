// The background of an empty chat: what can be mentioned to the chat's agent (sidepanel/mention-map), faded until
// pointed at. As a diagram (sidepanel/MentionTree), the agent and a branch per kind, a click writing the start of
// its mentions in the message box; or as the list it was before, a table of groups (site templates with ::, skills
// with /, tools with $ by group, the agents it may ask with @, and each MCP server's tools apart), a group opening
// to its mentions, each a button that writes it in the box. This browser remembers which.
import { Fragment, useState } from 'react';
import type { ToolInfo } from '../../core/protocol';
import type { Mentions } from '../../storage/settings-types';
import { slugOf } from '../../context/sources';
import { agentSlug } from '../../context/inline-mentions';
import type { AskableAgent } from './composer/suggestions';
import { useConversations } from '../../ui/useConversations';
import { useTemplates } from '../../ui/templates/useTemplates';
import { useSkills } from '../../ui/Skills';
import { toolGroupLabel } from '../../ui/Tools';
import { mentionsOn } from '../../storage/settings-select';
import { mentionMap, type MapKind } from './mention-map';
import { MentionTree } from './MentionTree';

interface Props {
  tools: ToolInfo[]; // those the chat's agent is offered
  disabledTools: string[];
  agent: string; // the chat's agent, its label
  model?: string;
  agents?: AskableAgent[]; // those the chat's agent may ask
  mentions?: Mentions;
  onInsert: (token: string) => void;
}

const RECENT = 8; // saved conversations listed
const VIEW_KEY = 'mentionsView'; // 'list', or the diagram

const keptView = () => {
  try {
    return localStorage.getItem(VIEW_KEY) === 'list' ? 'list' : 'diagram';
  } catch {
    return 'diagram'; // this browser may refuse it
  }
};

export function MentionsHelp({ tools, disabledTools, agent, model, agents = [], mentions = {}, onInsert }: Props) {
  const templates = useTemplates().filter((t) => t.enabled);
  const skills = useSkills().filter((s) => s.enabled);
  const conversations = useConversations();
  const [view, setView] = useState<'diagram' | 'list'>(keptView);
  const show = (v: 'diagram' | 'list') => {
    setView(v);
    try {
      localStorage.setItem(VIEW_KEY, v);
    } catch {
      // kept for this page only
    }
  };
  const kinds = mentionMap({
    templates, skills, tools, disabledTools,
    agents: agents.filter((a) => agentSlug(a.name)).map((a) => ({ slug: agentSlug(a.name), title: a.description.trim() || a.name })),
    conversations: conversations.slice(0, RECENT).map((c) => ({ slug: slugOf(c.title), title: c.title })),
    on: { templates: mentionsOn({ mentions }, 'templates'), skills: mentionsOn({ mentions }, 'skills'), tools: mentionsOn({ mentions }, 'tools'), agents: mentionsOn({ mentions }, 'agents'), history: mentionsOn({ mentions }, 'history') },
    toolLabel: toolGroupLabel,
  });
  if (!kinds.length) return null;
  return (
    <div className="mentions-help" role="region" aria-label="What you can mention">
      <div className="mentions-help-head">
        What you can mention
        <span className="mentions-help-views" role="group" aria-label="Shown as">
          <button aria-pressed={view === 'diagram'} onClick={() => show('diagram')}>Diagram</button>
          <button aria-pressed={view === 'list'} onClick={() => show('list')}>List</button>
        </span>
      </div>
      {view === 'diagram' ? <MentionTree kinds={kinds} agent={agent} model={model} onWrite={onInsert} /> : <MentionList kinds={kinds} onInsert={onInsert} />}
    </div>
  );
}

// The list: a table of the groups, a click opening one to its mentions.
function MentionList({ kinds, onInsert }: { kinds: MapKind[]; onInsert: (token: string) => void }) {
  const [open, setOpen] = useState<Set<string>>(new Set());
  const toggle = (id: string) =>
    setOpen((o) => {
      const next = new Set(o);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  return (
    <table className="mentions-help-list" aria-label="Mentions by group">
      <tbody>
        {kinds.map((section) => (
          <Fragment key={section.id}>
            <tr className="mentions-help-section">
              <td colSpan={3} title={section.how}>{section.title}</td>
            </tr>
            {section.groups.map((g) => (
              <Fragment key={g.id}>
                <tr className="mentions-help-group" aria-expanded={open.has(g.id)} onClick={() => toggle(g.id)}>
                  <td className="mentions-help-trigger">{section.trigger}</td>
                  <td>{open.has(g.id) ? '▾' : '▸'} {g.name}</td>
                  <td className="mentions-help-count">{g.items.length}</td>
                </tr>
                {open.has(g.id) && (
                  <tr>
                    <td colSpan={3} className="mentions-help-items">
                      {g.items.map((i) => (
                        <button key={i.token} className={`mention-chip${i.off ? ' off' : ''}`} title={`${i.title}${i.off ? '\n(off: offered for that message only)' : ''}`} onClick={() => onInsert(i.token)}>
                          {i.token}
                        </button>
                      ))}
                    </td>
                  </tr>
                )}
              </Fragment>
            ))}
          </Fragment>
        ))}
      </tbody>
    </table>
  );
}
