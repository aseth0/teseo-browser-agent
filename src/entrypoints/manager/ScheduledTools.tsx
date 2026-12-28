// What a scheduled task's agent may use (its form, Then → Ask an agent): two tabs, Tools (by section, as the
// tools menus group them: Browser, Web, Memory, your custom tools…) and MCP servers (each whole, some of its tools,
// or none). What is chosen shows as chips (× takes it away, a click opens its list), and Add… finds any tool, section
// or server. At first the agent's own; once changed, exactly what is chosen (scheduled/tools: a whole server as
// `mcp.<server>.*`). The user's own tools (questions, plans) and tools.* always go, so they are not listed.
import { useMemo, useRef, useState } from 'react';
import type { ToolInfo } from '../../core/protocol';
import { toolGroup, toolGroupLabel } from '../../core/tool-groups';
import { expandTools, isWhole, wholeServer } from '../../scheduled/tools';
import { useDismiss } from '../../ui/MenuButton';

interface Props {
  catalog: { tools: ToolInfo[]; error?: string };
  agentName: string;
  own: string[]; // the agent's own tools (names)
  picked: string[] | undefined; // none: its own
  onPick: (picked: string[] | undefined) => void;
}

interface Section {
  id: string; // its group (mcp:<server> for a server)
  label: string;
  tools: ToolInfo[];
  server?: string;
}

const listable = (t: ToolInfo) => t.source !== 'user' && !t.name.startsWith('tools.');

