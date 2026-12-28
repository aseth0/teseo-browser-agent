// JSON as a tree: each object and array folds under its key, with how many entries it has; values in
// the syntax colors of the code blocks (markdown.css). The first levels start open. With `clip`, a
// string longer than that shows its start, and a button shows the rest.
import { useState, type ReactNode } from 'react';
import { plural } from '../core/util';

const OPEN_DEPTH = 3; // levels open at first

interface Shape {
  openDepth: number;
  clip?: number;
}

export function JsonTree({ value, openDepth = OPEN_DEPTH, clip }: { value: unknown; openDepth?: number; clip?: number }) {
  return <div className="json-tree"><Node value={value} depth={0} shape={{ openDepth, clip }} /></div>;
}

function Node({ name, value, depth, last = true, shape }: { name?: string; value: unknown; depth: number; last?: boolean; shape: Shape }) {
  const key = name !== undefined && <><span className="hljs-attr">{JSON.stringify(name)}</span>: </>;
  const comma = last ? '' : ',';
  if (value === null || typeof value !== 'object') return <div className="json-line">{key}<Scalar value={value} clip={shape.clip} />{comma}</div>;
  const entries: [string | undefined, unknown][] = Array.isArray(value) ? value.map((v) => [undefined, v]) : Object.entries(value);
  const [open, close] = Array.isArray(value) ? ['[', ']'] : ['{', '}'];
  if (!entries.length) return <div className="json-line">{key}{open}{close}{comma}</div>;
  const count = plural(entries.length, Array.isArray(value) ? 'item' : 'key');
  return (
    <details className="json-node" open={depth < shape.openDepth}>
      <summary className="json-line">{key}{open}<span className="json-fold muted"> {count} {close}{comma}</span></summary>
      <div className="json-children">
        {entries.map(([k, v], i) => <Node key={k ?? i} name={k} value={v} depth={depth + 1} last={i === entries.length - 1} shape={shape} />)}
      </div>
      <div className="json-line">{close}{comma}</div>
    </details>
  );
}

function Scalar({ value, clip }: { value: unknown; clip?: number }): ReactNode {
  if (typeof value === 'string') return clip !== undefined && value.length > clip ? <LongString value={value} clip={clip} /> : <span className="hljs-string">{JSON.stringify(value)}</span>;
  if (typeof value === 'number') return <span className="hljs-number">{String(value)}</span>;
  return <span className="hljs-literal">{JSON.stringify(value) ?? 'undefined'}</span>;
}

// A long string: its start, then a button for the rest (and back).
function LongString({ value, clip }: { value: string; clip: number }) {
  const [whole, setWhole] = useState(false);
  const shown = JSON.stringify(whole ? value : value.slice(0, clip));
  return (
    <>
      <span className="hljs-string">{whole ? shown : `${shown.slice(0, -1)}…`}</span>{' '}
      <button className="json-more-button" onClick={() => setWhole((w) => !w)}>
        {whole ? 'show less' : `${(value.length - clip).toLocaleString('en')} more characters`}
      </button>
    </>
  );
}
