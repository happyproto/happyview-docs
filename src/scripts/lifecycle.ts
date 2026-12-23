export type Setup = (signal: AbortSignal) => void;

const setups = new Set<Setup>();
let page: AbortController | null = null;

const run = (setup: Setup, signal: AbortSignal) => {
  try {
    setup(signal);
  } catch (error) {
    reportError(error);
  }
};

const start = () => {
  if (page) return;
  page = new AbortController();
  for (const setup of setups) run(setup, page.signal);
};

const stop = () => {
  page?.abort();
  page = null;
};

// Runs `setup` on this page and every page the router swaps in, aborting its
// signal before the next swap.
export function onPage(setup: Setup): void {
  if (setups.has(setup)) return;
  setups.add(setup);
  if (page) run(setup, page.signal);
}

document.addEventListener('astro:page-load', start);
document.addEventListener('astro:before-swap', stop);
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start, { once: true });
else start();
