import type { Theme } from '../registry';
import saira from '@fontsource-variable/saira/files/saira-latin-standard-normal.woff2?url';

const theme: Theme = {
  hero: 'photo',
  themeColor: '#14171a',
  titles: { catalog: '¿Qué le hacemos?', perks: 'Un solo taller', visit: 'Trae tu carro' },
  layout: { featured: 'cinema', perks: 'big', gallery: 'wall' },
  preload: [saira],
};
export default theme;
