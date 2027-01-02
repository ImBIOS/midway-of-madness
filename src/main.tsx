import { StrictMode } from 'react';
import { createRoot, hydrateRoot, type Root } from 'react-dom/client';
import { Database, RefreshCw } from 'lucide-react';
import type { MidwayDataset } from './types/midway';
import { GuideLinks } from './components/GuideLinks';
import { isTauriDesktop } from './bridge/desktopBridge';
import './index.css';
import App, { SESSION_KEY, STORAGE_KEY } from './App';

if (isTauriDesktop()) {
  document.documentElement.classList.add('desktop-hud-transparent');
  document.body.classList.add('desktop-hud-transparent');
}

const container = document.getElementById('root')!;
let root: Root | undefined;

function clientRoot() {
  return root ??= createRoot(container);
}

// The published HTML represents a fresh draft. A saved session or a newer daily
// snapshot can change the rankings, so render those directly on the client.
function matchesPublishedDraft(dataset: MidwayDataset) {
  if (container.dataset.snapshot !== dataset.meta.generatedAt) return false;
  if (location.hash && location.hash !== '#draft') return false;
  try {
    return !localStorage.getItem(STORAGE_KEY) && !localStorage.getItem(SESSION_KEY);
  } catch {
    return false;
  }
}

async function start(keepDraft: boolean) {
  // Keep the published draft visible until the live, possibly personalized view is ready.
  if (!keepDraft) {
    clientRoot().render(
      <div role="status" className="flex min-h-screen items-center justify-center gap-3 p-6 text-sm text-[#e2b154]">
        <Database className="h-5 w-5 animate-pulse" /> Loading Midway of Madness data…
      </div>
    );
  }

  try {
    const res = await fetch(import.meta.env.VITE_FULLSTACK ? '/api/game' : `${import.meta.env.BASE_URL}data/midway-data.json?schema=2`, { cache: 'no-cache' });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const dataset: MidwayDataset = await res.json();
    if (!dataset?.heroes?.length) throw new Error('The daily dataset has no heroes.');
    const app = <StrictMode><App dataset={dataset} /></StrictMode>;
    if (keepDraft && matchesPublishedDraft(dataset)) root = hydrateRoot(container, app);
    else clientRoot().render(app);
    // Keep the guide usable while downloading the independent evidence snapshot.
    void fetch(import.meta.env.VITE_FULLSTACK ? '/api/inventories' : import.meta.env.BASE_URL + 'data/inventories.json', {cache:'no-cache'})
      .then(r => r.ok ? r.json() : null)
      .then(inventories => {
        if (!inventories?.matches || !inventories.heroes || inventories.sample?.valveCommitSha !== dataset.meta.valveCommitSha) return;
        clientRoot().render(<StrictMode><App dataset={{...dataset, inventories}} /></StrictMode>);
      }).catch(() => console.warn('No final-inventory sample available.'));
  } catch (error) {
    clientRoot().render(
      <main className="flex min-h-screen items-center justify-center p-6">
        <div className="carnival-panel-gold max-w-md rounded-2xl p-6 text-center">
          <h1 className="text-xl font-bold text-[#fda4af]">Could not load daily Midway dataset</h1>
          <p className="mt-2 text-xs text-[#b3a8bf]">{error instanceof Error ? error.message : 'Download failed'}</p>
          <button
            type="button"
            onClick={() => void start(false)}
            className="mt-4 inline-flex min-h-[40px] items-center gap-2 rounded-xl bg-[#e2b154] px-4 py-2 text-xs font-bold text-[#120d17] hover:bg-[#efc36b]"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Retry download
          </button>
          {!isTauriDesktop() && (
            <div className="mt-6 text-left">
              <p className="mb-2 text-sm">You can still read the guides while the download is unavailable.</p>
              <GuideLinks />
            </div>
          )}
        </div>
      </main>
    );
  }
}

void start(container.hasChildNodes() && !isTauriDesktop() && (!location.hash || location.hash === '#draft'));
