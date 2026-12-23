import { expect, test } from 'bun:test';

const page = Object.assign(new EventTarget(), { readyState: 'complete' });
Object.assign(globalThis, { document: page });
const { claim, onPage } = await import('../src/scripts/lifecycle');
Reflect.deleteProperty(globalThis, 'document');

const swap = () => page.dispatchEvent(new Event('astro:before-swap'));
const load = () => page.dispatchEvent(new Event('astro:page-load'));

const signals: AbortSignal[] = [];
const setup = (signal: AbortSignal) => void signals.push(signal);

test('a setup runs on the page it is registered on, once however often it is registered', () => {
  onPage(setup);
  onPage(setup);
  expect(signals.map((s) => s.aborted)).toEqual([false]);
});

test('the next swap aborts it, and the new page runs it once with a new signal', () => {
  swap();
  expect(signals.map((s) => s.aborted)).toEqual([true]);
  load();
  load();
  expect(signals.map((s) => s.aborted)).toEqual([true, false]);
});

test('a setup registered during a swap waits for the new page', () => {
  const later: AbortSignal[] = [];
  swap();
  onPage((signal) => void later.push(signal));
  expect(later).toEqual([]);
  load();
  expect(later.map((s) => s.aborted)).toEqual([false]);
});

test('a setup that throws leaves the others running', () => {
  const reported: unknown[] = [];
  const report = globalThis.reportError;
  globalThis.reportError = (error) => void reported.push(error);
  let ran = false;
  onPage(() => {
    throw new Error('broken');
  });
  onPage(() => void (ran = true));
  swap();
  ran = false;
  load();
  globalThis.reportError = report;
  expect(ran).toBe(true);
  expect(reported.length).toBe(2);
});

test('an element is claimed once per live signal', () => {
  const element = {} as Element;
  const first = new AbortController();
  expect(claim(element, first.signal)).toBe(true);
  expect(claim(element, first.signal)).toBe(false);
  expect(claim(element, new AbortController().signal)).toBe(false);
  first.abort();
  expect(claim(element, new AbortController().signal)).toBe(true);
});
