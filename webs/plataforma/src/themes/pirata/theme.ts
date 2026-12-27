import type { Theme } from '../registry';
import shoulders from '@fontsource-variable/big-shoulders/files/big-shoulders-latin-wght-normal.woff2?url';

const theme: Theme = {
  hero: 'photo',
  themeColor: '#0a2745',
  titles: { catalog: 'Del mar a tu mesa', perks: 'Todos a bordo' },
  layout: { featured: 'index', perks: 'flow', gallery: 'strip' },
  preload: [shoulders],
};
export default theme;
