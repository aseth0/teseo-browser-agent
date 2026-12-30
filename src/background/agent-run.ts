// A chat's run: the provider checked, the agent's setup (its tools, skills, templates, sites and the
// agents it may ask: background/run-setup), the page and the rest of the turn's context added to
// your message, then the agent loop, its events sent to the panel as they come. Sub-agents
// (agent.ask) run in background/sub-agent.
import { browser } from 'wxt/browser';
import { agentAllows, agentById, agentNameById, agentStore } from '../agents/profiles';
import { agentChangeItem } from '../context/agent-change';
import { DEFAULT_AGENT_NAME, isEmptyAgent } from '../agents/builtins';
import { ASK_TOOL } from '../agents/ask';
import { forcedToolChoice } from '../context/inline-mentions';
import { excludedTools } from '../context/request';
import { stepPlanReminder } from '../context/plan-reminder';
import { withPlansDismissed } from '../tools/user/shapes';
import { stepAttachItems } from '../context/step-attach';
import { turnContext } from '../context/turn';
import { hasMessageTime, messageTimeItem } from '../context/date-time';
import { runAgentLoop, type LoopOptions } from '../core/agent-loop';
import { execute } from '../core/tool-exec';
import { stepsAllowed } from '../core/limits';
import { toWireName, type ToolRegistry } from '../core/tool-registry';
import type { SitePolicy } from '../core/site-policy';
import { expandTools } from '../scheduled/tools';
import { SCHEDULED_CREATE } from '../scheduled/model-tools';
import { keep } from '../core/kept-results';
import { phaseRecorder } from '../core/phases';
import { withOnDemand, type OnDemandGroup } from '../tools/load';
import { turnGroups } from '../tools/load-names';
import { turnToolMatch, toolMatchNote } from '../tools/match-turn';
import { matchesAny } from '../tools/match';
import { indexToolsLater } from '../tools/tool-index';
import { autoInjectOn } from '../context/auto-inject';
import { meaningOffFor } from '../context/meaning-off';
import { MEANING_FAILED_NOTICE } from '../memory/query-meaning';
import { appendContext, keepSystemMemory } from '../core/messages';
import { memoryChanges } from '../memory/prompt';
import { seenWhole } from '../context/compaction';
import { text } from '../core/model-texts';
import type { BackgroundToPanel } from '../core/protocol';
import type { createQuestions } from '../core/questions';
import type { AccessRequest, ToolContext, ToolMatch, UserReply, UserRequest } from '../core/types';
import { hostOf } from '../core/util';
import { DEFAULT_LOG_MODE } from '../logs/actions';
import { loadMemory } from '../memory/store';
import { listProjects, projectOf } from '../projects/store';
import { isModerator, moderatorFor } from '../rooms/moderator';
import { ROOM_BOARD_SOURCE, takeInbox } from '../rooms/comments';
import { listRooms, roomOf, roomProject } from '../rooms/store';
import { providerAccess } from '../page/access';
import { blankReady } from '../page/background-tab';
import { conversationPolicies } from '../policy/store';
import { skillStore } from '../skills/store';
import { templateStore } from '../templates/store';
import { blacklistGate, wentMasked } from '../word-blacklist/gate';
import { loadBlacklist } from '../word-blacklist/store';
import { reachOrAsk } from '../providers/provider-access';
import { nameConversation, titleWanted } from './session-title';
import { typedIn } from '../history/store';
import { createProvider } from '../providers/registry';
import { learnFrom, loopOptions, prepareAgent, targetFor, type RunMessage, type RunScope } from './run-setup';
import { settingsNow } from './settings';
import { ownTabOf, runSubAgent, tabForOwn } from './sub-agent';
import { tabUrl, urlOfTab } from './tabs';
import { workingTab } from './agent-tab';
import type { ToolsFor } from './tool-catalog';
import type { StartedAgents } from './started-agents';
import { notingTab } from './job-tab';
import type { JobIo, ScriptHost } from './scripts';

