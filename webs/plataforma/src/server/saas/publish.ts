/** Checks, frames the photos and puts a new version live: one path for saving and for undoing. */
import type { Tenant } from '../../lib/schema';
import type { User } from './accounts.ts';
import { getBusiness } from './business.ts';
import { checkContent, complete, contentOf, describeChange, type Content } from './content.ts';
import { history, latest, saveRevision, type Revision } from './revisions.ts';
import { framePhotos, mediaOf } from './photos.ts';
import { filesOf } from './files.ts';

export type Published = { status: 200; base: number; content: Content; history: Revision[] } | { status: 400 | 403 | 409; error: string; at?: string };

/** While a business is suspended its owner can look but not change anything; the agency still can. */
export const pausedFor = (seed: Tenant, user: User): string | undefined =>
  user.role === 'dueno' && getBusiness(seed.slug, seed.status).status === 'suspendido' ? 'Tu página está en pausa. Escríbenos para activarla y volver a hacer cambios.' : undefined;

export async function publish(seed: Tenant, user: User, base: unknown, input: unknown, summary?: string): Promise<Published> {
  const paused = pausedFor(seed, user);
  if (paused) return { status: 403, error: paused };
  const checked = checkContent(input, seed, mediaOf(seed.slug), filesOf(seed.slug));
  if (!checked.ok) return { status: 400, error: checked.error, at: checked.at };
  const content = checked.value;
  const now = latest(seed.slug);
  const change = describeChange(now ? complete(now.content, seed) : contentOf(seed), content, seed.locations.map((l, n) => l.name ?? `Local ${n + 1}`));
  if (!change) return { status: 200, base: now?.id ?? 0, content, history: history(seed.slug) };
  await framePhotos(seed.slug, content);
  const id = typeof base === 'number' ? saveRevision(seed.slug, base, content, { author: user.name, summary: summary ?? change }, contentOf(seed)) : undefined;
  if (id === undefined) return { status: 409, error: 'Alguien más guardó cambios mientras editabas. Actualiza la página para verlos.' };
  return { status: 200, base: id, content, history: history(seed.slug) };
}
