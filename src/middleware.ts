import { defineMiddleware } from 'astro:middleware';

// Starlight draws its own <body>, so its pages get HappyUI's root here, the
// same as every other page's.
export const onRequest = defineMiddleware(async (_context, next) => {
  const response = await next();
  if (!response.headers.get('content-type')?.startsWith('text/html')) return response;
  const html = await response.text();
  const body = /<body(\s[^>]*)?>/.exec(html);
  if (!body || /\bhv-root\b/.test(body[0])) return new Response(html, response);
  const tag = /\sclass="/.test(body[0])
    ? body[0].replace(/\sclass="/, ' class="hv-root ')
    : body[0].replace('<body', '<body class="hv-root"');
  return new Response(html.slice(0, body.index) + tag + html.slice(body.index + body[0].length), response);
});
