// Generates docs/program.json (and optionally refreshes the lift tables in 12-week-program.md).
//   node tools/build-program.mjs docs/program.json [12-week-program.md]
// Tags: plain numbers are straight sets. A1/A2, B1/B2 are supersets (alternate the pair). Max 2 pairs per lift day.
import { writeFileSync, readFileSync } from "node:fs";

const PROGRAM_VERSION = 5;

// ---- helpers -------------------------------------------------------------
// ex(id, name, tag, sets, lo, hi, opts)
function ex(id, name, tag, sets, lo, hi, o = {}) {
  return {
    id, name, tag, sets, reps: [lo, hi],
    start: o.start ?? 0, inc: o.inc ?? 5,
    kind: o.kind ?? "weight",      // weight | bw | dist
    side: !!o.side,
    note: o.note ?? ""
  };
}
const clone = (x) => JSON.parse(JSON.stringify(x));

// ---- Upper A -------------------------------------------------------------
const upperA1 = [
  ex("db-bench", "Flat DB bench press", "1", 3, 8, 10, { start: 45, inc: 5, note: "Weight is per dumbbell. Neutral or slight wrist angle." }),
  ex("sa-cable-row", "Single-arm cable row", "2", 3, 10, 12, { start: 30, inc: 5, side: true }),
  ex("sa-db-press", "Single-arm seated DB shoulder press", "3", 3, 8, 10, { start: 30, inc: 5, side: true, note: "Left side first, match reps on the right." }),
  ex("face-pull", "Face pull", "A1", 3, 15, 15, { start: 30, inc: 5 }),
  ex("pushups", "Push-ups", "A2", 2, 10, 15, { kind: "bw", note: "Stop with 2 reps in reserve." }),
  ex("lat-raise", "Lateral raise (DB or cable)", "B1", 3, 12, 15, { start: 15, inc: 2.5, note: "Strict form, light." }),
  ex("rope-pressdown", "Triceps rope pressdown", "B2", 3, 10, 12, { start: 40, inc: 5 })
];
const upperA2 = [
  ex("db-bench", "Flat DB bench press", "1", 4, 6, 8, { start: 45, inc: 5, note: "Weight is per dumbbell. Stay on DBs." }),
  ex("sa-cable-row", "Single-arm cable row", "2", 4, 10, 12, { start: 30, inc: 5, side: true }),
  ex("db-press", "DB shoulder press", "3", 2, 6, 8, { start: 35, inc: 5, note: "Two-arm sets." }),
  ex("sa-db-press", "Single-arm DB shoulder press", "4", 2, 6, 8, { start: 30, inc: 5, side: true, note: "Left first." }),
  ex("incline-press", "Incline DB press", "5", 3, 10, 12, { start: 40, inc: 5, note: "Optional swap: 2-3 moderate barbell sets of 8-10 if the elbow feels fine." }),
  ex("face-pull", "Face pull", "A1", 3, 15, 15, { start: 30, inc: 5 }),
  ex("cable-ext-rot", "Cable external rotation", "A2", 2, 12, 15, { start: 10, inc: 2.5, side: true }),
  ex("lat-raise", "Lateral raise", "B1", 3, 12, 15, { start: 15, inc: 2.5 }),
  ex("rope-pressdown", "Triceps rope pressdown", "B2", 3, 10, 12, { start: 40, inc: 5 })
];
const upperA3 = clone(upperA2);
for (const id of ["db-bench", "db-press", "sa-db-press"]) upperA3.find((e) => e.id === id).reps = [5, 7];

