// The tools a scheduled task's agent gets (Then → Ask an agent → What it may use): tool names, and whole MCP
// servers as `mcp.<server>.*`, which take every tool the server has when the task runs, those it adds later too.
export const wholeServer = (server: string) => `mcp.${server}.*`;
export const isWhole = (entry: string) => entry.endsWith('.*');

// The names among `all` that the entries name.
export const expandTools = (entries: readonly string[], all: readonly string[]): string[] =>
  all.filter((n) => entries.includes(n) || entries.some((e) => isWhole(e) && n.startsWith(e.slice(0, -1))));
