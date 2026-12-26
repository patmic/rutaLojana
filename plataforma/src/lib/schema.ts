import { z } from 'astro/zod';

/** Rubros the platform supports. Each rubro owns its data shape and section logic (src/rubros.ts). */
export const RUBROS = ['restaurante', 'cafeteria', 'bar', 'gimnasio', 'dentista', 'veterinaria', 'taller', 'sastreria'] as const;

const phone = z.string().regex(/^\+593\d{8,9}$/, 'Use E.164 digits, e.g. +593990064111');

const HoursRow = z.object({
  days: z.string(), // shown as written: "Lunes a sábado"
  time: z.string(), // shown as written: "11:30 – 22:00" or "Cerrado"
});

export const LocationSchema = z.object({
  name: z.string().optional(), // only needed when a business has several locations
  address: z.string(),
  mapsQuery: z.string(), // text Google Maps understands, used for embed and directions
  mapsUrl: z.url(), // the business's Google Maps listing (reviews link)
  lat: z.number().optional(), // from the listing; with them scripts/street-maps.mjs draws the map
  lng: z.number().optional(),
  phone,
  phoneDisplay: z.string(),
  whatsapp: phone.optional(), // defaults to phone
  whatsappConfirmed: z.boolean().default(true), // false = landline, confirm a WhatsApp number at the visit
  hours: z.array(HoursRow).min(1),
  openingHours: z.array(z.string()).default([]), // schema.org format: "Mo-Sa 11:30-22:00"; empty when unknown
});

const PhotoSchema = z.object({
  src: z.string(),
  alt: z.string().min(1),
  credit: z.string().optional(), // "Author, License, Wikimedia Commons" for stand-in photos
  source: z.url().optional(), // page of the original file (licence attribution)
  focus: z.string().default('50% 50%'), // object-position; later the owner sets it with the crop tool
});

export const ItemSchema = z.object({
  name: z.string(),
  description: z.string().optional(),
  price: z.number().positive().optional(), // absent => "Consultar". Never invent prices.
  tags: z.array(z.string()).default([]), // "vegetariano", "estrella", ...
  photo: PhotoSchema.optional(),
  featured: z.boolean().default(false),
  available: z.boolean().default(true),
  // Item page (only when catalog.detailPages is on). General knowledge about the dish or the
  // procedure, never claims about this business that we have not confirmed.
  details: z
    .object({
      story: z.array(z.string()).default([]), // paragraphs: what it is, how it is made, where it comes from
      steps: z.array(z.string()).default([]), // services: what happens, in order
      includes: z.array(z.string()).default([]),
      excludes: z.array(z.string()).default([]),
    })
    .optional(),
  model3d: z.string().optional(), // .glb of this item; the page shows it turning
  // How the visitor wants it, picked before adding it to the order: "Término" -> ["Tres cuartos", ...].
  options: z.array(z.object({ label: z.string(), choices: z.array(z.string()).min(2) })).default([]),
});

export const CategorySchema = z.object({
  name: z.string(),
  note: z.string().optional(),
  items: z.array(ItemSchema).min(1),
});

export const EventSchema = z.object({
  day: z.string(),
  title: z.string(),
  description: z.string().optional(),
});

export const TenantSchema = z.object({
  slug: z.string().regex(/^[a-z0-9-]+$/),
  status: z.enum(['demo', 'activo', 'suspendido']).default('demo'),
  name: z.string(),
  shortName: z.string().optional(),
  rubro: z.enum(RUBROS),
  theme: z.string(),
  tagline: z.string(), // hero sentence
  intro: z.string(), // one short paragraph about the place
  priceRange: z.string().optional(), // "$5–10" from Google Maps
  cuisine: z.array(z.string()).default([]),
  locations: z.array(LocationSchema).min(1),
  catalog: z.object({
    title: z.string().optional(), // overrides the rubro default ("Menú", "Planes", ...)
    intro: z.string().optional(),
    detailPages: z.boolean().default(false), // each item opens its own page (photo, story, 3D)
    showPrices: z.boolean().default(true), // false hides every price; items show "Consultar"
    ordering: z.boolean().default(false), // "Agregar a mi pedido" + an order list sent by WhatsApp
    categories: z.array(CategorySchema).min(1),
  }),
  features: z.array(z.string()).default([]), // "Terraza", "Wifi", ...
  events: z.array(EventSchema).default([]),
  catering: z
    .object({ title: z.string(), text: z.string(), points: z.array(z.string()).default([]) })
    .optional(),
  // Clothes come first: a strip of large photos, each with its own "quiero uno así".
  lookbook: z
    .object({ title: z.string(), text: z.string().optional(), looks: z.array(z.object({ photo: PhotoSchema, title: z.string(), text: z.string().optional() })).min(2) })
    .optional(),
  // The person behind the craft and how the work goes, step by step.
  maker: z
    .object({ title: z.string(), text: z.string(), photo: PhotoSchema, steps: z.array(z.object({ title: z.string(), text: z.string() })).default([]) })
    .optional(),
  emergency: z.object({ title: z.string(), text: z.string() }).optional(),
  whatsappMessage: z.string(),
  photos: z.object({
    hero: PhotoSchema.optional(),
    gallery: z.array(PhotoSchema).default([]),
  }),
  // 360° virtual tour of the place, viewed by dragging or tilting the phone. A full turn is an
  // equirectangular photo; with haov/vaov (degrees) it is a phone panorama that covers only that part.
  tour: z
    .object({
      title: z.string(),
      text: z.string(),
      scenes: z
        .array(z.object({ name: z.string(), section: z.string().optional(), src: z.string(), yaw: z.number().default(0), haov: z.number().optional(), vaov: z.number().optional(), credit: z.string().optional(), source: z.url().optional() })) // yaw: degrees, where the view starts
        .min(1),
    })
    .optional(),
  model3d: z
    .object({
      title: z.string(),
      text: z.string(),
      src: z.string().optional(), // absent => sample model
      poster: z.string().optional(),
    })
    .optional(),
});

export type Tenant = z.infer<typeof TenantSchema>;
export type Location = z.infer<typeof LocationSchema>;
export type Photo = z.infer<typeof PhotoSchema>;
export type Item = z.infer<typeof ItemSchema>;
