import type { Tenant } from './lib/schema';

/**
 * Rubro = shared logic. Every business of the same rubro gets the same sections,
 * labels and structured data; only the theme (visual layer) changes.
 */
export type SectionId = 'catalog' | 'highlights' | 'events' | 'catering' | 'emergency' | 'gallery' | 'model3d' | 'tour' | 'visit' | 'lookbook' | 'maker';

interface RubroConfig {
  schemaType: string;
  catalogTitle: string;
  primaryCta: string; // hero button that opens WhatsApp
  sections: SectionId[];
}

const food: RubroConfig = {
  schemaType: 'Restaurant',
  catalogTitle: 'Menú',
  primaryCta: 'Pedir / reservar por WhatsApp',
  sections: ['catalog', 'highlights', 'events', 'catering', 'gallery', 'model3d', 'tour', 'visit'],
};

/** Food businesses sell dishes: order list and 3D. The others sell services: a tour instead of 3D. */
export const isFood = (rubro: Tenant['rubro']) => ['restaurante', 'cafeteria', 'bar'].includes(rubro);

export const RUBRO_CONFIG: Record<Tenant['rubro'], RubroConfig> = {
  restaurante: food,
  cafeteria: { ...food, schemaType: 'CafeOrCoffeeShop' },
  bar: { ...food, schemaType: 'BarOrPub' },
  gimnasio: {
    schemaType: 'ExerciseGym',
    catalogTitle: 'Planes y clases',
    primaryCta: 'Pedir información por WhatsApp',
    sections: ['catalog', 'highlights', 'events', 'gallery', 'tour', 'visit'],
  },
  dentista: {
    schemaType: 'Dentist',
    catalogTitle: 'Servicios',
    primaryCta: 'Agendar cita por WhatsApp',
    sections: ['catalog', 'highlights', 'gallery', 'tour', 'visit'],
  },
  veterinaria: {
    schemaType: 'VeterinaryCare',
    catalogTitle: 'Servicios',
    primaryCta: 'Escribir por WhatsApp',
    sections: ['emergency', 'catalog', 'highlights', 'gallery', 'tour', 'visit'],
  },
  sastreria: {
    schemaType: 'ClothingStore',
    catalogTitle: 'Prendas a medida',
    primaryCta: 'Agendar toma de medidas',
    sections: ['lookbook', 'maker', 'catalog', 'highlights', 'gallery', 'tour', 'visit'],
  },
  taller: {
    schemaType: 'AutoRepair',
    catalogTitle: 'Servicios',
    primaryCta: 'Pedir cotización por WhatsApp',
    sections: ['catalog', 'highlights', 'gallery', 'tour', 'visit'],
  },
};

export function structuredData(t: Tenant, url: string) {
  const cfg = RUBRO_CONFIG[t.rubro];
  const entries = t.locations.map((loc) => ({
    '@type': cfg.schemaType,
    name: loc.name ? `${t.name} – ${loc.name}` : t.name,
    url,
    telephone: loc.phone,
    address: {
      '@type': 'PostalAddress',
      streetAddress: loc.address,
      addressLocality: 'Loja',
      addressRegion: 'Loja',
      addressCountry: 'EC',
    },
    ...(loc.openingHours.length && { openingHours: loc.openingHours }),
    hasMap: loc.mapsUrl,
    ...(t.priceRange && { priceRange: t.priceRange }),
    ...(t.cuisine.length && { servesCuisine: t.cuisine }),
    ...(t.photos.hero && { image: t.photos.hero.src }),
  }));
  return { '@context': 'https://schema.org', '@graph': entries };
}
