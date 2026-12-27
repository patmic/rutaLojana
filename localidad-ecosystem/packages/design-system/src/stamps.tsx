import type { LoyaltyIcon } from "@localidad/api-sdk";

/** Dibujos de los sellos. Rellenos, en un lienzo de 48 x 48. */
const shapes: Record<LoyaltyIcon, string[]> = {
  // Hoja de achira doblada y amarrada.
  tamal: [
    "M24 5c7 0 14 2 17 6l-4 13 4 13c-3 4-10 6-17 6S10 41 7 37l4-13L7 11c3-4 10-6 17-6Z",
    "M9 21.5h30v5H9z",
  ],
  cafe: [
    "M8 18h27v3h3.5a6.500 6.500 0 0 1 0 13H34a11 11 0 0 1-9 5h-6A11 11 0 0 1 8 28V18Zm27 7v5h3.500a2.500 2.500 0 0 0 0-5H35Z",
    "M15 5c3 3-3 5 0 9M22 5c3 3-3 5 0 9M29 5c3 3-3 5 0 9",
  ],
  parrilla: [
    "M25 4c2 8 13 13 13 25a14 14 0 0 1-28 0c0-6 3-10 7-13 0 4 1 6 3 7 3-6 1-13 5-19Z",
    "M24 27c4 4 6 6 6 9a6 6 0 0 1-12 0c0-3 3-5 6-9Z",
  ],
  postre: ["M6 24 30 9c6 0 12 6 12 15H6Zm0 3h36v13H6V27Z", "M6 32h36v3H6z"],
  copa: [
    "M12 5h24c2 13-3 20-10 21v12h7v5H15v-5h7V26C15 25 10 18 12 5Z",
    "M15 14h18c-1 5-4 8-9 8s-8-3-9-8Z",
  ],
};

export function StampIcon({ icon, className }: { icon: LoyaltyIcon; className?: string }) {
  const [body, detail] = shapes[icon];
  return (
    <svg viewBox="0 0 48 48" aria-hidden="true" className={className}>
      <path d={body} fill="currentColor" fillRule="evenodd" />
      {icon === "cafe" ? (
        <path d={detail} fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
      ) : (
        <path d={detail} fill="var(--stamp-detail, var(--rl-surface))" />
      )}
    </svg>
  );
}

export const stampNames: Record<LoyaltyIcon, string> = {
  tamal: "Tamal",
  cafe: "Café",
  parrilla: "Fuego",
  postre: "Postre",
  copa: "Copa",
};
