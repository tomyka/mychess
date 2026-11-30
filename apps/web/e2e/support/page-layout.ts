// The repertoire page's layout as the journeys measure it (#381, #415,
// #419): boxes in the viewport, the frame a layout runs in, and the page
// that never scrolls on a desktop (Task 18).
import { expect, type Locator, type Page } from '@playwright/test';

export interface Box {
  readonly left: number;
  readonly right: number;
  readonly top: number;
  readonly bottom: number;
}

/** `locator`'s box in the viewport. */
export async function boxOf(locator: Locator): Promise<Box> {
  const box = await locator.boundingBox();
  if (box === null) throw new Error(`${locator.toString()} has no box`);
  return {
    left: box.x,
    right: box.x + box.width,
    top: box.y,
    bottom: box.y + box.height,
  };
}

/** Past the frame a reveal or a layout runs in. */
export const settle = (page: Page): Promise<unknown> =>
  page.evaluate(
    () =>
      new Promise((done) => {
        requestAnimationFrame(() => requestAnimationFrame(done));
      }),
  );

/** The document scrolls neither way: its content fits the viewport (Task 18). */
export async function expectNoPageScroll(page: Page): Promise<void> {
  await settle(page);
  const sizes = await page.evaluate(() => {
    const root = document.documentElement;
    return {
      scrollHeight: root.scrollHeight,
      clientHeight: root.clientHeight,
      scrollWidth: root.scrollWidth,
      clientWidth: root.clientWidth,
    };
  });
  expect(sizes.scrollHeight).toBe(sizes.clientHeight);
  expect(sizes.scrollWidth).toBe(sizes.clientWidth);
}

/** The desktop sizes the page must fit without scrolling (#415, #419). */
export const DESKTOPS = [
  { width: 1280, height: 800 },
  { width: 1024, height: 768 },
] as const;
