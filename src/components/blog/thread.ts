export interface Author {
  did: string;
  handle: string;
  displayName?: string;
  avatar?: string;
}

export interface Facet {
  index: { byteStart: number; byteEnd: number };
  features: FacetFeature[];
}

type FacetFeature =
  | { $type: 'app.bsky.richtext.facet#link'; uri: string }
  | { $type: 'app.bsky.richtext.facet#mention'; did: string }
  | { $type: string };

export interface Post {
  uri: string;
  author: Author;
  record: { text: string; createdAt: string; facets?: Facet[] };
}

export interface Reply extends Post {
  likeCount?: number;
}

export interface ParentPost extends Post {
  likeCount: number;
  repostCount: number;
  replyCount: number;
}

export interface Thread {
  bskyPostRef: string | null;
  parentPost: ParentPost | null;
  replies: Reply[];
}

export const PLATFORMS = [
  { key: 'bluesky', name: 'Bluesky', domain: 'bsky.app', favicon: 'https://bsky.app/static/favicon-32x32.png' },
  { key: 'blacksky', name: 'Blacksky', domain: 'blacksky.app', favicon: 'https://blacksky.app/favicon.ico' },
  { key: 'witchsky', name: 'Witchsky', domain: 'witchsky.app', favicon: 'https://witchsky.app/favicon.ico' },
  { key: 'mu', name: 'mu.social', domain: 'mu.social', favicon: 'https://mu.social/favicon.ico' },
] as const;

export type Platform = (typeof PLATFORMS)[number];
export type PlatformKey = Platform['key'];

export const platform = (key: unknown): Platform | undefined => PLATFORMS.find((p) => p.key === key);

export function platformPostUrl(atUri: string, domain: string): string {
  const match = atUri.match(/^at:\/\/(did:[^/]+)\/[^/]+\/(.+)$/);
  if (!match) return `https://${domain}`;
  return `https://${domain}/profile/${match[1]}/post/${match[2]}`;
}

export const profileUrl = (actor: string) => `https://bsky.app/profile/${actor}`;

export interface Segment {
  text: string;
  href?: string;
}

const isLink = (f: FacetFeature): f is Extract<FacetFeature, { $type: 'app.bsky.richtext.facet#link' }> =>
  f.$type === 'app.bsky.richtext.facet#link';
const isMention = (f: FacetFeature): f is Extract<FacetFeature, { $type: 'app.bsky.richtext.facet#mention' }> =>
  f.$type === 'app.bsky.richtext.facet#mention';

const webUrl = (uri: string): string | undefined => {
  try {
    const { protocol } = new URL(uri);
    return protocol === 'https:' || protocol === 'http:' ? uri : undefined;
  } catch {
    return undefined;
  }
};

// Splits a post's text at its facets, which count UTF-8 bytes.
export function segments(text: string, facets: Facet[] = []): Segment[] {
  if (facets.length === 0) return [{ text }];
  const bytes = new TextEncoder().encode(text);
  const decoder = new TextDecoder();
  const decode = (start: number, end?: number) => decoder.decode(bytes.slice(start, end));
  const parts: Segment[] = [];
  let lastByte = 0;
  for (const facet of [...facets].sort((a, b) => a.index.byteStart - b.index.byteStart)) {
    const { byteStart, byteEnd } = facet.index;
    if (byteStart > lastByte) parts.push({ text: decode(lastByte, byteStart) });
    const link = facet.features.find(isLink);
    const mention = facet.features.find(isMention);
    const href = link ? webUrl(link.uri) : mention ? profileUrl(mention.did) : undefined;
    parts.push({ text: decode(byteStart, byteEnd), href });
    lastByte = byteEnd;
  }
  if (lastByte < bytes.length) parts.push({ text: decode(lastByte) });
  return parts;
}

interface DidDocument {
  service?: { id: string; type: string; serviceEndpoint: string }[];
}

interface ThreadView {
  thread?: {
    post?: Post & { likeCount?: number; repostCount?: number; replyCount?: number };
    replies?: ({ $type: string; post: Reply } | { $type: string })[];
  };
}

const isThreadViewPost = (reply: { $type: string }): reply is { $type: string; post: Reply } =>
  reply.$type === 'app.bsky.feed.defs#threadViewPost';

// Follows the post's site.standard.document record to the Bluesky post it
// was shared in, and reads that post's replies.
export async function resolveComments(atUri: string, signal?: AbortSignal): Promise<Thread> {
  const match = atUri.match(/^at:\/\/(did:[^/]+)\/([^/]+)\/(.+)$/);
  if (!match) throw new Error('Invalid AT URI');
  const [, did, collection, rkey] = match;

  const plcRes = await fetch(`https://plc.directory/${did}`, { signal });
  if (!plcRes.ok) throw new Error('DID resolution failed');
  const plcDoc = (await plcRes.json()) as DidDocument;
  const pdsEndpoint = plcDoc.service?.find((s) => s.id === '#atproto_pds')?.serviceEndpoint;
  if (!pdsEndpoint) throw new Error('No PDS endpoint');

  const recordRes = await fetch(
    `${pdsEndpoint}/xrpc/com.atproto.repo.getRecord?repo=${did}&collection=${collection}&rkey=${rkey}`,
    { signal },
  );
  if (!recordRes.ok) throw new Error('Record fetch failed');
  const recordData = (await recordRes.json()) as { value?: { bskyPostRef?: string | { uri?: unknown } } };

  const rawRef = recordData.value?.bskyPostRef;
  const bskyPostRef = typeof rawRef === 'string' ? rawRef : rawRef?.uri;
  if (typeof bskyPostRef !== 'string') return { bskyPostRef: null, parentPost: null, replies: [] };

  const threadRes = await fetch(
    `https://public.api.bsky.app/xrpc/app.bsky.feed.getPostThread?uri=${encodeURIComponent(bskyPostRef)}&depth=1`,
    { signal },
  );
  if (!threadRes.ok) return { bskyPostRef, parentPost: null, replies: [] };
  const { thread } = (await threadRes.json()) as ThreadView;

  const post = thread?.post;
  const parentPost: ParentPost | null = post
    ? {
        uri: post.uri,
        author: post.author,
        record: post.record,
        likeCount: post.likeCount ?? 0,
        repostCount: post.repostCount ?? 0,
        replyCount: post.replyCount ?? 0,
      }
    : null;

  const replies: Reply[] = (thread?.replies ?? [])
    .filter(isThreadViewPost)
    .map(({ post }) => ({ uri: post.uri, author: post.author, record: post.record, likeCount: post.likeCount }))
    .sort((a, b) => new Date(a.record.createdAt).getTime() - new Date(b.record.createdAt).getTime());

  return { bskyPostRef, parentPost, replies };
}
