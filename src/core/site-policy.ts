// What an agent may do on a site (policy/store), and how the user is shown it: a leaf, so that the
// agents' tools and the views can name a policy without importing policy/.
// read-freely: reads (on any tab) without asking, asks before acting. Kept with the others: a build
// that does not know it asks for every call there, as under "ask".
export type SitePolicy = 'ask' | 'read-freely' | 'auto' | 'read-only';

// How the user is shown each policy (the site selects, the confirmation cards).
export const POLICY_LABELS: Record<SitePolicy, string> = {
  ask: 'Ask before acting',
  'read-freely': 'Read freely',
  auto: 'Act without asking',
  'read-only': 'Read only',
};
