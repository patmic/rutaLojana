/** 3D models uploaded by owners. */
import type { APIRoute } from 'astro';
import { publicFile } from '../../../server/saas/files.ts';
import { forever } from '../../../server/saas/http.ts';

export const prerender = false;

export const GET: APIRoute = async ({ params }) => forever(await publicFile(params.slug, `${params.file}.glb`), 'model/gltf-binary');
