import type { APIRoute } from 'astro';
import { favicon } from '../../lib/favicon';

export const GET: APIRoute = () => favicon('favicon.png', 'image/png');
