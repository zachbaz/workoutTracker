import { test, expect, open, readState, D, liftLog } from "./helpers.js";

const seed = { settings: { token: "github_pat_test", dataRepo: "me/app-data", repo: "me/app" }, logs: { [`${D.upperA}_upperA`]: liftLog(D.upperA, "upperA", 1, [{ id: "db-bench", sets: [[45, 8]] }]) } };

test.describe("settings", () => {
  test("Iron is the default look and the picker lists all four", async ({ page }) => {
    await open(page, "#/settings");
    await expect(page.locator("html")).toHaveAttribute("data-look", "iron");
    expect(await page.locator("#s-look option").allTextContents()).toEqual(["Iron (default)", "Classic", "Clean", "Ember"]);
    await expect(page.locator("#s-look")).toHaveValue("iron");
  });

  test("changing the look applies right away and is remembered", async ({ page }) => {
    await open(page, "#/settings");
    await page.locator("#s-look").selectOption("clean");
    await expect(page.locator("html")).toHaveAttribute("data-look", "clean");
    await page.reload();
    await expect(page.locator("html")).toHaveAttribute("data-look", "clean");
    await page.locator("#s-look").selectOption("classic");
    await expect(page.locator("html")).not.toHaveAttribute("data-look", /.+/);
    await page.locator("#s-look").selectOption("ember");
    await expect(page.locator("html")).toHaveAttribute("data-look", "ember");
  });

  test("each look changes the accent colour", async ({ page }) => {
    await open(page, "#/settings");
    const accent = () => page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue("--accent").trim());
    const seen = new Set();
    for (const l of ["iron", "classic", "clean", "ember"]) { await page.locator("#s-look").selectOption(l); seen.add(await accent()); }
    expect(seen.size).toBe(4);
    await page.locator("#s-look").selectOption("iron");
    expect(await accent()).toBe("#ff3b3b");
  });

  test("saving stores the repo, branch, token and start date", async ({ page }) => {
    await open(page, "#/settings");
    await page.locator("#s-repo").fill("me/app");
    await page.locator("#s-data").fill("me/app-data");
    await page.locator("#s-branch").fill("");
    await page.locator("#s-token").fill("github_pat_x");
    await page.locator("#s-start").fill("2026-12-21");
    await page.getByRole("button", { name: "Save settings" }).click();
    await expect(page.locator("#toast")).toContainText("Settings saved");
    const s = (await readState(page)).settings;
    expect(s).toMatchObject({ repo: "me/app", dataRepo: "me/app-data", branch: "main", token: "github_pat_x", startDate: "2026-12-21" });
  });

  test("changing the start date re-plans the weeks around the new weekday", async ({ page }) => {
    await open(page, "#/settings");
    await page.locator("#s-start").fill("2026-12-21"); // a Monday
    await page.getByRole("button", { name: "Save settings" }).click();
    await page.locator("nav a", { hasText: "Week" }).click();
    expect(await page.locator("a.card.day .dow b").allTextContents()).toEqual(["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"]);
    await expect(page.locator("a.card.day").first()).toContainText("Upper A");
  });

  test.describe("with saved data", () => {
    test.use({ seed });
    test("Clear logs keeps settings and token but removes logs", async ({ page }) => {
      page.on("dialog", (d) => d.accept());
      await open(page, "#/settings");
      await expect(page.getByText("1 unsynced log")).toBeVisible();
      await page.getByRole("button", { name: /Clear logs on this device/ }).click();
      await expect(page.getByText("0 unsynced logs")).toBeVisible();
      const s = await readState(page);
      expect(s.logs).toEqual({});
      expect(s.settings.token).toBe("github_pat_test");
      expect(s.settings.dataRepo).toBe("me/app-data");
    });

    test("Clear logs does nothing if you cancel", async ({ page }) => {
      page.on("dialog", (d) => d.dismiss());
      await open(page, "#/settings");
      await page.getByRole("button", { name: /Clear logs on this device/ }).click();
      expect(Object.keys((await readState(page)).logs)).toHaveLength(1);
    });

    test("Erase everything resets settings too", async ({ page }) => {
      page.on("dialog", (d) => d.accept());
      await open(page, "#/settings");
      await page.getByRole("button", { name: "Erase everything on this device" }).click();
      await expect(page.locator("#s-token")).toHaveValue("");
      await expect(page.locator("#s-data")).toHaveValue("");
    });
  });

  test("the token field is a password field", async ({ page }) => {
    await open(page, "#/settings");
    await expect(page.locator("#s-token")).toHaveAttribute("type", "password");
  });
});

test.describe("progress tab", () => {
  test("is empty before anything is logged", async ({ page }) => {
    await open(page, "#/progress");
    await expect(page.getByText("Log a workout and your lifts show up here")).toBeVisible();
  });

  test.describe("with a logged lift", () => {
    test.use({ seed });
    test("lists the lift with its last sets and the next target", async ({ page }) => {
      await open(page, "#/progress");
      const card = page.locator(".card", { hasText: "db-bench" });
      await expect(card).toContainText("1 session");
      await expect(card).toContainText("45x8");
      await expect(card).toContainText("Next:");
    });
    test("copy summary button copies a readable log", async ({ page, context }) => {
      await context.grantPermissions(["clipboard-read", "clipboard-write"]);
      await open(page, "#/progress");
      await page.getByRole("button", { name: "Copy last 7 days for Claude" }).click();
      await expect(page.locator("#toast")).toContainText("Copied");
      const text = await page.evaluate(() => navigator.clipboard.readText());
      expect(text).toContain("Workout log, last 7 days");
      expect(text).toContain("db-bench: 45x8");
    });
  });
});
