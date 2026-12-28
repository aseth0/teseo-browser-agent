// The site templates matching the tab, for the page bar's matches (SiteMatches): how much each one finds
// on the page (⚠ when nothing), and opened, what it sends with the next message and how each variable did.
import { templatesSeenBy, type AgentProfile } from '../../agents/profiles';
import { useEffect, useMemo, useState } from 'react';
import { runPageTemplates } from '../../templates/run';
import { limitText } from '../../core/limits';
import { withMarkedValues } from '../../core/model-texts';
import { diagnosisSummary, pickView, templateDiagnosis, templateFound, templateMessage, templatesFor, type TemplateResult } from '../../templates/render';
import type { PageTemplate } from '../../templates/types';
import { useTemplates } from '../../ui/templates/useTemplates';
import { RawText } from '../../ui/PromptSection';
import { openOptions } from '../../ui/open-options';
import type { PageTarget } from './usePageTarget';

export interface TemplateReads {
  active: PageTemplate[]; // those matching the page
  readable: boolean;
  results: Record<string, TemplateResult> | null; // none until read, or when the page cannot be
  reread: () => void;
}

// `profile`: the chat's agent, whose templates only go (none: Default, all). `refresh`: changes when
// the page may have changed (e.g. after each turn).
export function useTemplateReads(page: PageTarget, profile: AgentProfile | undefined, refresh: unknown): TemplateReads {
  const templates = useTemplates();
  const active = useMemo(() => templatesFor(templatesSeenBy(profile, templates), page.url), [profile, templates, page.url]);
  const readable = page.access === 'ok' && page.tabId !== undefined;
  const [reads, setReads] = useState(0);
  // What was read applies to that page and those templates only: on another, nothing until it is read.
  const scope = useMemo(() => JSON.stringify([readable, page.tabId, page.url, active.map((t) => [t.id, t.views])]), [readable, page.tabId, page.url, active]);
  const [read, setRead] = useState<{ scope: string; results: Record<string, TemplateResult> }>();
  // Read again (after each turn, on opening a template): the last results stay until the new ones are in.
  useEffect(() => {
    if (!readable || !active.length) return;
    let current = true;
    runPageTemplates(page.tabId!, active, page.url).then((r) => current && setRead({ scope, results: r }), (e) => console.error('[templates]', e));
    return () => {
      current = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the page and `active` by their content (scope): a new list when the templates change
  }, [scope, refresh, reads]);
  const results = readable && read?.scope === scope ? read.results : null;
  const reread = useMemo(() => () => setReads((n) => n + 1), []);
  return { active, readable, results, reread };
}

export interface TemplateState {
  label: string; // its name and view
  view: boolean; // one of its views is for this page
  found?: number; // once read with a view
  empty: boolean; // finds nothing
  cut: boolean; // over the output limit (Settings → Limits)
  title: string; // what it does on this page, and why it is not sent if it is not
}

// What a template does on this page, from its result (null: not read yet, or not readable).
export function templateState(template: PageTemplate, url: string | undefined, result: TemplateResult | null, withheld?: string): TemplateState {
  const view = result ? result.view : pickView(template, url)?.view;
  const found = result?.view ? templateFound(result.run) : undefined;
  const empty = found === 0;
  const cut = !!(result?.view && result.run.omittedLines > 0);
  const about = !view
    ? `Site template "${template.name}": no view for this page, nothing is sent. Click for details.`
    : result?.view
      ? `Site template "${template.name}", view "${view.name}": ${result.run.error ? 'has an error' : found === 0 ? 'finds nothing on this page' : `${found} found on this page`}${cut ? `, cut to ${limitText('templateOutput')} (${result.run.omittedLines} lines left out)` : ''}. Click to see what it sends.`
      : `Site template "${template.name}", view "${view.name}", matches this page; it is sent when "Page" is on and the site is readable.`;
  return { view: !!view, label: `${template.name} · ${view ? view.name : 'no view'}`, found, empty, cut, title: withheld && view ? `Not sent: ${withheld}. ${about}` : about };
}

// What the template looked up on the page, folded under its summary; open when something needs a look.
function Diagnosis({ result }: { result: TemplateResult }) {
  const { line, open } = diagnosisSummary(result);
  return (
    <details className="text-block" open={open}>
      <summary><strong>Diagnosis</strong> · {line}</summary>
      <RawText text={templateDiagnosis(result)} />
    </details>
  );
}

// `result`: none while the page is being read, or when it cannot be (`readable`).
export function TemplateDetails({ template, readable, withheld, result, onRefresh }: { template: PageTemplate; readable: boolean; withheld?: string; result: TemplateResult | null; onRefresh: () => void }) {
  // eslint-disable-next-line react-hooks/exhaustive-deps -- on open only
  useEffect(() => onRefresh(), []); // read the page again on open: it may have loaded more
  return (
    <div className="template-details">
      <div className="row">
        {result?.view?.replacePage && <span className="badge">replaces page</span>}
        <span className="spacer" />
        <button onClick={onRefresh}>Read again</button>
        <button onClick={() => void openOptions(`site-templates/${encodeURIComponent(template.id)}`)} title="Open it in Settings → Site templates">Edit</button>
      </div>
      {result ? (
        <>
          {result.view && (
            <div className="text-block"><div className="text-block-head"><strong>{withheld ? `Not sent: ${withheld}` : 'Sent with your next message'}</strong></div><RawText text={withMarkedValues(() => templateMessage(template.name, result.view.name, result.run))} /></div>
          )}
          <Diagnosis result={result} />
        </>
      ) : readable ? (
        <p className="hint">Reading the page…</p>
      ) : (
        <p className="hint">Not read: "Page" needs access to this site.</p>
      )}
    </div>
  );
}
