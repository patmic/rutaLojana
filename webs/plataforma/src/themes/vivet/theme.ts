import type { Theme } from '../registry';
import fredoka from '@fontsource-variable/fredoka/files/fredoka-latin-standard-normal.woff2?url';

const theme: Theme = {
  hero: 'photo',
  themeColor: '#07302e',
  titles: { catalog: 'Aquí cuidamos de ellos', perks: 'Siempre hay alguien', visit: 'Trae a tu mascota' },
  layout: { featured: 'row', perks: 'big', gallery: 'grid' },
  preload: [fredoka],
};
export default theme;
