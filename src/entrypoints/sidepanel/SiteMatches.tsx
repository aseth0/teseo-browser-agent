// The page bar's button for what matched the page's site: its site skills, site templates and page tools
// (WebMCP), one small icon each with how many; none when nothing matched. A template that finds nothing
// turns its icon to ⚠; what is not sent (the ✨ menu, Settings → Auto-inject, "Page" off) goes grey. A
// click opens them over the bar, like the plan: each says what it is and whether it goes; a template
// opens in its row to what it sends, its diagnosis, Read again and Edit.
import { Fragment, useMemo, useRef, useState } from 'react';
import type { AgentProfile } from '../../agents/profiles';
import { siteSkillsFor } from '../../skills/prompt';
import { Icon } from '../../ui/chat-icons';
import { useDismiss } from '../../ui/MenuButton';
import { useSkills } from '../../ui/Skills';
import { TemplateDetails, templateState, useTemplateReads } from './TemplateMatches';
import type { PageTarget } from './usePageTarget';

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

// `host`: the page's, as the bar says it. `refresh`: changes when the page may have changed (after each
// turn). `skillsOff`, `templatesWithheld`: why they are not sent now, if they are not.
export function SiteMatches({ page, host, profile, refresh, pageTools, skillsOff, templatesWithheld }: {
  page: PageTarget; host: string; profile?: AgentProfile; refresh: unknown; pageTools: string[]; skillsOff?: string; templatesWithheld?: string;
}) {
  const skills = useSkills();
  const activeSkills = useMemo(() => siteSkillsFor(skills, page.url), [skills, page.url]);
  const reads = useTemplateReads(page, profile, refresh);
  const templates = reads.active.map((t) => ({ template: t, result: reads.results?.[t.id] ?? null }))
    .map((t) => ({ ...t, state: templateState(t.template, page.url, t.result, templatesWithheld) }));
  const [open, setOpen] = useState(false);
  const [unfolded, setUnfolded] = useState<string>();
  const ref = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  useDismiss(ref, open, (by) => {
    setOpen(false);
    if (by === 'escape') button.current?.focus();
  });

  const total = activeSkills.length + templates.length + pageTools.length;
  if (!total) return null;
  const findsNothing = !templatesWithheld && templates.some((t) => t.state.empty);
  const kinds = [
    activeSkills.length && `${plural(activeSkills.length, 'site skill', 'site skills')}${skillsOff ? ` (not sent: ${skillsOff})` : ''}`,
    templates.length && `${plural(templates.length, 'site template', 'site templates')}${templatesWithheld ? ` (not sent: ${templatesWithheld})` : findsNothing ? ' (one finds nothing on this page)' : ''}`,
    pageTools.length && plural(pageTools.length, 'page tool', 'page tools'),
  ].filter(Boolean);
  const title = `Matches on this site: ${kinds.join(', ')}`;
  return (
    <div className="popover site-matches" ref={ref}>
      <button ref={button} className="icon-button site-matches-button" title={title} aria-label={title} aria-expanded={open} onClick={() => setOpen(!open)}>
        {activeSkills.length > 0 && <span className={`site-matches-kind${skillsOff ? ' off' : ''}`}><Icon name={skillsOff ? 'withheld' : 'skill'} size={11} />{activeSkills.length}</span>}
        {templates.length > 0 && (
          <span className={`site-matches-kind${templatesWithheld ? ' off' : findsNothing ? ' warn' : ''}`}>
            <Icon name={templatesWithheld ? 'withheld' : findsNothing ? 'error' : 'template'} size={11} />{templates.length}
          </span>
        )}
        {pageTools.length > 0 && <span className="site-matches-kind"><Icon name="pageTools" size={11} />{pageTools.length}</span>}
      </button>
      {open && (
        <div className="popover-panel site-matches-panel" role="group" aria-label="Matches on this site">
          <div className="plan-head">
            Matches on {host} <span className="muted">· {total}</span>
            <span className="spacer" />
            <button className="icon-button plan-close" title="Close" aria-label="Close" onClick={() => { setOpen(false); button.current?.focus(); }}><Icon name="close" /></button>
          </div>
          {activeSkills.length > 0 && (
            <section className="site-matches-group" aria-label="Site skills">
              <div className="site-matches-group-title">Site skills{skillsOff && <span className="site-matches-why"> · not sent: {skillsOff}</span>}</div>
              {activeSkills.map((s) => (
                <div key={s.id} className={`site-matches-item${skillsOff ? ' off' : ''}`} title={skillsOff ? `Not sent: ${skillsOff}. ${s.description}` : `Site skill active: ${s.description}`}>
                  <Icon name={skillsOff ? 'withheld' : 'skill'} size={12} />
                  <span className="site-matches-text"><span className="site-matches-name">{s.name}</span>{s.description && <span className="site-matches-sub">{s.description}</span>}</span>
                  <span className={`site-matches-state${skillsOff ? '' : ' sent'}`}>{skillsOff ? 'not sent' : 'sent'}</span>
                </div>
              ))}
            </section>
          )}
          {templates.length > 0 && (
            <section className="site-matches-group" aria-label="Site templates">
              <div className="site-matches-group-title">Site templates{templatesWithheld && <span className="site-matches-why"> · not sent: {templatesWithheld}</span>}</div>
              {templates.map(({ template, result, state }) => {
                const shown = unfolded === template.id;
                const warn = state.empty && !templatesWithheld;
                return (
                  <Fragment key={template.id}>
                    <button className={`site-matches-item site-matches-row${warn ? ' warn' : ''}${templatesWithheld || !state.view ? ' off' : ''}`}
                      title={state.title} aria-label={state.title} aria-expanded={shown} onClick={() => setUnfolded(shown ? undefined : template.id)}>
                      <Icon name={templatesWithheld ? 'withheld' : warn ? 'error' : 'template'} size={12} />
                      <span className="site-matches-text"><span className="site-matches-name">{state.label}</span></span>
                      <span className={`site-matches-state${warn ? ' warn' : templatesWithheld || state.found === undefined ? '' : ' sent'}`}>
                        {templatesWithheld ? 'not sent' : state.found === undefined ? '' : state.found === 0 ? 'finds nothing' : `${state.found} found`}
                        {state.cut && <> <Icon name="cut" size={11} /></>}
                      </span>
                      <span className="site-matches-chevron"><Icon name="chevron" size={12} /></span>
                    </button>
                    {shown && <div className="site-matches-details"><TemplateDetails template={template} readable={reads.readable} withheld={templatesWithheld} result={result} onRefresh={reads.reread} /></div>}
                  </Fragment>
                );
              })}
            </section>
          )}
          {pageTools.length > 0 && (
            <section className="site-matches-group" aria-label="Page tools">
              <div className="site-matches-group-title">Page tools (WebMCP)</div>
              <div className="site-matches-item" title={`Tools this page offers (WebMCP), each call run as the site's policy says:\n${pageTools.join('\n')}`}>
                <Icon name="pageTools" size={12} />
                <span className="site-matches-text"><span className="site-matches-name">{plural(pageTools.length, 'page tool', 'page tools')}</span><span className="site-matches-sub site-matches-tools">{pageTools.join(' · ')}</span></span>
                <span className="site-matches-state">as the site's policy says</span>
              </div>
            </section>
          )}
        </div>
      )}
    </div>
  );
}
