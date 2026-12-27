import type { Theme } from '../registry';
import anton from '@fontsource/anton/files/anton-latin-400-normal.woff2?url';

const theme: Theme = {
  hero: 'photo',
  themeColor: '#14110f',
  titles: { catalog: 'Ponte en guardia', perks: 'Aquí se suda', visit: 'Ven a entrenar' },
  layout: { featured: 'cinema', perks: 'big', gallery: 'grid' },
  preload: [anton],
};
export default theme;
