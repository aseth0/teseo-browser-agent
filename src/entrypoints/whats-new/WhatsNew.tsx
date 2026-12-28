// What's new: CHANGELOG.md, bundled at build time (nothing is fetched), as core/changelog reads it. The
// installed version's changes first and open, the earlier versions below, each opened on demand; a
// development build (not a release's) also shows what is not released yet, above them. Opened by hand
// from Settings → About, and once after an update to a new release (background/whats-new).
import { useState } from 'react';
import CHANGELOG from '../../../CHANGELOG.md?raw';
import { changelogView, parseChangelog, type ChangelogSection } from '../../core/changelog';
import { installedVersion, links, releaseBuild } from '../../core/links';
import { useAppearance } from '../../ui/appearance';
import { Markdown } from '../../ui/Markdown';
import { openOptions } from '../../ui/open-options';
import { useSettings } from '../../ui/useSettings';

const SECTIONS = parseChangelog(CHANGELOG);
const out = { target: '_blank', rel: 'noreferrer' } as const;

export function WhatsNew() {
  const [settings] = useSettings();
  useAppearance(settings?.appearance);
  const installed = installedVersion();
  const view = changelogView(SECTIONS, { installed, dev: !releaseBuild() });
  return (
    <main className="whats-new">
      <header>
        <h1>What's new in Teseo</h1>
        <p className="section-about">
          You have version {installed ?? 'unknown'}. This page opens once after each update to a new version;{' '}
          <button type="button" className="link-button" onClick={() => void openOptions('about')}>Settings → About</button> turns that off.
        </p>
      </header>
      {view.unreleased && (
        <section className="whats-new-version" aria-label="Not released yet">
          <h2>Not released yet <span className="badge accent">development build</span></h2>
          <p className="hint">Changes in this development build since the last release; they may still change before it.</p>
          <Markdown text={view.unreleased.body} />
        </section>
      )}
      {view.current && (
        <section className="whats-new-version" aria-label={`Version ${view.current.version}`}>
          <h2>{view.current.version} {view.installedListed && <span className="badge accent">installed</span>}</h2>
          <Markdown text={view.current.body} />
        </section>
      )}
      {!view.current && !view.unreleased && <p className="hint">This build has no list of changes.</p>}
      {view.older.length > 0 && (
        <section className="whats-new-older" aria-label="Earlier versions">
          <h2>Earlier versions</h2>
          {view.older.map((s) => <Older key={s.version} section={s} />)}
        </section>
      )}
      <p className="hint">
        Every release, with its downloads: <a href={links().releases} {...out}>releases on GitHub</a>.
      </p>
    </main>
  );
}

// An earlier version, folded; its Markdown rendered only once opened.
function Older({ section }: { section: ChangelogSection }) {
  const [opened, setOpened] = useState(false);
  return (
    <details className="prompt-section whats-new-fold" onToggle={(e) => e.currentTarget.open && setOpened(true)}>
      <summary>{section.version}</summary>
      {opened && <Markdown text={section.body} />}
    </details>
  );
}
