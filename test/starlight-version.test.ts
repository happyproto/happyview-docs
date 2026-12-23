// Search, the tables of contents, and the page frame are Starlight's own
// components, copied and reworked for the client router. A Starlight upgrade
// has to be compared against those copies before the version here moves.
import { expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { VENDORED_STARLIGHT } from '../src/components/overrides/starlight/version';

const root = new URL('../', import.meta.url);
const installed = JSON.parse(readFileSync(new URL('node_modules/@astrojs/starlight/package.json', root), 'utf8')).version;
const pinned = JSON.parse(readFileSync(new URL('package.json', root), 'utf8')).dependencies['@astrojs/starlight'];

test('the installed Starlight is the one the vendored components came from', () => {
  expect(installed).toBe(VENDORED_STARLIGHT);
});

test('package.json pins Starlight exactly', () => {
  expect(pinned).toBe(VENDORED_STARLIGHT);
});
