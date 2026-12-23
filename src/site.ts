// Links every page's header and footer share.
import type { SiteLink } from '@happyview/design-system/astro/SiteHeader.astro';
import type { FooterColumn } from '@happyview/design-system/astro/SiteFooter.astro';

// Starlight's own key, so a choice made before the redesign still holds.
export const THEME_KEY = 'starlight-theme';

export const repo = {
  happyview: 'https://github.com/gamesgamesgamesgamesgames/happyview',
  docs: 'https://github.com/happyproto/happyview-docs',
};

export const nav = [
  { key: 'docs', label: 'Docs', href: '/docs/' },
  { key: 'download', label: 'Download', href: '/docs/getting-started/installation/' },
  { key: 'community', label: 'Community', href: '/docs/contributing/community/' },
  { key: 'blog', label: 'Blog', href: '/blog/' },
  { key: 'github', label: 'GitHub', href: repo.happyview },
] as const satisfies readonly SiteLink[];

export type NavKey = (typeof nav)[number]['key'];

// The link whose address is the longest start of `path`.
export const currentLink = (path: string): NavKey | undefined =>
  nav
    .filter((link) => path.startsWith(link.href))
    .sort((a, b) => b.href.length - a.href.length)[0]?.key;

export const footer = {
  copyright: '© HappyProto',
  columns: [
    {
      label: 'HappyView',
      links: [
        { label: 'Docs', href: '/docs/' },
        { label: 'Download', href: '/docs/getting-started/installation/' },
        { label: 'Changelog', href: '/docs/changelog/' },
        { label: 'Blog', href: '/blog/' },
      ],
    },
    {
      label: 'Community',
      links: [
        { label: 'Community', href: '/docs/contributing/community/' },
        { label: 'GitHub', href: repo.happyview },
        { label: 'Docs source', href: repo.docs },
      ],
    },
    {
      label: 'Hosting',
      links: [{ label: 'HappyProto', href: 'https://happyproto.at' }],
    },
  ] satisfies FooterColumn[],
};