export function ScheduledTools({ catalog, agentName, own, picked, onPick }: Props) {
  const [tab, setTab] = useState<'tools' | 'mcp'>('tools');
  const [open, setOpen] = useState<string>();
  const [adding, setAdding] = useState(false);
  const [query, setQuery] = useState('');
  const addRef = useRef<HTMLDivElement>(null);
  useDismiss(addRef, adding, () => setAdding(false));

  const sections = useMemo(() => {
    const by = new Map<string, Section>();
    for (const t of catalog.tools.filter(listable)) {
      const id = toolGroup(t);
      const server = id.startsWith('mcp:') ? id.slice(4) : undefined;
      const s = by.get(id) ?? { id, label: server ?? toolGroupLabel(id), tools: [], ...(server && { server }) };
      s.tools.push(t);
      by.set(id, s);
    }
    return [...by.values()];
  }, [catalog.tools]);
  const allNames = useMemo(() => sections.flatMap((s) => s.tools.map((t) => t.name)), [sections]);
  const entries = picked ?? own;
  const chosenNames = useMemo(() => new Set(expandTools(entries, allNames)), [entries, allNames]);
  const chosen = (name: string) => chosenNames.has(name);
  const count = (s: Section) => s.tools.filter((t) => chosen(t.name)).length;
  const whole = (s: Section) => !!s.server && entries.includes(wholeServer(s.server));

  // Any change: from what is chosen now, made exact; back to exactly its own, "its own" again.
  const change = (edit: (now: string[]) => string[]) => {
    const next = [...new Set(edit(entries))];
    const same = !next.some(isWhole) && next.length === own.length && own.every((n) => next.includes(n));
    onPick(same ? undefined : next);
  };
  const setTools = (names: string[], on: boolean) => change((now) => (on ? [...now, ...names] : now.filter((n) => !names.includes(n))));
  const setServer = (s: Section, how: 'none' | 'all' | 'some') => {
    const names = s.tools.map((t) => t.name);
    const w = wholeServer(s.server!);
    change((now) => {
      const rest = now.filter((n) => n !== w && !names.includes(n));
      return how === 'all' ? [...rest, w] : how === 'some' ? [...rest, ...(whole(s) || !count(s) ? names : names.filter(chosen))] : rest;
    });
    if (how === 'some') setOpen(s.id);
  };
  // Taking one tool of a whole server away makes it "some".
  const toggleTool = (s: Section, name: string, on: boolean) => {
    if (whole(s) && !on) return change((now) => [...now.filter((n) => n !== wholeServer(s.server!)), ...s.tools.map((t) => t.name).filter((n) => n !== name)]);
    setTools([name], on);
  };

  const shown = sections.filter((s) => (tab === 'mcp' ? !!s.server : !s.server));
  const used = shown.filter((s) => count(s) > 0);
  const toolsCount = sections.filter((s) => !s.server).reduce((n, s) => n + count(s), 0);
  const toolsTotal = sections.filter((s) => !s.server).reduce((n, s) => n + s.tools.length, 0);
  const servers = sections.filter((s) => s.server);

  const q = query.trim().toLowerCase();
  const results = adding ? [
    ...shown.filter((s) => count(s) < s.tools.length && (!q || s.label.toLowerCase().includes(q))).map((s) => ({ key: s.id, label: s.server ? `${s.label} (whole server)` : `${s.label} (whole section)`, hint: `${s.tools.length} tools`, add: () => (s.server ? setServer(s, 'all') : setTools(s.tools.map((t) => t.name), true)) })),
    ...shown.flatMap((s) => s.tools.filter((t) => !chosen(t.name) && (!q || t.name.toLowerCase().includes(q))).map((t) => ({ key: t.name, label: t.name, hint: s.label, add: () => toggleTool(s, t.name, true) }))),
  ].slice(0, 12) : [];

  const chipText = (s: Section) => (whole(s) ? `${s.label} · all` : count(s) === s.tools.length && !s.server ? `${s.label} · all ${count(s)}` : `${s.label} · ${count(s)} of ${s.tools.length}`);
  const list = (s: Section) => (
    <div className="sched-uses-list" role="group" aria-label={`Tools of ${s.label}`}>
      {s.server && (
        <div className="sched-seg" role="radiogroup" aria-label={`${s.label}: what it may use`}>
          {(['none', 'all', 'some'] as const).map((how) => {
            const on = how === 'all' ? whole(s) : how === 'none' ? !count(s) : !whole(s) && count(s) > 0;
            return <button key={how} type="button" role="radio" aria-checked={on} className={on ? 'on' : undefined} onClick={() => setServer(s, how)}>{how === 'none' ? 'None' : how === 'all' ? 'All, and its new ones' : 'Some'}</button>;
          })}
        </div>
      )}
      <div className="sched-tool-list">
        {s.tools.map((t) => (
          <label key={t.name} title={t.description}><input type="checkbox" checked={chosen(t.name)} onChange={(e) => toggleTool(s, t.name, e.target.checked)} /> <code>{s.server ? t.name.slice(`mcp.${s.server}.`.length) : t.name}</code></label>
        ))}
      </div>
    </div>
  );

  return (
    <div className="sched-uses">
      <div className="sched-uses-head">
        <b>What it may use</b>
        <span className="muted">{picked ? 'chosen for this task' : `${agentName}’s own at first`}</span>
        {picked && <button type="button" className="link-button" onClick={() => onPick(undefined)}>Back to its own</button>}
      </div>
      <div className="sched-tabs" role="tablist" aria-label="What it may use">
        <button type="button" role="tab" aria-selected={tab === 'tools'} onClick={() => { setTab('tools'); setOpen(undefined); }}>Tools <span className="muted">{toolsCount} of {toolsTotal}</span></button>
        <button type="button" role="tab" aria-selected={tab === 'mcp'} onClick={() => { setTab('mcp'); setOpen(undefined); }}>MCP servers <span className="muted">{servers.filter((s) => count(s) > 0).length} of {servers.length}</span></button>
      </div>
      {!catalog.tools.length && <p className="muted sched-hint">{catalog.error ? `The tools could not be listed: ${catalog.error}` : 'Listing the tools…'}</p>}
      {tab === 'mcp' && catalog.tools.length > 0 && !servers.length && <p className="muted sched-hint">No MCP server is connected: Settings → MCP servers.</p>}
      <div className="sched-chip-row" role="list" aria-label={tab === 'mcp' ? 'MCP servers it uses' : 'Tools it uses'}>
        {used.map((s) => (
          <span key={s.id} role="listitem" className={`sched-pick ${s.server ? 'mcp' : 'tool'}${open === s.id ? ' open' : ''}`}>
            <button type="button" className="sched-pick-name" aria-expanded={open === s.id} onClick={() => setOpen(open === s.id ? undefined : s.id)}>{chipText(s)}</button>
            <button type="button" className="sched-pick-x" aria-label={`Take ${s.label} away`} title="Take it away" onClick={() => (s.server ? setServer(s, 'none') : setTools(s.tools.map((t) => t.name), false))}>×</button>
          </span>
        ))}
        {!used.length && catalog.tools.length > 0 && <span className="muted sched-hint">{tab === 'mcp' ? 'No MCP server.' : 'No tools.'}</span>}
        <div className="sched-add" ref={addRef}>
          <button type="button" onClick={() => { setAdding(!adding); setQuery(''); }} aria-expanded={adding}>Add…</button>
          {adding && (
            <div className="sched-add-pop" role="dialog" aria-label={tab === 'mcp' ? 'Add an MCP server or one of its tools' : 'Add a tool or a section'}>
              <input autoFocus value={query} placeholder={tab === 'mcp' ? 'Search servers and their tools' : 'Search tools and sections'} onChange={(e) => setQuery(e.target.value)} />
              {results.map((r) => (
                <button type="button" key={r.key} className="sched-add-res" onClick={() => { r.add(); setQuery(''); }}><code>{r.label}</code><span className="muted">{r.hint}</span></button>
              ))}
              {!results.length && <span className="muted sched-hint">Nothing more to add.</span>}
            </div>
          )}
        </div>
      </div>
      {/* A server not in use opens from its line too: All, Some or None. */}
      {tab === 'mcp' && servers.filter((s) => !count(s)).length > 0 && (
        <div className="sched-chip-row muted">
          {servers.filter((s) => !count(s)).map((s) => <button key={s.id} type="button" className="sched-pick-off" onClick={() => setOpen(open === s.id ? undefined : s.id)} aria-expanded={open === s.id}>{s.label} · off</button>)}
        </div>
      )}
      {open && shown.find((s) => s.id === open) && list(shown.find((s) => s.id === open)!)}
      <p className="muted sched-hint">Any tool there is, {agentName}’s or not: what is chosen is what it gets in this task. Its tools to ask you (questions, plans) and tools.* always go.</p>
    </div>
  );
}
