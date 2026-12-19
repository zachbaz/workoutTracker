import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, mkdtempSync, rmSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { tmpdir } from "node:os";
import path from "node:path";

const root = path.join(import.meta.dirname, "..", "..");
const program = JSON.parse(readFileSync(path.join(root, "docs/program.json"), "utf8"));
const lifts = Object.entries(program.sessions).filter(([, s]) => s.type === "lift");
const KINDS = ["weight", "bw", "dist"];

test("program.json is exactly what tools/build-program.mjs generates (regenerate and bump the version after editing the script)", () => {
  const dir = mkdtempSync(path.join(tmpdir(), "prog-"));
  try {
    const out = path.join(dir, "program.json");
    execFileSync(process.execPath, [path.join(root, "tools/build-program.mjs"), out], { cwd: root });
    assert.deepEqual(JSON.parse(readFileSync(out, "utf8")), program);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test("12 weeks in 3 phases with deloads in weeks 4 and 8 and a test week 12", () => {
  assert.equal(program.weeks.length, 12);
  assert.deepEqual(program.weeks.map((w) => w.phase), [1, 1, 1, 1, 2, 2, 2, 2, 3, 3, 3, 3]);
  assert.deepEqual(program.weeks.filter((w) => w.deload).map((w) => w.n), [4, 8]);
  assert.deepEqual(program.weeks.filter((w) => w.test).map((w) => w.n), [12]);
  assert.ok(Number.isInteger(program.version) && program.version >= 1);
});

test("every week has a 7-day schedule that only uses known sessions", () => {
  assert.ok(program.schedule.default);
  for (const [week, days] of Object.entries(program.schedule)) {
    assert.equal(days.length, 7, `week ${week}`);
    for (const d of days) for (const k of d.items) assert.ok(program.sessions[k], `${week}: unknown session ${k}`);
  }
});

test("the four lift days exist in every phase and appear four times in a normal week", () => {
  for (const k of ["upperA", "lowerA", "upperB", "lowerB"]) {
    for (const p of [1, 2, 3]) assert.ok(program.sessions[k].phases[p].length >= 5, `${k} phase ${p}`);
  }
  const used = program.schedule.default.flatMap((d) => d.items).filter((k) => /^(upper|lower)[AB]$/.test(k));
  assert.deepEqual(used.sort(), ["lowerA", "lowerB", "upperA", "upperB"]);
});

test("every exercise is well formed", () => {
  for (const [key, s] of lifts) {
    for (const [phase, list] of Object.entries(s.phases)) {
      const ids = new Set();
      for (const e of list) {
        const w = `${key} p${phase} ${e.id}`;
        assert.match(e.id, /^[a-z0-9-]+$/, w);
        assert.ok(!ids.has(e.id), `${w} duplicated`); ids.add(e.id);
        assert.ok(e.name, w);
        assert.match(e.tag, /^(\d{1,2}|[A-Z]\d)$/, w);
        assert.ok(Number.isInteger(e.sets) && e.sets >= 1 && e.sets <= 6, `${w} sets`);
        assert.ok(e.reps.length === 2 && e.reps[0] >= 1 && e.reps[1] >= e.reps[0], `${w} reps`);
        assert.ok(KINDS.includes(e.kind), `${w} kind`);
        assert.equal(typeof e.start, "number", w);
        assert.equal(typeof e.inc, "number", w);
        assert.equal(typeof e.side, "boolean", w);
      }
    }
  }
});

test("at most 2 superset pairs per lift day, and each pair has 2-3 exercises", () => {
  for (const [key, s] of lifts) {
    for (const [phase, list] of Object.entries(s.phases)) {
      const pairs = {};
      for (const e of list) { const m = /^([A-Z])\d$/.exec(e.tag); if (m) pairs[m[1]] = (pairs[m[1]] || 0) + 1; }
      assert.ok(Object.keys(pairs).length <= 2, `${key} phase ${phase}: ${Object.keys(pairs).length} pairs`);
      for (const n of Object.values(pairs)) assert.ok(n >= 2 && n <= 3, `${key} phase ${phase}`);
    }
  }
});

test("main lifts are straight sets, never part of a superset", () => {
  for (const [key, s] of lifts) {
    for (const [phase, list] of Object.entries(s.phases)) {
      for (const e of list.slice(0, 2)) assert.match(e.tag, /^\d+$/, `${key} p${phase} ${e.id} should be a straight set`);
    }
  }
});

test("a normal lift day fits in about 45-55 minutes of main work", () => {
  for (const [key, s] of lifts) {
    if (key.startsWith("test")) continue;
    for (const [phase, list] of Object.entries(s.phases)) {
      const min = 5 + list.reduce((t, e) => t + e.sets * (/^[A-Z]\d$/.test(e.tag) ? 1.4 : 2.0), 0);
      assert.ok(min <= 60, `${key} phase ${phase} is about ${Math.round(min)} min`);
    }
  }
});

test("safety: no barbell bench, no conventional deadlift, no loaded rotation in the lift days", () => {
  const names = lifts.flatMap(([, s]) => Object.values(s.phases).flat()).map((e) => e.name.toLowerCase());
  for (const n of names) {
    assert.ok(!/barbell bench|conventional|russian twist|good morning/.test(n), n);
  }
});

test("every stretch has suggestions as subtext", () => {
  for (const list of Object.values(program.sessions.stretch.phases)) {
    for (const it of list) assert.ok(it.detail && it.detail.length > 25, `${it.name} needs suggestions`);
  }
});

test("checklists and runs are well formed", () => {
  for (const [k, s] of Object.entries(program.sessions)) {
    if (s.type === "checklist") for (const list of Object.values(s.phases)) { assert.ok(list.length > 0, k); for (const it of list) assert.ok(it.name, k); }
    if (s.type === "run") assert.ok(program.runs[s.runKey], k);
  }
  for (const w of [1, 5, 9]) assert.ok(program.runs.tue[w], `tue run week ${w}`);
});

test("stretch items that the golf block already covers are marked to skip on golf days", () => {
  const skipped = program.sessions.stretch.phases[1].filter((i) => i.skipWhen === "golf").map((i) => i.name);
  assert.deepEqual(skipped, ["Thoracic spine (open books)", "Hip rotation (90/90)"]);
  for (const i of program.sessions.stretch.phases[1]) if (i.skipWhen) assert.ok(program.sessions[i.skipWhen], i.name);
});