// ---- Lower A -------------------------------------------------------------
const lowerATail = () => [
  ex("leg-press", "Leg press", "2", 3, 10, 12, { start: 180, inc: 10 }),
  ex("split-squat", "DB split squat", "3", 3, 8, 8, { start: 20, inc: 5, side: true, note: "Weight is per dumbbell." }),
  ex("back-ext", "45-degree back extension", "4", 3, 10, 12, { kind: "bw", note: "Bodyweight or light. 1-2 s pause at the top. Stop with 3+ reps in reserve." }),
  ex("sl-calf-raise", "Single-leg standing calf raise", "5", 3, 12, 15, { kind: "bw" }),
  ex("hip-abduction", "Machine hip abduction", "A1", 2, 12, 15, { start: 50, inc: 5 }),
  ex("hip-adduction", "Machine hip adduction", "A2", 2, 12, 15, { start: 50, inc: 5 }),
  ex("seated-calf", "Seated calf raise (soleus)", "B1", 3, 12, 15, { start: 45, inc: 5 }),
  ex("tib-raise", "Tibialis raise", "B2", 2, 15, 20, { kind: "bw" })
];
const lowerA1 = [ex("goblet-squat", "Goblet squat", "1", 3, 8, 10, { start: 45, inc: 5, note: "Brace hard, stay tall." }), ...lowerATail()];
const lowerA2 = [ex("back-squat", "Barbell back squat (safeties set)", "1", 4, 6, 8, { start: 95, inc: 5, note: "Bar weight total." }), ...lowerATail()];
const lowerA3 = clone(lowerA2);
lowerA3[0].reps = [5, 6];

// ---- Upper B -------------------------------------------------------------
const upperBsupers = () => [
  ex("incline-curl", "Incline DB curl", "A1", 3, 10, 12, { start: 20, inc: 2.5 }),
  ex("oh-tri-ext", "Overhead cable triceps extension", "A2", 3, 10, 12, { start: 30, inc: 5 }),
  ex("rev-pec-deck", "Reverse pec deck", "B1", 3, 12, 15, { start: 40, inc: 5 }),
  ex("lat-raise", "Lateral raise", "B2", 3, 12, 15, { start: 15, inc: 2.5 })
];
const upperB1 = [
  ex("pullup-work", "Pull-up work (negatives, then band-assisted)", "1", 3, 3, 5, { kind: "bw", note: "3-5 negatives with a 4-5 s lowering, then 1-2 sets of band-assisted pull-ups to 1 rep short of failure." }),
  ex("lat-pulldown", "Neutral-grip lat pulldown", "2", 3, 8, 12, { start: 100, inc: 5 }),
  ex("pec-fly", "Cable fly or pec deck", "3", 2, 12, 15, { start: 30, inc: 5 }),
  ex("cs-sa-row", "Chest-supported single-arm DB row", "4", 3, 10, 10, { start: 40, inc: 5, side: true, note: "Start with the left." }),
  ...upperBsupers(),
  ex("hammer-curl", "Hammer curl", "5", 2, 10, 12, { start: 25, inc: 2.5 }),
  ex("wrist-curl", "Wrist flexion / extension", "6", 2, 15, 15, { start: 15, inc: 2.5, note: "3-4 s lowering. Elbow protection." })
];
const upperB2 = [
  ex("pullup-work", "Pull-up work (negatives, then band-assisted)", "1", 4, 3, 5, { kind: "bw", note: "Negatives plus band-assisted sets. Add a rep to your best set every 1-2 weeks." }),
  ex("tbar-row", "Chest-supported T-bar or machine row", "2", 3, 8, 10, { start: 70, inc: 10 }),
  ex("pec-fly", "Cable fly or pec deck", "3", 3, 12, 15, { start: 30, inc: 5 }),
  ex("lat-pulldown", "Lat pulldown", "4", 2, 10, 12, { start: 100, inc: 5 }),
  ...upperBsupers(),
  ex("hammer-curl", "Hammer curl", "5", 3, 10, 12, { start: 25, inc: 2.5 }),
  ex("wrist-curl", "Wrist flexion / extension", "6", 2, 15, 15, { start: 15, inc: 2.5, note: "3-4 s lowering." })
];

