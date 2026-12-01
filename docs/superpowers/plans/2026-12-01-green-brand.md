# Green brand Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Ship the opening-tree M logo on a green tile, make the interface accent green in both themes, and record the change as ruling R-280 (supersedes R-220's blue accent).

**Architecture:** The mark and its colours live in `apps/web/src/lib/brand.ts` (plain constants, shared by the component, the contrast test and the manifest test). A small `Logo` component (`apps/web/src/app/logo.tsx`) renders the mark beside the wordmark and replaces the plain `{BRAND}` text in the top bar and the entry frame. The accent and success tokens change in `tokens.css`; `tokens.test.ts` already enforces contrast for every pair, so it is the gate on the new values. Icons are rendered once from SVG by a throwaway script (kept in the git-ignored `.superpowers/` folder), and only the output files are committed.

**Tech Stack:** Next.js App Router, React, Tailwind tokens in `tokens.css`, vitest (jsdom component config runs every `src/**/*.test.{ts,tsx}`), `sharp` (already in the pnpm store, used only by the throwaway script).

Spec: `docs/superpowers/specs/2026-12-01-green-brand-design.md`. Issues: #429 (logo), #431 (re-theme).

## Ground rules

- Only the lead commits (CLAUDE.md). Commit steps below are for the lead; a subagent stops after its tests pass and reports the changed paths.
- Never edit gate configuration (`eslint.config.mjs`, `tsconfig*.json`, `vitest*.config.ts`, `knip.json`, `quality/**`, and so on).
- No `any`, no non-null `!`, no suppression comments. No user-visible string in code: the brand text comes from `BRAND_PARTS` in `brand.ts`.
- `docs/owner-rulings.md` and `docs/design/README.md` already carry **uncommitted changes from the chapter-learning work**. Edit them in place, but never stash, reset or stage partial hunks (memory: no stash with live agents). Do not commit those two files in this plan's commits; tell the lead they carry both changes.
- Component test command (runs any file under `src/`):
  `pnpm --filter @mychess/web exec vitest run --config vitest.component.config.ts <path-relative-to-apps/web>`

## File map

| File | Change | Responsibility |
| --- | --- | --- |
| `apps/web/src/lib/brand.ts` | modify | `BRAND`, `BRAND_PARTS`, `MARK_COLOURS` |
| `apps/web/src/lib/brand.test.ts` | create | the parts spell the brand |
| `apps/web/src/app/logo.tsx` | create | `LogoMark` (svg) and `Logo` (mark + wordmark) |
| `apps/web/src/app/logo.test.tsx` | create | what `Logo` renders |
| `apps/web/src/app/shell/top-bar.tsx` | modify | use `Logo` |
| `apps/web/src/app/entry-frame.tsx` | modify | use `Logo` |
| `apps/web/src/app/tokens.css` | modify | green accent family, yellow-green success |
| `apps/web/src/app/tokens.test.ts` | modify | mark contrast; example colour |
| `apps/web/src/app/icon.svg` | replace | the favicon-tuned mark |
| `apps/web/src/app/favicon.ico`, `apple-icon.png`, `apps/web/public/icons/*.png` | replace | rendered icons |
| `apps/web/src/app/manifest.ts` | modify | `ACCENT` and the stale comment |
| `apps/web/src/app/manifest.test.ts` | modify | icon.svg carries the tile colour |
| `docs/design/README.md` | modify | Brand section, re-measured contrast |
| `docs/owner-rulings.md` | modify | R-280, note on R-220 |
| `.superpowers/brand/render-icons.cjs` | create (ignored) | throwaway icon renderer |

---

### Task 1: Brand constants

**Files:**
- Modify: `apps/web/src/lib/brand.ts`
- Create: `apps/web/src/lib/brand.test.ts`

- [ ] **Step 1: Write the failing test**

Create `apps/web/src/lib/brand.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { BRAND, BRAND_PARTS, MARK_COLOURS } from './brand';

describe('the brand (R-170, R-280)', () => {
  it('is shown in two parts that spell the one name', () => {
    expect(BRAND_PARTS).toEqual(['My', 'Chess']);
    expect(BRAND_PARTS.join('')).toBe(BRAND);
  });

  it('names the mark in green, white and yellow', () => {
    expect(MARK_COLOURS).toEqual({
      tile: '#006a44',
      glyph: '#ffffff',
      node: '#fdb913',
    });
  });
});
```

- [ ] **Step 2: Run it to verify it fails**

Run: `pnpm --filter @mychess/web exec vitest run --config vitest.component.config.ts src/lib/brand.test.ts`
Expected: FAIL (`BRAND_PARTS` and `MARK_COLOURS` are not exported).

