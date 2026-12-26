import type { Theme } from '../registry';
import caprasimo from '@fontsource/caprasimo/files/caprasimo-latin-400-normal.woff2?url';

const theme: Theme = {
  hero: 'split',
  themeColor: '#ffbf69',
  kicker: 'Parrilla en terraza con vista',
  titles: { catalog: 'Directo de la parrilla', perks: 'Quédate a ver el cielo', visit: 'Así se llega arriba' },
  layout: { featured: 'mosaic', perks: 'lines', gallery: 'strip' },
  preload: [caprasimo],
};
export default theme;
