import { Inter, Inter_Tight, JetBrains_Mono } from 'next/font/google';

// The fonts, downloaded at build time and served from this site: no request
// to Google at runtime. Each sets a CSS variable that tokens.css puts first
// in its stack, with the system stack behind it. Shared by the root layout
// and the global error page, which replaces that layout.

// Inter (R-219): body and controls, --font-sans.
const inter = Inter({
  subsets: ['latin', 'latin-ext'],
  display: 'swap',
  variable: '--font-inter',
});

// Inter Tight 600/700 (R-311): page and section titles and the hero number,
// --font-display.
const interTight = Inter_Tight({
  subsets: ['latin', 'latin-ext'],
  weight: ['600', '700'],
  display: 'swap',
  variable: '--font-inter-tight',
});

// JetBrains Mono 500 (R-311): move lists, counters and percentages,
// --font-mono.
const jetbrainsMono = JetBrains_Mono({
  subsets: ['latin', 'latin-ext'],
  weight: ['500'],
  display: 'swap',
  variable: '--font-jetbrains-mono',
});

/** The class names that define every font variable, for <html>. */
export const FONT_VARIABLES = [inter, interTight, jetbrainsMono]
  .map((font) => font.variable)
  .join(' ');