- [ ] **Step 3: Implement**

Replace the contents of `apps/web/src/lib/brand.ts` with:

```ts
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
```

- [ ] **Step 4: Run it to verify it passes**

Run the same command. Expected: PASS (2 tests).

- [ ] **Step 5: Commit (lead)**

```bash
git add apps/web/src/lib/brand.ts apps/web/src/lib/brand.test.ts
git commit -m "feat(brand): the mark's colours and the name's two parts (R-280, #429)

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>"
```

---

### Task 2: The Logo component

**Files:**
- Create: `apps/web/src/app/logo.tsx`
- Create: `apps/web/src/app/logo.test.tsx`

- [ ] **Step 1: Write the failing test**

Create `apps/web/src/app/logo.test.tsx`:

```tsx
import { render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { BRAND, MARK_COLOURS } from '../lib/brand';
import { Logo, LogoMark } from './logo';

describe('Logo', () => {
  it('reads as the brand name and nothing else', () => {
    const { container } = render(<Logo />);
    expect(container.textContent).toBe(BRAND);
  });

  it('sets "My" in the accent colour and "Chess" in the text colour', () => {
    const { container } = render(<Logo />);
    const lead = container.querySelector('.text-accent');
    expect(lead?.textContent).toBe('My');
    expect(container.firstElementChild?.className).toContain('text-fg');
  });

  it('hides the mark from assistive technology (the text carries the name)', () => {
    const { container } = render(<Logo />);
    const svg = container.querySelector('svg');
    expect(svg?.getAttribute('aria-hidden')).toBe('true');
    expect(svg?.querySelector('title')).toBeNull();
  });
});

describe('LogoMark', () => {
  it('draws a green tile, a white M of four nodes and a yellow centre node', () => {
    const { container } = render(<LogoMark />);
    const tile = container.querySelector('rect');
    expect(tile?.getAttribute('fill')).toBe(MARK_COLOURS.tile);
    const path = container.querySelector('polyline');
    expect(path?.getAttribute('points')).toBe('16,48 16,18 32,38 48,18 48,48');
    expect(path?.getAttribute('stroke')).toBe(MARK_COLOURS.glyph);
    const nodes = [...container.querySelectorAll('circle')];
    expect(nodes.map((n) => n.getAttribute('fill'))).toEqual([
      MARK_COLOURS.glyph,
      MARK_COLOURS.glyph,
      MARK_COLOURS.glyph,
      MARK_COLOURS.glyph,
      MARK_COLOURS.node,
    ]);
  });

  it('takes its size from the class it is given', () => {
    const { container } = render(<LogoMark className="size-10" />);
    expect(container.querySelector('svg')?.getAttribute('class')).toContain(
      'size-10',
    );
  });
});
```

- [ ] **Step 2: Run it to verify it fails**

Run: `pnpm --filter @mychess/web exec vitest run --config vitest.component.config.ts src/app/logo.test.tsx`
Expected: FAIL (cannot resolve `./logo`).

- [ ] **Step 3: Implement**

Create `apps/web/src/app/logo.tsx`:

```tsx
// The brand mark (R-280): an M drawn as a path of nodes (a repertoire is a
// graph of positions) on a solid green tile, with one yellow centre node.
// Decorative: the wordmark beside it carries the name. The colours are
// fixed in both themes (a green tile with a white M reads on either page).
import type { JSX } from 'react';
import { BRAND_PARTS, MARK_COLOURS } from '../lib/brand';

const PATH = '16,48 16,18 32,38 48,18 48,48';
const CORNERS = [
  [16, 48],
  [16, 18],
  [48, 18],
  [48, 48],
] as const;

/** The mark alone, on a 64 x 64 grid. */
export function LogoMark({
  className = 'size-7',
}: {
  /** Its size (a `size-*` class); it never shrinks in a row. */
  readonly className?: string;
}): JSX.Element {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 64 64"
      className={`${className} shrink-0`}
    >
      <rect width="64" height="64" rx="14" fill={MARK_COLOURS.tile} />
      <polyline
        points={PATH}
        fill="none"
        stroke={MARK_COLOURS.glyph}
        strokeWidth={5}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      {CORNERS.map(([cx, cy]) => (
        <circle
          key={`${cx}-${cy}`}
          cx={cx}
          cy={cy}
          r={4.5}
          fill={MARK_COLOURS.glyph}
        />
      ))}
      <circle cx={32} cy={38} r={5.5} fill={MARK_COLOURS.node} />
    </svg>
  );
}

/** The mark and the wordmark: "My" in the accent, "Chess" in the text colour. */
export function Logo(): JSX.Element {
  const [lead, rest] = BRAND_PARTS;
  return (
    <span className="inline-flex items-center gap-2 text-lg font-bold tracking-tight text-fg">
      <LogoMark />
      <span>
        <span className="text-accent">{lead}</span>
        {rest}
      </span>
    </span>
  );
}
```