// ---- Lower B -------------------------------------------------------------
const lowerB1 = [
  ex("rdl", "Romanian deadlift", "1", 3, 8, 10, { start: 95, inc: 10, note: "Hips back, neutral spine. Bar weight total." }),
  ex("step-up", "DB step-up", "2", 3, 8, 8, { start: 20, inc: 5, side: true, note: "Weight is per dumbbell." }),
  ex("hip-thrust", "Hip thrust or glute bridge", "A1", 3, 10, 12, { start: 95, inc: 10 }),
  ex("leg-curl", "Lying or seated leg curl", "A2", 3, 10, 12, { start: 70, inc: 5 }),
  ex("farmer-carry", "Farmer's carry", "B1", 3, 40, 40, { start: 50, inc: 5, kind: "dist", note: "Meters. Weight per hand. Tall posture." }),
  ex("sa-shrug", "Single-arm DB shrug", "B2", 2, 10, 12, { start: 40, inc: 5, side: true })
];
const lowerB2 = [
  ex("trap-dl", "Trap-bar deadlift (higher handles at first)", "1", 4, 5, 6, { start: 135, inc: 10, note: "Total weight on the bar." }),
  ex("rdl", "Romanian deadlift", "2", 2, 8, 10, { start: 95, inc: 10 }),
  ex("hip-thrust", "Hip thrust", "A1", 3, 10, 12, { start: 95, inc: 10 }),
  ex("leg-curl", "Leg curl", "A2", 3, 10, 12, { start: 70, inc: 5 }),
  ex("suitcase-carry", "Suitcase carry", "B1", 3, 30, 30, { start: 40, inc: 5, kind: "dist", side: true, note: "Meters per side. Resist leaning." }),
  ex("sa-shrug", "Single-arm DB shrug", "B2", 2, 10, 12, { start: 40, inc: 5, side: true })
];
const lowerB3 = clone(lowerB2);
lowerB3[0].reps = [4, 5];

// ---- Test week -----------------------------------------------------------
const testUpper = [
  ex("db-bench", "DB bench press, top set of 8", "1", 1, 8, 8, { start: 55, inc: 5, note: "Target 60s, stretch 65s. Ramp up first, then one hard set." }),
  ex("db-press", "DB shoulder press, top set of 8", "2", 1, 8, 8, { start: 40, inc: 5, note: "Target 45s, stretch 50s." })
];
const testLower = [
  ex("back-squat", "Back squat, 5 reps", "1", 1, 5, 5, { start: 135, inc: 5, note: "Target 155, stretch 165. Safeties set." }),
  ex("trap-dl", "Trap-bar deadlift, 5 reps", "2", 1, 5, 5, { start: 165, inc: 10, note: "Target 185, stretch 205." })
];
const testPull = [
  ex("lat-pulldown", "Lat pulldown, 10 reps", "1", 1, 10, 10, { start: 120, inc: 5, note: "Target 130." }),
  ex("pullup-max", "Strict pull-ups, max reps", "2", 1, 4, 5, { kind: "bw", note: "Target 4, stretch 5. One max set." })
];

