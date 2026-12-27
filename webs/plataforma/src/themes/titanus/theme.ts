import type { Theme } from '../registry';
import syne from '@fontsource-variable/syne/files/syne-latin-wght-normal.woff2?url';

const theme: Theme = {
  hero: 'split',
  themeColor: '#efe8da',
  titles: { catalog: 'Entrena en compañía', perks: 'Nunca entrenas solo', visit: 'Ven a tu primera clase' },
  layout: { featured: 'mosaic', perks: 'boxes', gallery: 'grid' },
  preload: [syne],
};
export default theme;