- [ ] **Step 4: Run it to verify it passes**

Run the same command. Expected: PASS (5 tests).

- [ ] **Step 5: Commit (lead)**

```bash
git add apps/web/src/app/logo.tsx apps/web/src/app/logo.test.tsx
git commit -m "feat(web): Logo component, the opening-tree M and the wordmark (R-280, #429)

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>"
```

---

### Task 3: Use the Logo in the top bar and the entry frame

**Files:**
- Modify: `apps/web/src/app/shell/top-bar.tsx`
- Modify: `apps/web/src/app/entry-frame.tsx`
- Existing tests to keep green: `apps/web/src/app/shell/top-bar.test.tsx`, `apps/web/src/app/entry-frame.test.tsx`, `sign-in/page.test.tsx`, `welcome/page.test.tsx`, `not-found.test.tsx`, `today/today-view.test.tsx`

These tests find the wordmark as `getByRole('link', { name: BRAND })`. The link's accessible name is its text ("My" + "Chess" = "MyChess", the svg is hidden), so they keep passing: that is the regression check.

- [ ] **Step 1: Run the existing tests to see them green first**

Run: `pnpm --filter @mychess/web exec vitest run --config vitest.component.config.ts src/app/shell/top-bar.test.tsx src/app/entry-frame.test.tsx`
Expected: PASS.

- [ ] **Step 2: Edit `top-bar.tsx`**

Replace the import `import { BRAND } from '../../lib/brand';` with `import { Logo } from '../logo';` and replace the link:

```tsx
          <Link
            href={ROUTES.home}
            className="text-lg font-bold tracking-tight text-fg"
          >
            {BRAND}
          </Link>
```

with:

```tsx
          <Link href={ROUTES.home}>
            <Logo />
          </Link>
```

- [ ] **Step 3: Edit `entry-frame.tsx`**

Replace `import { BRAND } from '../lib/brand';` with `import { Logo } from './logo';` and replace the link:

```tsx
        <Link
          href={ROUTES.home}
          className="text-lg font-bold tracking-tight text-fg"
        >
          {BRAND}
        </Link>
```

with:

```tsx
        <Link href={ROUTES.home}>
          <Logo />
        </Link>
```

Also change the doc comment's "The wordmark in `fg`, as the top bar has it" to "The logo, as the top bar has it".

- [ ] **Step 4: Run the affected tests**

Run: `pnpm --filter @mychess/web exec vitest run --config vitest.component.config.ts src/app/shell/top-bar.test.tsx src/app/entry-frame.test.tsx src/app/sign-in src/app/welcome src/app/not-found.test.tsx src/app/today`
Expected: PASS. If a test counts `svg` elements on a page (it would now find one more), fix that test's query to exclude the logo rather than loosening it, and report which test.

- [ ] **Step 5: Typecheck and lint the touched files**

Run: `pnpm --filter @mychess/web typecheck` then `pnpm exec eslint --max-warnings=0 apps/web/src/app/logo.tsx apps/web/src/app/shell/top-bar.tsx apps/web/src/app/entry-frame.tsx apps/web/src/lib/brand.ts`
Expected: no output from either. If eslint objects to the hex literals in `brand.ts`, stop and tell the lead (do not add a suppression).

- [ ] **Step 6: Commit (lead)**

```bash
git add apps/web/src/app/shell/top-bar.tsx apps/web/src/app/entry-frame.tsx
git commit -m "feat(web): the logo in the top bar and the entry frame (#429)

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>"
```

---

### Task 4: Green accent and yellow-green success tokens

**Files:**
- Modify: `apps/web/src/app/tokens.css`
- Modify: `apps/web/src/app/tokens.test.ts`

Measured values (WCAG, against page `#f4f5f8` / `#0f1218` and surface `#ffffff` / `#181d26`):

