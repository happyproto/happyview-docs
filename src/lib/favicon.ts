import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';

const site = createRequire(join(process.cwd(), 'package.json'));

export function favicon(name: 'favicon.ico' | 'favicon.png', type: string): Response {
  const bytes = readFileSync(site.resolve(`@happyview/design-system/happyview/${name}`));
  return new Response(bytes, { headers: { 'Content-Type': type } });
}
