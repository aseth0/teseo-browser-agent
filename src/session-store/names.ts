// The names of the tools that read on after a cut (tools/session-tools, tools/read-more), for the
// modules that offer, list or recognize them.
export const SESSION_SEARCH = 'session.search';
export const SESSION_READ = 'session.read'; // the tool a reference is read back by
export const SESSION_COUNT = 'session.count';
export const SESSION_TOOLS: readonly string[] = [SESSION_SEARCH, SESSION_READ, SESSION_COUNT];
export const READ_MORE_TOOL = 'tools.read_more';
