/** Measures pictures in a separate blank page, so the visited page cannot interfere. */

import type { Browser } from 'playwright-core';

/**
 * For every picture, the contrast between its most common color and the color that
 * differs most from it. For a picture of one line of text that is the contrast
 * between background and text. 1 means everything has the same brightness.
 */
export async function contrastsOf(browser: Browser, pictures: Buffer[]): Promise<number[]> {
  if (pictures.length === 0) return [];
  const context = await browser.newContext({ javaScriptEnabled: true });
  try {
    const page = await context.newPage();
    return await page.evaluate(
      measure,
      pictures.map((png) => png.toString('base64')),
    );
  } finally {
    await context.close();
  }
}

/** Runs in the blank page. */
async function measure(pictures: string[]): Promise<number[]> {
  const linear = (value: number): number => (value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4);
  const contrast = async (base64: string): Promise<number> => {
    const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
    const bitmap = await createImageBitmap(new Blob([bytes], { type: 'image/png' }));
    const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
    const context2d = canvas.getContext('2d');
    if (!context2d) return 21;
    context2d.drawImage(bitmap, 0, 0);
    const { data } = context2d.getImageData(0, 0, bitmap.width, bitmap.height);
    const counts = new Map<number, number>();
    for (let i = 0; i < data.length; i += 4) {
      const y =
        0.2126 * linear((data[i] ?? 0) / 255) +
        0.7152 * linear((data[i + 1] ?? 0) / 255) +
        0.0722 * linear((data[i + 2] ?? 0) / 255);
      const key = Math.round(y * 1000);
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
    const [background] = [...counts].sort((a, b) => b[1] - a[1])[0] ?? [0];
    let best = 1;
    // Ignore a handful of stray pixels.
    const enough = Math.max(3, data.length / 4 / 2000);
    for (const [value, count] of counts) {
      if (count < enough) continue;
      const [light, dark] = value > background ? [value, background] : [background, value];
      best = Math.max(best, (light / 1000 + 0.05) / (dark / 1000 + 0.05));
    }
    return best;
  };
  const results: number[] = [];
  for (const picture of pictures) results.push(await contrast(picture));
  return results;
}
