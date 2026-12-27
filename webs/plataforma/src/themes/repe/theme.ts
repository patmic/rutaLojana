import type { Theme } from '../registry';
import modak from '@fontsource/modak/files/modak-latin-400-normal.woff2?url';

const theme: Theme = {
  hero: 'split',
  themeColor: '#1d5c34',
  titles: { catalog: 'Recién hechito', perks: 'Ven con hambre' },
  layout: { featured: 'row', perks: 'flow', gallery: 'strip' },
  preload: [modak],
};
export default theme;
