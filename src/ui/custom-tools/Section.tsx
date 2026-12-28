// Settings → Custom tools: a tool of the catalog offered again with your name and description, some
// of its parameters set here and the rest filled by the model, an HTTP request, or a script for an API
// that takes several requests (tools/custom/runtime).
import { useId, useState } from 'react';
import { hostOf, plural } from '../../core/util';
import { newCustomTool, VALUE, type CustomTool } from '../../tools/custom/types';
import { exportCustomTools, importCustomTools } from '../../tools/custom/io';
import { customToolStore } from '../../tools/custom/store';
import { customToolSourceStore } from '../../tools/custom/sources';
import { KINDS, kindsOf, labelColor, matches } from '../../tools/labels';
import { CollectionTable, EmptyCollection, FilterBox, NoSuchItem, useFilter } from '../Collection';
import { useCollectionScreen } from '../useCollectionScreen';
import { CustomToolSources } from '../CustomToolSources';
import { customToolSourcesAvailable } from '../../core/build';
import { FeatureNote } from '../FeatureNotice';
import { CollectionIO } from '../collection/CollectionIO';
import { tableSelect, useSelection } from '../collection/selection';
import { useToolCatalog } from '../Tools';
import { useCollection } from '../useCollection';
import { CustomToolEditor } from './Editor';
import { groupsOf, Label, LabelFilter, useLabelColors } from './Labels';
import { groupBoxes, GroupBoxes, groupOf, openGroup } from './GroupBoxes';
import { GroupPanel } from './GroupPanel';
import { SectionTop } from '../SectionTop';
import { SectionHead, SectionTabs, StatStrip } from '../SectionParts';

