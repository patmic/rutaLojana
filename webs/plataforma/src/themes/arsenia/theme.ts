import type { Theme } from '../registry';
import italiana from '@fontsource/italiana/files/italiana-latin-400-normal.woff2?url';

const theme: Theme = {
  hero: 'photo',
  themeColor: '#0e0c0a',
  kicker: 'Av. Emiliano Ortega, Loja',
  titles: { catalog: 'Lo que llega a la mesa', perks: 'La mesa es suya', visit: 'Reserve y venga' },
  layout: { featured: 'mosaic', perks: 'lines', gallery: 'wall' },
  preload: [italiana],
};
export default theme;