// ---- Checklists ----------------------------------------------------------
// ck(name, detail, why): detail = how much / which variations, why = what it is for (shown as "For: ...").
const ck = (name, detail = "", why = "") => ({ name, detail, why });
const golf1 = [
  ck("Half-kneeling Pallof press", "3 x 10 / side, 2 s pause", "Anti-rotation: obliques and deep core resist twisting so your swing rotates from hips and upper back, not the lower back"),
  ck("Half-kneeling cable chop (high to low)", "2 x 10 / side, light and slow", "Rotational strength: obliques and hips, linking lower and upper body"),
  ck("Open-book thoracic rotation", "2 x 8 / side", "Upper-back rotation, the mobility a full turn depends on"),
  ck("90/90 hip switches", "2 x 8 / side", "Hip internal and external rotation for the backswing and follow-through")
];
const golf2 = [
  ck("Medicine ball rotational throw to wall (6-10 lb)", "3 x 5 / side, hips lead, reset between reps", "Rotational power: hips and obliques firing fast, like the downswing"),
  ck("Cable low-to-high chop or landmine rotation", "3 x 8 / side, light", "Rotational strength through the hips, obliques and shoulders"),
  ck("Pallof press with walk-out", "2 x 8 / side", "Anti-rotation core stability under a longer lever"),
  ck("Open-book rotations + 90/90 hip switches", "2 x 8 / side", "Keeps upper-back and hip rotation moving freely")
];
const coreA = [
  ck("Dead bug", "10 / side", "Anti-extension: keeps the ribs down and protects the lower back"),
  ck("Plank", "30-45 s", "Whole-core bracing, the base for heavy lifts"),
  ck("Ab wheel or body saw", "8-10", "Harder anti-extension: abs and lats stop the lower back sagging")
];
const coreB = [
  ck("Pallof press", "10 / side", "Anti-rotation: obliques and deep core"),
  ck("Side plank", "30 s / side", "Lateral core (obliques, quadratus lumborum) and hip stability"),
  ck("Bird dog", "8 / side", "Lower-back stability: spinal erectors and glutes working together")
];
const coreC = [
  ck("Hanging knee raise", "8-12", "Lower abs and hip flexors, plus grip and shoulder hang"),
  ck("Hollow-body hold", "20-30 s", "Abs and full-body tension, a pull-up and gymnastics base"),
  ck("Suitcase carry", "30 m / side", "Lateral core: obliques resist leaning toward the weight, plus grip")
];
// After lifting: short static holds (30-45 s) for range of motion. Dynamic mobility lives in each lift day's warm-up.
const stretch = [
  ck("Hip flexors", "Half-kneeling hip flexor stretch, couch stretch, or standing lunge reach. 30-45 s / side", "Front of the hips: tight from sitting, they tilt the pelvis and load the lower back"),
  ck("Hamstrings", "Supine strap hamstring stretch, standing toe-reach with soft knees, or seated single-leg fold. 30-45 s / side", "Back of the thighs: hinging range and less pull on the lower back"),
  ck("Glutes", "Figure-4 stretch on your back, seated cross-leg lean, or pigeon pose. 30-45 s / side", "Hip rotation range for the golf swing and squat depth"),
  ck("Lats", "Kneeling child's pose reach, bench or doorway lat stretch, or hanging from a bar. 30-45 s", "Side of the back: overhead reach and a free shoulder"),
  ck("Chest and front delts", "Doorway pec stretch, corner stretch with elbow low, or foam-roller chest opener. 30 s / side", "Opens a rounded-shoulder posture from pressing and desk time"),
  ck("Forearm flexors and extensors", "Wrist flexor stretch (arm straight, palm up), wrist extensor stretch (palm down), or prayer stretch. 20-30 s each", "Forearms and the elbow tendons: golfer's elbow area"),
  ck("Left shoulder extra", "Cross-body arm stretch, wall slides, or band-assisted shoulder opener. Gentle, no pinching. 30 s", "Your left shoulder sits lower than the right: restores even range")
];
const home = [
  ck("Pull-ups (grease the groove)", "4-6 single strict pull-ups spread through the day, never to failure", "Builds pull-up strength through frequent easy reps without fatigue"),
  ck("Dead hang", "3 x 20-40 s, shoulder blades down, watch for hiking on the left", "Grip, lats and shoulder decompression"),
  ck("Scapular pull-ups", "3 x 8", "Shoulder-blade control, the first part of a strict pull-up"),
  ck("Push-ups", "Tue: 3 x 10-15, Thu: 2 x 10-15", "Chest, triceps and front delts, plus a trunk that stays rigid"),
  ck("Banded or side-lying hip abduction", "2 x 15 / side", "Glute medius: hip stability for squats, running and golf"),
  ck("Copenhagen plank", "2 x 20 s / side", "Adductors and groin: hip and pelvis stability"),
  ck("Wall tibialis raise", "2 x 20", "Shins: shock absorption for running"),
  ck("Hollow-body hold", "2 x 20-30 s", "Abs and full-body tension")
];
const preRound = [
  ck("Easy walk or march", "2 min", "Raises body temperature before you swing"),
  ck("Open-book thoracic rotation", "6 / side", "Upper-back rotation"),
  ck("90/90 hip switches", "6 / side", "Hip rotation for the backswing"),
  ck("Leg swings, front-back and side-to-side", "10 each", "Dynamic hip and hamstring range"),
  ck("Band pull-aparts", "15", "Rear delts and upper back: posture and shoulder health"),
  ck("Arm circles and shoulder rolls", "10 each way", "Warms the shoulder joints"),
  ck("Practice swings", "8 at half speed, then 5 at three-quarter speed", "Grooves the swing before full speed")
];
// Warm-ups before lifting (dynamic only; long static holds before lifting can blunt strength). Ticked off in the app.
const cardio = ck("5 min easy cardio", "Bike, incline walk, or rower, light effort", "Raises body temperature and blood flow");
const ramp = ck("Ramp-up sets on the first lift", "2-3 lighter sets, roughly half, 70% then 85% of your working weight. These are not logged", "Grooves the movement before the heavy sets");
const extRot = ck("Band or cable external rotation", "2 x 12-15 / side", "Rotator cuff: keeps the shoulder stable for pressing, especially the left");
const warmUpperA = [cardio, extRot, ck("Push-up plus", "2 x 5, easy. The extra push at the top spreads the shoulder blades", "Serratus anterior: holds the shoulder blade flat against your ribs"), ramp];
const warmUpperB = [cardio, extRot, ck("Scapular pull-ups", "x 8", "Shoulder-blade control before pulling"), ck("Open-book thoracic rotation", "6 / side", "Upper-back rotation for rows and overhead work"), ramp];
const warmLowerA = [cardio, ck("90/90 hip switches", "6 / side", "Hip rotation mobility before squatting"), ck("Bodyweight squats", "x 10, slow with a pause at the bottom", "Grooves squat depth and ankle and hip range"), ck("Leg swings, front-back and side-to-side", "10 each", "Dynamic hip and hamstring range"), ramp];
const warmLowerB = [cardio, ck("Bodyweight hip hinges", "x 10, hands on hips, flat back", "Grooves the hinge pattern that protects the lower back"), ck("Glute bridges", "x 12, squeeze at the top", "Wakes up the glutes before deadlifts"), ck("Leg swings, front-back and side-to-side", "10 each", "Dynamic hip and hamstring range"), ramp];
const warmTestUpper = [cardio, ck("Ramp up in 3-4 sets, then one hard set", "", "Prepares for the max-effort set")];
const warmTestPull = [cardio, ck("Scapular pull-ups", "x 8, then ramp up", "Shoulder-blade control before pulling")];

