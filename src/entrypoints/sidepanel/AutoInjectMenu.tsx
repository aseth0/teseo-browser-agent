// The chat bar's menu of what goes with a message on its own (context/auto-inject), by group: the memory
// of the page's site, the memory it matches (between the model's steps too, and by meaning); its site
// skills and templates; the saved conversations and bookmarks it matches; the session store; and the page. Each can be left out of this conversation;
// what Settings switched off cannot be switched on here (it is no conversation's choice): its row opens
// the page of Settings that does; and the page is the same switch as the page button (every conversation).
import { Fragment } from 'react';
import { autoInjectGlobal, autoInjectOn, STEPS_OF, type AutoInjectKind } from '../../context/auto-inject';
import { siteSkillsFor } from '../../skills/prompt';
import { templatesFor } from '../../templates/render';
import { Icon } from '../../ui/chat-icons';
import { openOptions } from '../../ui/open-options';
import { useTemplates } from '../../ui/templates/useTemplates';
import { Popover } from '../../ui/Popover';
import { useSkills } from '../../ui/Skills';
import { useSettingsContext } from '../../ui/settings-context';
import { includePageOn } from '../../storage/settings-select';
import { sessionStoreOf } from '../../session-store/settings';

interface Props {
  url?: string;
  skip: AutoInjectKind[];
  onSkip: (skip: AutoInjectKind[]) => void;
}

interface Row {
  kind: AutoInjectKind;
  label: string;
  detail: string;
  where?: [hash: string, name: string]; // the page of Settings that switches it on, if not Auto-inject
  left?: string; // how the button's tooltip names it left out, when not by its label
}

const MEMORY: Row['where'] = ['memory', 'Memory'];
const BOOKMARKS: Row['where'] = ['bookmarks', 'Bookmarks'];

export function AutoInjectMenu({ url, skip, onSkip }: Props) {
  const { settings, update: onChange } = useSettingsContext();
  const skills = siteSkillsFor(useSkills(), url).map((s) => s.name);
  const templates = templatesFor(useTemplates(), url).map((t) => t.name);
  const includePage = includePageOn(settings);
  const groups: { name: string; rows: Row[] }[] = [
    {
      name: 'Memory',
      rows: [
        { kind: 'memory', label: 'Site memory', detail: "the memory items of this page's site" },
        { kind: 'memoryAuto', label: 'Matching memory', detail: 'the items your message matches (Memory → Auto-attach)', where: MEMORY },
        { kind: 'memorySteps', label: "Also between the model's steps", detail: 'those its replies match, after a tool', where: MEMORY },
        // How both of those match: no sub-row of the one above. Switched on in Settings → Memory → Semantic
        // search (its `where`), not in Auto-inject.
        { kind: 'memoryMeaning', label: 'Match by meaning', detail: `your message also goes to the embeddings provider${settings.sessionStore?.enabled && settings.sessionStore.meaning ? ", and the session store's parts" : ''}`, where: MEMORY },
      ],
    },
    {
      name: 'Site',
      rows: [
        { kind: 'siteSkills', label: 'Site skills', detail: skills.length ? skills.join(', ') : 'none for this page' },
        { kind: 'templates', label: 'Site templates', detail: templates.length ? templates.join(', ') : 'none for this page' },
      ],
    },
    {
      name: 'Saved',
      rows: [
        { kind: 'historyAuto', label: 'Saved conversations', detail: 'those your message matches (History → Auto-attach)', where: ['history', 'History'] },
        { kind: 'bookmarkAuto', label: 'Bookmarks', detail: 'those your message matches (Bookmarks → Auto-attach)', where: BOOKMARKS },
        { kind: 'bookmarkSteps', label: "Also between the model's steps", detail: 'those its replies match, after a tool', where: BOOKMARKS },
      ],
    },
    {
      name: 'Context',
      rows: [
        // Off here: tools.read_more again, and every result whole as Compaction → During a turn says.
        { kind: 'sessionStore', label: 'Session store', detail: `long results and files as a reference after ${sessionStoreOf(settings.sessionStore).wholeFor} requests` },
        { kind: 'sessionAuto', label: 'Parts that match', detail: "excerpts of its references your message or the model's steps match", left: 'Session parts that match' },
      ],
    },
  ];
  const rows = groups.flatMap((g) => g.rows);
  // Left out of this conversation (the page has its own button): the icon dimmed, no number (a number
  // on it read as found), and the tooltip names them.
  const left = rows.filter((r) => autoInjectGlobal(settings, r.kind) && skip.includes(r.kind)).map((r) => r.left ?? (STEPS_OF[r.kind] ? `${rows.find((p) => p.kind === STEPS_OF[r.kind])!.label} between steps` : r.label));
  const toggle = (kind: AutoInjectKind, on: boolean) => onSkip(on ? skip.filter((k) => k !== kind) : [...skip, kind]);
  return (
    <Popover title={left.length ? `Sent on its own · left out here: ${left.join(', ')}` : 'Sent on its own with each message'}
      label={<span className={`auto-inject-button${left.length ? ' some-off' : ''}`}><Icon name="autoInject" size={16} /></span>}>
      {() => (
        <div className="menu auto-inject-menu" role="menu" aria-label="Sent on its own">
          <div className="menu-heading">In this conversation</div>
          {groups.map((g) => (
            <Fragment key={g.name}>
              <div className="menu-heading menu-subheading">{g.name}</div>
              {g.rows.map((r) => {
                const global = autoInjectGlobal(settings, r.kind);
                // Between steps: under its auto-attach, and only while that one goes here.
                const parent = STEPS_OF[r.kind];
                if (parent && !autoInjectGlobal(settings, parent)) return null;
                const usable = global && (!parent || autoInjectOn(settings, parent, skip));
                const [hash, name] = r.where ?? ['auto-inject', 'Auto-inject'];
                // Off in Settings: nothing to tick here, its row goes to where it is switched on.
                if (!global) return (
                  <button key={r.kind} className={`menu-check${parent ? ' sub' : ''}`} role="menuitem" title={`Off in Settings → ${name}: open it there`} onClick={() => void openOptions(hash)}>
                    <span>{r.label}<span className="muted"> · off in Settings · </span><span className="turn-on">Turn on in {name}…</span></span>
                  </button>
                );
                return (
                  <label key={r.kind} className={`menu-check${parent ? ' sub' : ''}`} role="menuitemcheckbox" aria-checked={usable && !skip.includes(r.kind)}
                    title={usable ? r.detail : `Left out with "${rows.find((p) => p.kind === parent)?.label}" above`}>
                    <input type="checkbox" disabled={!usable} checked={usable && !skip.includes(r.kind)} onChange={(e) => toggle(r.kind, e.target.checked)} />
                    <span>{r.label}<span className="muted"> · {r.detail}</span></span>
                  </label>
                );
              })}
            </Fragment>
          ))}
          <div className="menu-heading">Every conversation</div>
          <label className="menu-check" role="menuitemcheckbox" aria-checked={includePage} title="The same switch as the page button">
            <input type="checkbox" checked={includePage} onChange={(e) => onChange({ includePage: e.target.checked })} />
            <span>Page<span className="muted"> · the active page with each message</span></span>
          </label>
          <button className="menu-option" role="menuitem" onClick={() => void openOptions('auto-inject')}>Settings → Auto-inject…</button>
        </div>
      )}
    </Popover>
  );
}