| Token | Light | Dark | Ratios (light / dark) |
| --- | --- | --- | --- |
| `accent` | `#006a44` | `#4cc38a` | on bg 6.12 / 8.46; on surface 6.68 / 7.63 |
| `accent-fg` | `#ffffff` | `#05241a` | on accent 6.68 / 7.44 |
| `accent-subtle` | `#e1f0e9` | `#123326` | accent on it 5.67 / 6.21 |
| `focus` | `#006a44` | `#4cc38a` | on bg 6.12 / 8.46 |
| `success` | `#3f6b00` | `#a8d65a` | on bg 5.81 / 11.10; on surface 6.34 / 10.00 |
| `success-subtle` | `#eef4dc` | `#232d10` | success on it 5.61 / 8.55 |
| `on-state` (unchanged) on success | `#ffffff` | `#111214` | 6.34 / 11.09 |

- [ ] **Step 1: Write the failing test changes**

In `apps/web/src/app/tokens.test.ts`:

1. Add to the imports: `import { MARK_COLOURS } from '../lib/brand';` (after the vitest import).
2. Replace the last test:

```ts
  it('measures black on white as 21:1 and a colour on itself as 1:1', () => {
    expect(ratio('#000000', '#ffffff')).toBeCloseTo(21, 5);
    expect(ratio('#0b63c5', '#0b63c5')).toBe(1);
  });
});
```

with:

```ts
  it('measures black on white as 21:1 and a colour on itself as 1:1', () => {
    expect(ratio('#000000', '#ffffff')).toBeCloseTo(21, 5);
    expect(ratio('#006a44', '#006a44')).toBe(1);
  });
});

describe('the logo mark (R-280)', () => {
  it('keeps the white M readable on the green tile', () => {
    expect(ratio(MARK_COLOURS.glyph, MARK_COLOURS.tile)).toBeGreaterThanOrEqual(
      TEXT,
    );
  });

  it('keeps the yellow centre node visible on the green tile (graphic, 3:1)', () => {
    expect(ratio(MARK_COLOURS.node, MARK_COLOURS.tile)).toBeGreaterThanOrEqual(
      UI,
    );
  });

  it('uses the same green as the interface accent in the light theme', () => {
    expect(token('accent')[0]).toBe(MARK_COLOURS.tile);
  });

  it('keeps success a different hue from the accent', () => {
    // Success and accent were both greens; success is now a yellow-green so
    // a saved change is never mistaken for a link or a primary button.
    const hue = (hex: string): number => {
      const n = Number.parseInt(hex.slice(1), 16);
      const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map(
        (v) => v / 255,
      ) as [number, number, number];
      const max = Math.max(r, g, b);
      const d = max - Math.min(r, g, b);
      if (max === r) return (60 * (((g - b) / d) % 6) + 360) % 360;
      if (max === g) return 60 * ((b - r) / d + 2);
      return 60 * ((r - g) / d + 4);
    };
    const [accentLight, accentDark] = token('accent');
    const [successLight, successDark] = token('success');
    expect(Math.abs(hue(accentLight) - hue(successLight))).toBeGreaterThan(30);
    expect(Math.abs(hue(accentDark) - hue(successDark))).toBeGreaterThan(30);
  });
});
```

(`as [number, number, number]` is a tuple assertion on a three-element map result, not `any` or `!`; if lint rejects it, destructure with defaults `const [r = 0, g = 0, b = 0] = ...` instead.)

- [ ] **Step 2: Run it to verify it fails**

Run: `pnpm --filter @mychess/web exec vitest run --config vitest.component.config.ts src/app/tokens.test.ts`
Expected: FAIL on "uses the same green as the interface accent" (accent is still `#0b63c5`) and on "keeps success a different hue" (both greens).

- [ ] **Step 3: Change `tokens.css`**

Replace the comment on line 16 and the whole Brand / interactive block. Find:

```css
  /* ---- Surfaces and text (Ocean, R-220) ---- */
```

replace with:

```css
  /* ---- Surfaces and text (cool neutrals, R-219, R-220) ---- */
```

Find:

```css
  /* ---- Brand / interactive (Ocean, R-220) ---- */
  --color-accent: light-dark(#0b63c5, #6aaeff); /* primary buttons, links */
  --color-accent-fg: light-dark(#ffffff, #06142a); /* text on accent */
  --color-accent-subtle: light-dark(#e3eefb, #16263d); /* avatar, active tint */
  --color-focus: light-dark(#0b63c5, #6aaeff); /* focus ring off the board */
```

replace with:

```css
  /* ---- Brand / interactive (Lithuanian green, R-280) ---- */
  --color-accent: light-dark(#006a44, #4cc38a); /* primary buttons, links */
  --color-accent-fg: light-dark(#ffffff, #05241a); /* text on accent */
  --color-accent-subtle: light-dark(#e1f0e9, #123326); /* avatar, active tint */
  --color-focus: light-dark(#006a44, #4cc38a); /* focus ring off the board */
```