// ---- Runs ----------------------------------------------------------------
const WU = "Warm up 10 min easy + 4 strides. ";
const CD = " Cool down 5 min.";
const runs = {
  tue: {
    1: "2-2.5 mi easy @ 10:30-11:00/mi",
    2: "2-2.5 mi easy @ 10:30-11:00/mi",
    3: "3 mi easy",
    4: "Deload: 2 mi easy + 4 x 20 s strides",
    5: WU + "5 x 400 m @ 9:10-9:20/mi (~2:18-2:20), 90 s jog between." + CD,
    6: WU + "5 x 400 m @ 9:10-9:20/mi (~2:18-2:20), 90 s jog between." + CD,
    7: WU + "2 x 1 km @ ~9:15/mi, 3 min easy between." + CD,
    8: "Deload: 2 mi easy + strides",
    9: WU + "6 x 400 m @ 8:45-9:00/mi (~2:11-2:15), or 4 x 800 m @ ~9:00/mi." + CD,
    10: WU + "6 x 400 m @ 8:45-9:00/mi (~2:11-2:15), or 4 x 800 m @ ~9:00/mi." + CD,
    11: WU + "3 x 800 m @ ~8:55-9:00/mi, 2 min jog between, or 1 mile at goal pace." + CD,
    12: "Easy 20 min + 4 strides (before leg tests Wednesday)"
  },
  thu: {
    1: "2 mi easy + 4-6 x 20 s strides",
    2: "2 mi easy + 4-6 x 20 s strides",
    3: "2-3 mi easy",
    4: "2 mi easy",
    5: "3 mi easy + strides",
    6: "3 mi easy + strides",
    7: "3 mi easy",
    8: "2 mi easy",
    9: "3-3.5 mi easy + strides",
    10: "3-3.5 mi easy + strides",
    11: "3 mi easy",
    12: ""
  },
  sun: { 12: "5K time trial at ~9:00/mi (about 28:00). Warm up 10 min + 4 strides first." }
};

