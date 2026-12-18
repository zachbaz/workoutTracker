import { test, expect, open, D, program } from "./helpers.js";

test.describe("week view and navigation", () => {
  test("shows week 1 with seven days starting on the start date's weekday", async ({ page }) => {
    await open(page);
    await expect(page.locator("h1")).toContainText("Week 1");
    await expect(page.getByText("Phase 1: Rebuild")).toBeVisible();
    const days = page.locator("a.card.day");
    await expect(days).toHaveCount(7);
    const names = await days.locator(".dow b").allTextContents();
    expect(names).toEqual(["Fri", "Sat", "Sun", "Mon", "Tue", "Wed", "Thu"]);
    await expect(days.nth(0)).toContainText("Upper A + Golf");
    await expect(days.nth(0)).toHaveClass(/today/);
    await expect(days.nth(6)).toContainText("Rest");
  });

  test("a Monday start shows Mon first", async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem("workoutTracker.v1", JSON.stringify({ settings: { startDate: "2026-12-14" } })));
    await open(page);
    expect(await page.locator("a.card.day .dow b").allTextContents()).toEqual(["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"]);
  });

  test("previous and next week buttons move between weeks", async ({ page }) => {
    await open(page);
    await page.getByLabel("Next week").click();
    await expect(page.locator("h1")).toContainText("Week 2");
    await page.getByLabel("Next week").click();
    await page.getByLabel("Next week").click();
    await expect(page.locator("h1")).toContainText("Week 4");
    await expect(page.getByText("Deload week")).toBeVisible();
    await page.getByLabel("Previous week").click();
    await expect(page.locator("h1")).toContainText("Week 3");
  });

  test("week 12 is the test week and stops at 12", async ({ page }) => {
    await open(page, "#/week/12");
    await expect(page.getByText("Test week")).toBeVisible();
    await page.getByLabel("Next week").click();
    await expect(page.locator("h1")).toContainText("Week 12");
  });

  test("day card opens the day, then a session, and back links return", async ({ page }) => {
    await open(page);
    await page.locator("a.card.day").first().click();
    await expect(page).toHaveURL(new RegExp(`#/day/${D.upperA}$`));
    await expect(page.locator("h1")).toContainText("Fri");
    await expect(page.locator("a.card.session")).toHaveCount(3);
    await page.locator("a.card.session", { hasText: "Upper A" }).click();
    await expect(page).toHaveURL(new RegExp(`#/s/${D.upperA}/upperA$`));
    await expect(page.locator("h1")).toHaveText("Upper A");
    await page.locator("a.back").click();
    await expect(page).toHaveURL(new RegExp(`#/day/${D.upperA}$`));
    await page.locator("a.back").click();
    await expect(page.locator("h1")).toContainText("Week 1");
  });

  test("bottom tabs switch between Week, Progress and Settings and highlight the active one", async ({ page }) => {
    await open(page);
    await expect(page.locator("nav a.on")).toHaveText("Week");
    await page.locator("nav a", { hasText: "Progress" }).click();
    await expect(page.locator("h1")).toHaveText("Progress");
    await expect(page.locator("nav a.on")).toHaveText("Progress");
    await page.locator("nav a", { hasText: "Settings" }).click();
    await expect(page.locator("h1")).toHaveText("Settings");
    await expect(page.locator("nav a.on")).toHaveText("Settings");
    await page.locator("nav a", { hasText: "Week" }).click();
    await expect(page.locator("h1")).toContainText("Week 1");
  });

  test("brand link goes home", async ({ page }) => {
    await open(page, "#/settings");
    await page.locator(".brand").click();
    await expect(page.locator("h1")).toContainText("Week 1");
  });

  test("a date outside the 12 weeks shows a friendly message", async ({ page }) => {
    await open(page, "#/day/2030-01-01");
    await expect(page.getByText("outside the 12-week program")).toBeVisible();
  });

  test("an unknown session shows not found", async ({ page }) => {
    await open(page, `#/s/${D.upperA}/nope`);
    await expect(page.getByText("Session not found")).toBeVisible();
  });

  test("every day of every week opens without errors", async ({ page }) => {
    for (const w of [1, 4, 8, 12]) {
      await open(page, `#/week/${w}`);
      const hrefs = await page.locator("a.card.day").evaluateAll((els) => els.map((e) => e.getAttribute("href")));
      expect(hrefs).toHaveLength(7);
      for (const h of hrefs) {
        await page.goto(`/${h}`);
        await expect(page.locator("#app h1")).toBeVisible();
        const sessions = await page.locator("a.card.session").evaluateAll((els) => els.map((e) => e.getAttribute("href")));
        for (const s of sessions) { await page.goto(`/${s}`); await expect(page.locator("#app h1")).toBeVisible(); }
      }
    }
  });

  test("moving deeper slides in, going back slides out the other way, tabs fade", async ({ page }) => {
    await open(page);
    await page.locator("a.card.day").first().click();
    await expect(page.locator("#app")).toHaveClass(/enter-fwd/);
    await page.locator("a.back").click();
    await expect(page.locator("#app")).toHaveClass(/enter-back/);
    await page.locator("nav a", { hasText: "Progress" }).click();
    await expect(page.locator("#app")).toHaveClass(/enter-fade/);
  });

  test("the program bundled with the app covers every scheduled session", async () => {
    for (const w of Object.keys(program.schedule)) {
      for (const day of program.schedule[w]) for (const k of day.items) expect(program.sessions[k], `${w}:${k}`).toBeTruthy();
    }
  });
});

test("the app is named Zach Lifting in the header, tab title and install manifest", async ({ page, request }) => {
  await open(page);
  await expect(page.locator(".brand")).toHaveText("Zach Lifting");
  await expect(page).toHaveTitle("Zach Lifting");
  const m = await (await request.get("/manifest.webmanifest")).json();
  expect(m.name).toBe("Zach Lifting");
  expect(m.short_name).toBe("Zach Lifting");
});
