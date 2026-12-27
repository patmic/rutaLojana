/** Framed photos and 360° photos uploaded by owners. Each name is one file for ever, so they can be cached. */
import type { APIRoute } from 'astro';
import { publicPhoto } from '../../../server/saas/photos.ts';
import { publicFile } from '../../../server/saas/files.ts';
import { forever } from '../../../server/saas/http.ts';

export const prerender = false;

export const GET: APIRoute = async ({ params }) =>
  forever((await publicPhoto(params.slug, params.file)) ?? (await publicFile(params.slug, `${params.file}.webp`)), 'image/webp');