// What a run with no chat goes with (a scheduled task's: background/scheduled): where its model's view of the
// conversation starts (the session keeps it all), what it may do unattended over the site policies, and the tools
// it gets: exactly those, whether its agent has them or not (none: its agent's; the user's own tools and tools.* always).
export interface AwayExtras {
  modelFrom?: number;
  policy?: SitePolicy;
  onlyTools?: string[];
}

// What a run is given by its chat's session.
export interface RunContext {
  toolsFor: ToolsFor;
  signal: AbortSignal; // stopped, or replaced by a new run
  send: (m: BackgroundToPanel) => void; // to the panel, until the run stops
  questions: ReturnType<typeof createQuestions<BackgroundToPanel>>;
  interact: (request: UserRequest, signal?: AbortSignal) => Promise<UserReply>;
  startedAt: number; // the response time counts reading the page too
  dismissedPlans: ReadonlySet<string>; // the plans the user took away while it goes (its calls' ids)
  // What hosts the agents the chat's agent starts in the background (background/started-agents); none:
  // it starts none there (an agent started so: one level only).
  started?: Pick<StartedAgents, 'host'>;
  // What hosts the scripts its tools leave running in the background (background/scripts); none: they run in the turn.
  scripts?: Pick<ScriptHost, 'start'>;
  away?: AwayExtras;
}

