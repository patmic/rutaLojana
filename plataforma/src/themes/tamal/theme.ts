import type { Theme } from '../registry';
import gabarito from '@fontsource-variable/gabarito/files/gabarito-latin-wght-normal.woff2?url';

const theme: Theme = {
  hero: 'photo',
  themeColor: '#0a0604',
  titles: { catalog: 'Calientito, como siempre', perks: 'A tu manera' },
  layout: { featured: 'row', perks: 'big', gallery: 'grid' },
  preload: [gabarito],
};
export default theme;
