// Home's MCP view in the Agents Panel: the MCP servers set in Settings → MCP servers, a card each, with
// whether it is on, how its last connection went (its tools, or its error, as the servers' logs say:
// mcp/logs) and its tools. To look at: they are added and edited in Settings. Nothing of it reaches the model.
import type { McpServerConfig } from '../../mcp/config';
import { latestStatus } from '../../mcp/logs';
import { Icon } from '../../ui/chat-icons';
import { StatusLine } from '../../ui/mcp/ServerStatus';
import { openOptions } from '../../ui/open-options';
import { useMcpLogs } from '../../ui/useMcpLogs';
import { plural } from '../../core/util';

export function McpPage({ servers }: { servers: McpServerConfig[] }) {
  const logs = useMcpLogs();
  const on = servers.filter((s) => s.enabled).length;
  return (
    <div className="overview manager-mcp-page">
      <section className="overview-working" aria-label="MCP servers">
        <h2 className="overview-working-head">
          <Icon name="mcp" size={14} /> MCP servers
          <span className="overview-working-count">{servers.length ? `${on} of ${servers.length} on` : ''}</span>
          <span className="spacer" />
          <button className="link-button" onClick={() => void openOptions('mcp')} title="Settings → MCP servers">{servers.length ? 'Edit in Settings' : 'Add one in Settings'}</button>
        </h2>
        {!servers.length ? (
          <p className="empty muted">No MCP server yet. Add one in Settings → MCP servers: by its URL, from a provider that offers them, or imported.</p>
        ) : (
          <ul className="mcp-page-cards">
            {servers.map((s) => {
              const entry = latestStatus(logs, s.name);
              const tools = entry?.ok ? entry.tools ?? [] : [];
              return (
                <li key={s.id} className={s.enabled ? undefined : 'off'} aria-label={s.name}>
                  <div className="mcp-page-head">
                    <Icon name="mcp" size={14} />
                    <strong>{s.name}</strong>
                    <span className="spacer" />
                    <button className="icon-button" onClick={() => void openOptions(`mcp/${s.id}`)} title={`Edit ${s.name} in Settings`} aria-label={`Edit ${s.name} in Settings`}><Icon name="rename" size={13} /></button>
                  </div>
                  <span className="muted mcp-page-url" title={s.url}>{s.url}</span>
                  {s.enabled ? <StatusLine entry={entry} testing={false} /> : <span className="muted">Off</span>}
                  {tools.length > 0 && (
                    <details className="mcp-page-tools">
                      <summary>{plural(tools.length, 'tool')}</summary>
                      <div className="mcp-page-chips">{tools.map((t) => <code key={t}>{t}</code>)}</div>
                    </details>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}