Find:

```css
  --color-success: light-dark(#18703a, #5cc985);
  --color-success-subtle: light-dark(#e2f2e7, #16301f);
```

replace with:

```css
  /* A yellow-green, so a saved change is never mistaken for the green
     accent (R-280). */
  --color-success: light-dark(#3f6b00, #a8d65a);
  --color-success-subtle: light-dark(#eef4dc, #232d10);
```

Leave `--color-board-correct` and every other token as it is.

- [ ] **Step 4: Run it to verify it passes**

Run the same command. Expected: PASS. Every existing contrast pair (accent on bg / surface / accent-subtle, accent-fg on accent, focus on bg / surface, success on bg / surface / success-subtle, on-state on success) must pass at the thresholds the test already enforces. If one fails, report the pair and ratio; do not change the test threshold.

- [ ] **Step 5: Run the wider component tests for anything keyed to the old colours**

Run: `pnpm --filter @mychess/web test:component`
Expected: PASS. A failure naming a blue hex or the old success hex is a test that hard-codes a colour: update that test's expectation to the new token value and say so in the report.

- [ ] **Step 6: Commit (lead)**

```bash
git add apps/web/src/app/tokens.css apps/web/src/app/tokens.test.ts
git commit -m "feat(web): green accent and yellow-green success, both themes (R-280, #431)

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>"
```

---

### Task 5: Icons and manifest

**Files:**
- Create (git-ignored): `.superpowers/brand/render-icons.cjs`
- Replace: `apps/web/src/app/icon.svg`, `apps/web/src/app/favicon.ico`, `apps/web/src/app/apple-icon.png`, `apps/web/public/icons/icon-192.png`, `apps/web/public/icons/icon-512.png`, `apps/web/public/icons/icon-maskable-512.png`
- Modify: `apps/web/src/app/manifest.ts`, `apps/web/src/app/manifest.test.ts`

- [ ] **Step 1: Write the failing manifest test**

In `apps/web/src/app/manifest.test.ts`, add `import { MARK_COLOURS } from '../lib/brand';` after the vitest import, and in the last test replace

```ts
    expect(read('./icon.svg').toString('utf8')).toContain('<svg');
```

with

```ts
    const svg = read('./icon.svg').toString('utf8');
    expect(svg).toContain('<svg');
    expect(svg).toContain(MARK_COLOURS.tile);
    expect(svg).toContain(MARK_COLOURS.node);
```

- [ ] **Step 2: Run it to verify it fails**

Run: `pnpm --filter @mychess/web exec vitest run --config vitest.component.config.ts src/app/manifest.test.ts`
Expected: FAIL (icon.svg still has the old placeholder colour). The "takes its colours from the design tokens" test also fails: the manifest still says `#0b63c5` and the token is now `#006a44`.

- [ ] **Step 3: Write the throwaway renderer**

Create `.superpowers/brand/render-icons.cjs` (the folder is git-ignored; do not commit it):

```js
// Renders the MyChess icons from the mark's geometry. Run once from the
// repo root: node .superpowers/brand/render-icons.cjs
const fs = require('node:fs');
const path = require('node:path');
const sharp = require(
  path.resolve(
    __dirname,
    '../../node_modules/.pnpm/sharp@0.35.5_@types+node@24.19.2/node_modules/sharp',
  ),
);

const TILE = '#006a44';
const GLYPH = '#ffffff';
const NODE = '#fdb913';
const root = path.resolve(__dirname, '../..');

/** The mark as an SVG string. */
function mark({ round, scale, stroke, corner, centre }) {
  const bg = round
    ? `<rect width="64" height="64" rx="14" fill="${TILE}"/>`
    : `<rect width="64" height="64" fill="${TILE}"/>`;
  const move = `translate(32 33) scale(${scale}) translate(-32 -33)`;
  const corners =
    corner === 0
      ? ''
      : [[16, 48], [16, 18], [48, 18], [48, 48]]
          .map(([x, y]) => `<circle cx="${x}" cy="${y}" r="${corner}" fill="${GLYPH}"/>`)
          .join('');
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">${bg}` +
    `<g transform="${move}">` +
    `<polyline points="16,48 16,18 32,38 48,18 48,48" fill="none" stroke="${GLYPH}" stroke-width="${stroke}" stroke-linecap="round" stroke-linejoin="round"/>` +
    corners +
    `<circle cx="32" cy="38" r="${centre}" fill="${NODE}"/></g></svg>`
  );
}

