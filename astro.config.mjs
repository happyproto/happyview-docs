import { defineConfig } from 'astro/config';
import sitemap from '@astrojs/sitemap';
import starlight from '@astrojs/starlight';
import { unified } from '@astrojs/markdown-remark';
import starlightLinksValidator from 'starlight-links-validator';
import starlightLlmsTxt from 'starlight-llms-txt';
import starlightSidebarTopics from 'starlight-sidebar-topics';
import { redirectsFile } from './src/integrations/redirects-file.ts';
import { rehypeCallouts } from './src/lib/rehype-callouts.ts';
import { rehypeTables } from './src/lib/rehype-tables.ts';
import { remarkMermaid } from './src/lib/remark-mermaid.ts';
import { remarkWorkbench } from './src/lib/remark-workbench.ts';
import { v3Sidebar } from './src/sidebar.ts';

export default defineConfig({
  site: 'https://happyview.dev',
  markdown: { processor: unified({ remarkPlugins: [remarkMermaid, remarkWorkbench], rehypePlugins: [rehypeTables, rehypeCallouts] }) },
  integrations: [
    starlight({
      title: 'HappyView',
      description: 'An open-source AppView for atproto.',
      favicon: '/img/favicon.png',
      // Code sits in HappyUI's well with no frame of its own; shell sessions,
      // trees and named files are the site's workbench pieces instead (see
      // remark-workbench).
      expressiveCode: {
        styleOverrides: {
          borderWidth: '1px',
          borderColor: 'var(--hv-border)',
          borderRadius: 'var(--hv-radius)',
          codeBackground: 'var(--hv-well)',
          codeFontFamily: 'var(--hv-font-mono)',
          codeFontSize: 'var(--hv-text-xs)',
          codeLineHeight: '1.6',
          uiFontFamily: 'var(--hv-font-sans)',
          uiFontSize: 'var(--hv-text-xs)',
          frames: {
            frameBoxShadowCssValue: 'none',
            editorTabBarBackground: 'var(--hv-surface)',
            editorActiveTabBackground: 'var(--hv-well)',
            editorActiveTabForeground: 'var(--hv-fg)',
            editorTabBarBorderBottomColor: 'var(--hv-border)',
            terminalTitlebarBackground: 'var(--hv-surface)',
            terminalTitlebarBorderBottomColor: 'var(--hv-border)',
            terminalBackground: 'var(--hv-well)',
            inlineButtonBackground: 'var(--hv-raised)',
            inlineButtonForeground: 'var(--hv-fg)',
            inlineButtonBorder: 'var(--hv-border)',
            tooltipSuccessBackground: 'var(--hv-accent-surface)',
            tooltipSuccessForeground: 'var(--hv-accent-surface-fg)',
          },
        },
      },
      editLink: {
        baseUrl: 'https://github.com/happyproto/happyview-docs/edit/main/',
      },
      lastUpdated: true,
      customCss: ['./src/styles/starlight-happyui.css', './src/styles/site.css', './src/styles/docs.css'],
      components: {
        Footer: './src/components/overrides/Footer.astro',
        Head: './src/components/overrides/Head.astro',
        Header: './src/components/overrides/Header.astro',
        MobileMenuFooter: './src/components/overrides/MobileMenuFooter.astro',
        MobileTableOfContents: './src/components/overrides/starlight/MobileTableOfContents.astro',
        PageFrame: './src/components/overrides/starlight/PageFrame.astro',
        PageTitle: './src/components/overrides/PageTitle.astro',
        Search: './src/components/overrides/starlight/Search.astro',
        SkipLink: './src/components/overrides/SkipLink.astro',
        TableOfContents: './src/components/overrides/starlight/TableOfContents.astro',
        ThemeProvider: './src/components/overrides/ThemeProvider.astro',
      },
      plugins: [
        starlightSidebarTopics(
          [
            {
              id: 'v3',
              label: 'v3',
              link: '/docs/',
              icon: 'rocket',
              badge: { text: 'Alpha', variant: 'tip' },
              items: v3Sidebar,
            },
          ],
          {
            // Pages reachable only by link: the generated SDK changelogs,
            // linked from each SDK's page.
            topics: { v3: ['/docs/reference/sdk/*/changelog'] },
          },
        ),
        starlightLinksValidator({
          // Pages that aren't Starlight's: the landing page and the blog.
          exclude: ['/', '/blog', '/blog/**'],
        }),
        starlightLlmsTxt({
          projectName: 'HappyView',
          description:
            'HappyView is an open-source AppView for atproto: each lexicon becomes an XRPC endpoint, and scripts in Lua, JavaScript or TypeScript decide what it answers.',
        }),
      ],
    }),
    // The OAuth callback is a redirect step, not a page to find.
    sitemap({ filter: (page) => !page.endsWith('/oauth/callback/') }),
    redirectsFile(),
  ],
});
