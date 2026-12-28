import { createRoot } from 'react-dom/client';
import { ErrorBoundary } from '../../ui/ErrorBoundary';
import { applyAppearance } from '../../ui/appearance';
import '../../ui/style.css';
import { listenKeysSetHere } from '../../shortcuts/listen';
import { storedKeys } from '../../shortcuts/store';
import { WhatsNew } from './WhatsNew';

// The system theme until the settings load (they may choose another).
applyAppearance(undefined);
// The keys set in Settings → Shortcuts work here too.
listenKeysSetHere(storedKeys);

createRoot(document.getElementById('root')!).render(
  <ErrorBoundary>
    <WhatsNew />
  </ErrorBoundary>,
);