// Large icons: the rounded tile with corner nodes.
const LARGE = { round: true, scale: 1, stroke: 5, corner: 4.5, centre: 5.5 };
// Small icons (tab, favicon): heavier stroke, no corner nodes, so it holds at 16px.
const SMALL = { round: true, scale: 1, stroke: 6, corner: 0, centre: 6 };
const TINY = { round: true, scale: 1, stroke: 8, corner: 0, centre: 7 };
// Full-bleed square for the maskable and Apple icons: the M kept inside the safe zone.
const BLEED = { round: false, scale: 0.9, stroke: 5, corner: 4.5, centre: 5.5 };

const png = (opts, size) =>
  sharp(Buffer.from(mark(opts)), { density: 384 }).resize(size, size).png().toBuffer();

/** An ICO file holding PNG images. */
function ico(images) {
  const head = Buffer.alloc(6);
  head.writeUInt16LE(0, 0);
  head.writeUInt16LE(1, 2);
  head.writeUInt16LE(images.length, 4);
  let offset = 6 + 16 * images.length;
  const dir = images.map(({ size, buf }) => {
    const e = Buffer.alloc(16);
    e[0] = size;
    e[1] = size;
    e.writeUInt16LE(1, 4);
    e.writeUInt16LE(32, 6);
    e.writeUInt32LE(buf.length, 8);
    e.writeUInt32LE(offset, 12);
    offset += buf.length;
    return e;
  });
  return Buffer.concat([head, ...dir, ...images.map((i) => i.buf)]);
}

(async () => {
  const out = (rel, data) => fs.writeFileSync(path.join(root, rel), data);
  out('apps/web/src/app/icon.svg', mark(SMALL) + '\n');
  out('apps/web/public/icons/icon-192.png', await png(LARGE, 192));
  out('apps/web/public/icons/icon-512.png', await png(LARGE, 512));
  out('apps/web/public/icons/icon-maskable-512.png', await png(BLEED, 512));
  out('apps/web/src/app/apple-icon.png', await png({ ...BLEED, scale: 0.95 }, 180));
  out(
    'apps/web/src/app/favicon.ico',
    ico([
      { size: 16, buf: await png(TINY, 16) },
      { size: 32, buf: await png(SMALL, 32) },
      { size: 48, buf: await png(LARGE, 48) },
    ]),
  );
  console.log('icons written');
})();
```

- [ ] **Step 4: Render the icons**

Run from the repo root: `node .superpowers/brand/render-icons.cjs`
Expected output: `icons written`. If the `sharp` path is not found, run `ls node_modules/.pnpm | grep ^sharp` and put the folder name that appears into the script's path.

- [ ] **Step 5: Look at every icon**

Open each of these with the Read tool (it shows images) and check the M is centred, the corners are not clipped, and the yellow node is visible: `apps/web/public/icons/icon-192.png`, `icon-512.png`, `icon-maskable-512.png`, `apps/web/src/app/apple-icon.png`. For the 16px and 32px favicon, render a 16px and a 32px PNG into `.superpowers/brand/` with a one-line sharp call (`sharp('apps/web/src/app/icon.svg', {density: 384}).resize(16,16).toFile(...)`) and read those. The maskable and Apple icons are full-bleed squares by design (no rounded corners).

- [ ] **Step 6: Update `manifest.ts`**

Change `const ACCENT = '#0b63c5';` to `const ACCENT = '#006a44';` and replace the doc comment's last sentence:

```ts
 * The icons in public/icons are placeholders until ux-designer draws them.
```

with:

```ts
 * The icons in public/icons are the green opening-tree M (R-280): rounded
 * for "any", full-bleed with the M inside the safe zone for "maskable".
