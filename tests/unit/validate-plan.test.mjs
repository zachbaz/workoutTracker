import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, writeFileSync, mkdtempSync, mkdirSync, rmSync } from "node:fs";
import { spawnSync, execFileSync } from "node:child_process";
import { tmpdir } from "node:os";
import path from "node:path";

const root = path.join(import.meta.dirname, "..", "..");
const program = JSON.parse(readFileSync(path.join(root, "docs/program.json"), "utf8"));
const base = () => JSON.parse(JSON.stringify(program.sessions.upperA.phases[1]));

function dataRepo({ overrides, targets = { currentWeek: 1 }, logs = {}, previous } = {}) {
  const dir = mkdtempSync(path.join(tmpdir(), "data-"));
  mkdirSync(path.join(dir, "plan"), { recursive: true });
  mkdirSync(path.join(dir, "data/logs"), { recursive: true });
  writeFileSync(path.join(dir, "data/targets.json"), JSON.stringify(targets));
  for (const [n, l] of Object.entries(logs)) writeFileSync(path.join(dir, "data/logs", n), JSON.stringify(l));
  if (previous) {
    const git = (...a) => execFileSync("git", ["-C", dir, "-c", "user.name=t", "-c", "user.email=t@example.com", ...a], { stdio: "ignore" });
    git("init", "-q"); writeFileSync(path.join(dir, "plan/overrides.json"), JSON.stringify(previous)); git("add", "-A"); git("commit", "-q", "-m", "prev");
  }
  writeFileSync(path.join(dir, "plan/overrides.json"), JSON.stringify(overrides));
  return dir;
}
const validate = (dir) => spawnSync(process.execPath, [path.join(root, "tools/validate-plan.mjs"), "--app", root, "--data", dir], { encoding: "utf8" });
const ok = (r) => assert.equal(r.status, 0, r.stderr + r.stdout);
const bad = (r, re) => { assert.equal(r.status, 1, r.stdout); assert.match(r.stderr, re); };
const week = (w, key, exercises, extra = {}) => ({ rev: 1, weeks: { [w]: { [key]: { note: "n", exercises } } }, ...extra });
const cleanup = (d) => rmSync(d, { recursive: true, force: true });

test("empty overrides pass", () => { const d = dataRepo({ overrides: { rev: 0, weeks: {} } }); ok(validate(d)); cleanup(d); });
test("a clean single-exercise change passes", () => {
  const ex = base(); ex[3].sets = 2;
  const d = dataRepo({ overrides: week(2, "upperA", ex) }); ok(validate(d)); cleanup(d);
});
test("invalid JSON fails", () => {
  const d = dataRepo({ overrides: {} }); writeFileSync(path.join(d, "plan/overrides.json"), "{nope"); bad(validate(d), /not valid JSON/); cleanup(d);
});
test("week 12 (test week) cannot be changed", () => {
  const d = dataRepo({ overrides: week(12, "upperA", base()) }); bad(validate(d), /week 12 is the test week/); cleanup(d);
});
test("past weeks cannot be changed", () => {
  const d = dataRepo({ overrides: week(1, "upperA", base()), targets: { currentWeek: 3 } }); bad(validate(d), /cannot change a past week/); cleanup(d);
});
test("a session that already has logged sets cannot be changed", () => {
  const log = { week: 2, key: "upperA", exercises: [{ sets: [{ w: "45", r: "8" }] }] };
  const d = dataRepo({ overrides: week(2, "upperA", base()), targets: { currentWeek: 2 }, logs: { "a.json": log } }); bad(validate(d), /already logged/); cleanup(d);
});
test("only lift sessions can be overridden", () => {
  const d = dataRepo({ overrides: week(2, "stretch", base()) }); bad(validate(d), /not a lift session/); cleanup(d);
});
test("more than two superset pairs fails", () => {
  const ex = base(); ex.find((e) => e.id === "sa-db-press").tag = "C1"; ex.find((e) => e.id === "sa-cable-row").tag = "C2";
  const d = dataRepo({ overrides: week(2, "upperA", ex) }); bad(validate(d), /at most 2 superset pairs/); cleanup(d);
});
test("a session that is far too long fails", () => {
  const ex = base().map((e) => ({ ...e, sets: 6 }));
  const d = dataRepo({ overrides: week(2, "upperA", ex) }); bad(validate(d), /over the 60 min cap/); cleanup(d);
});
test("bad exercise fields fail with a clear message", () => {
  const ex = base(); ex[0].reps = [10, 8]; ex[1].kind = "magic"; ex[2].id = "Bad Id";
  const d = dataRepo({ overrides: week(2, "upperA", ex) }); const r = validate(d);
  bad(r, /reps must be/); assert.match(r.stderr, /kind must be/); assert.match(r.stderr, /id must be lowercase/); cleanup(d);
});
test("duplicate exercise ids fail", () => {
  const ex = base(); ex[1].id = ex[0].id;
  const d = dataRepo({ overrides: week(2, "upperA", ex) }); bad(validate(d), /duplicate id/); cleanup(d);
});
test("rev must go up compared with the last committed overrides", () => {
  const ex = base(); ex[3].sets = 2;
  const d = dataRepo({ previous: { rev: 4, weeks: {} }, overrides: week(2, "upperA", ex, { rev: 4 }) }); bad(validate(d), /rev must be an integer greater/); cleanup(d);
  const d2 = dataRepo({ previous: { rev: 4, weeks: {} }, overrides: week(2, "upperA", ex, { rev: 5 }) }); ok(validate(d2)); cleanup(d2);
});
test("unknown top-level keys are rejected", () => {
  const d = dataRepo({ overrides: { rev: 1, weeks: {}, hack: true } }); bad(validate(d), /unknown top-level key/); cleanup(d);
});
test("force must be a number and forceWhy short", () => {
  const ex = base(); ex[0].force = "heavy"; ex[0].forceWhy = "x".repeat(200);
  const d = dataRepo({ overrides: week(2, "upperA", ex) }); const r = validate(d); bad(r, /force must be a number/); assert.match(r.stderr, /forceWhy/); cleanup(d);
});
