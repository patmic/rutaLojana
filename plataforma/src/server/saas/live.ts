/** The business as it is right now: its file, what its owner changed, and what its status and plan allow. */
import { getTenants } from '../../lib/tenants';
import type { Tenant } from '../../lib/schema';
import { applyContent, complete } from './content.ts';
import { applyPlan, getBusiness, visibility, type Business } from './business.ts';
import { latest } from './revisions.ts';

export const seedTenant = (slug: string | undefined): Tenant | undefined => getTenants().find((t) => t.slug === slug);

export interface Live { tenant: Tenant; business: Business; view: ReturnType<typeof visibility> }

export function liveTenant(slug: string | undefined): Live | undefined {
  const seed = seedTenant(slug);
  if (!seed) return undefined;
  const business = getBusiness(seed.slug, seed.status);
  const edited = latest(seed.slug);
  return { tenant: applyPlan(edited ? applyContent(seed, complete(edited.content, seed)) : seed, business), business, view: visibility(business) };
}

/** Only when visitors can see it: a paused business takes no orders either. */
export function openTenant(slug: string | undefined): Tenant | undefined {
  const live = liveTenant(slug);
  return live?.view === 'visible' ? live.tenant : undefined;
}
