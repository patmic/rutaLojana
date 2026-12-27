import {
  CakeSlice,
  Coffee,
  Flame,
  MoonStar,
  Soup,
  Store,
  UtensilsCrossed,
  type LucideIcon,
} from "lucide-react";

const byTemplate: Record<string, LucideIcon> = {
  "template-gastronomia": Soup,
  "template-parrilla": Flame,
  "template-cafeteria": Coffee,
  "template-mirador": MoonStar,
  "template-dulceria": CakeSlice,
  "template-mesa": UtensilsCrossed,
};

/** Ícono del tipo de negocio, el mismo en el mapa, las listas y los paneles. */
export function BusinessIcon({ template, className }: { template: string; className?: string }) {
  const Icon = byTemplate[template] ?? Store;
  return <Icon aria-hidden="true" className={className} />;
}
