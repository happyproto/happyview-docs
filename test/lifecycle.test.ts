import { expect, test } from 'bun:test';

type Entry = { isIntersecting: boolean; target: object };

class Observer {
  static all: Observer[] = [];
  watched = new Set<object>();
  constructor(readonly report: (entries: Entry[]) => void) {
    Observer.all.push(this);
  }
  observe(target: object) {
    this.watched.add(target);
  }
  unobserve(target: object) {
    this.watched.delete(target);
  }
  disconnect() {
    this.watched.clear();
  }
}

class Element {}

let elements: Element[] = [];
const page = Object.assign(new EventTarget(), { readyState: 'complete', querySelectorAll: () => elements });
Object.assign(globalThis, { document: page, IntersectionObserver: Observer, HTMLElement: Element });
const { onVisible } = await import('../src/scripts/lifecycle');

const swap = () => page.dispatchEvent(new Event('astro:before-swap'));
const load = () => page.dispatchEvent(new Event('astro:page-load'));
const scrollIn = (element: Element) => {
  for (const observer of Observer.all) {
    if (observer.watched.has(element)) observer.report([{ isIntersecting: true, target: element }]);
  }
};

const mounted: Element[] = [];
const released: Element[] = [];
const mount = (element: HTMLElement) => {
  mounted.push(element);
  return () => void released.push(element);
};

test('an element mounts when it comes into view, once however many copies of a script register', () => {
  const first = new Element();
  elements = [first];
  onVisible('[data-island]', mount);
  onVisible('[data-island]', (element) => mount(element));
  expect(mounted).toEqual([]);
  scrollIn(first);
  scrollIn(first);
  expect(mounted).toEqual([first]);
});

test('the next swap lets go of what it mounted, and the new page mounts its own', () => {
  swap();
  expect(released.length).toBe(1);
  expect(Observer.all.every((observer) => observer.watched.size === 0)).toBe(true);
  const next = new Element();
  elements = [next];
  load();
  scrollIn(next);
  expect(mounted.at(-1)).toBe(next);
  expect(mounted.length).toBe(2);
});

test('an element out of view never mounts, and is let go all the same', () => {
  swap();
  const hidden = new Element();
  elements = [hidden];
  load();
  for (const observer of Observer.all) observer.report([{ isIntersecting: false, target: hidden }]);
  expect(mounted.includes(hidden)).toBe(false);
  swap();
  expect(Observer.all.some((observer) => observer.watched.has(hidden))).toBe(false);
});
