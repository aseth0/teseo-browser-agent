// What the agent may do on a site (or an MCP server): ask, read freely, act without asking, read only.
// `server`: an MCP server's, whose tools read no tab: reading freely is not offered there (unless set).
import { POLICY_LABELS, type SitePolicy } from '../core/site-policy';

export function PolicySelect({ value, onChange, label, title, server }: { value?: SitePolicy; onChange: (p: SitePolicy) => void; label: string; title?: string; server?: boolean }) {
  const offered = Object.entries(POLICY_LABELS).filter(([v]) => !server || v !== 'read-freely' || value === v);
  return (
    <select aria-label={label} title={title} value={value ?? 'ask'} onChange={(e) => onChange(e.target.value as SitePolicy)}>
      {offered.map(([v, text]) => <option key={v} value={v}>{text}</option>)}
    </select>
  );
}
