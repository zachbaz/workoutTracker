import { test, expect, open, readState, D, program } from "./helpers.js";

const bench = program.sessions.upperA.phases[1].find((e) => e.id === "db-bench");
const ex = (page, id) => page.locator(`.ex[data-ex="${id}"]`);

test.describe("logging a lift session", () => {
  test("shows exercises in plan order with targets, and the warm-up is open by default", async ({ page }) => {
    await open(page, `#/s/${D.upperA}/upperA`);
    const names = await page.locator(".exname").allTextContents();
    expect(names).toEqual(program.sessions.upperA.phases[1].map((e) => e.name));
    await expect(page.locator(".ex").first()).toContainText("3 x 8-10");
    const warm = page.locator("details.warm");
    await expect(warm).toHaveAttribute("open", "");
    await expect(warm.locator(".check").first()).toBeVisible();
    await warm.locator("summary").click(); // can still be collapsed
    await expect(warm.locator(".check").first()).toBeHidden();
  });

  test("supersets are grouped and labelled, at most two pairs per lift day", async ({ page }) => {
    await open(page, `#/s/${D.upperA}/upperA`);
    const groups = await page.locator(".ss").count();
    expect(groups).toBeGreaterThan(0);
    expect(groups).toBeLessThanOrEqual(2);
    await expect(page.locator(".sslabel").first()).toContainText("Superset");
  });

  test("starting weight is pre-filled on a fresh exercise", async ({ page }) => {
    await open(page, `#/s/${D.upperA}/upperA`);
    await expect(ex(page, "db-bench").locator(".set .w").first()).toHaveValue(String(bench.start));
    await expect(ex(page, "db-bench").locator(".sugg")).toContainText(`Today: ${bench.start} lb`);
  });

  test("Hit button fills the top rep count and marks the set green", async ({ page }) => {
    await open(page, `#/s/${D.upperA}/upperA`);
    const row = ex(page, "db-bench").locator(".set").first();
    await row.getByRole("button", { name: "Hit 10" }).click();
    await expect(row.locator(".r")).toHaveValue("10");
    await expect(row).toHaveClass(/ok/);
  });

  test("set colours: top of range ok, inside range mid, below range miss", async ({ page }) => {
    await open(page, `#/s/${D.upperA}/upperA`);
    const rows = ex(page, "db-bench").locator(".set");
    await rows.nth(0).locator(".r").fill("10");
    await rows.nth(1).locator(".r").fill("8");
    await rows.nth(2).locator(".r").fill("5");
    await expect(rows.nth(0)).toHaveClass(/\bok\b/);
    await expect(rows.nth(1)).toHaveClass(/\bmid\b/);
    await expect(rows.nth(2)).toHaveClass(/\bmiss\b/);
    await rows.nth(2).locator(".r").fill("");
    await expect(rows.nth(2)).not.toHaveClass(/miss|mid|ok/);
  });

  test("weights and reps are saved, survive a reload, and count as unsynced", async ({ page }) => {
    await open(page, `#/s/${D.upperA}/upperA`);
    const rows = ex(page, "db-bench").locator(".set");
    await rows.nth(0).locator(".w").fill("57.5");
    await rows.nth(0).locator(".r").fill("9");
    await expect(page.locator("#badge")).toHaveText("1");
    await page.reload();
    await expect(page.locator("#app h1")).toHaveText("Upper A");
    await expect(rows.nth(0).locator(".w")).toHaveValue("57.5");
    await expect(rows.nth(0).locator(".r")).toHaveValue("9");
    const log = (await readState(page)).logs[`${D.upperA}_upperA`];
    expect(log.exercises.find((e) => e.id === "db-bench").sets[0]).toEqual({ w: "57.5", r: "9" });
    expect(log.week).toBe(1);
  });

  test("add set appends a row that copies the last weight", async ({ page }) => {
    await open(page, `#/s/${D.upperA}/upperA`);
    const e = ex(page, "db-bench");
    await e.locator(".set .w").nth(2).fill("62");
    await e.getByRole("button", { name: "+ Add set" }).click();
    await expect(e.locator(".set")).toHaveCount(4);
    await expect(e.locator(".set .w").nth(3)).toHaveValue("62");
  });

  test("exercise notes and session notes are saved", async ({ page }) => {
    await open(page, `#/s/${D.upperA}/upperA`);
    await ex(page, "db-bench").locator(".exnote").fill("felt easy");
    await page.locator(".snote").fill("Pref: more arms");
    await page.reload();
    await expect(ex(page, "db-bench").locator(".exnote")).toHaveValue("felt easy");
    await expect(page.locator(".snote")).toHaveValue("Pref: more arms");
  });

  test("mark complete toggles, shows a toast, and ticks the day and week views", async ({ page }) => {
    await open(page, `#/s/${D.upperA}/upperA`);
    const btn = page.locator(".finish");
    await expect(btn).toHaveText("Mark session complete");
    await btn.click();
    await expect(btn).toHaveText("Marked complete (tap to undo)");
    await expect(page.locator("#toast")).toContainText("Session complete");
    await page.locator("a.back").click();
    await expect(page.locator("a.card.session", { hasText: "Upper A" })).toHaveClass(/done/);
    await page.locator("a.back").click();
    await expect(page.locator("a.card.day").first().locator(".chip.done")).toContainText("Upper A");
    await page.goBack(); await page.goBack();
    await page.locator(".finish").click();
    await expect(page.locator(".finish")).toHaveText("Mark session complete");
  });

  test("day view counts logged exercises", async ({ page }) => {
    await open(page, `#/s/${D.upperA}/upperA`);
    await ex(page, "db-bench").locator(".r").first().fill("8");
    await page.locator("a.back").click();
    await expect(page.locator("a.card.session", { hasText: "Upper A" })).toContainText(`1/${program.sessions.upperA.phases[1].length} exercises logged`);
  });
});

