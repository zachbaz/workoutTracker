import { test, expect, open, D, liftLog, program } from "./helpers.js";

const bench = program.sessions.upperA.phases[1].find((e) => e.id === "db-bench");
const W = bench.start; // 45 or whatever the plan starts at
const log1 = (sets, note = "") => ({ logs: { [`${D.upperA}_upperA`]: liftLog(D.upperA, "upperA", 1, [{ id: "db-bench", sets, note }]) } });
const sugg = (page) => page.locator('.ex[data-ex="db-bench"] .sugg');
const setW = (page) => page.locator('.ex[data-ex="db-bench"] .set .w').first();

test.describe("weight suggestions", () => {
  test.describe("hit the top of the range on every set", () => {
    test.use({ seed: log1([[W, 10], [W, 10], [W, 10]]) });
    test("goes up by the plan's increment", async ({ page }) => {
      await open(page, `#/s/${D.upperA2}/upperA`);
      await expect(sugg(page)).toContainText(`Today: ${W + bench.inc} lb`);
      await expect(sugg(page)).toContainText(`Last: ${W}x10, ${W}x10, ${W}x10`);
      await expect(setW(page)).toHaveValue(String(W + bench.inc));
    });
  });

  test.describe("in range but not all at the top", () => {
    test.use({ seed: log1([[W, 10], [W, 9], [W, 8]]) });
    test("holds the weight and asks for more reps", async ({ page }) => {
      await open(page, `#/s/${D.upperA2}/upperA`);
      await expect(sugg(page)).toContainText(`Today: ${W} lb`);
      await expect(sugg(page)).toContainText("add a rep or two");
    });
  });

  test.describe("missed the bottom of the range once", () => {
    test.use({ seed: log1([[W, 6], [W, 6], [W, 5]]) });
    test("holds the weight", async ({ page }) => {
      await open(page, `#/s/${D.upperA2}/upperA`);
      await expect(sugg(page)).toContainText(`Today: ${W} lb`);
      await expect(sugg(page)).toContainText("Missed some reps");
    });
  });

  test.describe("missed twice in a row", () => {
    test.use({ seed: { logs: {
      ...log1([[W, 6], [W, 6], [W, 5]]).logs,
      [`${D.upperA2}_upperA`]: liftLog(D.upperA2, "upperA", 2, [{ id: "db-bench", sets: [[W, 6], [W, 6], [W, 6]] }])
    } } });
    test("drops about 7.5% to the nearest step", async ({ page }) => {
      await open(page, `#/s/${D.upperA3}/upperA`);
      const expected = Math.max(0, Math.round((W * 0.925) / bench.inc) * bench.inc);
      await expect(sugg(page)).toContainText(`Today: ${expected} lb`);
      await expect(sugg(page)).toContainText("twice in a row");
    });
  });

  test.describe("a pain note", () => {
    test.use({ seed: log1([[W, 10], [W, 10], [W, 10]], "elbow hurt a bit") });
    test("holds the weight instead of progressing and flags it", async ({ page }) => {
      await open(page, `#/s/${D.upperA2}/upperA`);
      await expect(sugg(page)).toContainText(`Today: ${W} lb`);
      await expect(sugg(page)).toHaveClass(/flag/);
      await expect(sugg(page)).toContainText("discomfort");
    });
  });

  test.describe("a too-easy note", () => {
    test.use({ seed: log1([[W, 9], [W, 9], [W, 8]], "felt too easy") });
    test("nudges the weight up even without hitting the top", async ({ page }) => {
      await open(page, `#/s/${D.upperA2}/upperA`);
      await expect(sugg(page)).toContainText(`Today: ${W + bench.inc} lb`);
      await expect(sugg(page)).toContainText("too easy");
    });
  });

  test.describe("deload week", () => {
    test.use({ seed: log1([[W + 10, 10], [W + 10, 10], [W + 10, 10]]) });
    test("keeps the weight and runs one fewer set", async ({ page }) => {
      await open(page, `#/s/${D.upperA4}/upperA`);
      await expect(page.getByText("(deload)")).toBeVisible();
      await expect(sugg(page)).toContainText(`Today: ${W + 10} lb`);
      await expect(sugg(page)).toContainText("Deload week");
      await expect(page.locator('.ex[data-ex="db-bench"] .set')).toHaveCount(bench.sets - 1);
    });
  });

  test.describe("weight dropped within the session (45 / 35 / 25)", () => {
    test.use({ seed: log1([[W, 10], [W - 10, 10], [W - 20, 10]], "Had to go down in weight") });
    test("anchors to the middle weight instead of the first set", async ({ page }) => {
      await open(page, `#/s/${D.upperA2}/upperA`);
      await expect(sugg(page)).toContainText(`Today: ${W - 10} lb`);
      await expect(sugg(page)).not.toContainText(`Today: ${W} lb`);
    });
  });

  test.describe("most sets done at a lighter weight than the first (7.5 / 2.5 / 2.5)", () => {
    test.use({ seed: { logs: { [`${D.upperA}_upperA`]: liftLog(D.upperA, "upperA", 1, [{ id: "lat-raise", reps: [12, 15], sets: [[7.5, 8], [2.5, 12], [2.5, 10]] }]) } } });
    test("uses the weight most sets were done at", async ({ page }) => {
      await open(page, `#/s/${D.upperA2}/upperA`);
      await expect(page.locator('.ex[data-ex="lat-raise"] .sugg')).toContainText("Today: 2.5 lb");
    });
  });

  test.describe("rising weights still use the heaviest set", () => {
    test.use({ seed: log1([[W - 10, 10], [W, 10], [W + 5, 10]]) });
    test("keeps the old behaviour", async ({ page }) => {
      await open(page, `#/s/${D.upperA2}/upperA`);
      await expect(sugg(page)).toContainText(`Today: ${W + 5} lb`);
    });
  });

  test.describe("a too-heavy note", () => {
    test.use({ seed: log1([[W, 9], [W, 8], [W, 8]], "that was too heavy, form broke down") });
    test("holds the weight", async ({ page }) => {
      await open(page, `#/s/${D.upperA2}/upperA`);
      await expect(sugg(page)).toContainText(`Today: ${W} lb`);
      await expect(sugg(page)).toContainText("too heavy");
    });
  });

  test("a fresh bodyweight exercise asks you to beat your reps rather than showing a weight", async ({ page }) => {
    const bw = Object.values(program.sessions).filter((s) => s.type === "lift").flatMap((s) => s.phases[1]).find((e) => e.kind === "bw");
    test.skip(!bw, "no bodyweight exercise in the plan");
    const key = Object.entries(program.sessions).find(([, s]) => s.type === "lift" && s.phases[1].some((e) => e.id === bw.id))[0];
    const date = { upperA: D.upperA, lowerA: D.lowerA, upperB: D.upperB, lowerB: D.lowerB }[key];
    await open(page, `#/s/${date}/${key}`);
    await expect(page.locator(`.ex[data-ex="${bw.id}"] .sugg`)).toContainText(/Today|Bodyweight/);
  });
});

