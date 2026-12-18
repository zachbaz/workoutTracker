import { test, expect, open, readState, fakeGitHub, program } from "./helpers.js";

const settings = { token: "github_pat_test", dataRepo: "me/app-data", repo: "me/app", branch: "main" };
const dispatches = (gh) => gh.calls.filter((c) => c.method === "POST" && c.path.endsWith("/dispatches"));

test.describe("Update future workouts", () => {
  test.use({ seed: { settings } });

  test("the card is on the Week and Settings tabs with all three buttons", async ({ page }) => {
    await fakeGitHub(page);
    for (const hash of ["#/", "#/settings"]) {
      await open(page, hash);
      for (const id of ["#u-run", "#u-check", "#u-undo"]) await expect(page.locator(id)).toBeVisible();
    }
  });

  test("starting syncs first, then dispatches the update workflow", async ({ page }) => {
    const gh = await fakeGitHub(page);
    await open(page);
    await page.locator("#u-run").click();
    await expect(page.locator("#umsg")).toContainText("started");
    const order = gh.calls.map((c) => `${c.method} ${c.path}`);
    expect(order.findIndex((c) => c.includes("data/targets.json") && c.startsWith("PUT"))).toBeLessThan(order.findIndex((c) => c.includes("dispatches")));
    expect(dispatches(gh)).toHaveLength(1);
    expect(dispatches(gh)[0].path).toContain("update-plan.yml");
    expect(dispatches(gh)[0].body).toEqual({ ref: "main" });
  });

  test("check status before anything was started says so, with a timestamp", async ({ page }) => {
    await fakeGitHub(page);
    await open(page);
    await page.locator("#u-check").click();
    await expect(page.locator("#umsg")).toContainText("Nothing has been started");
    await expect(page.locator("#umsg")).toContainText("(checked ");
  });

  test("check status walks through waiting, running and finished", async ({ page }) => {
    const gh = await fakeGitHub(page, { files: { "updates/latest.json": { date: "2026-12-18", changed: true, summary: ["Trimmed face pulls"] } } });
    await open(page);
    await page.locator("#u-run").click();
    await expect(page.locator("#umsg")).toContainText("started");

    gh.noRuns = true;
    await page.locator("#u-check").click();
    await expect(page.locator("#umsg")).toContainText("Waiting for the job to start");
    gh.noRuns = false;

    gh.run.status = "in_progress";
    await page.locator("#u-check").click();
    await expect(page.locator("#umsg")).toContainText("Running");

    gh.run.status = "completed"; gh.run.conclusion = "success";
    await page.locator("#u-check").click();
    await expect(page.locator("#umsg")).toContainText("Finished. The new plan is loaded");
    await expect(page.getByText("Trimmed face pulls")).toBeVisible();
    expect((await readState(page)).action.done).toBe(true);
  });

  test("a failed job is reported and nothing is loaded", async ({ page }) => {
    const gh = await fakeGitHub(page);
    await open(page);
    await page.locator("#u-run").click();
    await expect(page.locator("#umsg")).toContainText("started");
    gh.run.status = "completed"; gh.run.conclusion = "failure";
    await page.locator("#u-check").click();
    await expect(page.locator("#umsg")).toContainText('ended with "failure"');
    await expect(page.locator("#umsg")).toContainText("Nothing was changed");
  });

  test("each press of Check status updates the message so it never looks dead", async ({ page }) => {
    const gh = await fakeGitHub(page);
    await open(page);
    await page.locator("#u-run").click();
    await expect(page.locator("#umsg")).toContainText("started");
    gh.run.status = "in_progress";
    await page.locator("#u-check").click();
    const first = await page.locator("#umsg").textContent();
    await page.clock.setFixedTime(new Date("2026-12-18T09:00:07"));
    await page.locator("#u-check").click();
    await expect(page.locator("#umsg")).not.toHaveText(first);
  });

  test("a token without Actions permission explains what to change", async ({ page }) => {
    const gh = await fakeGitHub(page, { dispatchStatus: 403 });
    await open(page);
    await page.locator("#u-run").click();
    await expect(page.locator("#umsg")).toContainText("Actions: Read and write");
    expect(dispatches(gh)).toHaveLength(1);
  });

  test("undo asks first, then dispatches the undo workflow", async ({ page }) => {
    const gh = await fakeGitHub(page);
    let asked = 0;
    page.on("dialog", (d) => { asked++; d.accept(); });
    await open(page);
    await page.locator("#u-undo").click();
    await expect(page.locator("#umsg")).toContainText("started");
    expect(asked).toBe(1);
    expect(dispatches(gh)[0].path).toContain("undo-plan.yml");
  });

  test("cancelling the undo prompt does nothing", async ({ page }) => {
    const gh = await fakeGitHub(page);
    page.on("dialog", (d) => d.dismiss());
    await open(page);
    await page.locator("#u-undo").click();
    expect(dispatches(gh)).toHaveLength(0);
  });

  test("a failed sync stops the update from starting", async ({ page }) => {
    const gh = await fakeGitHub(page, { fail: { all: 404 } });
    await open(page);
    await page.locator("#u-run").click();
    await expect(page.locator("#toast")).toContainText("cannot see");
    expect(dispatches(gh)).toHaveLength(0);
  });
});

test("without a token the update button sends you to Settings", async ({ page }) => {
  await open(page);
  await page.locator("#u-run").click();
  await expect(page).toHaveURL(/#\/settings$/);
});
