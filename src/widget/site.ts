import { hostOf } from '../core/util';

// The site a widget's place is kept for: the page's host (with its port, if any). The page's own key, and
// the one the background keeps a widget's place under, from the URL the browser says its message comes
// from (background/page-values), never one the page names.
export const widgetSite = hostOf;
