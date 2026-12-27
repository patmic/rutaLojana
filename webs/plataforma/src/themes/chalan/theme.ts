import type { Theme } from '../registry';
import bodoni from '@fontsource-variable/bodoni-moda/files/bodoni-moda-latin-wght-normal.woff2?url';

const theme: Theme = {
  hero: 'photo',
  themeColor: '#16181d',
  kicker: 'Sastrería a medida',
  titles: { catalog: 'Lo que cosemos', perks: 'Para una sola persona: tú', visit: 'Ven a medirte' },
  layout: { featured: 'mosaic', perks: 'lines', gallery: 'grid' },
  preload: [bodoni],
};
export default theme;
