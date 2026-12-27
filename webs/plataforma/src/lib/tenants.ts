import { TenantSchema, type Tenant } from './schema';

/**
 * Loads every tenant file in src/data/tenants and validates it.
 * An invalid file fails the build, so a broken demo never gets published.
 */
const files = import.meta.glob<{ default: unknown }>('../data/tenants/*.json', { eager: true });

let all: Tenant[] | undefined;

export function getTenants(): Tenant[] {
  return (all ??= Object.entries(files).map(([path, mod]) => {
    const parsed = TenantSchema.safeParse(mod.default);
    if (!parsed.success) {
      const issues = parsed.error.issues.map((i) => `  - ${i.path.join('.')}: ${i.message}`).join('\n');
      throw new Error(`Invalid tenant data in ${path}:\n${issues}`);
    }
    const expected = path.split('/').pop()!.replace('.json', '');
    if (parsed.data.slug !== expected) {
      throw new Error(`Tenant slug "${parsed.data.slug}" must match its file name "${expected}.json"`);
    }
    return parsed.data;
  }));
}
