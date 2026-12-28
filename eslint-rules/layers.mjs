// The layers of src/: a folder imports from its own layer or the ones below it,
// never from one above, so that what is low (core, storage, the page script) never pulls in what is built on
// it. Only values count: a type import is erased from the build. Each folder of src/ must be in one layer, so
// that a new one is placed on purpose. An exception is an eslint-disable comment at the import, saying why.
import path from 'node:path';

export const LAYERS = [
  // 0. What everything shares: the loop and its types, the theme every page and the widget share, vendored code.
  { name: 'core', folders: ['core', 'look', 'vendor'] },
  // 1. Stored state.
  { name: 'storage', folders: ['storage'] },
  // 2. The platform the features stand on: the browser and the pages (the page script among them), the
  // providers and what masks their requests, and the pure helpers several features use.
  { name: 'platform', folders: ['browser', 'content', 'devtools', 'markdown', 'page', 'providers', 'search', 'word-blacklist'] },
  // 3. The features: they import each other freely.
  {
    name: 'features',
    folders: [
      'agents', 'audio', 'bookmarks', 'capture', 'context', 'history', 'logs', 'manager', 'mcp', 'memory', 'policy', 'projects', 'rooms',
      'recording', 'scheduled', 'script', 'session-files', 'session-store', 'shortcuts', 'skills', 'speech', 'templates', 'tools', 'voice', 'watches', 'web', 'widget',
    ],
  },
  // 4. What wires the features: the service worker's parts and the React pieces of the pages.
  { name: 'hosts', folders: ['background', 'ui'] },
  // 5. The extension's entry points.
  { name: 'entrypoints', folders: ['entrypoints'] },
];

const layerOf = new Map(LAYERS.flatMap((l, i) => l.folders.map((f) => [f, i])));

// The folder of src/ a path is in, or undefined outside src/ or for a file right in it.
function folderOf(file, src) {
  const rel = path.relative(src, file);
  if (rel.startsWith('..') || path.isAbsolute(rel)) return undefined;
  const parts = rel.split(path.sep);
  return parts.length > 1 ? parts[0] : undefined;
}

const typeOnly = (node) =>
  node.importKind === 'type' ||
  node.exportKind === 'type' ||
  (node.type === 'ImportDeclaration' && node.specifiers.length > 0 && node.specifiers.every((s) => s.importKind === 'type')) ||
  (node.type === 'ExportNamedDeclaration' && node.specifiers.length > 0 && node.specifiers.every((s) => s.exportKind === 'type'));

export const downwardOnly = {
  meta: {
    type: 'problem',
    docs: { description: 'A folder of src/ imports values only from its own layer or below.' },
    schema: [{ type: 'object', properties: { src: { type: 'string' } }, additionalProperties: false }],
    messages: {
      upward: '{{from}} ({{fromLayer}}) must not import {{to}} ({{toLayer}}): move what it needs down, or import only its types.',
      unplaced: 'src/{{folder}} is in no layer: add it to eslint-rules/layers.mjs.',
    },
  },
  create(context) {
    const src = path.resolve(context.options[0]?.src ?? 'src');
    const file = context.filename;
    const from = folderOf(file, src);
    if (from === undefined) return {};
    const fromLayer = layerOf.get(from);
    const check = (node, source) => {
      if (fromLayer === undefined || !source || typeof source.value !== 'string' || !source.value.startsWith('.') || typeOnly(node)) return;
      const to = folderOf(path.resolve(path.dirname(file), source.value.replace(/\?.*$/, '')), src);
      if (to === undefined || to === from) return;
      const toLayer = layerOf.get(to);
      if (toLayer === undefined) context.report({ node: source, messageId: 'unplaced', data: { folder: to } });
      else if (toLayer > fromLayer) {
        context.report({ node: source, messageId: 'upward', data: { from, to, fromLayer: LAYERS[fromLayer].name, toLayer: LAYERS[toLayer].name } });
      }
    };
    return {
      Program(node) {
        if (fromLayer === undefined) context.report({ node, messageId: 'unplaced', data: { folder: from } });
      },
      ImportDeclaration: (node) => check(node, node.source),
      ExportNamedDeclaration: (node) => check(node, node.source),
      ExportAllDeclaration: (node) => check(node, node.source),
      ImportExpression: (node) => check(node, node.source.type === 'Literal' ? node.source : undefined),
    };
  },
};

export default { rules: { 'downward-only': downwardOnly } };
