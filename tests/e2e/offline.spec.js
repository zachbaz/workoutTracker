import { test, expect, open, D } from "./helpers.js";

test("the app opens offline after one visit and keeps logging", async ({ page, context }) => {
  await open(page);
  await page.evaluate(() => navigator.serviceWorker.ready);
  // wait until the worker controls the page and the shell is cached
  await expect.poll(() => page.evaluate(async () => (await caches.keys()).length > 0 && !!navigator.serviceWorker.controller)).toBe(true);
  await page.reload();
  await context.setOffline(true);
  await page.goto(`/#/s/${D.upperA}/upperA`);
  await expect(page.locator("#app h1")).toHaveText("Upper A");
  await page.locator(".ex .r").first().fill("9");
  await expect(page.locator("#badge")).toHaveText("1");
  await context.setOffline(false);
});

test("the manifest and icons are installable", async ({ request }) => {
  const m = await (await request.get("/manifest.webmanifest")).json();
  expect(m.display).toBe("standalone");
  expect(m.start_url).toBeTruthy();
  for (const i of m.icons) expect((await request.get(`/${i.src}`)).ok(), i.src).toBe(true);
});
