// Starlight's SidebarPersistState binds to the first page's sidebar only, so
// this keeps its record across swaps and restores it before the new page paints.
import { onPage } from '@happyview/design-system/behaviors';

type SidebarState = { hash: string; open: (boolean | null)[]; scroll: number };

const key = 'sl-sidebar-state';
const wide = matchMedia('(min-width: 50em)');

const sidebar = () => {
  const scroller = document.getElementById('starlight__sidebar');
  const persist = scroller?.querySelector<HTMLElement>('sl-sidebar-state-persist');
  return scroller && persist ? { scroller, persist, hash: persist.dataset.hash ?? '' } : null;
};

const load = (): SidebarState | null => {
  try {
    const state = JSON.parse(sessionStorage.getItem(key) ?? 'null');
    return typeof state?.hash === 'string' && Array.isArray(state.open) ? state : null;
  } catch {
    return null;
  }
};

let state = load();

const capture = () => {
  const current = sidebar();
  if (current) {
    const open = state?.hash === current.hash ? state.open : [];
    state = { hash: current.hash, open, scroll: current.scroller.scrollTop };
  }
  return state;
};

const store = () => {
  if (!capture()) return;
  try {
    sessionStorage.setItem(key, JSON.stringify(state));
  } catch {}
};

const groupIndex = (details: HTMLDetailsElement) =>
  Number.parseInt(details.querySelector<HTMLElement>('sl-sidebar-restore')?.dataset.index ?? '', 10);

const remember = (event: MouseEvent) => {
  const details = (event.target as Element).closest('summary')?.closest('details');
  const current = details && capture();
  if (!details || !current) return;
  const index = groupIndex(details);
  if (Number.isNaN(index)) return;
  current.open[index] = !details.open;
  store();
};

onPage(() => {
  const persist = sidebar()?.persist;
  persist?.addEventListener('click', remember);
  return () => persist?.removeEventListener('click', remember);
});

// Starlight's own handler still reads the first page's detached sidebar, so
// this one moves behind it on every page.
const onHidden = () => {
  if (document.visibilityState === 'hidden') store();
};
document.addEventListener('astro:page-load', () => {
  removeEventListener('visibilitychange', onHidden);
  addEventListener('visibilitychange', onHidden);
});

let defaults: [HTMLDetailsElement, boolean][] = [];

document.addEventListener('astro:before-swap', (event) => {
  store();
  const groups = event.newDocument.querySelectorAll<HTMLDetailsElement>('#starlight__sidebar details');
  defaults = [...groups].map((details) => [details, details.open]);
});

document.addEventListener('astro:after-swap', () => {
  for (const [details, open] of defaults) details.open = open;
  defaults = [];
  const current = sidebar();
  if (!current || state?.hash !== current.hash || !wide.matches) return;
  for (const details of current.persist.querySelectorAll('details')) {
    const open = state.open[groupIndex(details)];
    if (typeof open === 'boolean') details.open = open;
  }
  current.scroller.scrollTop = state.scroll;
});
