import { expect, test } from 'bun:test';
import { platformPostUrl, segments } from '../src/components/blog/thread';

const link = (byteStart: number, byteEnd: number, uri: string) => ({
  index: { byteStart, byteEnd },
  features: [{ $type: 'app.bsky.richtext.facet#link', uri }],
});

test('text without facets is one segment', () => {
  expect(segments('Hello.')).toEqual([{ text: 'Hello.' }]);
});

test('facets count UTF-8 bytes, not characters', () => {
  const text = 'Héllo ✨ docs!';
  const start = new TextEncoder().encode('Héllo ✨ ').length;
  expect(segments(text, [link(start, start + 4, 'https://happyview.dev/docs/')])).toEqual([
    { text: 'Héllo ✨ ' },
    { text: 'docs', href: 'https://happyview.dev/docs/' },
    { text: '!' },
  ]);
});

test('a mention links to the profile, and facets apply in order', () => {
  const mention = { index: { byteStart: 0, byteEnd: 4 }, features: [{ $type: 'app.bsky.richtext.facet#mention', did: 'did:plc:example' }] };
  expect(segments('@ada and site', [link(9, 13, 'http://example.test/'), mention])).toEqual([
    { text: '@ada', href: 'https://bsky.app/profile/did:plc:example' },
    { text: ' and ' },
    { text: 'site', href: 'http://example.test/' },
  ]);
});

test('a link facet that is not http or https stays text', () => {
  for (const uri of ['javascript:void(0)', 'data:text/html,hi', 'not a url']) {
    expect(segments('see this', [link(4, 8, uri)])).toEqual([{ text: 'see ' }, { text: 'this', href: undefined }]);
  }
});

test('a post URL on each platform', () => {
  expect(platformPostUrl('at://did:plc:example/app.bsky.feed.post/3abc', 'blacksky.app')).toBe('https://blacksky.app/profile/did:plc:example/post/3abc');
  expect(platformPostUrl('not an at uri', 'bsky.app')).toBe('https://bsky.app');
});
