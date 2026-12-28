// Storage keys read by more than one part of the extension, kept apart so a reader needs nothing else.

// What the widget needs from the settings (storage/settings WidgetSettings), under a key of its own:
// the widget runs on web pages, which need nothing else of them (prompts, servers, agents). Served to it
// by the background (background/page-values): a page's scripts never read storage.
export const WIDGET_SETTINGS_KEY = 'widgetSettings';

// The keys set in Settings → Shortcuts (shortcuts/keys PageKeys), served to the pages they are pressed in
// by the background (background/page-values).
export const PAGE_KEYS_KEY = 'pageKeys';
