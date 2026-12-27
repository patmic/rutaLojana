import type { Theme } from '../registry';
import fraunces from '@fontsource-variable/fraunces/files/fraunces-latin-soft-normal.woff2?url';

const theme: Theme = {
  hero: 'photo',
  themeColor: '#40091b',
  kicker: 'Cecinas y tradición lojana',
  titles: { catalog: 'Lo que sale de la brasa', perks: 'Cabe toda la familia' },
  layout: { featured: 'cinema', perks: 'lines', gallery: 'wall' },
  preload: [fraunces],
};
export default theme;
