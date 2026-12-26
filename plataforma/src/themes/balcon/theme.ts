import type { Theme } from '../registry';
import neon from '@fontsource-variable/tilt-neon/files/tilt-neon-latin-full-normal.woff2?url';

const theme: Theme = {
  hero: 'photo',
  themeColor: '#0a0f22',
  kicker: 'Bar y parrilla con vista',
  titles: { catalog: 'De la brasa a la barra', perks: 'Sube y quédate', visit: 'Nos vemos arriba' },
  layout: { featured: 'cinema', perks: 'flow', gallery: 'grid' },
  preload: [neon],
};
export default theme;
