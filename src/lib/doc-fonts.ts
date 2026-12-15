// Шрифты бланков: Tinos (как Times New Roman), Old Standard TT (заголовки и герб),
// Cousine (как Courier — машинопись), Great Vibes (подпись). Все с кириллицей.
import { Cousine, Great_Vibes, Old_Standard_TT, Tinos } from 'next/font/google';

const tinos = Tinos({ subsets: ['latin', 'cyrillic'], weight: ['400', '700'], style: ['normal', 'italic'], variable: '--doc-serif', display: 'swap' });
const oldStandard = Old_Standard_TT({ subsets: ['latin', 'cyrillic'], weight: ['400', '700'], style: ['normal', 'italic'], variable: '--doc-head', display: 'swap' });
const cousine = Cousine({ subsets: ['latin', 'cyrillic'], weight: ['400', '700'], variable: '--doc-mono', display: 'swap' });
const greatVibes = Great_Vibes({ subsets: ['latin', 'cyrillic'], weight: '400', variable: '--doc-sign', display: 'swap' });

export const docFonts = [tinos.variable, oldStandard.variable, cousine.variable, greatVibes.variable].join(' ');
