// Starlight 0.42.7, src/components-internals/TableOfContents/starlight-toc.ts
const PAGE_TITLE_ID = '_top';

const onIdle = (cb: () => void) => (window.requestIdleCallback || ((cb) => setTimeout(cb, 1)))(cb);

const active = new WeakMap<HTMLElement, AbortSignal>();

export function setUpToc(
  toc: HTMLElement,
  signal: AbortSignal,
  onCurrent?: (link: HTMLAnchorElement) => void,
): boolean {
  if (active.get(toc)?.aborted === false) return false;
  active.set(toc, signal);

  let current = toc.querySelector<HTMLAnchorElement>('a[aria-current="true"]');
  const minH = parseInt(toc.dataset.minH || '2', 10);
  const maxH = parseInt(toc.dataset.maxH || '3', 10);
  const levels = Array.from({ length: 1 + maxH - minH }, (_, index) => `h${minH + index}`);
  const tocHeadingSelector = `h1#${PAGE_TITLE_ID},:where(${levels.join()})[id]`;

  const setCurrent = (link: HTMLAnchorElement) => {
    if (link === current) return;
    current?.removeAttribute('aria-current');
    link.setAttribute('aria-current', 'true');
    current = link;
    onCurrent?.(link);
  };

  const getRootMargin = () => {
    const top =
      (document.querySelector('header')?.getBoundingClientRect().height || 0) +
      (toc.querySelector('summary')?.getBoundingClientRect().height || 0) +
      32;
    return `-${top}px 0% ${top + 53 - document.documentElement.clientHeight}px`;
  };

  const init = () => {
    if (signal.aborted) return;
    const links = [...toc.querySelectorAll('a')];
    const isHeading = (el: Element) => el.matches(tocHeadingSelector);
    const getElementHeading = (el: Element | null): Element | null => {
      while (el) {
        if (el.matches('.sl-markdown-content, main > *')) return document.getElementById(PAGE_TITLE_ID);
        if (isHeading(el)) return el;
        const childHeading = el.querySelector(tocHeadingSelector);
        if (childHeading) return childHeading;
        let prev = el.previousElementSibling;
        while (prev?.lastElementChild) prev = prev.lastElementChild;
        el = prev ?? el.parentElement;
      }
      return null;
    };
    const onIntersect = (entries: IntersectionObserverEntry[]) => {
      for (const { isIntersecting, target } of entries) {
        if (!isIntersecting) continue;
        const heading = getElementHeading(target);
        if (!heading) continue;
        const link = links.find((link) => link.hash === '#' + encodeURIComponent(heading.id));
        if (link) {
          setCurrent(link);
          break;
        }
      }
    };

    const toObserve = document.querySelectorAll(
      [
        `main :where(${tocHeadingSelector})`,
        `main :where(${tocHeadingSelector}, .sl-heading-wrapper) ~ *:not(:has(${tocHeadingSelector}))`,
        `main .sl-markdown-content > *:not(:has(${tocHeadingSelector}))`,
        `main > *:not(:has(${tocHeadingSelector}))`,
      ].join(),
    );

    let observer: IntersectionObserver | undefined;
    const observe = () => {
      if (observer || signal.aborted) return;
      observer = new IntersectionObserver(onIntersect, { rootMargin: getRootMargin() });
      toObserve.forEach((h) => observer!.observe(h));
    };
    const unobserve = () => {
      observer?.disconnect();
      observer = undefined;
    };
    observe();

    let timeout: ReturnType<typeof setTimeout>;
    window.addEventListener(
      'resize',
      () => {
        unobserve();
        clearTimeout(timeout);
        timeout = setTimeout(() => onIdle(observe), 200);
      },
      { signal },
    );
    signal.addEventListener('abort', () => {
      clearTimeout(timeout);
      unobserve();
    });
  };

  onIdle(init);
  return true;
}