```

- [ ] **Step 7: Run it to verify it passes**

Run: `pnpm --filter @mychess/web exec vitest run --config vitest.component.config.ts src/app/manifest.test.ts`
Expected: PASS (the PNG size checks read the new files' IHDR: 192, 512, 512, 180; the ICO header bytes are `0,0,1,0`).

- [ ] **Step 8: Commit (lead)**

```bash
git add apps/web/src/app/icon.svg apps/web/src/app/favicon.ico apps/web/src/app/apple-icon.png apps/web/public/icons apps/web/src/app/manifest.ts apps/web/src/app/manifest.test.ts
git commit -m "feat(web): the green M as favicon, app icons and manifest colour (R-280, #429)

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>"
```

---

### Task 6: Documentation and the ruling

**Files:**
- Modify: `docs/owner-rulings.md`
- Modify: `docs/design/README.md`

Both files hold unrelated uncommitted changes. Edit with exact-string edits only. **Do not commit them**; report to the lead that they carry the chapter-learning changes and this change together.

- [ ] **Step 1: Add R-280 and annotate R-220 in `docs/owner-rulings.md`**

Append to the end of the R-220 line (the line starting `- **R-220**`): ` The accent is superseded by R-280 (#431); the cool neutrals and the walnut board stand.`

Insert a new line directly after the line starting `- **R-279**`:

```
- **R-280** (#431, #429, 2026-12-01): The brand mark is the opening-tree M (an M drawn as a path of position nodes) on a solid rounded tile in Lithuanian green `#006a44`, white M, with a yellow `#fdb913` centre node. The interface accent follows: green in both themes (light `#006a44`, dark `#4cc38a`), superseding the blue accent of R-220. Success becomes a yellow-green (light `#3f6b00`, dark `#a8d65a`) so it stays distinct from the accent. Surfaces, the walnut board, and the due, learned and error colours do not change. Yellow appears only inside the logo, never as a state or indicator colour (1.7:1 on white).
```

- [ ] **Step 2: Update `docs/design/README.md`**

a. In the Surfaces row of the token table, change `Ocean (R-220): page, cards, wells;` to `Cool neutrals (R-219, R-220): page, cards, wells;`.

b. Insert a new section directly before the line `### Contrast (checked 2026-10-16; Ocean values 2026-11-25)`:

```markdown
### Brand (R-280, 2026-12-01)

The mark is the opening-tree M on a solid tile (`LogoMark` in
`src/app/logo.tsx`, colours in `src/lib/brand.ts`), drawn on a 64 x 64 grid:

| Part | Geometry | Colour |
| --- | --- | --- |
| Tile | rect 64 x 64, rx 14 | `#006a44` |
| M path | polyline 16,48 16,18 32,38 48,18 48,48; stroke 5, round caps and joins | `#ffffff` |
| Corner nodes | r 4.5 at the four path ends | `#ffffff` |
| Centre node | r 5.5 at 32,38 | `#fdb913` |

White on the tile is 6.68:1; yellow on the tile is 3.86:1. The tile is
green in both themes. The wordmark is "My" in `accent` and "Chess" in `fg`,
bold, tight tracking (`Logo`). Yellow is the logo's colour only: on white it
is 1.7:1, so it is never a state, link or indicator colour; the active tab is
underlined in `accent`. Icons: `src/app/icon.svg` is tuned for small sizes
(heavier stroke, no corner nodes); the 192 / 512 icons are the rounded tile;
the maskable 512 and the Apple icon are full-bleed with the M scaled to 90%
(95% for Apple) so it stays inside the safe zone.

```

c. Change the heading `### Contrast (checked 2026-10-16; Ocean values 2026-11-25)` to `### Contrast (checked 2026-10-16; green accent values 2026-12-01)`.

d. Replace these table rows (each by its exact current text, found with Grep on its first cells) with the new rows:

Find each row by its first cell with `Grep` on `docs/design/README.md`, then
`Edit` using the full current line as `old_string`. In every row keep the
description (first) cell exactly as it is and replace only the last two cells
(Light, Dark). The new values, with the row each belongs to:

1. `accent` on `bg`; on `accent-subtle`; `accent-fg` on `accent`: Light `6.1; 5.7; 6.7`, Dark `8.5; 6.2; 7.4`.
2. `success` / `error` / `due` / `learned` on `bg`: Light `5.8 / 6.0 / 5.4 / 6.4`, Dark `11.1 / 8.2 / 9.4 / 8.6`.
3. each state on its `-subtle`: Light `5.2 - 5.9`, Dark `6.9 - 8.6`.
4. `on-state` on each solid state: Light `5.9 - 6.9`, Dark `8.2 - 11.1`.
5. "Today's hero (2026-11-25): main button ...": Light `6.7; 6.7`, Dark `7.6; 7.6`.
6. "Today's hero: heading and text ...": Light `6.7`, Dark `7.4`.
7. "Today's row button: `accent` on `accent-subtle`": Light `5.7`, Dark `6.2`.
8. "The selected radio card ...": Light `6.68; 1.18`, Dark `7.63; 1.23`.
9. "Coach screens: the due count ...": Light `5.86; 5.61; 5.58; 5.36`, Dark `8.49; 8.55; 6.98; 5.42`.
10. "The repertoire card (2026-11-30, #412) ...": Light `5.67; 1.18; 5.34; 6.12`, Dark `6.21; 1.23; 7.66; 8.46`.

Leave every other row alone (the disabled-button, board, badge, coordinate,
scrim, border and side-filter rows do not depend on the accent or success).

- [ ] **Step 3: Check nothing else in `docs/design` still describes the accent as blue**

Run: `grep -rn "0b63c5\|6aaeff\|blue accent\|Ocean" docs/design`
Expected: no hits for the hex values or "blue accent". Remaining "Ocean" mentions in `repertoire-screen.md` are history (a part-4 reference) and stay.

- [ ] **Step 4: Do not commit; report**

Run `git status --short docs/` and report that `docs/owner-rulings.md` and `docs/design/README.md` carry both the chapter-learning changes and this change, so the lead commits them together with the chapter-learning slice (or splits them with the owner's say-so). Do not stage partial hunks.

---

### Task 7: Verify on real screens, review, close

**Files:** none changed unless a check below finds a problem.

- [ ] **Step 1: Look at it running**

Use the `run` skill to start the app. Take screenshots with Playwright at phone (Pixel 7, 412 x 915) and desktop (1280 x 800) widths, in light and dark (`colorScheme`), of: the sign-in page (shows the entry frame logo), and, if the local persona stack allows a signed-in session, the Today screen (top bar, hero card, buttons, tab underline, due badge). Save them under `.superpowers/brand/shots/`.

Check by eye: the mark is crisp and centred; "My" is green and "Chess" is the text colour in both themes; buttons and links are green; the active tab underline is green; the focus ring shows (tab through the page); a success message or pill (for example a saved change) is visibly a different colour from a link; the board's "correct" flash (`board-correct`, a translucent green) still reads as a correct-answer flash and not as the accent. If the board flash reads as the accent, do not change it: report it to the owner with a screenshot.

If the app cannot start (it needs Docker for the database), say so and fall back to rendering the sign-in page in a component test under jsdom for structure only, and tell the owner the visual check is not done.

- [ ] **Step 2: Run the lead's pre-commit checks on the whole change**

```bash
pnpm format:check
pnpm lint
pnpm --filter @mychess/web typecheck
pnpm --filter @mychess/web test:component
```

Expected: all pass. Fix formatting with `node quality/fix.mjs` if `format:check` complains (it formats and lint-fixes everything; check `git status` afterwards for files you did not intend to touch, and revert only your own accidental changes).

- [ ] **Step 3: Run `mp-code-review`**

Run the `mp-code-review` skill on the diff since `0bf17f05` (the spec commit), Standards and Spec axes, against `docs/superpowers/specs/2026-12-01-green-brand-design.md`. Fix real findings. The architecture-deepening skill is not run: this change adds one small presentational component and constants, not a new module or subsystem.

- [ ] **Step 4: Report and close the issues**

Report to the owner: what shipped, the contrast table rows re-measured, the screenshots, the note that `docs/owner-rulings.md` and `docs/design/README.md` are uncommitted alongside the chapter-learning work, and any board-flash finding. After the lead has pushed the commits:

```bash
gh issue close 429 --repo tomyka/mychess --comment "Logo shipped: opening-tree M on a green tile, favicon, app icons, manifest, Logo component (R-280)."
gh issue close 431 --repo tomyka/mychess --comment "Interface accent is green in both themes, success is yellow-green, contrast re-measured (R-280)."
```

Then stop the brainstorm companion: `.superpowers/` is git-ignored, so the saved mockups stay local for reference; stop the server with `~/.claude/plugins/cache/superpowers-marketplace/superpowers/5.1.0/skills/brainstorming/scripts/stop-server.sh D:/Projects/mychess/.superpowers/brainstorm/256-1796122514`.

---

## Self-review against the spec

- Mark geometry and colours: Tasks 1, 2, 5, 6. Tile green in both themes: Task 2 (fixed fills).
- Interface tokens (accent, accent-fg, accent-subtle, focus, success, success-subtle): Task 4, with measured ratios and the existing contrast test as the gate.
- Active tab green, never yellow: Task 6 documents it; no code change is needed because no tab uses yellow (the underline uses `accent`).
- Board unchanged, `board-correct` checked: Task 7 step 1 (report, not change).
- Icon assets, maskable safe zone, no new dependency or gate-config edit: Task 5.
- `manifest.ts` `ACCENT`, stale comment: Task 5.
- `Logo` in top bar and entry frame, `aria-hidden` mark, no user-visible string in code: Tasks 2, 3.
- Docs (Brand section, re-measured contrast) and ruling superseding R-220: Task 6.
- Tests (Logo, tokens, manifest, existing top-bar and entry-frame), screenshots at phone and desktop in both themes: Tasks 2 to 5 and 7.
- Old plan and spec of 2026-11-25 left untouched: no task edits them.
