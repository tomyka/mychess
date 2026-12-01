/** The brand (R-170): a name, the same in every language. */
export const BRAND = 'MyChess';

/**
 * The name as the logo sets it: "My" in the accent colour, "Chess" in the
 * text colour (R-280). `BRAND_PARTS.join('')` is `BRAND`.
 */
export const BRAND_PARTS = ['My', 'Chess'] as const;

/**
 * The mark's own colours (R-280): the green tile, the white M, and the
 * yellow centre node. The yellow lives only here: it is not a token and is
 * never a state or indicator colour (it is 1.7:1 on white).
 */
export const MARK_COLOURS = {
  tile: '#006a44',
  glyph: '#ffffff',
  node: '#fdb913',
} as const;