// ---- Weeks ---------------------------------------------------------------
const rirByWeek = ["3", "2-3", "2", "4", "3", "2", "1-2", "4", "2", "1-2", "1", "test"];
const weeks = rirByWeek.map((rir, i) => ({
  n: i + 1,
  phase: i < 4 ? 1 : i < 8 ? 2 : 3,
  rir,
  deload: i === 3 || i === 7,
  test: i === 11
}));

// ---- Sessions ------------------------------------------------------------
const lift = (name, focus, p1, p2, p3, warmup = []) => ({ type: "lift", name, focus, warmup, phases: { 1: p1, 2: p2, 3: p3 } });
const list = (name, focus, a, b = a, c = b) => ({ type: "checklist", name, focus, phases: { 1: a, 2: b, 3: c } });

const sessions = {
  upperA: lift("Upper A", "Push + shoulders", upperA1, upperA2, upperA3, warmUpperA),
  lowerA: lift("Lower A", "Squat pattern + stability", lowerA1, lowerA2, lowerA3, warmLowerA),
  upperB: lift("Upper B", "Pull + arms", upperB1, upperB2, upperB2, warmUpperB),
  lowerB: lift("Lower B", "Hinge + posterior chain", lowerB1, lowerB2, lowerB3, warmLowerB),
  testUpper: lift("Test: Upper", "Rep-max test", testUpper, testUpper, testUpper, warmTestUpper),
  testLower: lift("Test: Lower", "Rep-max test", testLower, testLower, testLower, [cardio, ...warmLowerA.slice(1, 3), ramp]),
  testPull: lift("Test: Pull", "Rep-max test", testPull, testPull, testPull, warmTestPull),
  golf: list("Golf block", "Rotation from your upper back and hips, not your lower back", golf1, golf2),
  coreA: list("Core A", "Anti-extension (2-3 rounds)", coreA),
  coreB: list("Core B", "Anti-rotation and lateral (2-3 rounds)", coreB),
  coreC: list("Core C", "Hanging and hollow (2-3 rounds)", coreC),
  stretch: list("Stretch", "About 7 min after lifting: one round, 30-45 s holds", stretch),
  home: list("Home block", "8-10 min", home),
  preRound: list("Pre-round warm-up", "5-8 min before you tee off", preRound),
  runTue: { type: "run", name: "Run (quality)", focus: "Tuesday", runKey: "tue" },
  runThu: { type: "run", name: "Run (easy)", focus: "Thursday", runKey: "thu" },
  runSun: { type: "run", name: "5K time trial", focus: "Week 12", runKey: "sun" }
};

// sanity: at most 2 superset pairs per lift day
for (const [k, s] of Object.entries(sessions)) {
  if (s.type !== "lift") continue;
  for (const [ph, exs] of Object.entries(s.phases)) {
    const pairs = new Set(exs.filter((e) => /^[A-Z]\d$/.test(e.tag)).map((e) => e.tag[0]));
    if (pairs.size > 2) throw new Error(`${k} phase ${ph} has ${pairs.size} superset pairs`);
  }
}