export function CustomToolsSection() {
  const { items: customs, loaded, target, editing, missing, open, close } = useCollectionScreen(customToolStore, { route: 'custom-tools', fresh: newCustomTool });
  const sources = useCollection(customToolSourceStore);
  const sourceHost = (id: string) => hostOf(sources.find((s) => s.id === id)?.url) || 'a source';
  const catalog = useToolCatalog();
  const colors = useLabelColors();
  const [picked, setPicked] = useState<{ kinds: string[]; labels: string[] }>({ kinds: [], labels: [] });
  const { filter, setFilter, matches: typed } = useFilter();
  // Their groups, those without one first: a box each over the list, the last picked kept open
  // while this section stays open.
  const groups = groupsOf(customs);
  const [pickedGroup, setPickedGroup] = useState<string>();
  const listId = useId();
  const shown = customs.filter((c) => matches(c, picked) && typed([c.name, c.description, c.base]));

  const selection = useSelection(customs.map((c) => c.id));
  const [needs, setNeeds] = useState(false); // only those that need a look
  const [tab, setTab] = useState('tools');

  // The tools come in off, replacing those of the same name.
  const read = (json: string) => {
    const { rows, needSession } = importCustomTools(json, customs, catalog);
    return { rows, notes: needSession.map((n) => `${n} takes a cookie in a header: tick "Send the browser's session for this site" in it (a file never turns it on).`) };
  };

  if (editing) return <CustomToolEditor key={editing.id} custom={editing} customs={customs} catalog={catalog} onClose={close} />;
  if (missing) return <NoSuchItem route="custom-tools" noun="custom tool" target={target} />;
  if (target) return null; // still loading
  const baseMissing = (c: CustomTool) => !c.http && !catalog.some((t) => t.name === c.base);
  const needsLook = (c: CustomTool) => !!c.source?.changed || baseMissing(c);
  const listed = needs ? shown.filter(needsLook) : shown;
  // Boxes only while there is more than one group (tools in none count as one); the list then holds
  // the open group's tools, those the filters show.
  const boxes = groups.length > 1 ? groupBoxes(groups, customs, { shown: listed, needsLook, ticked: selection.selected }) : undefined;
  const openOne = boxes && openGroup(boxes, pickedGroup);
  const rows = boxes ? listed.filter((c) => groupOf(c) === openOne) : listed;
  // The group whose own shows under the boxes: the open one, or the only one, when it has a name.
  const managed = boxes ? openOne : groups[0];
  const filtered = !!filter.trim() || needs || picked.kinds.length + picked.labels.length > 0;
  const kinds = (k: string) => customs.filter((c) => kindsOf(c).includes(k)).length;
  const fromSources = customs.filter((c) => c.source);
  const tools = (
    <>
      <CollectionIO noun={['custom tool', 'custom tools']} label="Custom tools" fileName="custom-tools.json" items={customs} shown={listed} id={(c) => c.id}
        exportJson={(items, o) => exportCustomTools(items, !!o.withKeys)} read={read} save={(items) => customToolStore.saveMany(items)}
        then="check them and switch them on" selection={selection} sourceLabel={sourceHost}
        options={[{ key: 'withKeys', label: 'Include header values (API keys)', title: 'Header values hold API keys: left out unless you want them' }]}
        placeholder={'{ "customTools": [ { "name": "forum.search", "base": "web.search", … } ] }'}>
        <FilterBox label="Filter custom tools" value={filter} onChange={setFilter} />
        <button className="primary" onClick={() => open('new')}>＋ New custom tool</button>
      </CollectionIO>
      {customs.length > 1 && (
        <div className="custom-filters">
          <LabelFilter customs={customs} colors={colors} picked={picked} onPick={setPicked} shown={listed.length} />
          {customs.some(needsLook) && (
            <button type="button" className="tone-chip tone-always" aria-pressed={needs} title="Changed by its source, or the tool it runs is missing" onClick={() => setNeeds(!needs)}>
              Needs a look · {customs.filter(needsLook).length}
            </button>
          )}
        </div>
      )}
      {boxes && <GroupBoxes boxes={boxes} open={openOne!} onOpen={setPickedGroup} filtered={filtered} selecting={selection.selecting} listId={listId} />}
      {managed && <GroupPanel key={managed} group={managed} customs={customs} onRenamed={setPickedGroup} />}
      <div id={listId} role={boxes ? 'tabpanel' : undefined} aria-label={boxes ? openOne || 'No group' : undefined}>
        <CollectionTable rows={rows} rowKey={(c) => c.id} name={(c) => c.name} nameHead="Tool" onOpen={(c) => () => open(c.id)} select={tableSelect(selection)}
          onTitle="Offered to the model" isOn={(c) => c.enabled}
          onToggle={(c, on) => customToolStore.update(c.id, (now) => ({ ...now, enabled: on, ...(on && now.source?.changed && { source: { ...now.source, changed: undefined } }) }))}
          tags={(c) => <>
            {kindsOf(c).map((k) => {
              const kind = KINDS.find((x) => x.id === k)!;
              const text = k === 'http' && c.http ? `${c.http.method} request` : k === 'derived' ? `from ${c.base}` : kind.label;
              return <Label key={k} color={kind.color} text={text} />;
            })}
            {(c.labels ?? []).map((l) => <Label key={l} color={labelColor(l, colors)} text={l} own />)}
            {c.source && <Label color="gray" text={`from ${sourceHost(c.source.id)}`} />}
            {c.source?.changed && <span className="badge accent" title="Its source changed its request or code: check it, then switch it on">changed</span>}
            {baseMissing(c) && <span className="badge accent" title="Not offered while the tool it runs is not available">base missing</span>}
          </>}
          description={(c) => c.description} descriptionTitle={(c) => c.description} />
      </div>
      <EmptyCollection shown={listed.length} total={customs.length} one="custom tool" many="custom tools" loaded={loaded} />
    </>
  );
  return (
    <section className="custom-tools-settings">
      <SectionHead title="Custom tools" about={<>
        Tools of your own: a tool you have with some of its parameters set (<code>forum.search</code>: <code>web.search</code> with the query
        inside <code>{`${VALUE} site:forum.example.com`}</code>), a request to a web API, or a script of several. They run as the tools they are
        made from: the same confirmation and site policy.
      </>} />
      <StatStrip stats={[
        { label: 'Custom tools', value: <>{customs.length} <span className="stat-of">· {customs.filter((c) => c.enabled).length} on</span></>, sub: groups.filter(Boolean).length ? `In ${plural(groups.filter(Boolean).length, 'group')}` : 'No groups' },
        { label: 'Made from a tool', value: kinds('derived'), sub: customs.some(baseMissing) ? `${customs.filter(baseMissing).length} whose tool is missing` : 'Each runs as its tool' },
        { label: 'Requests and scripts', value: kinds('http') + kinds('script'), sub: `${plural(kinds('http'), 'HTTP request')} · ${plural(kinds('script'), 'script')}` },
        { label: 'From sources', value: fromSources.length, sub: fromSources.some((c) => c.source?.changed) ? `${fromSources.filter((c) => c.source?.changed).length} changed: check them` : plural(sources.length, 'source') },
      ]} />
      <SectionTabs label="Custom tools" open={tab} onOpen={setTab} tabs={[
        { id: 'tools', label: 'Tools', render: () => tools },
        { id: 'sources', label: `Sources · ${sources.length}`, render: () => null },
        { id: 'texts', label: 'Limits and texts', render: () => <SectionTop page="custom-tools" /> },
      ]} />
      {/* Mounted in every tab: its sources sync once as this section opens. */}
      {/* A build that leaves sources out (core/build STORE_LEAVES_OUT, FIREFOX_LEAVES_OUT) says why instead. */}
      <div hidden={tab !== 'sources'}>{customToolSourcesAvailable() ? <CustomToolSources customs={customs} catalog={catalog} /> : <FeatureNote id="customToolSources" />}</div>
    </section>
  );
}
