import type { Theme } from '../registry';
import yeseva from '@fontsource/yeseva-one/files/yeseva-one-latin-400-normal.woff2?url';

const theme: Theme = {
  hero: 'split',
  themeColor: '#dfe8ea',
  titles: { catalog: 'De sal y de dulce', perks: 'Una pausa bien servida', visit: 'La mesa te espera' },
  layout: { featured: 'mosaic', perks: 'lines', gallery: 'grid' },
  preload: [yeseva],
};
export default theme;