export async function runAgent(msg: RunMessage, { toolsFor, signal, send, questions, interact, startedAt, dismissedPlans, started, scripts, away }: RunContext) {
  // The files (and a tab's audio transcribed) attached to your message that were cut, whole, for tools.read_more.
  for (const k of msg.kept ?? []) {
    const breaks = Array.isArray(k.breaks) ? k.breaks.map(Number).filter(Number.isFinite) : undefined;
    keep(msg.conversationId, { id: String(k.id), text: String(k.text), source: String(k.source), limit: k.limit === 'tabAudio' ? 'tabAudio' : 'attachedFile', next: Number(k.next) || 0, ...(breaks && { breaks }) });
  }
  // The turn's phases (core/phases), sent as they go: those the panel measured before it (compacting),
  // the wait for the worker, then the run's own.
  const phases = phaseRecorder((phase) => send({ type: 'phase', phase }));
  for (const p of Array.isArray(msg.lead) ? msg.lead : []) send({ type: 'phase', phase: p });
  if (typeof msg.sentAt === 'number' && startedAt >= msg.sentAt) phases.add({ kind: 'start', label: 'Starting the agent', at: msg.sentAt, ms: startedAt - msg.sentAt });
  const setup = phases.start({ kind: 'setup', label: 'Setting up', at: startedAt });
  // This run's questions: once it stops, answered no without asking.
  const askAccess = (access: AccessRequest) => questions.ask((id) => ({ type: 'access', id, ...access }), false, signal);
  let settings = await settingsNow();
  const cfg = settings.providers.find((p) => p.id === msg.providerId);
  if (!cfg) {
    setup.end('provider not configured');
    return send({ type: 'error', error: 'Provider not configured' });
  }
  setup.note(`${cfg.name} · ${msg.model}`);
  // The provider's site is granted at runtime (Test connection in Settings, or here, once).
  if (!(await reachOrAsk(cfg, askAccess))) {
    setup.end('no access to the provider');
    return send({ type: 'error', error: `No access to ${providerAccess(cfg).site}: allow it to use the provider "${cfg.name}", or test it in Settings → Providers.` });
  }

  const [allSkills, allTemplates, agents, allMemory, projects, rooms] = await Promise.all([skillStore.load(), templateStore.load(), agentStore.load(), loadMemory(), msg.projectId ? listProjects() : [], msg.projectId ? listRooms() : []]);
  // The Agents Panel's project, or room, while it still exists: a room's runs have its memory as a project's.
  const room = roomOf(msg, rooms);
  const project = projectOf(msg, projects) ?? (room && roomProject(room));
  // A room's moderator, with its room's instructions (none: the room is gone, and it has none).
  const found = agentById(agents, msg.agentId);
  const asFound = isModerator(found) && room ? moderatorFor(room, agents) : found;
  // EmptyAgent and a room's moderator get your message as you wrote it: no page, no mentions, nothing attached.
  const bare = isEmptyAgent(asFound) || isModerator(asFound);
  // A scheduled task's run: the model sees its last runs only.
  let history = away?.modelFrom ? msg.history.slice(away.modelFrom) : msg.history;
  const { tabId } = msg;
  const listedUrl = tabId === undefined ? undefined : await tabUrl(tabId); // the page whose tools come next
  // The tab it works on: this one, until browser.switch_to_tab moves it to another (background/agent-tab), which
  // the chat then works on too ('own-tab'). browser.navigate opens pages in tabs apart.
  const work = workingTab(tabId, { conversationId: msg.conversationId, web: settings.webSearch, moved: (id) => send({ type: 'own-tab', tabId: id }) });
  setup.end();
  const listing = phases.start({ kind: 'tools', label: 'Listing the tools' });
  const listed = await toolsFor(tabId, settings, { url: listedUrl, signal, chat: true }).finally(() => listing.end());
  const { mcpErrors } = listed;
  // A scheduled task's tools are exactly those it names (a whole MCP server: every tool it has now), whether its
  // agent has them or Settings → Tools has them on.
  const only = away?.onlyTools && expandTools(away.onlyTools, listed.registry.list().map((t) => t.name));
  // A scheduled run with its agent's own tools is not given scheduled.create: a task does not schedule tasks by
  // itself, unless the user chose that tool for it.
  const all = only ? onlyThese(listed.registry, only) : away ? listed.registry.without([SCHEDULED_CREATE]) : listed.registry;
  if (only) settings = { ...settings, disabledTools: listed.registry.list().filter((t) => !keptAlways(t) && !only.includes(t.name)).map((t) => t.name) };
  const agent = only && asFound ? { ...asFound, tools: [...only] } : asFound;
  // A server that could not be reached is not said in the chat (the MCP menu marks it, and Layers'
  // phase counts it), unless the model calls one of its tools: then why, once per server.
  const saidUnreached = new Set<string>();
  const unreachedCall = (name: string) => {
    const e = mcpErrors.find((x) => name.startsWith(`mcp.${x.server}.`) || name.startsWith(toWireName(`mcp.${x.server}.`)));
    if (!e || saidUnreached.has(e.server)) return;
    saidUnreached.add(e.server);
    send({ type: 'notice', text: e.signIn ? `${e.error} Its tools are not offered until then.` : `MCP server "${e.server}" could not be reached, its tools are not offered: ${e.error}` });
  };
  const run: RunScope = {
    msg, settings, all, agents, allSkills, allTemplates, allMemory, project, room, listedUrl, askAccess, signal, send, questions, interact, dismissedPlans, phases, started,
    ...(away?.policy && { policyOverride: away.policy }),
    logMode: settings.logs?.actions ?? DEFAULT_LOG_MODE,
    conversationId: msg.conversationId ?? crypto.randomUUID(),
    // What the user allowed for this conversation comes before the site policies.
    inConversation: msg.conversationId === undefined ? undefined : conversationPolicies(msg.conversationId),
    runSubAgent: (sub) => runSubAgent(run, sub),
    // The page it is on as each request goes (it may have moved to another one).
    // Turned off in the chat: none of it.
    blacklist: blacklistGate(msg.wordBlacklist === false ? undefined : await loadBlacklist(), {
      sticky: wentMasked(history) || !!msg.wordBlacklist,
      pageUrl: () => urlOfTab(work.id),
    }),
  };

  // Beside the turn, which does not wait for it: its title, asked of the same model under the same word blacklist.
  if (titleWanted(msg, settings, { away, room, bare })) void nameConversation({ provider: run.blacklist.provider(createProvider(cfg), cfg.id), model: msg.model, conversationId: run.conversationId, message: typedIn(msg.history) });

  const target = await targetFor(settings, cfg, msg.model, { tokens: msg.contextWindow, source: msg.contextWindowSource });
  const main = prepareAgent(run, agent, 1, target, history);
  const { seen, skills, templates, memory, registry } = main;
  // The system prompt keeps the memory it started with: a new one is kept from this turn on.
  if (main.built) {
    history = keepSystemMemory(history, main.built);
    send({ type: 'system-memory', memory: main.built });
  }
  let mentionedTools: string[] = []; // $tool: offered even if off, and asked for; agent.ask too with an @agent
  let forcedTools: string[] = []; // those Settings → Tools' forcing applies to: the $tool ones
  let held: OnDemandGroup[] = []; // the tool groups the message did not match, for tools.load (Only matching)
  let toolMatch: ToolMatch | undefined; // what was decided of them (by name, the groups Only matching offered go in full)
  // EmptyAgent gets your message as you wrote it: no page, no mentions, nothing attached.
  const last = history.at(-1);
  if (last?.role === 'user' && !bare) {
    // An agent that uses only its sites gets the page only there; without the page, the model is
    // told why.
    const agentGetsPage = !agent || agentAllows(agent, hostOf(listedUrl));
    const skipped = last.pageSkipped;
    const noPageReason = () =>
      skipped === 'none' || (msg.ownTab && tabId === undefined) ? undefined // no page (yet): none to tell of, until its agent opens one
      : skipped === 'off' ? text('context.no_page_off')
      : skipped === 'unreadable' || tabId === undefined ? text('context.no_page_unreadable')
      : !agentGetsPage ? text('context.no_page_agent', { agent: agent.name })
      : undefined;
    const thisTurn = { conversationId: run.conversationId }; // the message's vector is asked once for memory and the tool groups, for this conversation
    const preparing = phases.start({ kind: 'context', label: 'Preparing your message' });
    const turn = await turnContext(
      { history, tabId, url: listedUrl, includePage: msg.includePage && agentGetsPage, noSelection: msg.noSelection, noPage: noPageReason(), userTab: msg.userTab, conversationId: msg.conversationId, skip: msg.skip, turn: thisTurn },
      { settings: seen, skills, templates, memory, memoryOpts: main.memoryOpts, toolNames: registry.list().map((t) => t.name), askable: main.callable, requestAccess: askAccess, send, phases: phases.under(preparing.id) },
    ).finally(() => preparing.end());
    forcedTools = turn.mentionedTools;
    // An agent mentioned is asked through agent.ask: offered as a mentioned tool is, but not forced.
    mentionedTools = turn.mentionedAgents.length && !forcedTools.includes(ASK_TOOL) ? [...forcedTools, ASK_TOOL] : forcedTools;
    // Settings → Tools → Matching: the tool groups the message matches (tools/match), recommended with it
    // or the others held for tools.load.
    const offeredNow = registry.without(excludedTools(seen, skills).filter((n) => !mentionedTools.includes(n))).list();
    // Asked only once a mode matches: the default waits on nothing.
    const meaningOn = async () => autoInjectOn(settings, 'memoryMeaning', msg.skip) && !(await meaningOffFor(msg.conversationId));
    // Not the groups listed by name only because they are not core (tools/load-names): those are matched.
    const matching = () => turnToolMatch({ settings, tools: offeredNow, history, mentioned: mentionedTools, onDemand: main.groups.filter((g) => !g.derived), meaningOn, turn: thisTurn });
    // A phase of its own only when something is matched (the default matches nothing).
    const tools = matchesAny(settings) ? await phases.under(preparing.id).time({ kind: 'tools', label: 'Matching the tools' }, matching, toolMatchNote) : await matching();
    if (tools.failed) send({ type: 'notice', text: MEANING_FAILED_NOTICE });
    // Tools not indexed yet went by words: indexed now, off this message's path (tools/tool-index).
    if (tools.toIndex) indexToolsLater(settings, tools.toIndex);
    if (tools.match) send({ type: 'tool-match', match: tools.match });
    held = tools.held;
    toolMatch = tools.match;
    // What changed in memory since the kept one, first.
    const changes = main.kept && main.memoryOpts ? memoryChanges(memory, main.kept, main.memoryOpts, seenWhole(history)) : [];
    if (changes.length) phases.under(preparing.id).add({ kind: 'context', label: 'Memory changed since', detail: `${changes.length} attached`, ms: 0 });
    // Last, when you wrote it (Settings → About you → Date & time): when the panel sent it, written once.
    const stamp = hasMessageTime(last) ? undefined : messageTimeItem(typeof msg.sentAt === 'number' ? msg.sentAt : Date.now(), seen.dateTime);
    // The chat's agent, another one than at your last message: said, so it does not take the answers above for its own.
    const changed = room || isModerator(agent) ? undefined
      : agentChangeItem(history, { ...(agent && { id: agent.id }), name: agent?.name ?? DEFAULT_AGENT_NAME }, (id) => (id === undefined ? DEFAULT_AGENT_NAME : agentNameById(agents, id)));
    const items = [...changes, ...turn.items, ...(tools.item ? [tools.item] : []), ...(changed ? [changed] : []), ...(stamp ? [stamp] : [])];
    preparing.note(items.length ? `${items.length} attached` : 'nothing attached');
    if (items.length) {
      history = appendContext(history, items);
      send({ type: 'context', items });
    }
  }

  const excluded = excludedTools(seen, skills).filter((n) => !mentionedTools.includes(n));
  // A row of the Agents Panel with no page (an agent started with none): a tab of its own, opened by its
  // first call that works on a page, as a sub-agent's (background/sub-agent), and kept: the chat works on it
  // from then on ('own-tab'), and so does its row.
  const own = msg.ownTab && tabId === undefined ? ownTabOf(() => openRowTab().then(async (id) => (await work.adopt(id), id)), () => true) : undefined;
  const workPage = { get tabId() { return work.id; }, listedUrl: own ? undefined : listedUrl, later: true as const }; // the row's tab, once open, is adopted
  // Each call on the tab it works on now; browser.navigate opens tabs apart, browser.switch_to_tab moves it.
  const onOwn = (o: LoopOptions): LoopOptions => ({ ...o, tools: { ...o.tools, context: { ...o.tools.context, agentTab: work.open, workOn: work.workOn }, tabFor: own ? (t, allowed) => (own.id === undefined ? tabForOwn(own)(t, allowed) : Promise.resolve(work.id)) : async () => work.id } });
  const { conversationId } = msg;
  // A script that goes on in the background calls the tools as this turn does (its agent, policy and tab),
  // with a signal and questions of its own: the turn's end with it.
  const callsAside = (io: JobIo, onTab: (tabId: number) => void): NonNullable<ToolContext['callTool']> => {
    const scope: RunScope = {
      ...run, ...io,
      send: () => {},
      askAccess: (access: AccessRequest) => io.questions.ask((id) => ({ type: 'access', id, ...access }), false, io.signal),
      phases: phaseRecorder(() => {}),
      started: undefined,
      runSubAgent: (sub) => runSubAgent(scope, sub),
    };
    const o = notingTab(onOwn(loopOptions(scope, agent, prepareAgent(scope, agent, 1, target), target, excluded, 'chat', workPage)), onTab);
    return (name, args) => execute(o, run.all, toWireName(name), args, { ...o.tools.context, signal: io.signal });
  };
  const startJob: ToolContext['startJob'] = scripts && conversationId !== undefined
    ? (job) => scripts.start(job, { conversationId, tabId: workPage.tabId, callTool: callsAside })
    : undefined;
  const plain = loopOptions(run, agent, main, target, excluded, 'chat', workPage);
  const base = startJob ? { ...plain, tools: { ...plain.tools, context: { ...plain.tools.context, startJob } } } : plain;
  // Groups offered once the model loads them (prepareAgent): the tools that create things for Browser
  // (Settings → Tools), the servers' set so (Settings → MCP servers).
  // And the tool groups your message did not match, with Only matching (tools/match).
  const onDemand = withOnDemand(base, history, mentionedTools, turnGroups(main.groups, held, toolMatch, seen));
  const opts = onOwn(onDemand);
  const offersPlan = base.tools.registry.list().some((t) => t.name === 'user.plan');
  // How many tools the model is offered (more may come once it loads a group), and the servers left out.
  const offered = opts.tools.registry.list().length;
  listing.note(`${offered} offered${mcpErrors.length ? ` · ${mcpErrors.length} MCP ${mcpErrors.length === 1 ? 'server' : 'servers'} unreachable` : ''}`);
  const loop = runAgentLoop(
    history,
    {
      ...opts,
      // Settings → Tools: the first call must use the mentioned tool (any of them, when several).
      model: { ...opts.model, thinking: msg.thinking, toolChoice: settings.mentions?.forceTool ? forcedToolChoice(forcedTools) : undefined },
      // Between its steps, memory and bookmarks its replies match, then the plan to update (not for
      // EmptyAgent: nothing attached).
      context: { ...opts.context, view: (system, messages, seen) => opts.context.view(system, withPlansDismissed(messages, dismissedPlans), seen), attachAfter: bare ? undefined : async (reply, messages) => {
        const plan = stepPlanReminder(withPlansDismissed(messages, dismissedPlans), offersPlan);
        // An agent of a room at work on its task: the comments that reached it since its last step.
        const board = room && agent && msg.roomTask !== undefined ? (await takeInbox(room.id, agent.id).catch(() => [])).map((t) => ({ kind: 'tool' as const, source: ROOM_BOARD_SOURCE, text: t })) : [];
        return [...(await stepAttachItems(reply, messages, seen, memory, msg.skip, run.conversationId)), ...(plan ? [plan] : []), ...board];
      } },
      hooks: { ...opts.hooks, phases, log: (call) => {
        opts.hooks?.log?.(call);
        if (call.refused === 'unknown tool') unreachedCall(call.tool);
      }, onSub: (callId, label, event) => send({ type: 'sub', callId, agent: label, steps: true, event }), onResult: (result) => send({ type: 'tool-result', result }) },
      startedAt,
      // Continue ▾: as many steps as you picked, for this run only.
      maxSteps: stepsAllowed(msg.maxSteps),
    },
    signal,
  );
  const learn = learnFrom(target); // the meter and the estimates take it from then on
  for await (const evt of loop) {
    learn(evt);
    // An answer to a masked request says so: the conversation's next turns go masked too.
    send(evt.type === 'message' && evt.message.role === 'assistant' && run.blacklist.active ? { ...evt, message: { ...evt.message, masked: true } } : evt);
  }
}

// Only those tools, the user's own (questions, plans) and tools.* aside.
const keptAlways = (t: { source: string; name: string }) => t.source === 'user' || t.name.startsWith('tools.');
const onlyThese = (registry: ToolRegistry, names: readonly string[]): ToolRegistry =>
  registry.without(registry.list().filter((t) => !keptAlways(t) && !names.includes(t.name)).map((t) => t.name));

// The tab a row with no page opens for its agent: blank, in the background, until it opens the page its
// task names. It becomes the agent's own (work.adopt): the chat is told, to work on it from then on.
async function openRowTab(): Promise<number> {
  const tab = await browser.tabs.create({ url: 'about:blank', active: false });
  if (tab.id === undefined) throw new Error('The browser gave the new tab no id');
  await blankReady(tab.id);
  return tab.id;
}
