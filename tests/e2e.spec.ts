import { test, expect } from '@playwright/test';

test.describe('Mermaid diagrams, Lightbox, and Table UX', () => {
  test('renders Mermaid diagrams and opens them cleanly in fullscreen lightbox', async ({ page }) => {
    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    await page.goto('/posts/2026-12-19-taite-board-architecture-overview/');

    // Wait for all 3 Mermaid diagrams to render inside .diagram-frame
    const frames = page.locator('.diagram-frame');
    await expect(frames).toHaveCount(3, { timeout: 15_000 });

    // Every rendered Mermaid SVG should have a non-trivial bounding box
    for (let i = 0; i < 3; i++) {
      const svg = frames.nth(i).locator('.diagram-body svg');
      await expect(svg).toBeVisible();
      const box = await svg.boundingBox();
      expect(box, `diagram ${i} boundingBox`).not.toBeNull();
      expect(box!.width, `diagram ${i} width`).toBeGreaterThan(150);
      expect(box!.height, `diagram ${i} height`).toBeGreaterThan(100);
    }

    // Open the first Mermaid diagram in the lightbox via EXPAND button
    await frames.first().locator('.copy-btn').click();
    const overlay = page.locator('#diagram-lightbox');
    await expect(overlay).toHaveClass(/open/);
    await expect(overlay).toBeVisible();

    // The SVG inside the lightbox MUST have a real, large visible bounding box (not collapsed to 0x0 or tiny)
    const lbSvg = page.locator('#lightbox-content svg');
    await expect(lbSvg).toBeVisible();
    const lbBox = await lbSvg.boundingBox();
    expect(lbBox, 'lightbox svg boundingBox').not.toBeNull();
    expect(lbBox!.width, 'lightbox svg width').toBeGreaterThan(250);
    expect(lbBox!.height, 'lightbox svg height').toBeGreaterThan(150);

    // Zoom controls should update zoom percentage and scale visually
    const zoomPct = page.locator('#lb-zoom-pct');
    await expect(zoomPct).toHaveText('100%');
    await page.locator('#lb-zoom-in').click();
    await expect(zoomPct).toHaveText('125%');
    const zoomedBox = await lbSvg.boundingBox();
    expect(zoomedBox!.width).toBeGreaterThan(lbBox!.width * 1.15);

    await page.locator('#lb-reset').click();
    await expect(zoomPct).toHaveText('100%');

    // Escape closes the lightbox
    await page.keyboard.press('Escape');
    await expect(overlay).not.toHaveClass(/open/);

    // Clicking the diagram body directly also opens the lightbox
    await frames.nth(1).locator('.diagram-body').click();
    await expect(overlay).toHaveClass(/open/);
    const secondLbBox = await page.locator('#lightbox-content svg').boundingBox();
    expect(secondLbBox).not.toBeNull();
    expect(secondLbBox!.width).toBeGreaterThan(250);
    expect(secondLbBox!.height).toBeGreaterThan(150);

    // Close button closes the lightbox
    await page.locator('#lb-close').click();
    await expect(overlay).not.toHaveClass(/open/);

    expect(pageErrors).toEqual([]);
  });

  test('wraps markdown tables in horizontal scroll containers', async ({ page }) => {
    await page.goto('/posts/2026-12-19-taite-board-architecture-overview/');
    const wraps = page.locator('.prose .table-wrap');
    await expect(wraps).toHaveCount(3);
    for (let i = 0; i < 3; i++) {
      const table = wraps.nth(i).locator('table');
      await expect(table).toBeVisible();
    }
  });
});
