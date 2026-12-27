import { expect, test } from '@playwright/test';
import { itemSlug } from '../../src/lib/slug.ts';
import { sound, tenants, walk, watch } from './help.ts';

for (const t of tenants) {
  test(`${t.slug}: the page works from top to bottom`, async ({ page }, info) => {
    const wrong = watch(page);
    await page.goto(`/${t.slug}/`);
    await page.waitForTimeout(1200); // the entrance
    await page.screenshot({ path: `test-results/webs/${t.slug}-${info.project.name}.jpg`, type: 'jpeg', quality: 60, scale: 'css' });
    await walk(page);
    await sound(page, 'home');
    await expect(page.locator('h1').first()).toBeAttached();
    const links = await page.locator('a[href]').evaluateAll((as) => as.map((a) => (a as HTMLAnchorElement).href));
    const chats = links.filter((l) => l.includes('wa.me'));
    expect(chats.length, 'WhatsApp').toBeGreaterThan(0);
    for (const l of chats) expect.soft(l).toMatch(/^https:\/\/wa\.me\/593\d{8,9}\?text=.+/);
    expect(links.some((l) => /^tel:\+593\d+/.test(l)), 'phone link').toBe(true);
    expect(links.some((l) => l.includes('google.com/maps')), 'directions').toBe(true);
    for (const a of new Set(links.filter((l) => /\/#./.test(l)).map((l) => new URL(l)).filter((u) => u.pathname === `/${t.slug}/`).map((u) => u.hash))) {
      expect.soft(await page.locator(`[id="${decodeURIComponent(a.slice(1))}"]`).count(), `section ${a}`).toBeGreaterThan(0);
    }
    if (await page.locator('.tour__enter').count()) {
      await page.locator('.tour__enter').scrollIntoViewIfNeeded();
      await page.waitForTimeout(800); // the page is still gliding: a tap now would miss, as it does for a person
      await page.locator('.tour__enter').click();
      await expect(page.locator('.tour__pano canvas')).toBeVisible();
      await expect(page.locator('.pnlm-error-msg')).toBeHidden();
    }
    if (await page.locator('.m3d__stage').count()) {
      await page.locator('.m3d__stage').first().scrollIntoViewIfNeeded();
      await expect(page.locator('.m3d__stage > model-viewer').first()).toBeAttached({ timeout: 40_000 });
      await expect(page.locator('.m3d__status')).toHaveCount(0, { timeout: 40_000 });
    }
    expect(wrong).toEqual([]);
  });

  if (t.catalog.detailPages) test(`${t.slug}: every item page opens whole`, async ({ page }, info) => {
    const wrong = watch(page);
    // The big sample model and the maps are seen in the other test; here they would only be downloaded over and over.
    await page.route(/raw\.githubusercontent|googleapis|google\.com/, (r) => r.abort());
    const items = t.catalog.categories.flatMap((c: any) => c.items);
    test.setTimeout(30_000 + items.length * 4_000);
    for (const [n, i] of items.entries()) {
      await page.goto(`/${t.slug}/${itemSlug(i.name)}/`);
      await expect(page.locator('h1')).toHaveText(i.name);
      if (i.details?.story?.length) await expect(page.locator('#historia')).toContainText(i.details.story[0]);
      for (const s of [...(i.details?.steps ?? []), ...(i.details?.includes ?? [])]) await expect.soft(page.locator('#historia')).toContainText(s);
      if (!n) await page.screenshot({ path: `test-results/webs/${t.slug}-item-${info.project.name}.jpg`, type: 'jpeg', quality: 55, scale: 'css' });
      await walk(page);
      await sound(page, i.name);
    }
    expect(wrong).toEqual([]);
  });
}
