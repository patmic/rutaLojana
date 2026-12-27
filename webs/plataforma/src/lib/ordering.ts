import type { Tenant } from './schema';
import type { OrderWays } from '../server/orders/rules.ts';

/** How a business hands over its orders: home delivery only where it offers it, a branch when it has several. */
export const orderWays = (t: Tenant): OrderWays => ({
  modes: t.features.includes('Delivery') ? ['retirar', 'servirse', 'domicilio'] : ['retirar', 'servirse'],
  places: t.locations.length > 1 ? t.locations.map((l, i) => l.name ?? `Local ${i + 1}`) : [],
});
