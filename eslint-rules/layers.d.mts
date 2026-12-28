// Types of layers.mjs, for its test.
import type { Rule } from 'eslint';

export const LAYERS: { name: string; folders: string[] }[];
export const downwardOnly: Rule.RuleModule;
declare const plugin: { rules: { 'downward-only': Rule.RuleModule } };
export default plugin;
