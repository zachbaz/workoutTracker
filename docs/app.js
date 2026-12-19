'use strict';
(() => {
  // ------------------------------------------------------------------ utils
  const LS_KEY = 'workoutTracker.v1';
  const app = document.getElementById('app');
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const num = (x) => { const n = parseFloat(x); return Number.isFinite(n) ? n : 0; };
  const clone = (x) => JSON.parse(JSON.stringify(x));
  const pad = (n) => String(n).padStart(2, '0');
  const ymd = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const parseDate = (s) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
  const addDays = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
  const dayDiff = (a, b) => Math.round((parseDate(a) - parseDate(b)) / 86400000);
  const DOW = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
  const dowOf = (date) => DOW[(parseDate(date).getDay() + 6) % 7];
  const short = (s) => parseDate(s).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
  const fmtW = (w) => (Number.isInteger(w) ? String(w) : w.toFixed(1));
  const PHASE = { 1: 'Rebuild', 2: 'Build', 3: 'Strength' };

  function nextMonday() {
    const d = new Date();
    const dow = (d.getDay() + 6) % 7;
    return ymd(addDays(d, dow === 0 ? 0 : 7 - dow));
  }
  // On <owner>.github.io/<repo>/ the app repo is <owner>/<repo>; logs go to the private <owner>/<repo>-data.
  function guessRepos() {
    const h = location.hostname;
    if (h.endsWith('.github.io')) {
      const seg = location.pathname.split('/').filter(Boolean)[0];
      if (seg) return { repo: `${h.split('.')[0]}/${seg}`, dataRepo: `${h.split('.')[0]}/${seg}-data` };
    }
    return { repo: '', dataRepo: '' };
  }

  // ------------------------------------------------------------------ state
  function loadState() {
    let s = null;
    try { s = JSON.parse(localStorage.getItem(LS_KEY)); } catch (e) { /* ignore */ }
    s = s || {};
    s.settings = Object.assign({ branch: 'main', token: '', startDate: ymd(new Date()) }, guessRepos(), s.settings);
    s.logs = s.logs || {};
    s.synced = s.synced || {};   // id -> updatedAt at last push
    s.shas = s.shas || {};       // id -> blob sha on GitHub
    s.program = s.program || null;
    s.programSha = s.programSha || null;
    s.lastSync = s.lastSync || null;
    s.overrides = s.overrides || null;      // per-week plan edits from the Update future workouts job (data repo: plan/overrides.json)
    s.overridesSha = s.overridesSha || null;
    s.latestUpdate = s.latestUpdate || null; // summary of the last plan update (data repo: updates/latest.json)
    s.latestSha = s.latestSha || null;
    s.action = s.action || null;             // last workflow the app started
    return s;
  }
  let state = loadState();
  const LOOKS = { iron: 'Iron (default)', classic: 'Classic', clean: 'Clean', ember: 'Ember' };
  const applyLook = () => { const l = state.settings.look || 'iron'; if (l !== 'classic') document.documentElement.dataset.look = l; else delete document.documentElement.dataset.look; };
  applyLook();
  const save = () => { try { localStorage.setItem(LS_KEY, JSON.stringify(state)); } catch (e) { /* storage unavailable */ } };
  const P = () => state.program;
  const ui = { week: null, busy: false, depth: null };

  // -------------------------------------------------------------- program
  const weekInfo = (n) => P().weeks[Math.min(12, Math.max(1, n)) - 1];
  function currentWeek() {
    const diff = dayDiff(ymd(new Date()), state.settings.startDate);
    return Math.min(12, Math.max(1, Math.floor(diff / 7) + 1));
  }
  const dateFor = (week, i) => ymd(addDays(parseDate(state.settings.startDate), (week - 1) * 7 + i));
  function dateInfo(date) {
    const diff = dayDiff(date, state.settings.startDate);
    const week = Math.floor(diff / 7) + 1;
    if (week < 1 || week > 12) return null;
    return { week, dayIdx: ((diff % 7) + 7) % 7 };
  }
  const daySchedule = (week, i) => (P().schedule[String(week)] || P().schedule.default)[i];

  function resolveSession(key, week) {
    const s = P().sessions[key];
    const w = weekInfo(week);
    if (!s) return null;
    if (s.type === 'lift') {
      const ov = state.overrides && state.overrides.weeks && state.overrides.weeks[String(week)] && state.overrides.weeks[String(week)][key];
      if (ov && Array.isArray(ov.exercises) && ov.exercises.length) {
        return Object.assign({}, s, { key, exercises: clone(ov.exercises), updateNote: ov.note || '' }); // an update already set the final sets
      }
      const exercises = clone(s.phases[w.phase]);
      if (w.deload) exercises.forEach((e) => { e.sets = Math.max(1, e.sets - 1); });
      return Object.assign({}, s, { key, exercises });
    }
    if (s.type === 'checklist') return Object.assign({}, s, { key, items: s.phases[w.phase] });
    return Object.assign({}, s, { key, plan: ((P().runs || {})[s.runKey] || {})[week] || '' });
  }
  function findEx(id, week) {
    const ph = weekInfo(week).phase;
    for (const s of Object.values(P().sessions)) {
      if (s.type !== 'lift') continue;
      const e = (s.phases[ph] || []).find((x) => x.id === id);
      if (e) return e;
    }
    for (const s of Object.values(P().sessions)) {
      if (s.type !== 'lift') continue;
      for (const list of Object.values(s.phases)) { const e = list.find((x) => x.id === id); if (e) return e; }
    }
    return null;
  }

  // ----------------------------------------------------------------- logs
  const logId = (date, key) => `${date}_${key}`;
  function ensureLog(date, key) {
    const id = logId(date, key);
    if (state.logs[id]) return state.logs[id];
    const info = dateInfo(date);
    const s = resolveSession(key, info.week);
    const log = { id, date, week: info.week, key, name: s.name, type: s.type, note: '', done: false, updatedAt: new Date().toISOString() };
    if (s.type === 'lift') {
      log.exercises = s.exercises.map((e) => ({ id: e.id, name: e.name, planned: e.sets, reps: e.reps, sets: [], note: '' }));
      log.warm = { items: warmItems(s).map((w) => ({ name: w.name, done: false })), note: '' };
    }
    if (s.type === 'checklist') log.items = s.items.map((i) => ({ name: i.name, done: false }));
    if (s.type === 'run') log.run = { dist: '', time: '' };
    state.logs[id] = log;
    return log;
  }
  const warmItems = (s) => (s.warmup || []).map((w) => (typeof w === 'string' ? { name: w } : w)); // older plans stored plain strings
  function touch(log) { log.updatedAt = new Date().toISOString(); save(); updateBadge(); }
  const unsynced = () => Object.values(state.logs).filter((l) => state.synced[l.id] !== l.updatedAt);
  function updateBadge() {
    const n = unsynced().length;
    const b = document.getElementById('badge');
    if (b) { b.textContent = n; b.hidden = n === 0; }
  }

  // ------------------------------------------------- progression engine
  function historyFor(exId, beforeId) {
    const out = [];
    for (const l of Object.values(state.logs)) {
      if (l.type !== 'lift' || l.id === beforeId) continue;
      const e = (l.exercises || []).find((x) => x.id === exId);
      if (!e) continue;
      const sets = e.sets.map((s) => ({ w: num(s.w), r: num(s.r) })).filter((s) => s.r > 0);
      if (sets.length) out.push({ date: l.date, planned: e.planned, sets, note: `${e.note || ''} ${l.note || ''}`.toLowerCase() });
    }
    out.sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
    return out;
  }
  const PAIN = /pain|hurt|sharp|tweak|pinch|ache|discomfort|flare|didn.?t feel (good|right)|did not feel (good|right)|felt off/;
  const HEAVY = /too heavy|too much weight|had to (go|drop|come) (down|the weight)|dropped (the )?weight|lowered (the )?weight|couldn.?t (finish|complete|get)|failed|gave out/;
  const EASY = /too easy|too light|way too easy|could (have )?(do|done) more|felt (too )?easy/;
  const stepRound = (x, step) => Math.round(x / step) * step;

  // The weight a lift was really done at. If you had to drop weight mid-exercise, use the weight most sets were done at
  // (the middle one on a tie) instead of the heaviest set. Steady or rising weights still use the heaviest.
  function workWeight(sets) {
    const ws = sets.map((s) => s.w);
    if (ws.length < 2 || ws[ws.length - 1] >= ws[0]) return Math.max(...ws);
    const count = {}; ws.forEach((x) => { count[x] = (count[x] || 0) + 1; });
    const top = Math.max(...Object.values(count));
    const tied = Object.keys(count).filter((k) => count[k] === top).map(Number).sort((a, b) => a - b);
    return tied[Math.floor((tied.length - 1) / 2)];
  }
  function suggest(e, week, sid) {
    const h = historyFor(e.id, sid);
    const [lo, hi] = e.reps;
    const w = weekInfo(week);
    if (e.force != null) { // weight pinned by a plan update
      return { w: Number(e.force), why: e.forceWhy || 'Set by your last plan update.', last: h.length ? h[0].sets.map((s) => `${fmtW(s.w)}x${s.r}`).join(', ') : null };
    }
    if (!h.length) {
      return { w: e.start, last: null, why: e.kind === 'bw' && !e.start ? 'Bodyweight. Log your reps and I will build from them.' : 'Starting weight. Adjust to leave the target reps in reserve.' };
    }
    const last = h[0];
    const lw = workWeight(last.sets);
    const ws = last.sets.filter((s) => s.w === lw);
    const lastTxt = last.sets.map((s) => `${fmtW(s.w)}x${s.r}`).join(', ');
    const missed = (x) => { const ww = workWeight(x.sets); return x.sets.filter((s) => s.w === ww).some((s) => s.r < lo); };
    const enough = ws.length >= (last.planned || e.sets);
    const allTop = enough && ws.every((s) => s.r >= hi);
    let out;
    if (e.kind === 'bw' && lw === 0) {
      out = { w: 0, why: `Beat last time (${last.sets.map((s) => s.r).join(', ')}) by a rep or two.` };
    } else if (PAIN.test(last.note)) {
      out = { w: lw, why: 'You noted discomfort last time. Hold the weight, keep form strict, drop it if it returns.', flag: true };
    } else if (w.deload) {
      out = { w: lw, why: 'Deload week: same weight, one fewer set, stay easy.' };
    } else if (HEAVY.test(last.note) && !allTop) {
      out = { w: lw, why: 'You noted it was too heavy or gave out. Stay at this weight until the reps are in range.' };
    } else if (allTop) {
      out = { w: lw + e.inc, why: `You hit ${hi}+ on every set last time. Go up ${fmtW(e.inc)}.` };
    } else if (missed(last)) {
      if (h[1] && missed(h[1])) {
        out = { w: Math.max(0, stepRound(lw * 0.925, e.inc)), why: 'Missed the rep target twice in a row. Drop a little and rebuild.' };
      } else {
        out = { w: lw, why: 'Missed some reps last time. Hold the weight and go for the target.' };
      }
    } else if (EASY.test(last.note)) {
      out = { w: lw + e.inc, why: `You said it felt too easy. Go up ${fmtW(e.inc)}.` };
    } else {
      out = { w: lw, why: `In range last time. Hold the weight, add a rep or two toward ${hi}.` };
    }
    out.last = lastTxt;
    return out;
  }

  // ------------------------------------------------------------- rendering
  function render(html, keepScroll) {
    const y = window.scrollY;
    app.innerHTML = html;
    if (keepScroll) { window.scrollTo(0, y); return; }
    window.scrollTo(0, 0);
    // Slide in from the right when going deeper, from the left when going back, fade when switching tabs.
    const depth = (location.hash.replace(/^#\/?/, '').split('/')[0] === 's') ? 2 : (/^#\/(day)\//.test(location.hash) ? 1 : 0);
    const dir = ui.depth == null || depth === ui.depth ? 'fade' : depth > ui.depth ? 'fwd' : 'back';
    ui.depth = depth;
    app.classList.remove('enter-fade', 'enter-fwd', 'enter-back');
    void app.offsetWidth;
    app.classList.add(`enter-${dir}`);
  }
  function setNav(name) {
    document.querySelectorAll('nav a').forEach((a) => a.classList.toggle('on', a.dataset.nav === name));
  }
  const back = (href, label) => `<a class="back" href="${href}">&#8249; ${esc(label)}</a>`;

  function viewWeek(n) {
    const w = weekInfo(n);
    const today = ymd(new Date());
    const tag = w.deload ? 'Deload week' : w.test ? 'Test week' : `Target RIR ${w.rir}`;
    const cards = [0, 1, 2, 3, 4, 5, 6].map((i) => {
      const d = dateFor(n, i);
      const sch = daySchedule(n, i);
      const chips = sch.items.map((k) => {
        const lg = state.logs[logId(d, k)];
        const done = lg && lg.done;
        return `<span class="chip ${done ? 'done' : ''}">${done ? '&#10003; ' : ''}${esc(P().sessions[k].name)}</span>`;
      }).join('');
      return `<a class="card day ${d === today ? 'today' : ''}" href="#/day/${d}">
        <div class="dow"><b>${dowOf(d)}</b><span>${short(d)}</span></div>
        <div class="dbody"><div class="dlabel">${esc(sch.label)}</div><div class="chips">${chips || '<span class="muted">Rest</span>'}</div></div>
      </a>`;
    }).join('');
    return `<div class="weekhead">
      <a class="step" href="#/week/${Math.max(1, n - 1)}" aria-label="Previous week">&#8249;</a>
      <div><h1>Week ${n} <small>of 12</small></h1><div class="muted">Phase ${w.phase}: ${PHASE[w.phase]} &middot; ${tag}</div></div>
      <a class="step" href="#/week/${Math.min(12, n + 1)}" aria-label="Next week">&#8250;</a>
    </div>${cards}${updateCard()}`;
  }

  function updateCard() {
    const u = state.latestUpdate;
    const a = state.action;
    const upd = u
      ? `<div class="small muted">Last update ${esc(u.date || '')}${u.changed === false ? ' (no changes needed)' : ''}</div>${(u.summary || []).map((x) => `<div class="small">&bull; ${esc(x)}</div>`).join('')}`
      : '<div class="small muted">Nothing yet. After a few logged workouts, tap Update future workouts.</div>';
    return `<div class="card pad"><div class="stitle">Plan updates</div>${upd}
      <div class="pad0"><button class="primary" id="u-run" type="button">Update future workouts</button></div>
      <div class="btnrow"><button class="ghost" id="u-check" type="button">Check status</button><button class="ghost" id="u-undo" type="button">Undo last update</button></div>
      <div class="small" id="umsg">${esc(a ? a.msg || '' : '')}</div></div>`;
  }

  function viewDay(date) {
    const info = dateInfo(date);
    if (!info) return `${back('#/', 'Week')}<p class="pad muted">That date is outside the 12-week program. Check your start date in Settings.</p>`;
    const sch = daySchedule(info.week, info.dayIdx);
    const cards = sch.items.map((k) => {
      const s = resolveSession(k, info.week);
      const lg = state.logs[logId(date, k)];
      let prog = '';
      if (s.type === 'lift') {
        const n = lg ? lg.exercises.filter((e) => e.sets.some((x) => num(x.r) > 0)).length : 0;
        prog = `${n}/${s.exercises.length} exercises logged`;
      } else if (s.type === 'checklist') {
        prog = `${lg ? lg.items.filter((i) => i.done).length : 0}/${s.items.length} done`;
      } else {
        prog = s.plan || '';
      }
      return `<a class="card session ${lg && lg.done ? 'done' : ''}" href="#/s/${date}/${k}">
        <div><div class="stitle">${esc(s.name)}${lg && lg.done ? ' <span class="ok">&#10003;</span>' : ''}</div>
        <div class="muted small">${esc(s.focus || '')}</div><div class="small">${esc(prog)}</div></div><span class="chev">&#8250;</span></a>`;
    }).join('');
    return `${back(`#/week/${info.week}`, `Week ${info.week}`)}
      <h1>${dowOf(date)} <small>${short(date)}</small></h1><div class="muted">${esc(sch.label)}</div>
      ${sch.note ? `<p class="note">${esc(sch.note)}</p>` : ''}${cards || '<p class="muted pad">Nothing scheduled. Rest up.</p>'}`;
  }

  function groupOf(tag) {
    let m = tag.match(/^(\d+)[A-Z]$/); if (m) return m[1];
    m = tag.match(/^([A-Z])\d+$/); if (m) return m[1];
    return tag;
  }

  function setRow(e, i, saved, sg) {
    const val = saved || {};
    const wv = val.w !== undefined && val.w !== '' ? val.w : (e.kind === 'bw' && !sg.w ? '' : fmtW(sg.w));
    const rv = val.r ?? '';
    const wl = e.kind === 'bw' ? '+lb' : 'lb';
    const rl = e.kind === 'dist' ? 'm' : e.side ? 'reps/side' : 'reps';
    return `<div class="set ${statusOf(rv, e.reps)}" data-i="${i}">
      <span class="idx">${i + 1}</span>
      <label class="fld"><span>${wl}</span><input class="w" inputmode="decimal" autocomplete="off" value="${esc(wv)}" placeholder="0"></label>
      <label class="fld"><span>${rl}</span><input class="r" inputmode="numeric" autocomplete="off" value="${esc(rv)}" placeholder="${e.reps[0] === e.reps[1] ? e.reps[0] : e.reps.join('-')}"></label>
      <button class="hit" type="button">Hit ${e.reps[1]}</button>
    </div>`;
  }
  function statusOf(r, reps) {
    const n = num(r);
    if (!n) return '';
    if (n >= reps[1]) return 'ok';
    if (n >= reps[0]) return 'mid';
    return 'miss';
  }

  function viewLift(date, key, info, s) {
    const id = logId(date, key);
    const log = state.logs[id];
    const w = weekInfo(info.week);
    const groups = [];
    s.exercises.forEach((e, idx) => {
      const g = groupOf(e.tag);
      const last = groups[groups.length - 1];
      if (last && last.g === g) last.items.push({ e, idx }); else groups.push({ g, items: [{ e, idx }] });
    });
    const html = groups.map((grp) => {
      const body = grp.items.map(({ e }) => {
        const sg = suggest(e, info.week, id);
        const le = log ? log.exercises.find((x) => x.id === e.id) : null;
        const n = Math.max(e.sets, le ? le.sets.length : 0);
        const rows = Array.from({ length: n }, (_, i) => setRow(e, i, le && le.sets[i], sg)).join('');
        const tgt = `${e.sets} x ${e.reps[0] === e.reps[1] ? e.reps[0] : e.reps.join('-')}${e.kind === 'dist' ? ' m' : ''}${e.side ? ' per side' : ''}`;
        return `<div class="ex" data-ex="${esc(e.id)}">
          <div class="exhead"><span class="tag">${esc(e.tag)}</span><div><div class="exname">${esc(e.name)}</div><div class="muted small">${tgt}${w.deload ? '' : ' &middot; RIR ' + esc(w.rir)}</div></div></div>
          ${e.note ? `<div class="small note2">${esc(e.note)}</div>` : ''}
          <div class="sugg ${sg.flag ? 'flag' : ''}">${sg.last ? `<div class="small">Last: ${esc(sg.last)}</div>` : ''}<div class="small"><b>${e.kind === 'bw' && !sg.w ? 'Today' : `Today: ${fmtW(sg.w)} lb`}</b> &middot; ${esc(sg.why)}</div></div>
          <div class="sets">${rows}</div>
          <div class="exfoot"><button class="addset" type="button">+ Add set</button></div>
          <textarea class="exnote" rows="1" placeholder="Notes (too easy, felt off, elbow...). Start with Pref: for a preference.">${esc(le ? le.note : '')}</textarea>
        </div>`;
      }).join('');
      return grp.items.length > 1
        ? `<div class="ss"><div class="sslabel">Superset: alternate these</div>${body}</div>`
        : body;
    }).join('');
    const wl = warmItems(s);
    const warm = wl.length ? `<details class="warm" open><summary>Warm-up <span class="muted small">${log && log.warm ? log.warm.items.filter((x) => x.done).length : 0}/${wl.length}</span></summary>
      <div class="warmbody"><div class="card list">${wl.map((w) => checkRow(w, log && log.warm && log.warm.items.find((x) => x.name === w.name), 'warm')).join('')}</div>
      <textarea class="wnote" rows="1" placeholder="Warm-up notes (what you did, what felt tight...)">${esc(log && log.warm ? log.warm.note : '')}</textarea></div></details>` : '';
    return `${back(`#/day/${date}`, dowOf(date))}
      <h1>${esc(s.name)}</h1><div class="muted">${esc(s.focus)} &middot; Week ${info.week}${w.deload ? ' (deload)' : ''}</div>${s.updateNote ? `<div class="note">Plan update: ${esc(s.updateNote)}</div>` : ''}${warm}
      ${html}${sessionFooter(log)}`;
  }

  function sessionFooter(log) {
    return `<div class="foot">
      <textarea class="snote" rows="2" placeholder="Session notes (energy, back, elbow, anything). Start with Pref: for a preference.">${esc(log ? log.note : '')}</textarea>
      <button class="primary finish" type="button">${log && log.done ? 'Marked complete (tap to undo)' : 'Mark session complete'}</button>
    </div>`;
  }

  function checkRow(it, li, group) {
    const done = li && li.done;
    return `<label class="check ${done ? 'done' : ''}" data-name="${esc(it.name)}"${group ? ` data-group="${group}"` : ''}><input type="checkbox" ${done ? 'checked' : ''}><div><div>${esc(it.name)}</div>${it.why ? `<div class="why small"><b>For:</b> ${esc(it.why)}</div>` : ''}${it.detail ? `<div class="muted small">${esc(it.detail)}</div>` : ''}</div></label>`;
  }
  function viewChecklist(date, key, info, s) {
    const log = state.logs[logId(date, key)];
    const items = s.items.map((it) => checkRow(it, log && log.items.find((x) => x.name === it.name))).join('');
    return `${back(`#/day/${date}`, dowOf(date))}<h1>${esc(s.name)}</h1><div class="muted">${esc(s.focus)}</div>
      <div class="card list">${items}</div>${sessionFooter(log)}`;
  }

  function paceOf(dist, time) {
    const d = num(dist);
    const parts = String(time).split(':').map(num);
    if (!d || !parts.length || parts.some((x) => x < 0)) return '';
    let sec = 0;
    if (parts.length === 1) sec = parts[0] * 60; else if (parts.length === 2) sec = parts[0] * 60 + parts[1]; else sec = parts[0] * 3600 + parts[1] * 60 + parts[2];
    if (!sec) return '';
    const p = sec / d;
    return `${Math.floor(p / 60)}:${pad(Math.round(p % 60) % 60)} /mi`;
  }
  function viewRun(date, key, info, s) {
    const log = state.logs[logId(date, key)];
    const r = (log && log.run) || { dist: '', time: '' };
    return `${back(`#/day/${date}`, dowOf(date))}<h1>${esc(s.name)}</h1><div class="muted">${esc(s.focus)} &middot; Week ${info.week}</div>
      <div class="card pad"><div>${esc(s.plan) || 'No run scheduled.'}</div></div>
      <div class="card pad runfields">
        <label class="fld"><span>miles</span><input id="rdist" inputmode="decimal" value="${esc(r.dist)}" placeholder="3.0"></label>
        <label class="fld"><span>time (mm:ss)</span><input id="rtime" inputmode="numeric" value="${esc(r.time)}" placeholder="30:00"></label>
        <div class="pace" id="pace">${paceOf(r.dist, r.time)}</div>
      </div>${sessionFooter(log)}`;
  }

  function viewSession(date, key) {
    const info = dateInfo(date);
    const s = info && P().sessions[key] ? resolveSession(key, info.week) : null;
    if (!s) return `${back('#/', 'Week')}<p class="pad muted">Session not found.</p>`;
    if (s.type === 'lift') return viewLift(date, key, info, s);
    if (s.type === 'checklist') return viewChecklist(date, key, info, s);
    return viewRun(date, key, info, s);
  }

  function viewProgress() {
    const ids = {};
    for (const l of Object.values(state.logs)) {
      if (l.type !== 'lift') continue;
      for (const e of l.exercises) if (e.sets.some((s) => num(s.r) > 0)) ids[e.id] = e.name;
    }
    const wk = currentWeek();
    const rows = Object.keys(ids).map((id) => {
      const h = historyFor(id, null);
      const def = findEx(id, wk);
      const sg = def ? suggest(def, wk, null) : null;
      const top = h.reduce((b, x) => { const m = Math.max(...x.sets.map((s) => s.w)); return m > b ? m : b; }, 0);
      return `<div class="card pad"><div class="stitle">${esc(ids[id])}</div>
        <div class="small muted">${h.length} session${h.length === 1 ? '' : 's'} &middot; heaviest ${fmtW(top)} lb</div>
        <div class="small">Last (${short(h[0].date)}): ${h[0].sets.map((s) => `${fmtW(s.w)}x${s.r}`).join(', ')}</div>
        ${sg ? `<div class="small"><b>Next: ${e0(def, sg)}</b></div>` : ''}</div>`;
    }).join('');
    return `<h1>Progress</h1>${rows || '<p class="muted pad">Log a workout and your lifts show up here with the next target weight.</p>'}
      <div class="pad"><button class="primary" id="copysum" type="button">Copy last 7 days for Claude</button></div>`;
  }
  const e0 = (def, sg) => (def.kind === 'bw' && !sg.w ? 'beat your reps' : `${fmtW(sg.w)} lb`);

  function viewSettings() {
    const s = state.settings;
    const n = unsynced().length;
    return `<h1>Settings</h1>
      <div class="card pad form">
        <label>Look<select id="s-look">${Object.entries(LOOKS).map(([k, v]) => `<option value="${k}" ${(s.look || 'iron') === k ? 'selected' : ''}>${v}</option>`).join('')}</select></label>
        <label>Program start (day 1 = Upper A)<input id="s-start" type="date" value="${esc(s.startDate)}"></label>
        <label>App repo, public (owner/name)<input id="s-repo" value="${esc(s.repo)}" autocapitalize="off" autocomplete="off" placeholder="owner/workoutTracker"></label>
        <label>Data repo, private (owner/name)<input id="s-data" value="${esc(s.dataRepo)}" autocapitalize="off" autocomplete="off" placeholder="owner/workoutTracker-data"></label>
        <label>Branch<input id="s-branch" value="${esc(s.branch)}" autocapitalize="off"></label>
        <label>GitHub token<input id="s-token" type="password" value="${esc(s.token)}" autocomplete="off" placeholder="github_pat_..."></label>
        <button class="primary" id="s-save" type="button">Save settings</button>
      </div>
      <div class="card pad">
        <div class="stitle">Sync</div>
        <div class="small muted">${n} unsynced log${n === 1 ? '' : 's'} &middot; last sync: ${state.lastSync ? new Date(state.lastSync).toLocaleString() : 'never'} &middot; plan v${P().version}</div>
        <div class="pad0"><button class="primary" id="s-sync" type="button">Sync now</button></div>
        <div id="syncmsg" class="small"></div>
      </div>
      ${updateCard()}
      <details class="card pad"><summary>How to make the GitHub token</summary>
        <ol class="small"><li>GitHub &rarr; Settings &rarr; Developer settings &rarr; Personal access tokens &rarr; Fine-grained tokens &rarr; Generate new token.</li>
        <li>Repository access: only select your private data repo.</li>
        <li>Permissions &rarr; Repository &rarr; Contents: Read and write.</li>
        <li>To use Update future workouts, also set Actions: Read and write.</li>
        <li>Set an expiry, generate, paste it above, and save. It stays on this phone only.</li></ol></details>
      <div class="pad"><button class="danger" id="s-clearlogs" type="button">Clear logs on this device (keep settings and token)</button></div>
      <div class="pad0"><button class="danger" id="s-reset" type="button">Erase everything on this device</button></div>`;
  }

  // ------------------------------------------------------------ interaction
  function toast(msg) {
    const t = document.getElementById('toast');
    t.textContent = msg; t.classList.add('show');
    clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove('show'), 2600);
  }
  function ctx(target) {
    const m = location.hash.match(/^#\/s\/([^/]+)\/([^/]+)/);
    return m ? { date: m[1], key: m[2] } : null;
  }
  function liftEx(log, id) { return log.exercises.find((x) => x.id === id); }

  function readSets(exEl) {
    return [...exEl.querySelectorAll('.set')].map((row) => ({ w: row.querySelector('.w').value.trim(), r: row.querySelector('.r').value.trim() }));
  }
  function saveExercise(exEl) {
    const c = ctx(); if (!c) return;
    const log = ensureLog(c.date, c.key);
    let e = liftEx(log, exEl.dataset.ex);
    if (!e) { // the plan changed after this log was created
      const def = resolveSession(c.key, log.week).exercises.find((x) => x.id === exEl.dataset.ex);
      e = { id: def.id, name: def.name, planned: def.sets, reps: def.reps, sets: [], note: '' };
      log.exercises.push(e);
    }
    e.sets = readSets(exEl);
    e.note = exEl.querySelector('.exnote').value;
    touch(log);
  }

  app.addEventListener('input', (ev) => {
    const t = ev.target;
    const c = ctx();
    if (t.matches('.set input')) {
      const exEl = t.closest('.ex');
      const info = dateInfo(c.date);
      const def = resolveSession(c.key, info.week).exercises.find((x) => x.id === exEl.dataset.ex);
      t.closest('.set').className = `set ${statusOf(t.closest('.set').querySelector('.r').value, def.reps)}`;
      if (t.classList.contains('w')) { // carry a changed weight to the sets still to do (no reps logged yet)
        let after = false;
        for (const row of exEl.querySelectorAll('.set')) {
          if (row === t.closest('.set')) { after = true; continue; }
          if (after && !row.querySelector('.r').value.trim()) row.querySelector('.w').value = t.value;
        }
      }
      saveExercise(exEl);
    } else if (t.matches('.exnote')) {
      saveExercise(t.closest('.ex'));
    } else if (t.matches('.wnote')) {
      const log = ensureLog(c.date, c.key);
      if (!log.warm) log.warm = { items: [], note: '' };
      log.warm.note = t.value; touch(log);
    } else if (t.matches('.snote')) {
      const log = ensureLog(c.date, c.key); log.note = t.value; touch(log);
    } else if (t.id === 'rdist' || t.id === 'rtime') {
      const log = ensureLog(c.date, c.key);
      log.run = { dist: document.getElementById('rdist').value, time: document.getElementById('rtime').value };
      document.getElementById('pace').textContent = paceOf(log.run.dist, log.run.time);
      touch(log);
    }
  });

  app.addEventListener('change', (ev) => {
    const t = ev.target;
    if (t.id === 's-look') { state.settings.look = t.value; applyLook(); save(); return; }
    if (t.matches('.check input')) {
      const c = ctx(); const log = ensureLog(c.date, c.key);
      const name = t.closest('.check').dataset.name;
      if (t.closest('.check').dataset.group === 'warm') { // warm-up ticks live on lift logs
        if (!log.warm) log.warm = { items: [], note: '' };
        let w = log.warm.items.find((x) => x.name === name);
        if (!w) { w = { name, done: false }; log.warm.items.push(w); }
        w.done = t.checked; t.closest('.check').classList.toggle('done', t.checked); touch(log);
        const sum = document.querySelector('details.warm summary .small'); if (sum) sum.textContent = `${log.warm.items.filter((x) => x.done).length}/${document.querySelectorAll('.check[data-group="warm"]').length}`;
        return;
      }
      let item = log.items.find((x) => x.name === name);
      if (!item) { item = { name, done: false }; log.items.push(item); }
      item.done = t.checked;
      t.closest('.check').classList.toggle('done', t.checked);
      touch(log);
    }
  });

  app.addEventListener('click', async (ev) => {
    if (ev.target.closest('.hit, .primary, .check') && navigator.vibrate) navigator.vibrate(8);
    const t = ev.target.closest('button');
    if (!t) return;
    const c = ctx();
    if (t.classList.contains('hit')) {
      const row = t.closest('.set'); const exEl = t.closest('.ex');
      const info = dateInfo(c.date);
      const def = resolveSession(c.key, info.week).exercises.find((x) => x.id === exEl.dataset.ex);
      row.querySelector('.r').value = def.reps[1];
      row.className = `set ${statusOf(def.reps[1], def.reps)}`;
      saveExercise(exEl);
    } else if (t.classList.contains('addset')) {
      const exEl = t.closest('.ex');
      saveExercise(exEl);
      const log = ensureLog(c.date, c.key);
      const e = liftEx(log, exEl.dataset.ex);
      const last = e.sets[e.sets.length - 1] || { w: '', r: '' };
      e.sets.push({ w: last.w, r: '' });
      touch(log);
      render(viewSession(c.date, c.key), true);
    } else if (t.classList.contains('finish')) {
      const log = ensureLog(c.date, c.key);
      log.done = !log.done; touch(log);
      toast(log.done ? 'Session complete. Hit Sync when you are ready.' : 'Marked as not complete.');
      render(viewSession(c.date, c.key), true);
    } else if (t.id === 's-save') {
      const g = (id) => document.getElementById(id).value.trim();
      state.settings.startDate = g('s-start') || state.settings.startDate;
      state.settings.look = g('s-look') || 'iron'; applyLook();
      state.settings.repo = g('s-repo'); state.settings.dataRepo = g('s-data'); state.settings.branch = g('s-branch') || 'main'; state.settings.token = g('s-token');
      save(); toast('Settings saved.');
    } else if (t.id === 's-sync') {
      doSync();
    } else if (t.id === 's-clearlogs') {
      if (confirm('Clear all logs and notes on this device? Your settings and token stay. Logs already on GitHub are not deleted.')) {
        state.logs = {}; state.synced = {}; state.shas = {}; state.latestUpdate = null; state.latestSha = null; state.action = null;
        save(); updateBadge(); toast('Logs cleared on this device.'); route();
      }
    } else if (t.id === 's-reset') {
      if (confirm('Erase all logs and settings on this device? Synced logs stay on GitHub.')) {
        try { localStorage.removeItem(LS_KEY); } catch (e) { /* ignore */ }
        state = loadState(); await loadProgram(); route();
      }
    } else if (t.id === 'copysum') {
      copyText(buildSummary(7)); toast('Copied. Paste it into Claude.');
    } else if (t.id === 'u-run') {
      runWorkflow('update-plan.yml', 'Update future workouts');
    } else if (t.id === 'u-undo') {
      if (confirm('Undo the last automatic plan update?')) runWorkflow('undo-plan.yml', 'Undo');
    } else if (t.id === 'u-check') {
      checkWorkflow();
    }
  });

  document.getElementById('syncbtn').addEventListener('click', () => doSync());

  async function copyText(text) {
    try { await navigator.clipboard.writeText(text); return; } catch (e) { /* fall back */ }
    const ta = document.createElement('textarea'); ta.value = text; document.body.appendChild(ta); ta.select();
    try { document.execCommand('copy'); } catch (e) { /* ignore */ }
    ta.remove();
  }

  function buildSummary(days) {
    const cutoff = ymd(addDays(new Date(), -days));
    const logs = Object.values(state.logs).filter((l) => l.date >= cutoff).sort((a, b) => (a.date < b.date ? -1 : 1));
    const lines = [`Workout log, last ${days} days (plan v${P().version})`];
    for (const l of logs) {
      lines.push('', `${l.date} ${l.name}${l.done ? ' [complete]' : ''} (week ${l.week})`);
      if (l.type === 'lift') {
        for (const e of l.exercises) {
          const sets = e.sets.filter((s) => num(s.r) > 0).map((s) => `${s.w || 0}x${s.r}`).join(', ');
          if (sets || e.note) lines.push(`- ${e.name}: ${sets || 'not logged'} (target ${e.planned}x${e.reps.join('-')})${e.note ? ` NOTE: ${e.note}` : ''}`);
        }
      } else if (l.type === 'run' && l.run) {
        lines.push(`- ${l.run.dist || '?'} mi in ${l.run.time || '?'} ${paceOf(l.run.dist, l.run.time)}`);
      } else if (l.type === 'checklist') {
        lines.push(`- ${l.items.filter((i) => i.done).length}/${l.items.length} done`);
      }
      if (l.warm) { const wd = l.warm.items.filter((x) => x.done).length; lines.push(`- Warm-up: ${wd}/${l.warm.items.length} done${l.warm.note ? ` NOTE: ${l.warm.note}` : ''}`); }
      if (l.note) lines.push(`Session note: ${l.note}`);
    }
    return lines.join('\n');
  }

  // ------------------------------------------------------------------- sync
  const b64enc = (s) => btoa(unescape(encodeURIComponent(s)));
  const b64dec = (s) => decodeURIComponent(escape(atob(s.replace(/\n/g, ''))));

  async function gh(path, opts = {}, repo = state.settings.dataRepo) {
    const { token } = state.settings;
    const r = await fetch(`https://api.github.com/repos/${repo}${path}`, Object.assign({ cache: 'no-store' }, opts, {
      headers: Object.assign({ Accept: 'application/vnd.github+json', Authorization: `Bearer ${token}`, 'X-GitHub-Api-Version': '2022-11-28' }, opts.headers || {})
    }));
    if (r.status === 401) throw new Error('GitHub rejected the token (401). Check it in Settings.');
    return r;
  }
  async function apiError(r, what, repo = state.settings.dataRepo) {
    let m = '';
    try { m = (await r.json()).message || ''; } catch (e) { /* no body */ }
    if (r.status === 404) return new Error(`GitHub 404 ${what}. The token cannot see "${repo}". Check the repo name in Settings, and that the token was given access to that repo with Contents: Read and write.`);
    if (r.status === 403) return new Error(`GitHub 403 ${what}: ${m || 'no permission'}. Set the token's Contents permission to Read and write.`);
    return new Error(`GitHub ${r.status} ${what}${m ? `: ${m}` : ''}`);
  }
  async function getFile(path, repo) {
    const r = await gh(`/contents/${path}?ref=${encodeURIComponent(state.settings.branch)}`, {}, repo);
    if (r.status === 404) return null;
    if (!r.ok) throw await apiError(r, `reading ${path}`, repo);
    return r.json();
  }
  async function putFile(path, content, sha, message) {
    const body = { message, content: b64enc(content), branch: state.settings.branch };
    if (sha) body.sha = sha;
    let r = await gh(`/contents/${path}`, { method: 'PUT', body: JSON.stringify(body) });
    if (r.status === 409 || r.status === 422) {
      const cur = await getFile(path);
      if (cur) { body.sha = cur.sha; r = await gh(`/contents/${path}`, { method: 'PUT', body: JSON.stringify(body) }); }
    }
    if (!r.ok) throw await apiError(r, `writing ${path}`);
    return (await r.json()).content.sha;
  }

  function buildTargets() {
    const wk = currentWeek();
    const out = {};
    // Only the lift sessions scheduled this week, keyed by session so shared lifts (e.g. DB bench in a test session) never overwrite each other.
    const keys = new Set([0, 1, 2, 3, 4, 5, 6].flatMap((i) => daySchedule(wk, i).items));
    for (const key of keys) {
      const s = P().sessions[key];
      if (!s || s.type !== 'lift') continue;
      for (const e of resolveSession(key, wk).exercises) {
        const sg = suggest(e, wk, null);
        out[`${key}/${e.id}`] = { name: e.name, target: `${e.sets}x${e.reps.join('-')}`, nextWeight: sg.w, why: sg.why, last: sg.last };
      }
    }
    const cutoff = ymd(addDays(new Date(), -14));
    const all = Object.values(state.logs).flatMap((l) => {
      const n = [];
      if (l.note) n.push({ date: l.date, session: l.name, note: l.note });
      if (l.warm && l.warm.note) n.push({ date: l.date, session: l.name, exercise: 'Warm-up', note: l.warm.note });
      for (const e of l.exercises || []) if (e.note) n.push({ date: l.date, session: l.name, exercise: e.name, note: e.note });
      return n;
    }).sort((a, b) => (a.date < b.date ? -1 : 1));
    // Notes that read like a preference ("Pref: ...", "I'd rather...", "I like...") so they can be folded into preferences/preferences.md.
    const PREF = /^\s*pref(erence)?s?\b|\bi('d| would)? (prefer|rather|like|love|hate|want|don.?t (like|want))\b/i;
    return {
      generatedAt: new Date().toISOString(), currentWeek: wk, planVersion: P().version, targets: out,
      recentNotes: all.filter((n) => n.date >= cutoff),
      preferenceNotes: all.filter((n) => PREF.test(n.note))
    };
  }

  async function doSync() {
    if (ui.busy) return false;
    const s = state.settings;
    const say = (m) => { const msg = document.getElementById('syncmsg'); if (msg) msg.textContent = m; }; // look it up each time: route() re-renders the page
    if (!s.dataRepo || !s.token) { toast('Add your data repo and token in Settings first.'); location.hash = '#/settings'; return false; }
    ui.busy = true; document.getElementById('syncbtn').classList.add('spin'); say('Syncing...');
    try {
      let pulled = 0; let pushed = 0;
      // 0. make sure the token can actually see and write the data repo (a bad token/repo shows up as 404)
      const rr = await gh('');
      if (!rr.ok) throw await apiError(rr, 'opening the data repo');
      const info = await rr.json();
      if (info.permissions && info.permissions.push === false) throw new Error('The token is read-only on the data repo. Set Contents to Read and write.');
      // 1. pull remote logs
      const dirR = await gh(`/contents/data/logs?ref=${encodeURIComponent(s.branch)}`);
      const remote = dirR.status === 404 ? [] : dirR.ok ? await dirR.json() : (() => { throw new Error(`GitHub ${dirR.status} listing logs`); })();
      const remoteSha = {};
      for (const f of remote) {
        if (!f.name.endsWith('.json')) continue;
        const id = f.name.replace(/\.json$/, '');
        remoteSha[id] = f.sha;
        const local = state.logs[id];
        if (local && state.shas[id] === f.sha) continue;
        const file = await getFile(`data/logs/${f.name}`);
        if (!file) continue;
        const rl = JSON.parse(b64dec(file.content));
        if (!local || rl.updatedAt > local.updatedAt) { state.logs[id] = rl; state.synced[id] = rl.updatedAt; pulled++; }
        state.shas[id] = f.sha;
      }
      // 2. push local changes
      for (const l of unsynced()) {
        state.shas[l.id] = await putFile(`data/logs/${l.id}.json`, JSON.stringify(l, null, 1), state.shas[l.id] || remoteSha[l.id], `Log ${l.id}`);
        state.synced[l.id] = l.updatedAt; pushed++;
      }
      // 3. push computed targets
      const tf = await getFile('data/targets.json');
      await putFile('data/targets.json', JSON.stringify(buildTargets(), null, 1), tf && tf.sha, 'Update targets');
      // 4. pull program
      let planNote = '';
      try {
        const pf = s.repo ? await getFile('docs/program.json', s.repo) : null; // public app repo
        if (pf && pf.sha !== state.programSha) {
          const np = JSON.parse(b64dec(pf.content));
          if (!P() || np.version >= P().version) { if (P() && np.version > P().version) planNote = ` New plan v${np.version} loaded.`; state.program = np; }
          state.programSha = pf.sha;
        }
      } catch (e) { /* plan check is best-effort; Pages also serves the latest plan on load */ }
      // 5. pull plan edits and the last update summary from the private data repo (both optional)
      try {
        const of = await getFile('plan/overrides.json');
        if (of && of.sha !== state.overridesSha) {
          const o = JSON.parse(b64dec(of.content));
          if (!state.overrides || (o.rev || 0) >= (state.overrides.rev || 0)) { state.overrides = o; planNote = planNote || ' Plan edits loaded.'; }
          state.overridesSha = of.sha;
        }
        const lf = await getFile('updates/latest.json');
        if (lf && lf.sha !== state.latestSha) { state.latestUpdate = JSON.parse(b64dec(lf.content)); state.latestSha = lf.sha; }
      } catch (e) { /* optional */ }
      state.lastSync = new Date().toISOString(); save(); updateBadge();
      const m = `Synced: ${pushed} sent, ${pulled} received.${planNote}`;
      toast(m); route(); say(m);
      return true;
    } catch (e) {
      const m = e.message && e.message.includes('Failed to fetch') ? 'Offline or blocked. Try again with a connection.' : e.message;
      toast(m); say(m);
      return false;
    } finally {
      ui.busy = false; document.getElementById('syncbtn').classList.remove('spin');
    }
  }

  // ------------------------------------------------- plan update workflows
  function actionMsg(m) {
    if (state.action) state.action.msg = m;
    save();
    const el = document.getElementById('umsg');
    if (el) el.textContent = m;
    toast(m);
  }
  async function runWorkflow(wf, label) {
    const s = state.settings;
    if (ui.busy) return;
    if (!s.dataRepo || !s.token) { toast('Add your data repo and token in Settings first.'); location.hash = '#/settings'; return; }
    if (wf === 'update-plan.yml') { // send the latest logs first so the job sees them
      const ok = await doSync();
      if (!ok) return;
    }
    ui.busy = true;
    try {
      const r = await gh(`/actions/workflows/${wf}/dispatches`, { method: 'POST', body: JSON.stringify({ ref: s.branch }) });
      if (r.status === 204) {
        state.action = { wf, at: new Date().toISOString(), msg: '', done: false };
        actionMsg(`${label} started. It takes a few minutes. Tap Check status.`);
      } else if (r.status === 404 || r.status === 403) {
        throw new Error(`Could not start it (${r.status}). The token needs Actions: Read and write on the data repo, and the workflow must exist there.`);
      } else {
        throw await apiError(r, 'starting the workflow');
      }
    } catch (e) {
      const m = e.message && e.message.includes('Failed to fetch') ? 'Offline or blocked. Try again with a connection.' : e.message;
      toast(m); const el = document.getElementById('umsg'); if (el) el.textContent = m;
    } finally { ui.busy = false; }
  }
  async function checkWorkflow() {
    const a = state.action;
    const stamp = () => ' (checked ' + new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit', second: '2-digit' }) + ')';
    const say = (m) => actionMsg(m + stamp());
    if (!a) { say('Nothing has been started from this phone yet.'); return; }
    const el0 = document.getElementById('umsg'); if (el0) el0.textContent = 'Checking...';
    try {
      const r = await gh(`/actions/workflows/${a.wf}/runs?per_page=1&branch=${encodeURIComponent(state.settings.branch)}`);
      if (!r.ok) throw await apiError(r, 'checking the job');
      const run = ((await r.json()).workflow_runs || [])[0];
      if (!run || new Date(run.created_at) < new Date(a.at) - 120000) { say('Waiting for the job to start. Check again in a moment.'); return; }
      if (run.status !== 'completed') { say(`Running (${run.status}). Check again in a minute.`); return; }
      if (run.conclusion === 'success') {
        if (!a.done) { a.done = true; save(); await doSync(); }
        say('Finished. The new plan is loaded. Check the Week tab.');
      } else {
        a.done = true; say(`The job ended with "${run.conclusion}". Nothing was changed. Details: ${run.html_url}`);
      }
    } catch (e) {
      { const m = e.message || 'Could not check.'; const el = document.getElementById('umsg'); if (el) el.textContent = m + stamp(); toast(m); }
    }
  }

  // ------------------------------------------------------------------ boot
  async function loadProgram() {
    try {
      const r = await fetch('program.json', { cache: 'no-cache' });
      if (r.ok) {
        const p = await r.json();
        if (!state.program || p.version > state.program.version) { state.program = p; save(); }
      }
    } catch (e) { /* offline: use cached */ }
  }

  function route() {
    if (!state.program) { app.innerHTML = '<p class="pad muted">Could not load the program. Connect once to download it.</p>'; return; }
    const parts = (location.hash.replace(/^#/, '') || '/').split('/').filter(Boolean);
    const name = parts[0] || 'week';
    setNav(name === 'day' || name === 's' || name === 'week' ? 'week' : name);
    if (name === 'day') return render(viewDay(parts[1]));
    if (name === 's') return render(viewSession(parts[1], parts[2]));
    if (name === 'progress') return render(viewProgress());
    if (name === 'settings') return render(viewSettings());
    const n = name === 'week' && parts[1] ? Number(parts[1]) : (ui.week || currentWeek());
    ui.week = Math.min(12, Math.max(1, n || 1));
    return render(viewWeek(ui.week));
  }
  window.addEventListener('hashchange', route);

  (async () => {
    await loadProgram();
    updateBadge();
    route();
    if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).catch(() => {});
  })();
})();
