/** The door of the panel and the console: session cookie, who may do what, and where links point. */
import { publicUrl } from '../../lib/links.ts';
import type { APIContext, APIRoute, AstroCookies } from 'astro';
import { closeSession, canAccess, openSession, SESSION_MS, sessionUser, type User } from './accounts.ts';
import { seedTenant } from './live';
import { error, readBody } from '../orders/http.ts';
import type { Tenant } from '../../lib/schema';

// "__Host-" makes browsers refuse a cookie planted from a sibling subdomain (every business has one).
const COOKIE = import.meta.env.DEV ? 'webs_session' : '__Host-webs';
const cookie = { path: '/', httpOnly: true, sameSite: 'lax', secure: !import.meta.env.DEV } as const;

export const currentUser = (cookies: AstroCookies): User | undefined => sessionUser(cookies.get(COOKIE)?.value);

export function signIn(cookies: AstroCookies, user: User): void {
  cookies.set(COOKIE, openSession(user), { ...cookie, maxAge: SESSION_MS[user.role] / 1000 });
}
export function signOut(cookies: AstroCookies): void {
  const token = cookies.get(COOKIE)?.value;
  if (token) closeSession(token);
  cookies.delete(COOKIE, cookie);
}

export const homeOf = (u: User) => (u.role === 'agencia' ? '/agencia/' : `/panel/${u.tenant}/`);

/** Base of the links we hand out. Never taken from the request in production: that header can be forged. */
export const panelUrl = (path: string, current: URL) =>
  new URL(path, process.env.PANEL_URL ?? (import.meta.env.DEV ? current.origin : `https://panel.${import.meta.env.PUBLIC_BASE_DOMAIN ?? 'example.com'}`)).href;

/** Private pages: never cached, framed, indexed, nor named to other sites. */
export function keepPrivate(headers: Headers): void {
  headers.set('cache-control', 'no-store');
  headers.set('x-robots-tag', 'noindex, nofollow, noarchive');
  headers.set('referrer-policy', 'same-origin');
  headers.set('content-security-policy', "frame-ancestors 'none'; base-uri 'self'; form-action 'self'; object-src 'none'");
}

/** Requests that change something must come from our own pages, besides carrying the cookie. */
export function sameOrigin(request: Request): boolean {
  const origin = request.headers.get('origin');
  try {
    return !!origin && new URL(origin).host === request.headers.get('host');
  } catch {
    return false;
  }
}

type Owned = APIContext & { user: User; seed: Tenant };
const FORBIDDEN = 'Esta página no es de tu negocio.';

/** An endpoint about one business: signed in, from our pages, and with access to that business. */
export const forBusiness = (handler: (c: Owned) => Response | Promise<Response>): APIRoute => (c) => {
  const user = currentUser(c.cookies);
  if (!user) return error('Tu sesión terminó. Vuelve a entrar.', 401);
  if (c.request.method !== 'GET' && !sameOrigin(c.request)) return error('Solicitud no permitida.', 403);
  const seed = seedTenant(c.params.slug);
  // The same answer for "it does not exist" and "it is not yours".
  if (!seed || !canAccess(user, seed.slug)) return error(FORBIDDEN, 403);
  return handler(Object.assign(c, { user, seed }));
};

/** An endpoint of the console: agency only, with its JSON body already read. */
export const forAgency = (handler: (c: APIContext & { user: User; body: Record<string, unknown> }) => Response | Promise<Response>): APIRoute => async (c) => {
  const user = currentUser(c.cookies);
  if (!user) return error('Tu sesión terminó. Vuelve a entrar.', 401);
  if (user.role !== 'agencia' || !sameOrigin(c.request)) return error('Solicitud no permitida.', 403);
  const body = await readBody(c.request);
  return body ? handler(Object.assign(c, { user, body })) : error('No se pudieron leer los datos.');
};

/** Stops reading as soon as it goes over the limit; the length header can be missing or false. */
export async function readUpload(request: Request, max: number): Promise<Uint8Array | undefined> {
  if (Number(request.headers.get('content-length') ?? 0) > max || !request.body) return undefined;
  const parts: Uint8Array[] = [];
  let size = 0;
  for await (const part of request.body as unknown as AsyncIterable<Uint8Array>) {
    size += part.length;
    if (size > max) return undefined;
    parts.push(part);
  }
  return Buffer.concat(parts);
}

/** A file whose name never means anything else. */
export const forever = (file: Uint8Array | undefined, type: string) => file
  ? new Response(new Uint8Array(file), { headers: { 'content-type': type, 'cache-control': 'public, max-age=31536000, immutable', 'x-content-type-options': 'nosniff' } })
  : new Response(null, { status: 404 });

/** The page of a business, for the links of the panel: this computer when the panel runs on it, as published otherwise. */
export const webUrl = (slug: string, current: URL) =>
  process.env.PANEL_URL?.startsWith('http://localhost') ? new URL(`/${slug}/`, process.env.PANEL_URL).href : publicUrl(slug, `/${slug}/`, current);