const day = (label, items, note = "") => ({ label, items, note });
const schedule = {
  default: [
    day("Upper A + Golf", ["upperA", "golf", "stretch"]),
    day("Run + Home", ["runTue", "home"]),
    day("Lower A", ["lowerA", "coreA", "stretch"]),
    day("Easy run + Home", ["runThu", "home", "preRound"], "Best day for golf. Pre-round warm-up is optional if you are not playing."),
    day("Upper B", ["upperB", "coreB", "stretch"]),
    day("Lower B", ["lowerB", "coreC", "stretch"]),
    day("Rest", [], "Full rest. A second round of golf is fine if your back feels good.")
  ],
  12: [
    day("Test: Upper", ["testUpper", "stretch"]),
    day("Easy run", ["runTue"]),
    day("Test: Lower", ["testLower", "stretch"]),
    day("Rest", []),
    day("Test: Pull", ["testPull", "stretch"]),
    day("Rest", [], "Rest or an easy walk."),
    day("5K time trial", ["runSun"])
  ]
};

const program = {
  version: PROGRAM_VERSION,
  title: "12-Week Rebuild",
  updated: new Date().toISOString().slice(0, 10),
  goals: "Recomp at ~205-210 lb, rebuild strength safely, 5K at ~9:00/mi, strict pull-ups.",
  weeks,
  sessions,
  schedule,
  runs
};

writeFileSync(process.argv[2], JSON.stringify(program, null, 1));
console.log("wrote", process.argv[2]);

// ---- optional: refresh the lift tables in the markdown write-up ----------------
if (process.argv[3]) {
  const reps = (e) => (e.reps[0] === e.reps[1] ? `${e.reps[0]}` : `${e.reps[0]}-${e.reps[1]}`);
  const table = (exs) => [
    "| # | Exercise | Sets x reps | Notes |", "|---|---|---|---|",
    ...exs.map((e) => `| ${e.tag} | ${e.name} | ${e.sets} x ${reps(e)}${e.kind === "dist" ? " m" : ""}${e.side ? " / side" : ""} | ${e.note} |`)
  ].join("\n");
  const block = (title, phase, extra = "") => {
    let out = `## ${title}\n\n${extra}`;
    for (const k of ["upperA", "lowerA", "upperB", "lowerB"]) {
      const s = sessions[k];
      out += `\n### ${s.name} (${s.focus.toLowerCase()})\nWarm-up: ${s.warmup.map((w) => w.name).join("; ")}.\n\n${table(s.phases[phase])}\n`;
    }
    return out + "\n";
  };
  const rule = "Straight sets (plain numbers) are done one exercise at a time with full rest. Supersets (A1/A2, B1/B2) alternate the pair with about 60-75 s between exercises. There are at most 2 superset pairs per lift day.\n";
  const body =
    block("4. Phase 1: Rebuild and stabilize (weeks 1-4)", 1, rule) +
    block("5. Phase 2: Build (weeks 5-8)", 2, "Barbell bench is optional on Upper A: if the elbow feels fine, swap the incline press for 2-3 moderate barbell sets of 8-10 (neutral or slightly wider grip). If the elbow complains, drop it.\n") +
    block("6. Phase 3: Strength and peak (weeks 9-12)", 3, "Heavier main lifts than Phase 2: top sets at RIR 1-2, then 1-2 back-off sets about 10% lighter. Stay on the trap bar for deadlifts. Dips and support holds stay out until the left shoulder and elbow clearly feel fine. An optional curl and pressdown finisher is fine on Upper A, but if you add it, cut the incline press to 2 sets.\n");
  let md = readFileSync(process.argv[3], "utf8").replace(/\r\n/g, "\n");
  const a = md.indexOf("## 4. ");
  const b = md.indexOf("## 7. ");
  if (a < 0 || b < 0) throw new Error("could not find section markers in markdown");
  md = md.slice(0, a) + body + md.slice(b);
  md = md.replace(/- \*\*Rest:\*\*[^\n]*\n/, "- **Rest:** 90-120 s on main lifts. Supersets alternate the pair with 60-75 s between (max 2 pairs per lift day).\n");
  writeFileSync(process.argv[3], md);
  console.log("updated", process.argv[3]);
}