test.describe("checklists", () => {
  test("stretch list shows a few suggestions and a purpose under every stretch", async ({ page }) => {
    await open(page, `#/s/${D.lowerA}/stretch`);
    const items = page.locator(".check");
    expect(await items.count()).toBe(program.sessions.stretch.phases[1].length);
    for (let i = 0; i < (await items.count()); i++) {
      const sub = items.nth(i).locator(".muted.small");
      await expect(sub).toBeVisible();
      expect((await sub.textContent()).length).toBeGreaterThan(25);
      await expect(items.nth(i).locator(".why")).toContainText("For:");
    }
    await expect(items.first()).toContainText("Hip flexors");
  });

  test("ticking items saves, strikes the row, and survives a reload", async ({ page }) => {
    await open(page, `#/s/${D.upperA}/stretch`);
    const first = page.locator(".check").first();
    await first.locator("input").check();
    await expect(first).toHaveClass(/done/);
    await page.reload();
    await expect(page.locator(".check").first().locator("input")).toBeChecked();
    await page.locator("a.back").click();
    await expect(page.locator("a.card.session", { hasText: "Stretch" })).toContainText("1/");
    await page.goBack();
    await page.locator(".check").first().locator("input").uncheck();
    await expect(page.locator(".check").first()).not.toHaveClass(/done/);
  });

  test("golf block and home block open", async ({ page }) => {
    await open(page, `#/s/${D.upperA}/golf`);
    await expect(page.locator("h1")).toHaveText("Golf block");
    await expect(page.locator(".check").first()).toContainText("Pallof");
    await open(page, `#/s/${D.runThu}/home`);
    await expect(page.locator(".check").first()).toContainText("Pull-ups");
  });
});

test.describe("runs", () => {
  test("shows the plan and calculates pace from distance and time", async ({ page }) => {
    await open(page, `#/s/${D.runTue}/runTue`);
    await expect(page.locator(".card.pad").first()).toContainText("easy");
    await page.locator("#rdist").fill("3");
    await page.locator("#rtime").fill("30:00");
    await expect(page.locator("#pace")).toHaveText("10:00 /mi");
    await page.locator("#rtime").fill("27:30");
    await expect(page.locator("#pace")).toHaveText("9:10 /mi");
    await page.reload();
    await expect(page.locator("#rdist")).toHaveValue("3");
    await expect(page.locator("#rtime")).toHaveValue("27:30");
  });

  test("pace stays blank until both fields make sense", async ({ page }) => {
    await open(page, `#/s/${D.runTue}/runTue`);
    await page.locator("#rtime").fill("30:00");
    await expect(page.locator("#pace")).toHaveText("");
  });
});

