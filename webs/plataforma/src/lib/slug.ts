/** URL-safe id of a catalog item, from its name: "Tamal de pollo" -> "tamal-de-pollo". */
export const itemSlug = (name: string) =>
  name.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
