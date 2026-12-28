// Under the conversation: the page the agent works on, what goes with it, and what the agent may do there.
// With projects made, the chat says its project beside the page and chooses another there (not floating on a page).
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { browser } from 'wxt/browser';
import { agentStore, withSite, type AgentProfile } from '../../agents/profiles';
import { isHost } from '../../core/hosts';
import { hostOf, isNewTab } from '../../core/util';
import { POLICY_LABELS, type SitePolicy } from '../../core/site-policy';
import { PolicySelect } from '../../ui/PolicySelect';
import { useConversationPolicies, useSitePolicies } from '../../ui/useSitePolicies';
import type { PageTarget } from './usePageTarget';
import { Chip } from '../../ui/Chip';
import { FLOATING, FULL, MANAGER, MANAGER_CHILD, PREVIEW } from '../../ui/floating-frame';

// A chat of the Agents Panel works on no page until its agent opens one (an agent started with none).
const NO_TAB_LABEL = MANAGER ? 'no page' : 'no tab';
import { projectOf, type Project } from '../../projects/store';
import { chooseChatProject, useChatProject, useConversationProject } from './chat-project';
import { useProjects } from '../../ui/useProjects';
import { ProjectMark } from '../manager/ProjectParts';
import { Popover } from '../../ui/Popover';
import { faviconOf, openWindows, pickerWindows, showTab, type PickerWindow } from './tab-picker';
import { ownWindowIds } from '../../page/background-tab';

const NOT_GIVEN = 'not-given'; // the page bar's choice for a site that is not one of the agent's
// The chat floating on a page has no policy to choose: the page could lead a click to it (its frame
// made transparent) and the keyboard on to "Act without asking" for its own site. The side panel has.
const CHOOSES_POLICY = !FLOATING;

// `matches`: what matched the page's site, behind one button (SiteMatches), given the page's host.
// `blacklist`: the word blacklist's chip (BlacklistChip).
export function PageBar({ page, conversationId, matches, selection, blacklist, profile, noProject, children }: { noProject?: boolean; page: PageTarget; conversationId: string; matches?: (host: string) => ReactNode; selection: ReactNode; blacklist?: ReactNode; profile?: AgentProfile; children: ReactNode }) {
  const blank = isNewTab(page.url);
  const host = blank ? 'new tab' : page.url ? hostOf(page.url) || page.url : '';
  const [policies, setPolicy] = useSitePolicies();
  // Allowed to act without asking in this conversation (the card's "In this conversation"): a chip
  // over the site's policy, with × to ask again.
  const [inConversation, setInConversation] = useConversationPolicies(conversationId);
  const projects = useProjects();
  useConversationProject(noProject ? undefined : conversationId);
  const project = projectOf({ projectId: useChatProject() }, projects);
  return (
    <div className="pagebar">
      {children}
      {page.bindTo ? <TabPicker page={page} host={host} bindTo={page.bindTo} /> : <span className="host" title={page.title}>{host || NO_TAB_LABEL}</span>}
      {!FLOATING && !PREVIEW && projects.length > 0 && <ProjectPicker project={project} projects={projects} conversationId={conversationId} fixed={noProject} />}
      {selection}
      {matches?.(host)}
      {blacklist}
      {CHOOSES_POLICY && page.access === 'ok' && !profile && (
        <PolicySelect label={`Policy on ${host}`} title="What the agent may do on this site" value={policies[host]} onChange={(p) => setPolicy(host, p)} />
      )}
      {CHOOSES_POLICY && page.access === 'ok' && profile && isHost(host) && (
        // This site made one of the agent's (with its policy: the chat opens with it here), or not.
        <select aria-label={`${profile.name} on ${host}`} title={`What ${profile.name} may do on this site; with a policy of its own, the chat opens with it here`} value={profile.sites[host] ?? NOT_GIVEN}
          onChange={(e) => {
            const policy = e.target.value === NOT_GIVEN ? undefined : (e.target.value as SitePolicy);
            void agentStore.update(profile.id, (a) => withSite(a, host, policy));
          }}>
          <option value={NOT_GIVEN}>{profile.onlyItsSites ? `Not given to ${profile.name}` : `Not ${profile.name}'s: the site's policy`}</option>
          {Object.entries(POLICY_LABELS).map(([v, label]) => <option key={v} value={v}>{label}</option>)}
        </select>
      )}
      {inConversation[host] && (
        <Chip className="skill-chip" icon="ok" title="Acts without asking on this site in this conversation"
          remove={{ label: 'Ask again on this site in this conversation', onClick: () => setInConversation(host, 'ask') }}>
          this conversation
        </Chip>
      )}
      {page.access === 'restricted' && !blank && <span className="muted">not accessible</span>}
      {page.access === 'needs-permission' && <button onClick={page.grant}>Allow</button>}
    </div>
  );
}

// The project the chat's conversation is of, and the choice of another (or none) among the Agents Panel's. One
// started by another agent of the panel says its parent's, with no choice.
const aboutProject = (p: Project) => `This conversation is of the project "${p.name}"${p.description ? `: ${p.description}` : ''}`;
function ProjectPicker({ project, projects, conversationId, fixed }: { project?: Project; projects: readonly Project[]; conversationId: string; fixed?: boolean }) {
  const choose = (id: string | undefined) => void chooseChatProject(id, conversationId).catch((e: unknown) => console.error('[project]', e));
  const label = project ? <><ProjectMark project={project} small /> {project.name}</> : 'No project';
  if (MANAGER_CHILD || fixed) return project ? <span className="skill-chip project-chip" title={aboutProject(project)}>{label}</span> : null;
  return (
    <span className="project-chip project-picker">
      <Popover className={`chip-button${project ? '' : ' muted'}`} title={`${project ? aboutProject(project) : 'This conversation is of no project'}. Choose another project`} label={label}>
        {(close) => (
          <div className="menu" role="menu" aria-label="Project of this conversation">
            {projects.map((p) => (
              <button key={p.id} role="menuitemradio" aria-checked={project?.id === p.id} className="menu-option" title={p.description} onClick={() => { choose(p.id); close(); }}>
                <ProjectMark project={p} small /> {p.name}
              </button>
            ))}
            <button role="menuitemradio" aria-checked={!project} className="menu-option" onClick={() => { choose(undefined); close(); }}>No project</button>
          </div>
        )}
      </Popover>
    </span>
  );
}