test.describe("dev notes: weight carry-over", () => {
  test("changing a set's weight updates the sets still to do, but not logged ones", async ({ page }) => {
    await open(page, `#/s/${D.upperA}/upperA`);
    const w = page.locator('.ex[data-ex="db-bench"] .set .w');
    const r = page.locator('.ex[data-ex="db-bench"] .set .r');
    await w.nth(0).fill("50");
    await r.nth(0).fill("10");
    await expect(w.nth(1)).toHaveValue("50");
    await expect(w.nth(2)).toHaveValue("50");
    await r.nth(1).fill("9"); // set 2 is now logged
    await w.nth(0).fill("55");
    await expect(w.nth(1)).toHaveValue("50"); // logged set keeps its weight
    await expect(w.nth(2)).toHaveValue("55"); // remaining set follows
    await page.reload();
    await expect(w.nth(2)).toHaveValue("55");
  });

  test("it only carries forward, never back, and stays within that exercise", async ({ page }) => {
    await open(page, `#/s/${D.upperA}/upperA`);
    const bw = page.locator('.ex[data-ex="db-bench"] .set .w');
    const row = page.locator('.ex[data-ex="sa-cable-row"] .set .w');
    const rowBefore = await row.nth(0).inputValue();
    await bw.nth(1).fill("52.5");
    await expect(bw.nth(2)).toHaveValue("52.5");
    await expect(bw.nth(0)).toHaveValue("45");
    await expect(row.nth(0)).toHaveValue(rowBefore);
  });
});

test.describe("warm-up checklist", () => {
  test("each warm-up item can be ticked, shows what it is for, and is saved", async ({ page }) => {
    await open(page, `#/s/${D.upperA}/upperA`);
    const items = page.locator('details.warm .check');
    expect(await items.count()).toBe(program.sessions.upperA.warmup.length);
    await expect(items.first().locator(".why")).toContainText("For:");
    await expect(page.locator("details.warm summary")).toContainText(`0/${program.sessions.upperA.warmup.length}`);
    await items.nth(0).locator("input").check();
    await items.nth(1).locator("input").check();
    await expect(page.locator("details.warm summary")).toContainText(`2/${program.sessions.upperA.warmup.length}`);
    await expect(items.nth(0)).toHaveClass(/done/);
    await page.reload();
    await expect(page.locator('details.warm .check input:checked')).toHaveCount(2);
    const log = (await readState(page)).logs[`${D.upperA}_upperA`];
    expect(log.warm.items.filter((x) => x.done)).toHaveLength(2);
  });

  test("warm-up ticks do not mix up with exercise sets or the unsynced count of other logs", async ({ page }) => {
    await open(page, `#/s/${D.upperA}/upperA`);
    await page.locator('details.warm .check').first().locator("input").check();
    await expect(page.locator("#badge")).toHaveText("1");
    await expect(page.locator(".exname").first()).toHaveText(program.sessions.upperA.phases[1][0].name);
  });

  test("the warm-up has its own notes box that is saved", async ({ page }) => {
    await open(page, `#/s/${D.upperA}/upperA`);
    await page.locator(".wnote").fill("shoulder felt tight, did extra cuff work");
    await page.reload();
    await expect(page.locator(".wnote")).toHaveValue("shoulder felt tight, did extra cuff work");
  });

  test("the first upper-body warm-up push-up plus is a light volume", async () => {
    const pp = program.sessions.upperA.warmup.find((w) => /push-up plus/i.test(w.name));
    expect(pp.detail).toMatch(/2 x 5/);
  });
});

test.describe("what each exercise is for", () => {
  for (const [key, date] of [["golf", D.upperA], ["coreA", D.lowerA], ["coreB", D.upperB], ["coreC", D.lowerB], ["home", D.runThu], ["preRound", D.runThu]]) {
    test(`${key} shows a purpose on every item`, async ({ page }) => {
      await open(page, `#/s/${date}/${key}`);
      const rows = page.locator(".check");
      for (let i = 0; i < (await rows.count()); i++) await expect(rows.nth(i).locator(".why")).toContainText("For:");
    });
  }
  test("the golf block explains the half-kneeling Pallof press", async ({ page }) => {
    await open(page, `#/s/${D.upperA}/golf`);
    await expect(page.locator(".check", { hasText: "Half-kneeling Pallof press" }).locator(".why")).toContainText("obliques");
  });
});
