// The favicons come from the design system. Runs against dist/, so build first.
import { expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const dist = new URL('../dist/', import.meta.url);
const designSystem = createRequire(import.meta.url);

test.each([
  ['favicon.ico', 'favicon.ico'],
  ['img/favicon.png', 'favicon.png'],
])('dist/%s is the design system’s HappyView %s', (built, name) => {
  const expected = readFileSync(designSystem.resolve(`@happyview/design-system/happyview/${name}`));
  expect(Buffer.compare(readFileSync(new URL(built, dist)), expected)).toBe(0);
});
