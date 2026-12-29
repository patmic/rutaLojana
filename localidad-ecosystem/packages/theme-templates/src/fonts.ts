/** Cómo se compone cada letra de titular: su peso, sus mayúsculas y su aire. */
export interface FontSpec {
  weight: number;
  upper?: boolean;
  /** Espacio entre letras, en em. */
  tracking?: number;
}

/** Las letras de las webs propias de los negocios. Todas están en Google Fonts. */
export const displayFonts: Record<string, FontSpec> = {
  Italiana: { weight: 400, tracking: -0.01 },
  "Gilda Display": { weight: 400, tracking: -0.03 },
  Literata: { weight: 500, tracking: -0.045 },
  Kanit: { weight: 800, upper: true, tracking: -0.045 },
  "GFS Didot": { weight: 400, tracking: -0.045 },
  "Pirata One": { weight: 400, tracking: -0.02 },
  "Tilt Neon": { weight: 400, tracking: -0.01 },
  "Holtwood One SC": { weight: 400 },
  Caprasimo: { weight: 400, tracking: -0.015 },
  Fraunces: { weight: 900, tracking: -0.013 },
  "Shantell Sans": { weight: 750, tracking: -0.04 },
  "Libre Caslon Display": { weight: 400, tracking: -0.045 },
  "Bagel Fat One": { weight: 400, tracking: -0.015 },
  "Bricolage Grotesque": { weight: 750, tracking: -0.045 },
  "Tenor Sans": { weight: 400, tracking: -0.03 },
  Unbounded: { weight: 800, tracking: -0.045 },
  "Hedvig Letters Serif": { weight: 400, tracking: -0.045 },
  "Rozha One": { weight: 400, tracking: -0.02 },
  Gabarito: { weight: 900, tracking: -0.014 },
  "Big Shoulders": { weight: 900, upper: true, tracking: -0.004 },
  Gloock: { weight: 400, tracking: -0.025 },
  "Young Serif": { weight: 400, tracking: -0.015 },
  "Grenze Gotisch": { weight: 500, tracking: -0.02 },
  Karla: { weight: 800 },
  "Bowlby One": { weight: 400, upper: true, tracking: -0.03 },
  Anybody: { weight: 900, upper: true, tracking: -0.006 },
  Chango: { weight: 400, tracking: -0.04 },
  Syne: { weight: 800, tracking: -0.045 },
  "Dela Gothic One": { weight: 400, upper: true, tracking: -0.045 },
  Modak: { weight: 400, tracking: -0.005 },
  "Yeseva One": { weight: 400, tracking: -0.006 },
  "Alfa Slab One": { weight: 400, tracking: -0.01 },
  "Bodoni Moda": { weight: 480, tracking: -0.035 },
  "Krona One": { weight: 400, tracking: -0.045 },
  Saira: { weight: 900, upper: true, tracking: -0.017 },
  Spectral: { weight: 400, tracking: -0.045 },
  "Sofia Sans Extra Condensed": { weight: 800, upper: true, tracking: -0.015 },
  Anton: { weight: 400, upper: true, tracking: -0.003 },
  Archivo: { weight: 850, upper: true, tracking: -0.045 },
  Forum: { weight: 400, tracking: -0.035 },
  Rufina: { weight: 700, tracking: -0.045 },
  Fredoka: { weight: 600, tracking: -0.007 },
  "Reem Kufi": { weight: 450, tracking: -0.035 },
  "Ibarra Real Nova": { weight: 500, tracking: -0.045 },
  Lexend: { weight: 700 },
  "Bebas Neue": { weight: 400, upper: true },
  "DM Serif Display": { weight: 400, tracking: -0.02 },
};

/** Una letra sin ficha propia se usa en negrita, como hasta ahora. */
export const fontSpec = (family: string): FontSpec =>
  displayFonts[family] ?? { weight: 700, tracking: -0.015 };
