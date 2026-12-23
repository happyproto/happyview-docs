import { onPage, once, type Cleanup } from '@happyview/design-system/behaviors';

export type Mount = (element: HTMLElement) => Cleanup | void;

// Mounts each element matching `selector` once it scrolls into view, as
// client:visible did, on this page and every page the router swaps in. An
// element is mounted once however many copies of a script load, and what it
// mounted is let go before the next swap.
export function onVisible(selector: string, mount: Mount): void {
  onPage(() => {
    const cleanups: Cleanup[] = [];
    const observer = new IntersectionObserver((entries) => {
      for (const { isIntersecting, target } of entries) {
        if (!isIntersecting || !(target instanceof HTMLElement)) continue;
        observer.unobserve(target);
        const cleanup = mount(target);
        if (cleanup) cleanups.push(cleanup);
      }
    });
    for (const element of document.querySelectorAll<HTMLElement>(selector)) {
      cleanups.push(once(element, `visible:${selector}`, () => (observer.observe(element), () => observer.unobserve(element))));
    }
    return () => {
      observer.disconnect();
      for (const cleanup of cleanups) cleanup();
    };
  });
}

