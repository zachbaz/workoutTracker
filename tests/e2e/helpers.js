import { test as base, expect } from "@playwright/test";
import { readFileSync } from "node:fs";

export const KEY = "workoutTracker.v1";
export const program = JSON.parse(readFileSync(new URL("../../docs/program.json", import.meta.url), "utf8"));
export const NOW = "2026-12-18T09:00:00"; // a Friday; the program starts today
export const START = "2026-12-18";

// Dates in the plan when it starts on START (day 1 = Upper A).
export const D = {
  upperA: "2026-12-18", runTue: "2026-12-19", lowerA: "2026-12-20", runThu: "2026-12-21",
  upperB: "2026-12-22", lowerB: "2026-12-23", rest: "2026-12-24",
  upperA2: "2026-12-25", upperA3: "2027-01-01", upperA4: "2027-01-08" // weeks 2, 3, 4 (week 4 is a deload)
};

export const liftLog = (date, key, week, exercises, extra = {}) => ({
  id: `${date}_${key}`, date, week, key, name: key, type: "lift", note: "", done: true, updatedAt: "2026-12-18T10:00:00.000Z",
  exercises: exercises.map((e) => ({ id: e.id, name: e.id, planned: e.planned ?? 3, reps: e.reps ?? [8, 10], note: e.note || "", sets: e.sets.map(([w, r]) => ({ w: String(w), r: String(r) })) })),
  ...extra
});

// The test: a page with the clock fixed and (optionally) saved app state before the app loads.
export const test = base.extend({
  seed: [undefined, { option: true }],
  page: async ({ page, seed }, use) => {
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    page.on("console", (m) => { if (m.type() === "error" && !/Failed to load resource/.test(m.text())) errors.push(m.text()); });
    await page.clock.setFixedTime(new Date(NOW));
    await page.addInitScript(([key, patch, start]) => {
      if (localStorage.getItem(key)) return; // keep state across reloads inside a test
      const s = Object.assign({ settings: { startDate: start, branch: "main", token: "", repo: "", dataRepo: "" } }, patch || {});
      if (patch && patch.settings) s.settings = Object.assign({ startDate: start, branch: "main", token: "", repo: "", dataRepo: "" }, patch.settings);
      localStorage.setItem(key, JSON.stringify(s));
    }, [KEY, seed, START]);
    await use(page);
    expect(errors, "no JavaScript errors in the page").toEqual([]);
  }
});
export { expect };

export const readState = (page) => page.evaluate((k) => JSON.parse(localStorage.getItem(k)), KEY);
export const open = async (page, hash = "#/") => { await page.goto(`/${hash}`); await expect(page.locator("#app")).not.toContainText("Loading..."); };

// A fake GitHub: an in-memory data repo behind api.github.com, recording every call.
export async function fakeGitHub(page, opts = {}) {
  const files = new Map(Object.entries(opts.files || {}).map(([p, c]) => [p, { content: typeof c === "string" ? c : JSON.stringify(c), sha: `sha-${p}` }]));
  const calls = [];
  let n = 0;
  const run = { status: "queued", conclusion: null, created_at: new Date(NOW).toISOString(), html_url: "https://github.com/x/y/actions/runs/1" };
  const api = { files, calls, run, fail: opts.fail || {}, dispatchStatus: opts.dispatchStatus ?? 204 };
  const b64 = (s) => Buffer.from(s, "utf8").toString("base64");
  await page.route("https://api.github.com/**", async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    const m = url.pathname.match(/^\/repos\/([^/]+\/[^/]+)(\/.*)?$/);
    const sub = (m && m[2]) || "";
    const method = req.method();
    const json = (status, body) => route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) });
    calls.push({ method, path: sub, body: req.postData() ? safeJSON(req.postData()) : null });
    if (opts.offline) return route.abort("failed");
    if (api.fail.all) return json(api.fail.all, { message: "forced failure" });
    if (sub === "") return json(200, { permissions: { push: opts.readOnly ? false : true } });
    let c = sub.match(/^\/contents\/(.+)$/);
    if (c) {
      const p = decodeURIComponent(c[1]);
      if (method === "PUT") {
        if (api.fail.put) return json(api.fail.put, { message: "forced put failure" });
        const body = safeJSON(req.postData());
        const cur = files.get(p);
        if (cur && body.sha !== cur.sha) return json(409, { message: `${p} does not match ${cur.sha}` });
        const sha = `sha-${++n}-${p}`;
        files.set(p, { content: Buffer.from(body.content, "base64").toString("utf8"), sha });
        return json(200, { content: { sha } });
      }
      if (files.has(p)) { const f = files.get(p); return json(200, { sha: f.sha, content: b64(f.content), name: p.split("/").pop(), path: p }); }
      const dir = [...files.entries()].filter(([fp]) => fp.startsWith(`${p}/`)).map(([fp, f]) => ({ name: fp.slice(p.length + 1), path: fp, sha: f.sha, type: "file" }));
      if (dir.length) return json(200, dir);
      return json(404, { message: "Not Found" });
    }
    if (sub.startsWith("/actions/workflows/") && sub.endsWith("/dispatches") && method === "POST") {
      if (api.dispatchStatus !== 204) return json(api.dispatchStatus, { message: "forced" });
      return route.fulfill({ status: 204 });
    }
    if (sub.startsWith("/actions/workflows/") && sub.includes("/runs")) return json(200, { workflow_runs: api.noRuns ? [] : [run] });
    return json(404, { message: "unhandled in test" });
  });
  return api;
}
const safeJSON = (s) => { try { return JSON.parse(s); } catch { return null; } };
export const decode = (file) => JSON.parse(file.content);
