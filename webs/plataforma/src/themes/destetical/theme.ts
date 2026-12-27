import type { Theme } from '../registry';
import tenor from '@fontsource/tenor-sans/files/tenor-sans-latin-400-normal.woff2?url';

const theme: Theme = {
  hero: 'split',
  themeColor: '#ffffff',
  titles: { catalog: 'Cuidamos cada diente', perks: 'Todo en un solo consultorio', visit: 'Ven con confianza' },
  layout: { featured: 'index', perks: 'big', gallery: 'grid' },
  preload: [tenor],
};
export default theme;
