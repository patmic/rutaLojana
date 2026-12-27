import type { Theme } from '../registry';
import anybody from '@fontsource-variable/anybody/files/anybody-latin-standard-normal.woff2?url';

const theme: Theme = {
  hero: 'photo',
  themeColor: '#0c0d0a',
  titles: { catalog: 'Elige por dónde empezar', perks: 'Todo el edificio es tuyo', visit: 'Sube de nivel aquí' },
  layout: { featured: 'mosaic', perks: 'big', gallery: 'strip' },
  preload: [anybody],
};
export default theme;
