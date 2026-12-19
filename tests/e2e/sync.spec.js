import { test, expect, open, readState, fakeGitHub, decode, D, liftLog, program } from "./helpers.js";

const settings = { token: "github_pat_test", dataRepo: "me/app-data", repo: "me/app", branch: "main" };
const logA = liftLog(D.upperA, "upperA", 1, [{ id: "db-bench", sets: [[45, 8], [45, 8], [45, 7]], note: "Pref: heavier pressing" }], { done: false, updatedAt: "2026-12-18T10:00:00.000Z", warm: { items: [{ name: "5 min easy cardio", done: true }], note: "pushups were hard" } });
const seed = { settings, logs: { [logA.id]: logA } };

test.describe("sync", () => {
  test.use({ seed });

  test("pushes unsynced logs and the computed targets", async ({ page }) => {
    const gh = await fakeGitHub(page);
    await open(page);
    await expect(page.locator("#badge")).toHaveText("1");
    await page.locator("#syncbtn").click();
    await expect(page.locator("#toast")).toContainText("Synced: 1 sent, 0 received");
    await expect(page.locator("#badge")).toBeHidden();
    expect(decode(gh.files.get(`data/logs/${logA.id}.json`)).exercises[0].sets).toHaveLength(3);
    const targets = decode(gh.files.get("data/targets.json"));
    expect(targets.currentWeek).toBe(1);
    expect(targets.planVersion).toBe(program.version);
    expect(Object.keys(targets.targets).every((k) => /^(upperA|lowerA|upperB|lowerB)\//.test(k))).toBe(true);
    expect(targets.targets["upperA/db-bench"]).toMatchObject({ target: "3x8-10" });
    expect(targets.preferenceNotes.map((n) => n.note)).toEqual(["Pref: heavier pressing"]);
    expect(targets.recentNotes.map((n) => n.note)).toContain("pushups were hard");
    expect(targets.recentNotes.length).toBe(2);
  });

  test("does not resend logs that are already synced", async ({ page }) => {
    const gh = await fakeGitHub(page);
    await open(page);
    await page.locator("#syncbtn").click();
    await expect(page.locator("#toast")).toContainText("1 sent");
    const puts = () => gh.calls.filter((c) => c.method === "PUT" && c.path.includes("data/logs/")).length;
    expect(puts()).toBe(1);
    await page.locator("#syncbtn").click();
    await expect(page.locator("#toast")).toContainText("0 sent");
    expect(puts()).toBe(1);
  });

  test("an edit after syncing makes the log unsynced again and the update is sent", async ({ page }) => {
    const gh = await fakeGitHub(page);
    await open(page, `#/s/${D.upperA}/upperA`);
    await page.locator("#syncbtn").click();
    await expect(page.locator("#badge")).toBeHidden();
    await page.locator('.ex[data-ex="db-bench"] .r').nth(2).fill("9");
    await expect(page.locator("#badge")).toHaveText("1");
    await page.locator("#syncbtn").click();
    await expect(page.locator("#badge")).toBeHidden();
    expect(decode(gh.files.get(`data/logs/${logA.id}.json`)).exercises[0].sets[2].r).toBe("9");
  });

  test("pulls logs that only exist on GitHub (e.g. from another device)", async ({ page }) => {
    const remote = liftLog(D.lowerA, "lowerA", 1, [{ id: "trap-dl", sets: [[135, 5]] }]);
    await fakeGitHub(page, { files: { [`data/logs/${remote.id}.json`]: remote } });
    await open(page);
    await page.locator("#syncbtn").click();
    await expect(page.locator("#toast")).toContainText("1 received");
    expect((await readState(page)).logs[remote.id]).toBeTruthy();
  });

  test("a newer remote copy wins, an older one does not overwrite local work", async ({ page }) => {
    const newer = { ...logA, note: "from other device", updatedAt: "2026-12-19T10:00:00.000Z" };
    await fakeGitHub(page, { files: { [`data/logs/${logA.id}.json`]: newer } });
    await open(page);
    await page.locator("#syncbtn").click();
    await expect(page.locator("#toast")).toContainText("1 received");
    expect((await readState(page)).logs[logA.id].note).toBe("from other device");
  });

  test("a stale file sha (409) is retried with the latest sha", async ({ page }) => {
    const gh = await fakeGitHub(page, { files: { "data/targets.json": { old: true } } });
    await open(page);
    await page.locator("#syncbtn").click();
    await expect(page.locator("#toast")).toContainText("Synced");
    expect(decode(gh.files.get("data/targets.json")).currentWeek).toBe(1);
  });

  test("loads plan edits and the last update summary", async ({ page }) => {
    const overrides = { rev: 3, weeks: { 2: { upperA: { note: "from the job", exercises: program.sessions.upperA.phases[1] } } } };
    await fakeGitHub(page, { files: { "plan/overrides.json": overrides, "updates/latest.json": { date: "2026-12-30", changed: true, summary: ["Swapped bench for week 2"] } } });
    await open(page);
    await page.locator("#syncbtn").click();
    await expect(page.locator("#toast")).toContainText("Plan edits loaded");
    await expect(page.getByText("Swapped bench for week 2")).toBeVisible();
    await open(page, `#/s/${D.upperA2}/upperA`);
    await expect(page.getByText("Plan update: from the job")).toBeVisible();
  });

  test("an older overrides file never replaces a newer one", async ({ page }) => {
    await page.addInitScript(() => {
      const k = "workoutTracker.v1"; const s = JSON.parse(localStorage.getItem(k));
      if (!s.overrides) { s.overrides = { rev: 5, weeks: {} }; localStorage.setItem(k, JSON.stringify(s)); }
    });
    await fakeGitHub(page, { files: { "plan/overrides.json": { rev: 2, weeks: { 2: { upperA: { note: "old", exercises: program.sessions.upperA.phases[1] } } } } } });
    await open(page);
    await page.locator("#syncbtn").click();
    await expect(page.locator("#toast")).toContainText("Synced");
    expect((await readState(page)).overrides.rev).toBe(5);
  });

  test("works when the data repo has no logs folder yet", async ({ page }) => {
    await fakeGitHub(page, { files: {} });
    await open(page);
    await page.locator("#syncbtn").click();
    await expect(page.locator("#toast")).toContainText("Synced: 1 sent, 0 received");
  });

  test("a read-only token explains how to fix it", async ({ page }) => {
    await fakeGitHub(page, { readOnly: true });
    await open(page);
    await page.locator("#syncbtn").click();
    await expect(page.locator("#toast")).toContainText("read-only");
    await expect(page.locator("#badge")).toHaveText("1");
  });

  test("a 404 on the data repo points at the repo name and token access", async ({ page }) => {
    await fakeGitHub(page, { fail: { all: 404 } });
    await open(page);
    await page.locator("#syncbtn").click();
    await expect(page.locator("#toast")).toContainText("cannot see");
    await expect(page.locator("#toast")).toContainText("me/app-data");
  });

  test("a rejected token (401) says so", async ({ page }) => {
    await fakeGitHub(page, { fail: { all: 401 } });
    await open(page);
    await page.locator("#syncbtn").click();
    await expect(page.locator("#toast")).toContainText("rejected the token");
  });

  test("a write failure keeps the log marked unsynced", async ({ page }) => {
    await fakeGitHub(page, { fail: { put: 500 } });
    await open(page);
    await page.locator("#syncbtn").click();
    await expect(page.locator("#toast")).toContainText("500");
    await expect(page.locator("#badge")).toHaveText("1");
  });

  test("going offline gives a plain message and loses nothing", async ({ page }) => {
    await fakeGitHub(page, { offline: true });
    await open(page);
    await page.locator("#syncbtn").click();
    await expect(page.locator("#toast")).toContainText("Offline");
    await expect(page.locator("#badge")).toHaveText("1");
    await expect(page.locator("#syncbtn")).not.toHaveClass(/spin/);
  });

  test("Sync now in Settings reports the result inline", async ({ page }) => {
    await fakeGitHub(page);
    await open(page, "#/settings");
    await page.getByRole("button", { name: "Sync now" }).click();
    await expect(page.locator("#syncmsg")).toContainText("Synced: 1 sent");
  });
});

test.describe("sync without setup", () => {
  test("no token sends you to Settings", async ({ page }) => {
    await open(page);
    await page.locator("#syncbtn").click();
    await expect(page).toHaveURL(/#\/settings$/);
    await expect(page.locator("#toast")).toContainText("Add your data repo and token");
  });
});
