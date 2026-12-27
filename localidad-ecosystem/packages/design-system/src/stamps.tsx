import type { LoyaltyIcon } from "@localidad/api-sdk";

/** Dibujos que se llenan al ganar estrellas. Rellenos, en un lienzo de 48 x 48. */
const shapes: Record<LoyaltyIcon, string[]> = {
  // Hoja de achira recogida y amarrada, con las puntas arriba.
  tamal: [
    "M24 18.500c3.500 0 5.500-1 7-2.500 5.500 3 10 10 10 16.500C41 40 34 44 24 44S7 40 7 32.500C7 26 11.500 19 17 16c1.500 1.500 3.500 2.500 7 2.500ZM24 16c-1-6 0-10 3-13 3 4 3 8 1 12.500-1.500.5-2.500.5-4 .5Zm-2.500-.5C17 13 12 11 6.500 11.500 8 6.500 14 5 18 7.500c2.500 2 3.500 5 3.500 8Zm7.500 0c.5-3.500 2-6 4.500-7.500 3.500-1.500 7.500 0 8.500 4-4.500-.5-8.500 1-13 3.500Z",
    "M16 16.500c2.500 2 5 2.800 8 2.800s5.500-.8 8-2.800l1.200 2.700c-2.700 2-5.700 3-9.200 3s-6.500-1-9.200-3L16 16.500ZM23 25h2v16h-2V25Zm-8.500 3.500 1.900.6c-1.700 3.500-1.700 7-.2 10.600l-1.900.6c-1.600-4-1.600-8 .2-11.800Zm19 0-1.900.6c1.700 3.500 1.700 7 .2 10.600l1.900.6c1.600-4 1.600-8-.2-11.800Z",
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
  estrella: [
    "M22.200 4.600a2 2 0 0 1 3.600 0l5.100 10.600 11.700 1.600a2 2 0 0 1 1.100 3.400l-8.500 8.100 2.100 11.600a2 2 0 0 1-2.900 2.100L24 36.400 13.600 42a2 2 0 0 1-2.900-2.100l2.100-11.600-8.500-8.100a2 2 0 0 1 1.100-3.400l11.700-1.600 5.100-10.600Z",
    "",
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
  estrella: "Estrella",
};

/** Filas parejas: 8 estrellas van de 4 en 4 y 10, de 5 en 5. */
export const stampColumns = (goal: number) =>
  goal <= 5 ? Math.max(goal, 4) : ([5, 4, 3].find((n) => goal % n === 0 && goal / n <= 4) ?? 5);