test.describe("plan updates (overrides)", () => {
  const base = program.sessions.upperA.phases[1];
  const swapped = base.map((e) => (e.id === "db-bench" ? { ...e, id: "machine-press", name: "Machine chest press", start: 50 } : e));
  test.describe("a saved override for week 2", () => {
    test.use({ seed: { overrides: { rev: 1, weeks: { 2: { upperA: { note: "Swapped for the elbow", exercises: swapped } } } } } });
    test("replaces that week's exercises and shows the reason", async ({ page }) => {
      await open(page, `#/s/${D.upperA2}/upperA`);
      await expect(page.locator(".exname").first()).toHaveText("Machine chest press");
      await expect(page.getByText("Plan update: Swapped for the elbow")).toBeVisible();
      await expect(page.locator('.ex[data-ex="machine-press"] .sugg')).toContainText("Today: 50 lb");
    });
    test("leaves other weeks on the base plan", async ({ page }) => {
      await open(page, `#/s/${D.upperA}/upperA`);
      await expect(page.locator(".exname").first()).toHaveText(base[0].name);
      await open(page, `#/s/${D.upperA3}/upperA`);
      await expect(page.locator(".exname").first()).toHaveText(base[0].name);
    });
    test("logging works on an exercise that was added by an update", async ({ page }) => {
      await open(page, `#/s/${D.upperA2}/upperA`);
      await page.locator('.ex[data-ex="machine-press"] .r').first().fill("9");
      await page.reload();
      await expect(page.locator('.ex[data-ex="machine-press"] .r').first()).toHaveValue("9");
    });
  });

  test.describe("a pinned weight", () => {
    test.use({ seed: { overrides: { rev: 1, weeks: { 2: { upperA: { note: "x", exercises: base.map((e) => (e.id === "db-bench" ? { ...e, force: 40, forceWhy: "Pinned for the elbow." } : e)) } } } } } });
    test("force wins over progression", async ({ page }) => {
      await open(page, `#/s/${D.upperA2}/upperA`);
      await expect(page.locator('.ex[data-ex="db-bench"] .sugg')).toContainText("Today: 40 lb");
      await expect(page.locator('.ex[data-ex="db-bench"] .sugg')).toContainText("Pinned for the elbow.");
    });
  });

  test.describe("an override on an existing log keeps older logged exercises", () => {
    test.use({ seed: { overrides: { rev: 1, weeks: { 1: { upperA: { note: "x", exercises: swapped } } } },
      logs: { [`${D.upperA}_upperA`]: liftLog(D.upperA, "upperA", 1, [{ id: "db-bench", sets: [[45, 8]] }]) } } });
    test("does not crash", async ({ page }) => {
      await open(page, `#/s/${D.upperA}/upperA`);
      await expect(page.locator("h1")).toHaveText("Upper A");
      await page.locator('.ex[data-ex="machine-press"] .r').first().fill("8");
      await expect(page.locator("#badge")).toHaveText("1");
    });
  });
});
