import type { Theme } from '../registry';
import dela from '@fontsource/dela-gothic-one/files/dela-gothic-one-latin-400-normal.woff2?url';

const theme: Theme = {
  hero: 'split',
  themeColor: '#c62d12',
  titles: { catalog: '¿Con cuánta hambre vienes?', perks: 'Así de fácil', visit: 'Aquí está el fogón' },
  layout: { featured: 'row', perks: 'boxes', gallery: 'grid' },
  preload: [dela],
};
export default theme;
