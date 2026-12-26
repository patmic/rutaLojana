import type { Location } from './schema';
import { itemSlug } from './slug.ts';

const digits = (phone: string) => phone.replace(/\D/g, '');

export const telHref = (loc: Location) => `tel:${loc.phone}`;

export const whatsappHref = (loc: Location, message: string) =>
  `https://wa.me/${digits(loc.whatsapp ?? loc.phone)}?text=${encodeURIComponent(message)}`;

export const directionsHref = (loc: Location) =>
  `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(loc.mapsQuery)}`;

export const mapEmbedSrc = (loc: Location) =>
  `https://maps.google.com/maps?q=${encodeURIComponent(loc.mapsQuery)}&z=16&output=embed`;

export const formatPrice = (price?: number) =>
  price === undefined ? 'Consultar' : `$${price.toFixed(2)}`;

export { itemSlug };

export const itemPath = (tenantSlug: string, itemName: string) => `/${tenantSlug}/${itemSlug(itemName)}/`;

/**
 * "Consultar" message about one item. With item pages it carries the page link, so whoever answers
 * the WhatsApp sees exactly what the visitor was looking at; without them it names the item only.
 */
export const askMessage = (itemName: string, pageUrl?: string) =>
  pageUrl ? `Hola, quiero saber más sobre ${itemName}: ${pageUrl}` : `Hola, quiero saber más sobre ${itemName}.`;

/** Base domain of the published demos; every business lives on its own subdomain. */
const BASE_DOMAIN = import.meta.env.PUBLIC_BASE_DOMAIN ?? 'example.com';

/** Full address of a page of one business: its subdomain when published, this machine while developing. */
export const publicUrl = (tenantSlug: string, path: string, current: URL) =>
  new URL(path, import.meta.env.DEV ? current : `https://${tenantSlug}.${BASE_DOMAIN}`).href;