// The tab the chat works on, and the choice of another: any open tab, the one you are on ("Use this
// tab"), or its own brought to the front ("Go to it"). The window's side panel, the full-screen chat and
// the agent manager's chats (not the tabs its other rows work on): the floating chat and a tab's own
// panel keep their tab.
function TabPicker({ page, host, bindTo }: { page: PageTarget; host: string; bindTo: (tabId: number) => void }) {
  const label = page.unassigned && page.tabId === undefined ? 'no page' : page.elsewhere ? `Working on: ${page.title || host}` : host || NO_TAB_LABEL;
  const title = page.unassigned && page.tabId === undefined ? 'No page: nothing of a page goes with your messages; its agent opens a tab of its own if a tool needs one. Choose a tab' : page.elsewhere ? label : `Working on: ${page.title || host || NO_TAB_LABEL}. Choose another tab`;
  return (
    <span className="host tab-picker">
      <Popover className={`chip-button${page.elsewhere ? '' : ' plain'}`} title={title} label={label}>
        {(close) => (
          <div className="menu tab-picker-menu" role="menu" aria-label="Tab the chat works on">
            {page.unassign && (
              <button role="menuitemradio" aria-checked={!!page.unassigned && page.tabId === undefined} className="menu-option" title="No page: nothing of a page goes with your messages, and the page button is off. Its agent opens a tab of its own if a tool needs one"
                onClick={() => { page.unassign!(); close(); }}>None</button>
            )}
            {page.elsewhere && (
              <button role="menuitem" className="menu-option" title={page.elsewhere.title} onClick={() => { bindTo(page.elsewhere!.tabId); close(); }}>Use this tab</button>
            )}
            {page.tabId !== undefined && (page.elsewhere || FULL || MANAGER) && (
              <button role="menuitem" className="menu-option" title={`Bring ${page.title || host} to the front of its window`} onClick={() => { void showTab(page.tabId!).catch(() => undefined); close(); }}>Go to it</button>
            )}
            <OpenTabs chat={page.tabId} user={page.elsewhere?.tabId ?? page.tabId} taken={page.taken} onPick={(id) => { bindTo(id); close(); }} />
          </div>
        )}
      </Popover>
    </span>
  );
}

// Full screen, and in the agent manager, you are on the chat's own page's tab.
const userTab = async (user?: number) => (FULL || MANAGER ? (await browser.tabs.getCurrent())?.id : user);

// The open tabs, by window, read as the menu opens. Once there, the focus goes to the chat's tab when
// nothing in the menu has it yet.
// `taken`: tabs another agent works on (the agent manager's other rows), shown but not chosen.
function OpenTabs({ chat, user, taken, onPick }: { chat?: number; user?: number; taken?: readonly number[]; onPick: (tabId: number) => void }) {
  const [windows, setWindows] = useState<PickerWindow[]>();
  const first = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let on = true;
    const read = async () => {
      const [open, own, you] = await Promise.all([openWindows(), ownWindowIds(), userTab(user)]);
      // In the agent manager, its own tab is not one to work on.
      return pickerWindows(open, { chat, user: you, skip: (id) => own.includes(id), ...(MANAGER && { hide: you }) });
    };
    read().then((w) => on && setWindows(w), () => on && setWindows([]));
    return () => { on = false; };
  }, [chat, user]);
  useEffect(() => {
    const menu = first.current?.closest<HTMLElement>('[role="menu"]');
    if (!windows || !menu || menu.contains(document.activeElement)) return;
    (menu.querySelector<HTMLElement>('[aria-checked="true"]') ?? menu.querySelector<HTMLElement>('[role^="menuitem"]'))?.focus();
  }, [windows]);
  if (!windows) return <div className="menu-heading" role="presentation">Loading tabs…</div>;
  if (!windows.length) return <div className="menu-heading" role="presentation">No open tabs</div>;
  return windows.map((w, i) => (
    <div key={w.windowId} ref={i === 0 ? first : undefined} role="group" aria-label={w.label} className="tab-picker-window">
      <div className="menu-heading" role="presentation">{w.label}</div>
      {w.tabs.map((t) => {
        const another = !t.workingOn && !!taken?.includes(t.tabId);
        const marks = [t.workingOn && 'working on', another && "another session's", t.userOn && 'you are here', t.restricted && 'not accessible'].filter(Boolean).join(', ');
        return (
          <button key={t.tabId} role="menuitemradio" aria-checked={t.workingOn} className="menu-option tab-picker-tab" disabled={another}
            aria-label={marks ? `${t.title} (${marks})` : t.title} title={t.url} onClick={() => onPick(t.tabId)}>
            {t.url ? <img className="tab-favicon" src={faviconOf(t.url)} alt="" width={16} height={16} /> : <span className="tab-favicon" />}
            <span className="tab-picker-title">{t.title}</span>
            {marks && <span className="tab-mark">{marks}</span>}
          </button>
        );
      })}
    </div>
  ));
}
