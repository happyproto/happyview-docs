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

const claimed = new WeakMap<Element, AbortSignal>();

// False while `element` is already set up under a live signal.
export function claim(element: Element, signal: AbortSignal): boolean {
  if (claimed.get(element)?.aborted === false) return false;
  claimed.set(element, signal);
  return true;
}

// Hands each element matching `selector` to `run` once it scrolls into view,
// as client:visible did.
export function whenVisible(selector: string, signal: AbortSignal, run: (element: HTMLElement) => void): void {
  const observer = new IntersectionObserver((entries) => {
    for (const { isIntersecting, target } of entries) {
      if (!isIntersecting || !(target instanceof HTMLElement)) continue;
      observer.unobserve(target);
      run(target);
    }
  });
  signal.addEventListener('abort', () => observer.disconnect(), { once: true });
  for (const element of document.querySelectorAll<HTMLElement>(selector)) {
    if (claim(element, signal)) observer.observe(element);
  }
}

document.addEventListener('astro:page-load', start);
document.addEventListener('astro:before-swap', stop);
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start, { once: true });
else start();
