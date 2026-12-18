#!/usr/bin/env node
// Guardrails for automatic plan updates.
//   node tools/validate-plan.mjs --app <app repo checkout> --data <data repo checkout>
// Checks plan/overrides.json in the data repo against the plan in docs/program.json. Exits 1 on any problem.
import { readFileSync, existsSync, readdirSync } from "node:fs";
import { execFileSync } from "node:child_process";
import path from "node:path";

const arg = (n, d) => { const i = process.argv.indexOf(`--${n}`); return i > -1 ? process.argv[i + 1] : d; };
const appDir = arg("app", ".");
const dataDir = arg("data", "../data");
const errors = [];
const fail = (m) => errors.push(m);
const readJSON = (p) => JSON.parse(readFileSync(p, "utf8"));

const program = readJSON(path.join(appDir, "docs/program.json"));
const ovPath = path.join(dataDir, "plan/overrides.json");
if (!existsSync(ovPath)) { console.log("No overrides file; nothing to validate."); process.exit(0); }

const raw = readFileSync(ovPath, "utf8");
if (raw.length > 200000) fail("overrides.json is too large");
let ov;
try { ov = JSON.parse(raw); } catch (e) { console.error("overrides.json is not valid JSON:", e.message); process.exit(1); }

let prev = null;
try {
  prev = JSON.parse(execFileSync("git", ["-C", dataDir, "show", "HEAD:plan/overrides.json"], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }));
} catch (e) { /* first version */ }
if (prev && JSON.stringify(prev) === JSON.stringify(ov)) { console.log("Overrides unchanged."); process.exit(0); }

if (!Number.isInteger(ov.rev) || ov.rev <= (prev ? prev.rev || 0 : -1)) fail(`rev must be an integer greater than the previous rev (${prev ? prev.rev : "none"})`);
for (const k of Object.keys(ov)) if (!["rev", "updated", "weeks"].includes(k)) fail(`unknown top-level key "${k}"`);

// Which week is "now", and which sessions already have logged work (those must not change).
let currentWeek = 1;
try { currentWeek = readJSON(path.join(dataDir, "data/targets.json")).currentWeek || 1; } catch (e) { /* none yet */ }
const logged = new Set();
const logDir = path.join(dataDir, "data/logs");
if (existsSync(logDir)) {
  for (const f of readdirSync(logDir)) {
    if (!f.endsWith(".json")) continue;
    try {
      const l = readJSON(path.join(logDir, f));
      if (l.week && l.key && (l.exercises || []).some((e) => (e.sets || []).some((s) => Number(s.r) > 0))) logged.add(`${l.week}:${l.key}`);
    } catch (e) { /* skip unreadable log */ }
  }
}

const KINDS = ["weight", "bw", "dist"];
const intIn = (v, lo, hi) => Number.isInteger(v) && v >= lo && v <= hi;

function checkSession(week, key, sess) {
  const where = `week ${week} ${key}`;
  const base = program.sessions[key];
  if (!base || base.type !== "lift") return fail(`${where}: not a lift session in the plan`);
  if (week < currentWeek) fail(`${where}: cannot change a past week (current week is ${currentWeek})`);
  if (week === currentWeek && logged.has(`${week}:${key}`)) fail(`${where}: already logged, cannot change`);
  if (sess.note !== undefined && (typeof sess.note !== "string" || sess.note.length > 240)) fail(`${where}: note must be a string under 240 characters`);
  const exs = sess.exercises;
  if (!Array.isArray(exs) || exs.length < 1 || exs.length > 14) return fail(`${where}: exercises must be a list of 1-14`);
  const ids = new Set();
  const pairs = {};
  let minutes = 5; // warm-up
  for (const e of exs) {
    const w = `${where} ${e && e.id}`;
    if (!e || typeof e !== "object") { fail(`${where}: bad exercise`); continue; }
    if (!/^[a-z0-9-]{2,40}$/.test(e.id || "")) fail(`${w}: id must be lowercase letters, digits, dashes`);
    if (ids.has(e.id)) fail(`${w}: duplicate id`);
    ids.add(e.id);
    if (typeof e.name !== "string" || !e.name || e.name.length > 80) fail(`${w}: name required (max 80)`);
    if (!/^(\d{1,2}|[A-Z]\d)$/.test(e.tag || "")) fail(`${w}: tag must be a number (straight sets) or like A1/A2 (superset)`);
    if (!intIn(e.sets, 1, 6)) fail(`${w}: sets must be 1-6`);
    if (!Array.isArray(e.reps) || e.reps.length !== 2 || !intIn(e.reps[0], 1, 60) || !intIn(e.reps[1], e.reps[0], 60)) fail(`${w}: reps must be [low, high]`);
    if (!KINDS.includes(e.kind)) fail(`${w}: kind must be one of ${KINDS.join(", ")}`);
    for (const f of ["start", "inc"]) if (typeof e[f] !== "number" || e[f] < 0 || e[f] > 1000) fail(`${w}: ${f} must be a number 0-1000`);
    if (typeof e.side !== "boolean") fail(`${w}: side must be true or false`);
    if (typeof e.note !== "string" || e.note.length > 240) fail(`${w}: note must be a string under 240 characters`);
    if (e.force !== undefined && (typeof e.force !== "number" || e.force < 0 || e.force > 1000)) fail(`${w}: force must be a number`);
    if (e.forceWhy !== undefined && (typeof e.forceWhy !== "string" || e.forceWhy.length > 160)) fail(`${w}: forceWhy must be a string under 160 characters`);
    const m = /^([A-Z])\d$/.exec(e.tag || "");
    if (m) { pairs[m[1]] = (pairs[m[1]] || 0) + 1; minutes += (e.sets || 0) * 1.4; } else minutes += (e.sets || 0) * 2.0;
  }
  const pairLetters = Object.keys(pairs);
  if (pairLetters.length > 2) fail(`${where}: at most 2 superset pairs per day (found ${pairLetters.length})`);
  for (const [l, n] of Object.entries(pairs)) if (n < 2 || n > 3) fail(`${where}: superset ${l} must have 2-3 exercises`);
  if (minutes > 60) fail(`${where}: estimated ${Math.round(minutes)} min is over the 60 min cap`);
  return null;
}

const weeks = ov.weeks || {};
if (typeof weeks !== "object" || Array.isArray(weeks)) fail("weeks must be an object");
else {
  for (const [wk, sessions] of Object.entries(weeks)) {
    const w = Number(wk);
    if (!intIn(w, 1, 12)) { fail(`bad week "${wk}"`); continue; }
    if (w === 12) fail("week 12 is the test week and cannot be changed");
    for (const [key, sess] of Object.entries(sessions || {})) checkSession(w, key, sess);
  }
}

if (errors.length) {
  console.error("Plan validation failed:\n- " + errors.join("\n- "));
  process.exit(1);
}
console.log(`Plan overrides OK (rev ${ov.rev}, ${Object.keys(weeks).length} week(s) changed).`);
