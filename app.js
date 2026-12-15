/* Studio Town. Plain JS, no libraries. All game text lives in content.json. */
(() => {
'use strict';

const SAVE_KEY = 'studioTown.save.v1';
const N = 6;                 // town grid size
const TW = 60, TH = 30;      // iso tile width and height in px
const INK = '#3a362f';
const TREES = [[0, 0], [5, 1], [0, 4], [4, 5], [1, 2], [5, 4], [3, 0]];

let C = null;   // content
let S = null;   // saved state
let placing = null;  // {id, move}
let lastNew = null;

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const rnd = a => a[Math.floor(Math.random() * a.length)];
const sameSet = (a, b) => a.length === b.length && a.every(x => b.includes(x));

/* ---------- storage ---------- */
const store = {
  get() { try { return JSON.parse(localStorage.getItem(SAVE_KEY)); } catch (e) { return null; } },
  set(v) { try { localStorage.setItem(SAVE_KEY, JSON.stringify(v)); } catch (e) { /* storage blocked: play without saving */ } },
  clear() { try { localStorage.removeItem(SAVE_KEY); } catch (e) {} }
};
function fresh() {
  return { v: 1, coins: C.game.startCoins, rep: 0, stage: 0, placed: [{ id: 'hq', x: 2, y: 2 }],
    done: {}, missed: {}, rewarded: {}, reach: 0, rank: 0, tips: [], cards: [], crushBest: 0, intro: false, plays: 0 };
}
function adopt(s) {
  const old = s || {};
  S = Object.assign(fresh(), old);
  const ids = new Set([...C.features, ...decos()].map(f => f.id));
  S.placed = (Array.isArray(S.placed) ? S.placed : []).filter(p => p && ids.has(p.id));
  if (!S.placed.some(p => p.id === 'hq')) S.placed.unshift({ id: 'hq', x: 2, y: 2 });
  ['tips', 'cards'].forEach(k => { if (!Array.isArray(S[k])) S[k] = []; });
  ['done', 'missed', 'rewarded'].forEach(k => { if (!S[k] || typeof S[k] !== 'object') S[k] = {}; });
  // older saves: stage could be past the last stage, and finished stages were counted by index
  const n = C.stages.length;
  S.stage = Math.max(0, Math.min(+S.stage || 0, n - 1));
  if (!old.rewarded) C.stages.forEach((st, i) => { if (i < (+old.stage || 0)) S.rewarded[st.id] = true; });
  if (!('reach' in old)) S.reach = S.stage;
  S.reach = Math.max(S.stage, Math.min(+S.reach || 0, n - 1));
  S.rank = Math.max(0, +S.rank || 0);
}
function load() { adopt(store.get()); }
const save = () => store.set(S);

/* ---------- content helpers ---------- */
const F = id => C.features.find(f => f.id === id);
const decos = () => C.decorations || [];
const D = id => decos().find(d => d.id === id);
const thing = id => F(id) || D(id);              // a feature building or a decoration
const thingName = t => t.building || t.name;
const T = id => C.tips.find(t => t.id === id);
const stageOf = job => C.stages.findIndex(s => s.id === job.stage);
const placedIds = () => S.placed.map(p => p.id);
const isPlaced = id => S.placed.some(p => p.id === id);
const stageComplete = i => stageJobs(i).every(j => S.done[j.id]);
const allDone = () => C.stages.every((s, i) => stageComplete(i));
// buildings open up to the furthest stage you have reached, so going back keeps them
function unlocked() { return C.stages.slice(0, S.reach + 1).flatMap(s => s.unlocks); }
function unlockStage(id) { return C.stages.findIndex(s => s.unlocks.includes(id)); }
function stageJobs(i) { return C.jobs.filter(j => stageOf(j) === i); }
// a stage's clients arrive together, once every building unlocked up to that stage is built,
// so the arrival of a client does not hint at which building is the answer
function stageReady(si) { return C.stages.slice(0, si + 1).every(s => s.unlocks.every(isPlaced)); }
// only the clients of the stage you are playing
function queue() {
  return C.jobs.filter(j => stageOf(j) === S.stage && !S.done[j.id] && stageReady(S.stage) && j.best.every(isPlaced));
}

/* ---------- studio rank ---------- */
const ranks = () => (C.ranks && C.ranks.length ? C.ranks : [{ name: 'Studio', rep: 0 }]);
function rankAt(rep) { let r = 0; ranks().forEach((k, i) => { if (rep >= k.rep) r = i; }); return r; }
function decoOpen(id) { const i = ranks().findIndex(k => k.unlocks === id); return i < 0 || i <= rankAt(S.rep); }
function rankBar() {
  const rs = ranks(), i = rankAt(S.rep), next = rs[i + 1];
  const pct = next ? Math.round(100 * (S.rep - rs[i].rep) / (next.rep - rs[i].rep)) : 100;
  return { name: rs[i].name, next, pct: Math.max(0, Math.min(100, pct)) };
}
function renderRank() {
  const r = rankBar();
  $('#rankName').textContent = r.name;
  $('#rankFill').style.width = r.pct + '%';
  $('#rankBtn').setAttribute('aria-label', `Studio rank: ${r.name}${r.next ? `. ${r.next.rep - S.rep} reputation to ${r.next.name}` : ''}. Show all ranks`);
}
function openRanks() {
  const now = rankAt(S.rep);
  openSheet(`<h3>Studio rank</h3>
    <p class="muted">Spot on answers earn the most reputation. Your studio moves up a rank as reputation grows.</p>
    <div class="blist">${ranks().map((k, i) => {
      const d = k.unlocks && D(k.unlocks);
      return `<div class="bitem ${i > now ? 'locked' : ''}">${d ? iconSVG(d) : '<span class="rank-no">' + (i + 1) + '</span>'}<span><b>${esc(k.name)}</b><small>${i ? k.rep + ' reputation' : 'Where every studio starts'}${d ? '. Unlocks the ' + esc(d.name) : ''}</small></span>${i === now ? '<span class="tag ok">You</span>' : i < now ? '<span class="muted">Done</span>' : `<span class="muted">${k.rep - S.rep} to go</span>`}</div>`;
    }).join('')}</div>
    <div class="row end"><button class="btn small" data-act="close" type="button">Close</button></div>`);
}
// celebrate a new rank once; if a few were passed at once, show the highest and list every new decoration
function checkRank(then) {
  const now = rankAt(S.rep);
  if (now <= S.rank) { then(); return; }
  const gained = ranks().slice(S.rank + 1, now + 1);
  S.rank = now; save();
  const k = ranks()[now];
  const ds = gained.map(g => g.unlocks && D(g.unlocks)).filter(Boolean);
  openSheet(`<div class="verdict best">New rank</div>
    <h3>You are now a${/^[AEIOU]/.test(k.name) ? 'n' : ''} ${esc(k.name)}</h3>
    <p>${esc(k.text || '')}</p>
    ${ds.length ? `<div class="sec">Unlocked in Build</div><div class="blist">${ds.map(d => `<div class="bitem">${iconSVG(d)}<span><b>${esc(d.name)}</b><small>${esc(d.text)}</small></span><span class="muted">${d.cost} coins</span></div>`).join('')}</div>` : ''}
    <div class="row end">${ds.length ? '<button class="btn small ghost" data-act="close" type="button">Later</button><button class="btn small" data-act="build" type="button">Open Build</button>' : '<button class="btn small" data-act="close" type="button">Great</button>'}</div>`, then);
}

/* ---------- choosing a stage ---------- */
function freePlots() {
  const taken = new Set(S.placed.map(p => p.x + ',' + p.y));
  const all = [];
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) if (!taken.has(x + ',' + y)) all.push([x, y]);
  // fill from the middle of town outwards
  return all.sort((p, q) => (Math.abs(p[0] - 2.5) + Math.abs(p[1] - 2.5)) - (Math.abs(q[0] - 2.5) + Math.abs(q[1] - 2.5)));
}
const andList = xs => xs.length < 2 ? xs.join('') : xs.slice(0, -1).join(', ') + ' and ' + xs[xs.length - 1];
function missingFor(i) { return C.stages.slice(0, i + 1).flatMap(s => s.unlocks).filter(id => F(id) && !isPlaced(id)); }
function openStages() {
  openSheet(`<h3>Choose a stage</h3>
    <p class="muted">Play any stage. Jumping ahead builds the buildings you need, free. Jobs you have finished replay as practice, ${C.game.practiceCoins} coins and no reputation.</p>
    <div class="slist">${C.stages.map((st, i) => {
      const jobs = stageJobs(i), done = jobs.filter(j => S.done[j.id]).length, miss = missingFor(i).map(F);
      const state = i === S.stage ? '<span class="tag ok">Playing</span>' : stageComplete(i) ? '<span class="tag">Done</span>' : '';
      return `<button class="sitem${i === S.stage ? ' on' : ''}" data-stage="${i}" type="button">
        <span class="sno">${i + 1}</span>
        <span><b>${esc(st.name)}</b> ${state}<small>${done} of ${jobs.length} jobs done${miss.length ? '. Builds ' + andList(miss.map(f => 'the ' + esc(f.building))) + ' for you' : ''}</small></span></button>`;
    }).join('')}</div>
    <div class="row end"><button class="btn small ghost" data-act="close" type="button">Close</button></div>`);
}
function chooseStage(i) {
  if (i < 0 || i >= C.stages.length) return;
  const built = [], plots = freePlots();
  missingFor(i).forEach(id => { const p = plots.shift(); if (p) { S.placed.push({ id, x: p[0], y: p[1] }); built.push(F(id).building); lastNew = id; } });
  S.stage = i; S.reach = Math.max(S.reach, i);
  save(); closeSheet(); showView('town'); renderAll();
  toast(`Now playing ${C.stages[i].name}.${built.length ? ' ' + built.length + (built.length === 1 ? ' building' : ' buildings') + ' built for you.' : ''}`);
}

function validate() {
  const ids = new Set(C.features.map(f => f.id));
  const tipIds = new Set(C.tips.map(t => t.id));
  const warn = m => console.warn('[content.json] ' + m);
  C.jobs.forEach(j => {
    if (stageOf(j) < 0) warn(`job ${j.id} has unknown stage "${j.stage}"`);
    [...j.best, ...(j.ok || []).flat()].forEach(b => { if (!ids.has(b)) warn(`job ${j.id} uses unknown building "${b}"`); });
    if (j.tip && !tipIds.has(j.tip)) warn(`job ${j.id} uses unknown tip "${j.tip}"`);
    j.best.forEach(b => { const u = C.stages.findIndex(s => s.unlocks.includes(b)); if (u > stageOf(j) || u < 0) warn(`job ${j.id} needs "${b}", which is not unlocked by stage "${j.stage}", so this job never appears`); });
    j.ok = j.ok || [];
  });
  C.stages.forEach(s => s.unlocks.forEach(u => { if (!ids.has(u)) warn(`stage ${s.id} unlocks unknown feature "${u}"`); }));
  C.tips.forEach(t => { if (!ids.has(t.feature)) warn(`tip ${t.id} has unknown feature "${t.feature}"`); });
}

/* ---------- colour ---------- */
function shade(hex, f) {
  const n = parseInt(hex.slice(1), 16);
  let r = n >> 16, g = (n >> 8) & 255, b = n & 255;
  const t = f < 0 ? 0 : 255, p = Math.abs(f);
  r = Math.round((t - r) * p + r); g = Math.round((t - g) * p + g); b = Math.round((t - b) * p + b);
  return '#' + ((1 << 24) + (r << 16) + (g << 8) + b).toString(16).slice(1);
}
function hash(str) { let h = 2166136261; for (const ch of str) { h ^= ch.charCodeAt(0); h = Math.imul(h, 16777619); } return h >>> 0; }

/* ---------- isometric drawing ---------- */
function makeIso(ox, oy, tw = TW, th = TH) {
  const P = (x, y, z = 0) => [ox + (x - y) * tw / 2, oy + (x + y) * th / 2 - z];
  const pts = a => a.map(p => p.map(v => v.toFixed(1)).join(',')).join(' ');
  const poly = (a, fill, sw = .9, stroke = INK) => `<polygon points="${pts(a)}" style="fill:${fill};stroke:${stroke};stroke-width:${sw}" stroke-linejoin="round"/>`;
  const line = (a, b, w = .7, col = INK) => `<line x1="${a[0].toFixed(1)}" y1="${a[1].toFixed(1)}" x2="${b[0].toFixed(1)}" y2="${b[1].toFixed(1)}" stroke="${col}" stroke-width="${w}" stroke-linecap="round"/>`;
  // box from (x0,y0) to (x1,y1), z0..z1 in px
  function box(x0, y0, x1, y1, z0, z1, col) {
    const top = shade(col, .35), left = col, right = shade(col, -.18);
    return poly([P(x0, y1, z0), P(x1, y1, z0), P(x1, y1, z1), P(x0, y1, z1)], left) +
      poly([P(x1, y0, z0), P(x1, y1, z0), P(x1, y1, z1), P(x1, y0, z1)], right) +
      poly([P(x0, y0, z1), P(x1, y0, z1), P(x1, y1, z1), P(x0, y1, z1)], top);
  }
  // window rows on the two visible faces
  function windows(x0, y0, x1, y1, z0, z1, rows, cols) {
    let s = '';
    for (let r = 0; r < rows; r++) {
      const za = z0 + (z1 - z0) * (r + .3) / rows, zb = z0 + (z1 - z0) * (r + .75) / rows;
      for (let c = 0; c < cols; c++) {
        const u = (c + .3) / cols, v = (c + .7) / cols;
        const xa = x0 + (x1 - x0) * u, xb = x0 + (x1 - x0) * v;
        s += poly([P(xa, y1, za), P(xb, y1, za), P(xb, y1, zb), P(xa, y1, zb)], '#eef1ee', .6);
        const ya = y0 + (y1 - y0) * u, yb = y0 + (y1 - y0) * v;
        s += poly([P(x1, ya, za), P(x1, yb, za), P(x1, yb, zb), P(x1, ya, zb)], '#dfe4e2', .6);
      }
    }
    return s;
  }
  return { P, poly, line, box, windows, pts };
}

function drawBuilding(I, f, gx, gy) {
  const { P, poly, line, box, windows } = I;
  const c = f.colour || '#c9b79c';
  const a = .14, x0 = gx + a, y0 = gy + a, x1 = gx + 1 - a, y1 = gy + 1 - a;
  const xm = (x0 + x1) / 2, ym = (y0 + y1) / 2;
  const flat = ['park', 'walkway', 'raingarden', 'plaza'].includes(f.shape);
  let s = flat ? '' : poly([P(gx + .06, gy + .06), P(gx + .94, gy + .06), P(gx + .94, gy + .94), P(gx + .06, gy + .94)], 'rgba(0,0,0,.07)', 0, 'none');
  switch (f.shape) {
    case 'gable': {
      const h = 26, r = 16;
      s += box(x0, y0, x1, y1, 0, h, c) + windows(x0, y0, x1, y1, 0, h, 1, 3);
      const roof = shade(c, -.32);
      s += poly([P(x0, y0, h), P(x1, y0, h), P(x1, ym, h + r), P(x0, ym, h + r)], shade(roof, .1));
      s += poly([P(x0, y1, h), P(x1, y1, h), P(x1, ym, h + r), P(x0, ym, h + r)], roof);
      s += poly([P(x1, y0, h), P(x1, y1, h), P(x1, ym, h + r)], shade(c, .2));
      break;
    }
    case 'survey': {
      const h = 22;
      s += box(x0, y0, x1, y1, 0, h, c) + windows(x0, y0, x1, y1, 0, h, 1, 2);
      s += box(xm - .14, ym - .14, xm + .14, ym + .14, h, h + 10, shade(c, .15));
      const base = P(xm, ym, h + 10), tip = P(xm, ym, h + 34);
      s += line(base, tip, 1);
      s += `<path d="M${tip[0]} ${tip[1]} l11 3 l-11 4z" fill="#d9a77e" stroke="${INK}" stroke-width=".7" stroke-linejoin="round"/>`;
      s += `<ellipse cx="${base[0] - 9}" cy="${base[1] - 12}" rx="5" ry="3" fill="#eef1ee" stroke="${INK}" stroke-width=".7" transform="rotate(-25 ${base[0] - 9} ${base[1] - 12})"/>`;
      break;
    }
    case 'vault': {
      const h = 16, R = (y1 - y0) / 2, k = 12;
      s += box(x0, y0, x1, y1, 0, h, c);
      // barrel roof along x: strips from back to front
      const arc = i => { const t = Math.PI * i / k; return [ym - Math.cos(t) * R, h + Math.sin(t) * 18]; };
      for (let i = 0; i < k; i++) {
        const [ya, za] = arc(i), [yb, zb] = arc(i + 1);
        s += poly([P(x0, ya, za), P(x1, ya, za), P(x1, yb, zb), P(x0, yb, zb)], shade(c, .1 + .25 * Math.sin(Math.PI * (i + .5) / k)), .35);
      }
      const end = [];
      for (let i = 0; i <= k; i++) { const [y, z] = arc(i); end.push(P(x1, y, z)); }
      s += poly(end, shade(c, -.05));
      s += poly([P(x0 + .12, y1, 2), P(x1 - .12, y1, 2), P(x1 - .12, y1, h - 3), P(x0 + .12, y1, h - 3)], '#eef1ee', .6);
      break;
    }
    case 'tower': {
      const h = 58, b = .1;
      s += box(x0 + b, y0 + b, x1 - b, y1 - b, 0, h, c) + windows(x0 + b, y0 + b, x1 - b, y1 - b, 0, h, 4, 2);
      s += box(x0 + .02, y0 + .02, x1 - .02, y1 - .02, h, h + 4, shade(c, -.25));
      break;
    }
    case 'sawtooth': {
      const h = 18, r = 12, n = 3, w = (x1 - x0) / n;
      s += box(x0, y0, x1, y1, 0, h, c) + windows(x0, y0, x1, y1, 0, h, 1, 3);
      for (let i = 0; i < n; i++) {
        const xa = x0 + i * w, xb = xa + w;
        s += poly([P(xa, y0, h), P(xb, y0, h + r), P(xb, y1, h + r), P(xa, y1, h)], shade(c, -.28));
        s += poly([P(xa, y1, h), P(xb, y1, h), P(xb, y1, h + r)], shade(c, .05));
        s += poly([P(xb, y0, h), P(xb, y1, h), P(xb, y1, h + r), P(xb, y0, h + r)], '#dfe7ea');
      }
      break;
    }
    case 'bridge': {
      const water = '#b9cbd0';
      s += poly([P(gx, gy + .25), P(gx + 1, gy + .25), P(gx + 1, gy + .75), P(gx, gy + .75)], water, .5);
      s += line(P(gx + .15, gy + .4), P(gx + .4, gy + .4), .5, '#ffffff') + line(P(gx + .55, gy + .6), P(gx + .85, gy + .6), .5, '#ffffff');
      const d = 14, ya = gy + .36, yb = gy + .64;
      s += box(gx + .02, ya, gx + .2, yb, 0, d, shade(c, -.1));
      s += box(gx + .8, ya, gx + .98, yb, 0, d, shade(c, -.1));
      // arch on the front face
      const arch = [];
      for (let i = 0; i <= 12; i++) { const t = i / 12; arch.push(P(gx + .2 + .6 * t, yb, 2 + Math.sin(Math.PI * t) * 10)); }
      s += box(gx + .02, ya, gx + .98, yb, d, d + 4, c);
      s += `<polyline points="${I.pts(arch)}" fill="none" stroke="${INK}" stroke-width=".9"/>`;
      for (const t of [.1, .3, .5, .7, .9]) s += line(P(gx + .02 + .96 * t, yb, d + 4), P(gx + .02 + .96 * t, yb, d + 11), .7);
      s += line(P(gx + .02, yb, d + 11), P(gx + .98, yb, d + 11), .9);
      break;
    }
    case 'print': {
      const h = 22, r = 12;
      s += box(x0, y0, x1, y1, 0, h, c);
      s += poly([P(x0, y0, h), P(x1, y0, h + r), P(x1, y1, h + r), P(x0, y1, h)], shade(c, -.25));
      s += poly([P(x0, y1, h), P(x1, y1, h), P(x1, y1, h + r)], c);
      s += poly([P(x1, y0, h), P(x1, y1, h), P(x1, y1, h + r), P(x1, y0, h + r)], shade(c, -.18));
      s += poly([P(xm - .14, y1, 0), P(xm + .14, y1, 0), P(xm + .14, y1, 14), P(xm - .14, y1, 14)], '#eef1ee', .6);
      for (let i = 0; i < 3; i++) s += line(P(xm - .14, y1, 3 + i * 4), P(xm + .14, y1, 3 + i * 4), .5);
      s += box(x0 + .08, y0 + .08, x0 + .22, y0 + .22, h, h + 20, shade(c, -.1));
      break;
    }
    case 'shop': {
      const h = 24;
      s += box(x0, y0, x1, y1, 0, h, c);
      // full glazed grid on the front face
      s += poly([P(x0 + .04, y1, 2), P(x1 - .04, y1, 2), P(x1 - .04, y1, h - 3), P(x0 + .04, y1, h - 3)], '#e5ecee', .6);
      for (let i = 1; i < 4; i++) { const x = x0 + .04 + (x1 - x0 - .08) * i / 4; s += line(P(x, y1, 2), P(x, y1, h - 3), .5); }
      s += line(P(x0 + .04, y1, h / 2), P(x1 - .04, y1, h / 2), .5);
      // rooftop skylight pyramid
      const top = h, cx = xm, cy = ym;
      s += poly([P(cx - .18, cy - .18, top), P(cx + .18, cy - .18, top), P(cx, cy, top + 12)], shade(c, .3));
      s += poly([P(cx + .18, cy - .18, top), P(cx + .18, cy + .18, top), P(cx, cy, top + 12)], '#dfe7ea');
      s += poly([P(cx - .18, cy + .18, top), P(cx + .18, cy + .18, top), P(cx, cy, top + 12)], '#eef1ee');
      break;
    }
    case 'park': {
      s += I.poly([P(gx + .08, gy + .08), P(gx + .92, gy + .08), P(gx + .92, gy + .92), P(gx + .08, gy + .92)], '#c3cfae', .7);
      s += line(P(gx + .08, gy + .62), P(gx + .92, gy + .62), 3.2, '#e8dfcc') + line(P(gx + .08, gy + .62), P(gx + .92, gy + .62), .4, '#b9ab90');
      s += box(gx + .55, gy + .72, gx + .8, gy + .8, 3, 5, '#b48d68') + line(P(gx + .57, gy + .76, 0), P(gx + .57, gy + .76, 3), .6) + line(P(gx + .78, gy + .76, 0), P(gx + .78, gy + .76, 3), .6);
      s += smallTree(I, gx + .3, gy + .3, 1) + smallTree(I, gx + .72, gy + .28, .8) + smallTree(I, gx + .26, gy + .8, .75);
      break;
    }
    case 'walkway': {
      s += I.poly([P(gx, gy + .32), P(gx + 1, gy + .32), P(gx + 1, gy + .68), P(gx, gy + .68)], '#e3dac7', .6);
      for (let i = 1; i < 5; i++) s += line(P(gx + i / 5, gy + .32), P(gx + i / 5, gy + .68), .4, '#b9ab90');
      const h = 18;
      s += smallTree(I, gx + .5, gy + .14, .7);
      for (const x of [.1, .5, .9]) for (const y of [.36, .64]) s += line(P(gx + x, gy + y, 0), P(gx + x, gy + y, h), 1);
      s += box(gx + .02, gy + .3, gx + .98, gy + .7, h, h + 3, c);
      s += smallTree(I, gx + .3, gy + .86, .7);
      break;
    }
    case 'raingarden': {
      s += I.poly([P(gx + .08, gy + .08), P(gx + .92, gy + .08), P(gx + .92, gy + .92), P(gx + .08, gy + .92)], '#c3cfae', .7);
      const pond = [];
      for (let i = 0; i < 16; i++) { const t = Math.PI * 2 * i / 16; pond.push(P(gx + .5 + Math.cos(t) * .3, gy + .52 + Math.sin(t) * .22)); }
      s += I.poly(pond, '#b9cbd0', .7);
      s += line(P(gx + .36, gy + .5), P(gx + .52, gy + .5), .5, '#ffffff') + line(P(gx + .5, gy + .6), P(gx + .64, gy + .6), .5, '#ffffff');
      for (const [x, y] of [[.2, .3], [.24, .74], [.8, .4], [.76, .78], [.5, .2]]) {
        const b = P(gx + x, gy + y);
        s += line(b, [b[0] - 2, b[1] - 9], .7, '#5f7352') + line(b, [b[0] + 1, b[1] - 11], .7, '#5f7352') + line(b, [b[0] + 3, b[1] - 8], .7, '#5f7352');
      }
      for (const [x, y] of [[.66, .24], [.3, .52], [.62, .84]]) { const b = P(gx + x, gy + y); s += `<ellipse cx="${b[0].toFixed(1)}" cy="${(b[1] - 1).toFixed(1)}" rx="3" ry="1.8" style="fill:#d6d0c4;stroke:${INK};stroke-width:.6"/>`; }
      break;
    }
    case 'plaza': {
      s += I.poly([P(gx + .04, gy + .04), P(gx + .96, gy + .04), P(gx + .96, gy + .96), P(gx + .04, gy + .96)], '#e3dac7', .7);
      for (let i = 1; i < 4; i++) { s += line(P(gx + .04 + .23 * i, gy + .04), P(gx + .04 + .23 * i, gy + .96), .4, '#b9ab90'); s += line(P(gx + .04, gy + .04 + .23 * i), P(gx + .96, gy + .04 + .23 * i), .4, '#b9ab90'); }
      s += smallTree(I, gx + .14, gy + .14, .8);
      s += box(gx + .38, gy + .38, gx + .62, gy + .62, 0, 5, '#cfc6b4');
      s += box(gx + .46, gy + .46, gx + .54, gy + .54, 5, 24, c);
      const top = P(gx + .5, gy + .5, 30);
      s += `<circle cx="${top[0].toFixed(1)}" cy="${top[1].toFixed(1)}" r="6" style="fill:none;stroke:${INK};stroke-width:1.6"/><circle cx="${top[0].toFixed(1)}" cy="${top[1].toFixed(1)}" r="6" style="fill:none;stroke:#d9a77e;stroke-width:.8"/>`;
      s += box(gx + .12, gy + .8, gx + .32, gy + .86, 0, 4, '#b48d68') + box(gx + .8, gy + .12, gx + .86, gy + .32, 0, 4, '#b48d68');
      break;
    }
    default: { // office: two storeys with parapet
      const h = 36;
      s += box(x0, y0, x1, y1, 0, h, c) + windows(x0, y0, x1, y1, 0, h, 2, 3);
      s += box(x0, y0, x1, y1, h, h + 4, shade(c, -.2));
      s += box(xm - .1, ym - .1, xm + .14, ym + .14, h + 4, h + 10, shade(c, .2));
    }
  }
  return s;
}

function smallTree(I, gx, gy, k = 1) {
  const [x, y] = I.P(gx, gy);
  return `<line x1="${x.toFixed(1)}" y1="${y.toFixed(1)}" x2="${x.toFixed(1)}" y2="${(y - 9 * k).toFixed(1)}" stroke="${INK}" stroke-width=".8"/>` +
    `<ellipse cx="${x.toFixed(1)}" cy="${(y - 14 * k).toFixed(1)}" rx="${(7 * k).toFixed(1)}" ry="${(7.5 * k).toFixed(1)}" style="fill:#b9c6a6;stroke:${INK};stroke-width:.7"/>`;
}
function treeAt(I, gx, gy) {
  const [x, y] = I.P(gx + .5, gy + .5);
  return `<g class="tree"><line x1="${x}" y1="${y}" x2="${x}" y2="${y - 12}" stroke="${INK}" stroke-width=".9"/>` +
    `<ellipse cx="${x}" cy="${y - 18}" rx="9" ry="10" fill="#b9c6a6" stroke="${INK}" stroke-width=".8"/>` +
    `<ellipse cx="${x + 5}" cy="${y - 13}" rx="6" ry="6" fill="#a8b894" stroke="${INK}" stroke-width=".8"/></g>`;
}

/* Small building icon used in pickers and lists */
function iconSVG(f) {
  const I = makeIso(40, 30, 52, 26);
  return `<svg viewBox="0 -36 80 94" aria-hidden="true">${drawBuilding(I, f, 0, 0)}</svg>`;
}

/* ---------- town ---------- */
function drawTown() {
  const svg = $('#town');
  const pad = 70, w = N * TW, h = N * TH + pad + 16;
  svg.setAttribute('viewBox', `0 0 ${w + 12} ${h}`);
  svg.classList.toggle('placing', !!placing); // buildings let taps through to the plots behind them
  const I = makeIso(w / 2 + 6, pad);
  const occ = {};
  S.placed.forEach(p => { occ[p.x + ',' + p.y] = p.id; });
  let ground = '', things = [];
  // ground slab edge
  ground += I.poly([I.P(0, N, 0), I.P(N, N, 0), I.P(N, N, -6), I.P(0, N, -6)], 'var(--paper2)', .7, 'var(--tile-line)');
  ground += I.poly([I.P(N, 0, 0), I.P(N, N, 0), I.P(N, N, -6), I.P(N, 0, -6)], 'var(--line)', .7, 'var(--tile-line)');
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const free = placing && !occ[x + ',' + y];
    ground += `<polygon class="plot${free ? ' free' : ''}" data-x="${x}" data-y="${y}" points="${I.pts([I.P(x, y), I.P(x + 1, y), I.P(x + 1, y + 1), I.P(x, y + 1)])}" style="fill:var(${free ? '--free' : '--tile'});stroke:var(--tile-line);stroke-width:.7"/>`;
  }
  // footpath from HQ to the front edge, as a light hint of a street
  S.placed.forEach(p => {
    const f = thing(p.id);
    if (!f) return;
    const cls = 'bld' + (p.id === lastNew ? ' new' : '');
    things.push({ k: p.x + p.y + .5, s: `<g class="${cls}" data-id="${p.id}">${drawBuilding(I, f, p.x, p.y)}</g>` });
  });
  TREES.forEach(([x, y]) => { if (!occ[x + ',' + y] && !placing) things.push({ k: x + y + .4, s: treeAt(I, x, y) }); });
  things.sort((a, b) => a.k - b.k);
  svg.innerHTML = ground + things.map(t => t.s).join('');
  lastNew = null;
}

function onTownTap(e) {
  const b = e.target.closest('.bld');
  const plot = e.target.closest('.plot');
  if (placing) {
    if (!plot) { if (b) toast('That plot is taken. Pick a free one.'); return; }
    const x = +plot.dataset.x, y = +plot.dataset.y;
    if (S.placed.some(p => p.x === x && p.y === y)) { toast('That plot is taken. Pick a free one.'); return; }
    const f = thing(placing.id);
    if (placing.move) {
      S.placed.find(p => p.id === placing.id).x = x;
      S.placed.find(p => p.id === placing.id).y = y;
      toast(`${thingName(f)} moved.`);
    } else {
      if (S.coins < f.cost) { toast('Not enough coins.'); endPlacing(); return; }
      S.coins -= f.cost;
      S.placed.push({ id: f.id, x, y });
      toast(f.feature ? `${f.building} built. It holds ${f.feature}.` : `${f.name} built.`);
    }
    lastNew = f.id;
    endPlacing();
    save(); renderAll();
    return;
  }
  if (b) openInfo(b.dataset.id);
}
function startPlacing(id, move = false) {
  placing = { id, move };
  closeSheet();
  showView('town');
  $('#placeText').textContent = `Tap a free plot for the ${thingName(thing(id))}`;
  $('#placeBanner').hidden = false;
  drawTown();
}
function endPlacing() { placing = null; $('#placeBanner').hidden = true; drawTown(); }

/* ---------- header, stage, queue ---------- */
let shownCoins = null, shownRep = null;
function renderStats() {
  const ce = $('#coins'), re = $('#rep');
  if (shownCoins !== null && S.coins !== shownCoins) bump(ce);
  if (shownRep !== null && S.rep !== shownRep) bump(re);
  ce.textContent = S.coins; re.textContent = S.rep;
  shownCoins = S.coins; shownRep = S.rep;
  renderRank();
}
function bump(el) { const p = el.parentElement; p.classList.remove('bump'); void p.offsetWidth; p.classList.add('bump'); }

function renderStage() {
  const n = C.stages.length;
  const steps = C.stages.map((s, i) => `<i class="${i === S.stage ? 'now' : stageComplete(i) ? 'done' : ''}" title="${esc(s.name)}"></i>`).join('');
  const st = C.stages[S.stage], jobs = stageJobs(S.stage), done = jobs.filter(j => S.done[j.id]).length;
  const sub = allDone() ? 'Studio complete. Every stage is done, so jobs replay as practice.'
    : stageComplete(S.stage) ? 'Stage done. Its jobs replay as practice.' : `${done} of ${jobs.length} jobs done in this stage`;
  $('#stageCard').innerHTML = `<div class="stage-top"><span class="stage-name">${esc(st.name)}</span><span class="stage-no">Stage ${S.stage + 1} of ${n} <span class="change">Change</span></span></div>
      <div class="steps" style="--n:${n}">${steps}</div>
      <div class="stage-sub">${sub}</div>`;
  $('#stageCard').setAttribute('aria-label', `${st.name}, stage ${S.stage + 1} of ${n}. ${sub} Tap to choose a stage.`);
}

const AVA = ['#9a8f7e', '#7f9c78', '#7895aa', '#a78aa3', '#c48f72', '#b59a5a'];
function avatar(name) {
  const ini = name.replace(/^(Encik|Puan|Mr\.|Ms\.|Dr\.|Ar\.)\s*/i, '').split(/\s+/).map(w => w[0]).join('').slice(0, 2).toUpperCase();
  return `<span class="ava" style="background:${AVA[hash(name) % AVA.length]}">${esc(ini)}</span>`;
}
function renderQueue() {
  const q = queue();
  const el = $('#queue');
  if (q.length) {
    el.innerHTML = q.slice(0, 3).map((j, i) => `<button class="job" data-job="${esc(j.id)}" type="button" style="animation-delay:${i * 60}ms">
      ${avatar(j.client)}<span><b>${esc(j.title)}</b><small>${esc(j.client)}, ${esc(j.role)}</small></span>
      <span class="pay">${S.missed[j.id] ? '<small>Second try</small><br>' : ''}+${pay(j, 'best')}</span></button>`).join('') +
      (q.length > 3 ? `<p class="muted" style="margin:2px 4px">${q.length - 3} more waiting</p>` : '');
    return;
  }
  const need = unlocked().filter(id => !isPlaced(id)).map(F).filter(Boolean);
  if (need.length) {
    const names = need.map(f => `the <b>${esc(f.building)}</b>`).join(' and ');
    el.innerHTML = `<div class="empty">New clients arrive once ${names} ${need.length > 1 ? 'are' : 'is'} built.
      <div><button class="btn small" data-act="build" type="button">Open Build</button></div></div>`;
  } else if (stageComplete(S.stage) && stageJobs(S.stage).length) {
    el.innerHTML = `<p class="muted" style="margin:2px 4px">Replay as practice, ${C.game.practiceCoins} coins each</p>` + stageJobs(S.stage).map(j => `<button class="job" data-replay="${esc(j.id)}" type="button">
      ${avatar(j.client)}<span><b>${esc(j.title)}</b><small>${esc(j.client)}, ${esc(j.role)}</small></span>
      <span class="pay"><small>${S.done[j.id] === 'best' ? 'Spot on' : 'Done'}</small><br>+${C.game.practiceCoins}</span></button>`).join('') +
      `<div><button class="btn small ghost" data-act="stages" type="button">Choose a stage</button></div>`;
  } else if (allDone()) {
    el.innerHTML = `<div class="empty">All jobs are done. Practise a random job for ${C.game.practiceCoins} coins, or play Prompt Crush.
      <div><button class="btn small" data-act="practice" type="button">Practise a job</button></div></div>`;
  } else {
    el.innerHTML = `<div class="empty">No clients right now.</div>`;
  }
}

function renderAll() { renderStats(); renderStage(); drawTown(); renderQueue(); }

/* ---------- sheets and toast ---------- */
let sheetClose = null;
function openSheet(html, onClose) {
  $('#sheetIn').innerHTML = html;
  $('#sheet').hidden = false; $('#sheetBg').hidden = false;
  $('#sheet').scrollTop = 0;
  sheetClose = onClose || null;
  const first = $('#sheet button, #sheet a');
  if (first) first.focus({ preventScroll: true });
}
function closeSheet() {
  if ($('#sheet').hidden) return;
  $('#sheet').hidden = true; $('#sheetBg').hidden = true;
  const cb = sheetClose; sheetClose = null;
  if (cb) cb();
}
let toastT;
function toast(msg) {
  const t = $('#toast'); t.textContent = msg; t.classList.add('on');
  clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('on'), 2200);
}

/* ---------- jobs ---------- */
let jobSel = [], jobNow = null, practice = false;
function openJob(id, isPractice = false) {
  const j = C.jobs.find(x => x.id === id);
  if (!j) return;
  jobNow = j; jobSel = []; practice = isPractice;
  const avail = placedIds().map(F).filter(Boolean);
  openSheet(`
    <div class="client">${avatar(j.client)}<div><b>${esc(j.client)}</b><div class="muted">${esc(j.role)}</div></div></div>
    <h3>${esc(j.title)}</h3>
    <div class="brief">${esc(j.text)}</div>
    ${!isPractice && S.missed[j.id] ? `<div class="tipbox"><div class="lbl">Hint from your last try</div><p>${esc(S.missed[j.id])}</p><p class="muted">Second try pays half.</p></div>` : ''}
    <div class="muted">Which buildings should do this job? Pick 1 or 2.</div>
    <div class="picks">${avail.map(f => `<button class="pick" data-pick="${f.id}" type="button" aria-pressed="false">${iconSVG(f)}<b>${esc(f.building)}</b><small>${esc(f.feature)}</small></button>`).join('')}</div>
    <button class="btn wide" id="sendJob" type="button" disabled>Send to the studio</button>
  `);
}
function togglePick(id) {
  if (jobSel.includes(id)) jobSel = jobSel.filter(x => x !== id);
  else if (jobSel.length >= 2) { toast('Pick up to 2 buildings.'); return; }
  else jobSel.push(id);
  $$('.pick').forEach(b => {
    const on = jobSel.includes(b.dataset.pick);
    b.classList.toggle('on', on); b.setAttribute('aria-pressed', on);
    b.classList.toggle('off', jobSel.length >= 2 && !on);
  });
  $('#sendJob').disabled = !jobSel.length;
}
function pickTip(j) {
  if (j.tip && !S.tips.includes(j.tip)) return j.tip;
  const pool = C.tips.filter(t => j.best.includes(t.feature) && !S.tips.includes(t.id));
  if (pool.length) return rnd(pool).id;
  return j.tip || (C.tips.find(t => t.feature === j.best[0]) || {}).id;
}
// coins and reputation for a result; a second try after a miss pays half
function pay(j, res) {
  const base = res === 'best' ? j.coins : res === 'ok' ? Math.round(j.coins / 2) : 0;
  return S.missed[j.id] ? Math.round(base / 2) : base;
}
function repFor(j, res) {
  const base = res === 'best' ? C.game.spotOnRep : res === 'ok' ? C.game.worksRep : 0;
  return S.missed[j.id] ? (res === 'best' ? C.game.worksRep : 0) : base;
}
// a hint that does not give the answer away: how many of the picks were right, and how many buildings the job needs
function hintFor(j, picked) {
  const right = picked.filter(id => j.best.includes(id)).length;
  const need = j.best.length === 1 ? 'The best fit uses 1 building.' : 'The best fit uses 2 buildings working together.';
  let s;
  if (!right) s = picked.length === 1 ? 'That building is not the best fit.' : 'Neither of those buildings is the best fit.';
  else if (picked.length > j.best.length) s = 'One of your picks is right, but you sent one too many.';
  else s = right === 1 && picked.length === 2 ? 'One of your 2 picks is right.' : 'Your pick is right, but it needs a partner.';
  return [s, need, j.hint || ''].filter(Boolean).join(' ');
}
function sendJob() {
  const j = jobNow;
  let res = 'miss';
  if (sameSet(jobSel, j.best)) res = 'best';
  else if (j.ok.some(o => sameSet(jobSel, o))) res = 'ok';
  let coins = 0, rep = 0;
  const second = !practice && !!S.missed[j.id];
  const hint = res === 'miss' ? hintFor(j, jobSel) : '';
  if (practice) { coins = res === 'miss' ? 0 : C.game.practiceCoins; }
  else { coins = pay(j, res); rep = repFor(j, res); }
  S.coins += coins; S.rep += rep;
  if (!practice && res !== 'miss') { S.done[j.id] = res; delete S.missed[j.id]; }
  if (!practice && res === 'miss') S.missed[j.id] = hint;
  const showAnswer = res !== 'miss' || practice;
  const tipId = pickTip(j);
  const tip = T(tipId);
  const newTip = tip && !S.tips.includes(tip.id);
  if (tip && res !== 'miss' && newTip) S.tips.push(tip.id);
  save();
  const bestNames = j.best.map(id => F(id)).filter(Boolean).map(f => `<span class="tag ok">${esc(f.building)} = ${esc(f.feature)}</span>`).join('');
  const head = { best: 'Spot on', ok: 'That works', miss: 'Not quite' }[res];
  const sub = res === 'miss' ? (practice ? 'No coins this time.' : 'No coins this time. The client will come back for a second try, which pays half.')
    : `+${coins} coins${rep ? `, +${rep} reputation` : ''}${second ? '. Half reward for a second try.' : ''}${res === 'ok' ? (second ? ' There is a better fit.' : '. There is a better fit.') : ''}`;
  const tf = tip && F(tip.feature);
  openSheet(`
    <div class="verdict ${res}">${head}</div>
    <p class="muted">${esc(sub)}</p>
    ${showAnswer ? `<p><b>Best fit:</b><br>${bestNames}</p>
    <p>${esc(j.why)}</p>
    ${j.notConfirmed ? '<span class="tag warn">Not confirmed in Anthropic docs</span>' : ''}` : `<div class="tipbox"><div class="lbl">Hint</div><p>${esc(hint)}</p></div>`}
    ${tip && res !== 'miss' ? `<div class="tipbox"><div class="lbl">${newTip ? 'New tip' : 'Tip'}: ${esc(tf ? tf.feature : '')}</div><p>${esc(tip.what)}</p><p>${esc(tip.use)}</p>${tip.notConfirmed ? '<span class="tag warn">Not confirmed in Anthropic docs</span>' : ''}</div>` : ''}
    <div class="row end"><button class="btn" id="afterJob" type="button">${res === 'miss' ? 'Try again later' : 'Back to town'}</button></div>
  `, afterJob);
  renderStats();
}
function afterJob() {
  renderAll();
  checkRank(checkStage);
}
// the next stage you have not finished: later stages first, then earlier ones
function nextOpenStage(from) {
  const n = C.stages.length;
  for (let k = 1; k < n; k++) { const i = (from + k) % n; if (!stageComplete(i)) return i; }
  return -1;
}
function checkStage() {
  const st = C.stages[S.stage];
  if (!stageJobs(S.stage).length || !stageComplete(S.stage) || S.rewarded[st.id]) return;
  S.rewarded[st.id] = true;
  const ni = nextOpenStage(S.stage);
  if (ni >= 0) { S.stage = ni; S.reach = Math.max(S.reach, ni); }
  S.coins += st.rewardCoins || 0;
  const bonus = (st.bonusTips || []).map(T).filter(t => t && !S.tips.includes(t.id));
  bonus.forEach(t => S.tips.push(t.id));
  save();
  const next = ni >= 0 ? C.stages[ni] : null;
  const nextUnlocks = next ? next.unlocks.map(F).filter(f => f && !isPlaced(f.id)) : [];
  openSheet(`
    <div class="verdict best">${esc(st.name)} complete</div>
    <p class="muted">+${st.rewardCoins || 0} coins for finishing the stage.</p>
    ${next ? `<h3 style="margin-top:12px">Next: ${esc(next.name)}</h3><p>${esc(next.intro)}</p>
      <div class="blist">${nextUnlocks.map(f => `<div class="bitem">${iconSVG(f)}<span><b>${esc(f.building)}</b><small>${esc(f.feature)}</small></span><span class="muted">${f.cost} coins</span></div>`).join('')}</div>`
      : `<h3 style="margin-top:12px">Studio complete</h3><p>You have used every Claude feature in this town. New features appear here when content.json is updated.</p>`}
    ${bonus.length ? `<div class="sec">Stage reward: ${bonus.length} new tips</div>${bonus.map(t => `<div class="tipbox"><div class="lbl">${esc(F(t.feature).feature)}</div><p>${esc(t.what)}</p><p>${esc(t.use)}</p></div>`).join('')}` : ''}
    <div class="row end">${nextUnlocks.length ? '<button class="btn" data-act="build" type="button">Open Build</button>' : '<button class="btn" data-act="close" type="button">' + (next ? 'Meet the clients' : 'Done') + '</button>'}</div>
  `, renderAll);
  renderAll();
}
function practiseJob() {
  const done = C.jobs.filter(j => S.done[j.id] && j.best.every(isPlaced));
  if (!done.length) return;
  openJob(rnd(done).id, true);
}

/* ---------- build and info ---------- */
function openBuild() {
  const un = unlocked();
  const items = C.features.map(f => {
    let right, cls = '';
    if (isPlaced(f.id)) right = '<span class="tag ok">Built</span>';
    else if (un.includes(f.id)) right = `<button class="btn small" data-build="${f.id}" type="button" ${S.coins < f.cost ? 'disabled' : ''}>${f.cost} coins</button>`;
    else { const si = unlockStage(f.id); right = `<span class="muted">${si >= 0 ? esc(C.stages[si].name) : 'Later'}</span>`; cls = 'locked'; }
    return `<div class="bitem ${cls}">${iconSVG(f)}<span><b>${esc(f.building)}</b><small>${esc(f.feature)}</small></span>${right}</div>`;
  }).join('');
  const short = un.some(id => !isPlaced(id) && S.coins < F(id).cost);
  const deco = decos().map(d => {
    const r = ranks().find(k => k.unlocks === d.id);
    const right = isPlaced(d.id) ? '<span class="tag ok">Built</span>'
      : decoOpen(d.id) ? `<button class="btn small" data-build="${d.id}" type="button" ${S.coins < d.cost ? 'disabled' : ''}>${d.cost} coins</button>`
      : `<span class="muted">${r ? esc(r.name) : 'Later'}</span>`;
    return `<div class="bitem ${isPlaced(d.id) || decoOpen(d.id) ? '' : 'locked'}">${iconSVG(d)}<span><b>${esc(d.name)}</b><small>${esc(d.text)}</small></span>${right}</div>`;
  }).join('');
  openSheet(`<h3>Build</h3>
    <p class="muted">Each building is a Claude feature. New ones open at each project stage.</p>
    <div class="blist">${items}</div>
    ${deco ? `<div class="sec">Decorations</div><p class="muted">Rewards for your studio rank. They make the town nicer and teach nothing, so they are optional.</p><div class="blist">${deco}</div>` : ''}
    ${short ? '<p class="muted">Short of coins? A quick round of Prompt Crush earns more.</p><div class="row"><button class="btn small ghost" data-view-go="crush" type="button">Play Prompt Crush</button></div>' : ''}`);
}
function openInfo(id) {
  const f = F(id);
  const d = !f && D(id);
  if (d) {
    openSheet(`<div class="client">${iconSVG(d).replace('<svg', '<svg style="width:84px;height:72px"')}<div><h3>${esc(d.name)}</h3><div class="muted">Decoration</div></div></div>
      <p>${esc(d.text)}</p>
      <div class="row end"><button class="btn small ghost" data-move="${d.id}" type="button">Move</button><button class="btn small" data-act="close" type="button">Close</button></div>`);
    return;
  }
  if (!f) return;
  openSheet(`
    <div class="client">${iconSVG(f).replace('<svg', '<svg style="width:84px;height:72px"')}<div><h3>${esc(f.building)}</h3><div class="muted">Claude feature: <b>${esc(f.feature)}</b></div></div></div>
    <p>${esc(f.summary)}</p>
    <ul class="facts">${(f.facts || []).map(x => `<li>${esc(x)}</li>`).join('')}</ul>
    <p><span class="tag ok">Checked against Anthropic docs, ${esc(C.meta.checkedOn)}</span>
    ${f.notConfirmed ? `<br><span class="tag warn">Not confirmed</span> <span class="muted">${esc(f.notConfirmed)}</span>` : ''}</p>
    ${f.source ? `<p><a href="${esc(f.source)}" target="_blank" rel="noopener">Read the official page</a></p>` : ''}
    <div class="row end"><button class="btn small ghost" data-move="${f.id}" type="button">Move</button><button class="btn small" data-act="close" type="button">Close</button></div>
  `);
}

/* ---------- notebook ---------- */
let bookTab = 'tips';
function renderBook() {
  $$('.tab').forEach(t => t.classList.toggle('on', t.dataset.tab === bookTab));
  const el = $('#bookBody');
  const codeBar = `<div class="codebar"><span class="muted">Playing on another device too? Move your progress with a save code.</span>
    <div class="row"><button class="btn small" data-act="code-out" type="button">Copy save code</button><button class="btn small ghost" data-act="code-in" type="button">Paste save code</button></div></div>`;
  if (bookTab === 'tips') {
    const groups = C.features.map(f => {
      const tips = C.tips.filter(t => t.feature === f.id);
      if (!tips.length) return '';
      return `<div class="sec">${esc(f.feature)} <span style="font-weight:400">(${esc(f.building)})</span></div>` + tips.map(t => S.tips.includes(t.id)
        ? `<div class="tipcard"><p>${esc(t.what)}</p><p class="muted">${esc(t.use)}</p>${t.notConfirmed ? '<span class="tag warn">Not confirmed in Anthropic docs</span>' : ''}</div>`
        : `<div class="tipcard lock">Locked. Finish jobs to earn this tip.</div>`).join('');
    }).join('');
    el.innerHTML = `${codeBar}<p class="progress">${S.tips.length} of ${C.tips.length} tips collected</p>${groups}${settingsHTML()}`;
  } else if (bookTab === 'cards') {
    el.innerHTML = S.cards.length
      ? `<p class="progress">${S.cards.length} render cards. Tap one to see and copy the prompt.</p><div class="cards-grid">${S.cards.map((c, i) => `<button class="rcard" data-card="${i}" type="button">${renderArt(c.parts, c.seed)}<p>${esc(c.parts.Subject)}</p></button>`).join('')}</div>`
      : '<div class="empty">No render cards yet. Play Prompt Crush and fill all 6 prompt parts.</div>';
  } else {
    el.innerHTML = `<p class="progress">Each feature was checked against Anthropic's documentation on ${esc(C.meta.checkedOn)}.</p>` +
      C.features.map(f => `<div class="bitem" style="margin-bottom:8px">${iconSVG(f)}<span><b>${esc(f.feature)}</b><small>${esc(f.summary)}</small>${f.notConfirmed ? '<br><span class="tag warn">Has a not confirmed note</span>' : ''}</span><button class="btn small ghost" data-info="${f.id}" type="button">More</button></div>`).join('');
  }
}
function settingsHTML() {
  return `<div class="settings">
    <div class="muted">Content version ${esc(C.meta.contentVersion)}.</div>
    <div class="row"><button class="btn small ghost" data-act="reload" type="button">Check for new content</button><button class="btn small ghost" data-act="reset" type="button">Reset progress</button></div></div>`;
}

/* ---------- save codes: move progress between devices by hand ---------- */
const CODE_TAG = 'STUDIOTOWN1:', CODE_END = ':END';
function saveCode() {
  const bytes = new TextEncoder().encode(JSON.stringify({ ...S, exportedAt: Date.now() }));
  let bin = '';
  bytes.forEach(b => { bin += String.fromCharCode(b); });
  return CODE_TAG + btoa(bin) + CODE_END;
}
function readCode(text) {
  // finds the code even if it was pasted with other words around it, such as a chat message
  const m = new RegExp(CODE_TAG + '([A-Za-z0-9+/=\\s]+?)' + CODE_END).exec(text || '') || new RegExp(CODE_TAG + '([A-Za-z0-9+/=]+)').exec(text || '');
  if (!m) throw new Error('That does not look like a Studio Town save code. It should start with ' + CODE_TAG);
  let data;
  try {
    const bin = atob(m[1].replace(/\s+/g, ''));
    data = JSON.parse(new TextDecoder().decode(Uint8Array.from(bin, ch => ch.charCodeAt(0))));
  } catch (e) { throw new Error('This save code is cut off or damaged. Copy the whole code again.'); }
  if (!data || typeof data.coins !== 'number' || !Array.isArray(data.placed)) throw new Error('This save code is damaged. Copy the whole code again.');
  return data;
}
function summary(s) {
  const st = s.stage >= C.stages.length ? 'Studio complete' : 'Stage ' + (s.stage + 1) + ', ' + C.stages[s.stage].name;
  const n = (k, word) => { const v = (s[k] || []).length; return v + ' ' + word + (v === 1 ? '' : 's'); };
  return `${st}. ${s.coins} coins, ${s.rep || 0} reputation, ${n('tips', 'tip')}, ${n('cards', 'render card')}`;
}
function openCodeOut() {
  openSheet(`<h3>Copy save code</h3>
    <p>Send this code to yourself, for example by WhatsApp or email. Then open the game on your other device, go to Notebook, and tap Paste save code.</p>
    <textarea class="code" id="codeOut" rows="5" readonly aria-label="Your save code">${esc(saveCode())}</textarea>
    <p class="muted">This device: ${esc(summary(S))}.</p>
    <div class="row end"><button class="btn small ghost" data-act="close" type="button">Close</button><button class="btn small" data-act="code-copy" type="button">Copy code</button></div>`);
}
async function copyCode() {
  const box = $('#codeOut');
  try { await navigator.clipboard.writeText(box.value); toast('Save code copied.'); }
  catch (e) { box.focus(); box.select(); toast('Code selected. Use Copy from your phone menu.'); }
}
let pendingSave = null;
function openCodeIn() {
  pendingSave = null;
  openSheet(`<h3>Paste save code</h3>
    <p>Paste the code from your other device. Long-press the box and choose Paste.</p>
    <textarea class="code" id="codeIn" rows="5" placeholder="${CODE_TAG}..." aria-label="Paste your save code"></textarea>
    <p class="muted" id="codeMsg">This device now: ${esc(summary(S))}.</p>
    <div class="row end"><button class="btn small ghost" data-act="close" type="button">Cancel</button><button class="btn small" data-act="code-load" id="codeLoad" type="button">Check code</button></div>`);
  $('#codeIn').addEventListener('input', () => { pendingSave = null; $('#codeLoad').textContent = 'Check code'; });
}
function loadCode() {
  const msg = $('#codeMsg');
  if (!pendingSave) {
    try { pendingSave = readCode($('#codeIn').value); }
    catch (e) { msg.textContent = e.message; msg.style.color = 'var(--warn)'; return; }
    const when = pendingSave.exportedAt ? ' Copied ' + new Date(pendingSave.exportedAt).toLocaleString('en-MY', { dateStyle: 'medium', timeStyle: 'short' }) + '.' : '';
    msg.style.color = '';
    msg.innerHTML = `<b>Code found:</b> ${esc(summary(pendingSave))}.${esc(when)}<br>Using it replaces the progress on this device (${esc(summary(S))}).`;
    $('#codeLoad').textContent = 'Replace my progress';
    return;
  }
  const data = pendingSave; pendingSave = null;
  delete data.exportedAt;
  adopt(data);
  S.intro = true;
  save();
  closeSheet();
  showView('town');
  toast('Save loaded. Welcome back.');
}
function openCard(i) {
  const c = S.cards[i];
  if (!c) return;
  openSheet(cardHTML(c, false));
}
function confirmReset() {
  openSheet(`<h3>Reset progress?</h3><p>This clears coins, buildings, tips and render cards on this device. It cannot be undone.</p>
    <div class="row end"><button class="btn small ghost" data-act="close" type="button">Keep playing</button><button class="btn small" data-act="reset-yes" type="button">Reset</button></div>`);
}

/* ---------- views ---------- */
let view = 'town';
function showView(v) {
  if (placing && v !== 'town') endPlacing();
  view = v;
  $$('.view').forEach(s => s.classList.toggle('on', s.id === 'view-' + v));
  $$('.nav-b[data-view]').forEach(b => b.classList.toggle('on', b.dataset.view === v));
  $('#main').scrollTop = 0;
  if (v === 'book') renderBook();
  if (v === 'crush') Crush.enter();
  if (v === 'town') renderAll();
}

/* ======================================================================
   Prompt Crush
   ====================================================================== */
const ICONS = {
  Subject: '<path d="M4 20V11l8-6 8 6v9z M9.5 20v-5h5v5"/>',
  Material: '<path d="M3 6h18v12H3z M3 10h18 M3 14h18 M9 6v4 M15 6v4 M6 10v4 M12 10v4 M18 10v4 M9 14v4 M15 14v4"/>',
  Light: '<circle cx="12" cy="12" r="4"/><path d="M12 2.5v3 M12 18.5v3 M2.5 12h3 M18.5 12h3 M5.3 5.3l2.1 2.1 M16.6 16.6l2.1 2.1 M5.3 18.7l2.1-2.1 M16.6 7.4l2.1-2.1"/>',
  Camera: '<path d="M3 8h4l2-2.5h6L17 8h4v11H3z"/><circle cx="12" cy="13.2" r="3.6"/>',
  Mood: '<path d="M3 14c3-4 6-4 9 0s6 4 9 0 M3 9c3-4 6-4 9 0s6 4 9 0"/>',
  Context: '<path d="M12 21v-6 M12 3l6 9H6z M12 8l5 7H7z M3 21h18"/>'
};

const Crush = (() => {
  const R = 7, Ccols = 7;
  let grid = [], cats = [], slots = {}, moves = 0, coins = 0, cards = 0, busy = false, sel = null, started = false, idc = 0;
  let board, cell = 40, pendingCard = null, roundOver = false, wantRestart = false;

  const catIdx = id => cats.findIndex(c => c.id === id);
  function newTile(type) {
    const el = document.createElement('div');
    el.className = 'tile';
    const cat = cats[type];
    el.innerHTML = `<div style="background:${cat.colour}"><svg viewBox="0 0 24 24">${ICONS[cat.id] || '<circle cx="12" cy="12" r="6"/>'}</svg></div>`;
    el.setAttribute('aria-label', cat.id);
    board.appendChild(el);
    return { type, el, id: idc++ };
  }
  function pos(t, r, c, instant) {
    const tr = `translate(${c * cell}px, ${r * cell}px)`;
    t.el.style.setProperty('--t', tr);
    if (instant) { t.el.style.transition = 'none'; t.el.style.transform = tr; void t.el.offsetWidth; t.el.style.transition = ''; }
    else t.el.style.transform = tr;
    t.r = r; t.c = c;
  }
  function measure() {
    if (!board) return;
    cell = board.clientWidth / Ccols;
    board.style.setProperty('--cell', cell + 'px');
    for (let r = 0; r < R; r++) for (let c = 0; c < Ccols; c++) if (grid[r] && grid[r][c]) pos(grid[r][c], r, c, true);
  }
  function randType(r, c) {
    let t, tries = 0;
    do { t = Math.floor(Math.random() * cats.length); tries++; }
    while (tries < 20 && ((c >= 2 && grid[r][c - 1] && grid[r][c - 2] && grid[r][c - 1].type === t && grid[r][c - 2].type === t) ||
      (r >= 2 && grid[r - 1] && grid[r - 2] && grid[r - 1][c] && grid[r - 2][c] && grid[r - 1][c].type === t && grid[r - 2][c].type === t)));
    return t;
  }
  function fill() {
    board.innerHTML = '';
    grid = [];
    for (let r = 0; r < R; r++) { grid[r] = []; for (let c = 0; c < Ccols; c++) { grid[r][c] = newTile(randType(r, c)); } }
    if (!hasMove()) return fill();
    measure();
  }
  function findGroups() {
    const groups = [];
    for (let r = 0; r < R; r++) {
      let run = 1;
      for (let c = 1; c <= Ccols; c++) {
        if (c < Ccols && grid[r][c] && grid[r][c - 1] && grid[r][c].type === grid[r][c - 1].type) run++;
        else { if (run >= 3) groups.push({ type: grid[r][c - 1].type, cells: Array.from({ length: run }, (_, k) => [r, c - 1 - k]) }); run = 1; }
      }
    }
    for (let c = 0; c < Ccols; c++) {
      let run = 1;
      for (let r = 1; r <= R; r++) {
        if (r < R && grid[r][c] && grid[r - 1][c] && grid[r][c].type === grid[r - 1][c].type) run++;
        else { if (run >= 3) groups.push({ type: grid[r - 1][c].type, cells: Array.from({ length: run }, (_, k) => [r - 1 - k, c]) }); run = 1; }
      }
    }
    return groups;
  }
  function swapData(a, b) { const t = grid[a[0]][a[1]]; grid[a[0]][a[1]] = grid[b[0]][b[1]]; grid[b[0]][b[1]] = t; }
  function hasMove() {
    for (let r = 0; r < R; r++) for (let c = 0; c < Ccols; c++) {
      for (const [dr, dc] of [[0, 1], [1, 0]]) {
        const r2 = r + dr, c2 = c + dc;
        if (r2 >= R || c2 >= Ccols) continue;
        swapData([r, c], [r2, c2]);
        const ok = findGroups().length > 0;
        swapData([r, c], [r2, c2]);
        if (ok) return true;
      }
    }
    return false;
  }
  const wait = ms => new Promise(res => setTimeout(res, ms));

  async function trySwap(a, b) {
    if (busy || roundOver || moves <= 0) return;
    busy = true; setSel(null);
    const ta = grid[a[0]][a[1]], tb = grid[b[0]][b[1]];
    swapData(a, b); pos(ta, b[0], b[1]); pos(tb, a[0], a[1]);
    await wait(230);
    if (!findGroups().length) {
      swapData(a, b); pos(ta, a[0], a[1]); pos(tb, b[0], b[1]);
      await wait(230);
      settle(); return;
    }
    moves--; hud();
    await resolve();
    if (settle()) return;
    if (moves <= 0) endRound();
  }

  // ends a move; if New round was tapped while tiles were falling, start it now
  function settle() {
    busy = false;
    if (!wantRestart) return false;
    start();
    return true;
  }
  function restart() {
    if (busy) { wantRestart = true; toast('New round starts when the tiles settle.'); return; }
    start();
  }

  async function resolve() {
    let groups = findGroups(), chain = 0;
    while (groups.length) {
      chain++;
      const kill = new Set();
      groups.forEach(g => { g.cells.forEach(([r, c]) => kill.add(r + ',' + c)); award(g, chain); });
      kill.forEach(k => { const [r, c] = k.split(',').map(Number); grid[r][c].el.classList.add('pop'); });
      await wait(200);
      kill.forEach(k => { const [r, c] = k.split(',').map(Number); grid[r][c].el.remove(); grid[r][c] = null; });
      // gravity
      for (let c = 0; c < Ccols; c++) {
        let w = R - 1;
        for (let r = R - 1; r >= 0; r--) if (grid[r][c]) { const t = grid[r][c]; grid[r][c] = null; grid[w][c] = t; pos(t, w, c); w--; }
        for (let r = w, k = 1; r >= 0; r--, k++) {
          const t = newTile(Math.floor(Math.random() * cats.length));
          pos(t, -k, c, true);
          grid[r][c] = t;
          t.el.classList.add('drop');
        }
      }
      await wait(20);
      for (let c = 0; c < Ccols; c++) for (let r = 0; r < R; r++) if (grid[r][c].r !== r) pos(grid[r][c], r, c);
      await wait(330);
      $$('.tile.drop', board).forEach(e => e.classList.remove('drop'));
      if (pendingCard) { const c = pendingCard; pendingCard = null; await showCard(c); }
      groups = findGroups();
    }
    if (!hasMove()) { toast('No moves left on the board. Shuffling.'); await wait(400); fill(); }
  }

  function award(g, chain) {
    const cat = cats[g.type];
    let gain = 1 + (g.cells.length >= 4 ? 1 : 0) + (g.cells.length >= 5 ? 1 : 0) + (chain > 1 ? 1 : 0);
    coins += gain; S.coins += gain;
    const [r, c] = g.cells[Math.floor(g.cells.length / 2)];
    floatText(`+${gain}`, r, c);
    if (!slots[cat.id]) {
      const parts = C.prompt.parts[cat.id] || ['something'];
      slots[cat.id] = rnd(parts);
      flashSlot(cat.id);
    }
    if (cats.every(k => slots[k.id]) && !pendingCard) {
      const parts = { ...slots };
      slots = {};
      pendingCard = { parts, seed: Math.floor(Math.random() * 1e9), tip: promptTip(parts), t: Date.now() };
      coins += C.game.crushCardCoins; S.coins += C.game.crushCardCoins; cards++;
    }
    save(); hud(); renderStats();
  }
  function floatText(txt, r, c) {
    const f = document.createElement('div');
    f.className = 'float'; f.textContent = txt;
    f.style.left = (c * cell + cell / 3) + 'px'; f.style.top = (r * cell + cell / 4) + 'px';
    board.appendChild(f); setTimeout(() => f.remove(), 900);
  }
  function flashSlot(id) {
    hud();
    const el = $(`.slot[data-k="${id}"]`);
    if (el) { el.classList.remove('flash'); void el.offsetWidth; el.classList.add('flash'); }
  }
  function showCard(card) {
    S.cards.unshift(card);
    S.cards = S.cards.slice(0, 40);
    save();
    return new Promise(res => openSheet(cardHTML(card, true), res));
  }
  function hud() {
    $('#cMoves').textContent = moves; $('#cCoins').textContent = coins; $('#cCards').textContent = cards;
    $('#promptLine').innerHTML = cats.map(k => `<div class="slot ${slots[k.id] ? 'full' : ''}" data-k="${esc(k.id)}"><span class="k"><i style="background:${k.colour}"></i>${esc(k.id)}</span>${esc(slots[k.id] || '')}</div>`).join('');
  }
  function endRound() {
    roundOver = true;
    S.plays++;
    if (coins > S.crushBest) S.crushBest = coins;
    save();
    openSheet(`<div class="verdict best">Round over</div>
      <p>You earned <b>${coins} coins</b> and made <b>${cards}</b> render card${cards === 1 ? '' : 's'}.</p>
      <p class="muted">Best round: ${S.crushBest} coins. Coins go straight to your studio.</p>
      <div class="row end"><button class="btn small ghost" data-view-go="town" type="button">Back to town</button><button class="btn small" data-act="crush-again" type="button">Play again</button></div>`);
  }
  function setSel(t) {
    if (sel) sel.el.classList.remove('sel');
    sel = t;
    if (sel) sel.el.classList.add('sel');
  }
  function start() {
    cats = C.prompt.categories;
    moves = C.game.crushMoves; coins = 0; cards = 0; slots = {}; roundOver = false; busy = false; pendingCard = null; sel = null; wantRestart = false;
    fill(); hud(); started = true;
  }
  function cellAt(e) {
    const r = board.getBoundingClientRect();
    return [Math.floor((e.clientY - r.top) / cell), Math.floor((e.clientX - r.left) / cell)];
  }
  function bind() {
    board = $('#board');
    let down = null;
    board.addEventListener('pointerdown', e => {
      if (busy || roundOver) return;
      const [r, c] = cellAt(e);
      if (r < 0 || r >= R || c < 0 || c >= Ccols) return;
      down = { r, c, x: e.clientX, y: e.clientY, moved: false };
      board.setPointerCapture(e.pointerId);
    });
    board.addEventListener('pointermove', e => {
      if (!down || down.moved) return;
      const dx = e.clientX - down.x, dy = e.clientY - down.y;
      if (Math.max(Math.abs(dx), Math.abs(dy)) < cell * .35) return;
      down.moved = true;
      const [dr, dc] = Math.abs(dx) > Math.abs(dy) ? [0, Math.sign(dx)] : [Math.sign(dy), 0];
      const r2 = down.r + dr, c2 = down.c + dc;
      if (r2 >= 0 && r2 < R && c2 >= 0 && c2 < Ccols) trySwap([down.r, down.c], [r2, c2]);
    });
    board.addEventListener('pointerup', () => {
      if (!down) return;
      const d = down; down = null;
      if (d.moved || busy) return;
      const t = grid[d.r][d.c];
      if (sel && sel !== t && Math.abs(sel.r - d.r) + Math.abs(sel.c - d.c) === 1) trySwap([sel.r, sel.c], [d.r, d.c]);
      else setSel(sel === t ? null : t);
    });
    board.addEventListener('pointercancel', () => { down = null; });
    const ro = new ResizeObserver(measure);
    ro.observe(board);
  }
  return {
    bind,
    enter() { if (!started || roundOver) start(); else { measure(); hud(); } },
    restart
  };
})();

/* ---------- render card art ---------- */
function pickBy(text, table, fallback) {
  const t = (text || '').toLowerCase();
  for (const [k, v] of table) if (t.includes(k)) return v;
  return fallback;
}
function renderArt(parts, seed = 1) {
  const sky = pickBy(parts.Light, [['golden', '#efd3a6'], ['blue', '#a9b7cc'], ['overcast', '#d3d6d6'], ['rain', '#b9c5c4'], ['dusk', '#c8b4c0'], ['dappled', '#dfe4cc'], ['noon', '#f0ead8'], ['morning', '#e4ebe4']], '#e6e1d6');
  const mat = pickBy(parts.Material, [['brick', '#bf8266'], ['steel', '#9b7b66'], ['earth', '#c9a07c'], ['bamboo', '#c6a46c'], ['teak', '#c2a283'], ['timber', '#b98f66'], ['white', '#efeae0'], ['rattan', '#c7b08a'], ['concrete', '#bdb7ad']], '#c9b79c');
  const ground = pickBy(parts.Context, [['paddy', '#c6d2a2'], ['rainforest', '#9db38f'], ['garden', '#b5c7a0'], ['coastal', '#cfd0b2'], ['market', '#cdc4b4'], ['flyover', '#bdbab3'], ['street', '#cec6b8'], ['township', '#d3cdc1']], '#d0c8b8');
  const warm = /golden|dusk|lamps/.test((parts.Light || '').toLowerCase());
  const night = /blue|dusk/.test((parts.Light || '').toLowerCase());
  let s = seed;
  const R = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
  const I = makeIso(160, 112, 88, 44);
  let art = `<rect width="320" height="200" fill="${sky}"/>`;
  if (!/overcast|rain/.test((parts.Light || '').toLowerCase())) {
    art += `<circle cx="${60 + R() * 200}" cy="${28 + R() * 20}" r="${night ? 9 : 14}" fill="${night ? '#f3efe2' : '#f7e7bd'}" stroke="${INK}" stroke-width=".7"/>`;
  } else {
    for (let i = 0; i < 3; i++) { const x = 40 + R() * 240, y = 22 + R() * 30; art += `<path d="M${x} ${y}q8-10 18-2q10-8 18 2q8 0 6 6h-46q-4-6 4-6z" fill="#eef0ef" stroke="${INK}" stroke-width=".6"/>`; }
  }
  art += `<path d="M0 ${120 + R() * 10} Q 80 ${100 + R() * 10} 160 ${112} T 320 ${110 + R() * 10} V200 H0z" fill="${shade(ground, -.08)}" stroke="none"/>`;
  art += I.poly([I.P(-1.2, -.4), I.P(1.4, -.4), I.P(1.4, 1.6), I.P(-1.2, 1.6)], ground, .6);
  if (/coastal|river/.test(((parts.Context || '') + (parts.Subject || '')).toLowerCase())) art += I.poly([I.P(1.4, -.4), I.P(2.4, -.4), I.P(2.4, 1.6), I.P(1.4, 1.6)], '#b7cad0', .5);
  // massing: 1 to 3 boxes
  const nBox = 1 + Math.floor(R() * 3);
  const boxes = [];
  for (let i = 0; i < nBox; i++) {
    const x0 = -.6 + R() * .8, y0 = -.1 + R() * .7, w = .5 + R() * .5, d = .4 + R() * .4, h = 20 + R() * 34;
    boxes.push({ x0, y0, x1: x0 + w, y1: y0 + d, h });
  }
  boxes.sort((a, b) => (a.x0 + a.y0) - (b.x0 + b.y0));
  boxes.forEach(b => {
    art += I.box(b.x0, b.y0, b.x1, b.y1, 0, b.h, mat) + I.windows(b.x0, b.y0, b.x1, b.y1, 0, b.h, Math.max(1, Math.round(b.h / 18)), 3);
    if (warm) art += I.poly([I.P(b.x0 + .1, b.y1, 3), I.P(b.x1 - .1, b.y1, 3), I.P(b.x1 - .1, b.y1, 10), I.P(b.x0 + .1, b.y1, 10)], '#f4d48e', .5);
  });
  // a few trees
  const nTree = /forest|paddy|garden|park/.test(((parts.Context || '') + (parts.Subject || '')).toLowerCase()) ? 5 : 2;
  for (let i = 0; i < nTree; i++) {
    const [x, y] = I.P(-1 + R() * 2.2, 1 + R() * .5);
    art += `<line x1="${x}" y1="${y}" x2="${x}" y2="${y - 10}" stroke="${INK}" stroke-width=".8"/><ellipse cx="${x}" cy="${y - 16}" rx="8" ry="9" fill="#a8b894" stroke="${INK}" stroke-width=".7"/>`;
  }
  // tiny person for scale
  const [px, py] = I.P(.9, 1.25);
  art += `<circle cx="${px}" cy="${py - 13}" r="2" fill="none" stroke="${INK}" stroke-width=".8"/><path d="M${px} ${py - 11}v7m0 0l-2 4m2-4l2 4m-4-9h4" stroke="${INK}" stroke-width=".8" fill="none"/>`;
  return `<svg viewBox="0 0 320 200" role="img" aria-label="Sketch of ${esc(parts.Subject)}">${art}</svg>`;
}
// a "why it works" tip that quotes this card's own words; plain text tips (older content) still work
function promptTip(parts) {
  const all = (C.prompt.tips || []).map(t => typeof t === 'string' ? { text: t } : t).filter(t => t && t.text);
  const fits = t => parts[t.part] && (!t.word || String(parts[t.part]).toLowerCase().includes(String(t.word).toLowerCase()));
  const exact = all.filter(t => t.part && t.word && fits(t));      // e.g. only when the camera says "verticals"
  const part = all.filter(t => t.part && !t.word && fits(t));
  const general = all.filter(t => !t.part);
  const r = Math.random();
  const pool = exact.length && r < .5 ? exact : part.length && (r < .85 || !general.length) ? part : general.length ? general : all;
  const tip = rnd(pool);
  if (!tip) return '';
  return tip.text.replace(/\{(\w+)\}/g, (_, k) => parts[k] || '').replace(/^("?)([a-z])/, (m, q, ch) => q + ch.toUpperCase());
}
function promptText(parts) {
  return C.prompt.template.replace(/\{(\w+)\}/g, (_, k) => parts[k] || '');
}
function cardHTML(card, fresh) {
  return `${fresh ? '<div class="verdict best">Render card</div>' : '<h3>Render card</h3>'}
    <div class="render">${renderArt(card.parts, card.seed)}</div>
    <div class="prompt-text" id="ptext">${esc(promptText(card.parts))}</div>
    <div class="tipbox"><div class="lbl">Why it works</div><p>${esc(card.tip)}</p></div>
    <p class="muted">The sketch is a stand-in. Paste the prompt into your image tool for the real render.</p>
    <div class="row end"><button class="btn small ghost" data-act="copy" type="button">Copy prompt</button><button class="btn small" data-act="close" type="button">${fresh ? 'Keep playing' : 'Close'}</button></div>`;
}
async function copyPrompt() {
  const txt = $('#ptext') ? $('#ptext').textContent : '';
  try { await navigator.clipboard.writeText(txt); toast('Prompt copied.'); }
  catch (e) {
    const r = document.createRange(); r.selectNodeContents($('#ptext'));
    const s = getSelection(); s.removeAllRanges(); s.addRange(r);
    toast('Text selected. Use Copy from your phone menu.');
  }
}

/* ---------- welcome ---------- */
function welcome() {
  const st = C.stages[0];
  openSheet(`<h3>Welcome to Studio Town</h3>
    <p>Grow a small architecture studio. Every building is a Claude feature.</p>
    <ul class="facts">
      <li>Clients bring job cards. Pick the building, or two, that does the job best.</li>
      <li>Right choices earn coins and reputation, plus a tip you can use for real.</li>
      <li>Finish all jobs in a stage to move from ${esc(C.stages.map(s => s.name).join(', then '))}.</li>
      <li>Need coins? Play Prompt Crush, a quick match-3 that builds image prompts.</li>
    </ul>
    <p class="muted">${esc(st.intro)}</p>
    <div class="row end"><button class="btn" data-act="close" type="button">Start with the Brief</button></div>`, () => { S.intro = true; save(); });
}

/* ---------- events ---------- */
function bind() {
  $('#town').addEventListener('click', onTownTap);
  $('#stageCard').addEventListener('click', openStages);
  $('#stageCard').addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openStages(); } });
  $('#placeCancel').addEventListener('click', endPlacing);
  $('#sheetBg').addEventListener('click', closeSheet);
  document.addEventListener('keydown', e => { if (e.key === 'Escape') { if (!$('#sheet').hidden) closeSheet(); else if (placing) endPlacing(); } });
  document.addEventListener('click', e => {
    const b = e.target.closest('button, a');
    if (!b) return;
    const d = b.dataset;
    if (d.view) showView(d.view);
    else if (d.viewGo) { closeSheet(); showView(d.viewGo); }
    else if (d.job) openJob(d.job);
    else if (d.replay) openJob(d.replay, true);
    else if (d.stage) chooseStage(+d.stage);
    else if (d.pick) togglePick(d.pick);
    else if (b.id === 'sendJob') sendJob();
    else if (b.id === 'afterJob') closeSheet();
    else if (d.build) startPlacing(d.build);
    else if (d.move) startPlacing(d.move, true);
    else if (d.info) openInfo(d.info);
    else if (d.card) openCard(+d.card);
    else if (d.tab) { bookTab = d.tab; renderBook(); }
    else if (d.act) {
      const a = d.act;
      if (a === 'build') { closeSheet(); openBuild(); }
      else if (a === 'close') closeSheet();
      else if (a === 'stages') openStages();
      else if (a === 'ranks') openRanks();
      else if (a === 'practice') practiseJob();
      else if (a === 'copy') copyPrompt();
      else if (a === 'crush-again') { closeSheet(); Crush.restart(); }
      else if (a === 'reset') confirmReset();
      else if (a === 'reset-yes') { store.clear(); S = fresh(); save(); closeSheet(); showView('town'); toast('Progress reset.'); welcome(); }
      else if (a === 'reload') location.reload();
      else if (a === 'code-out') openCodeOut();
      else if (a === 'code-copy') copyCode();
      else if (a === 'code-in') openCodeIn();
      else if (a === 'code-load') loadCode();
    }
  });
  $('#crushNew').addEventListener('click', () => Crush.restart());
  Crush.bind();
}

function registerSW() {
  if (!('serviceWorker' in navigator) || location.protocol === 'file:') return;
  // on your own computer, skip offline caching so edits show at once (add ?sw to test it)
  if (/^(localhost|127\.0\.0\.1)$/.test(location.hostname) && !location.search.includes('sw')) return;
  try { navigator.serviceWorker.register('sw.js').catch(() => {}); }
  catch (e) { /* not allowed here (for example inside a sandboxed frame); the game still works online */ }
}

async function boot() {
  try {
    const r = await fetch('content.json', { cache: 'no-cache' });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    C = await r.json();
  } catch (e) {
    document.getElementById('app').innerHTML = `<div class="fatal"><h2>Studio Town could not load content.json</h2>
      <p>Open the game from a web address (for example GitHub Pages), not by double-clicking the file. If you edited content.json, check it is valid JSON.</p>
      <p class="muted">${esc(e.message)}</p></div>`;
    return;
  }
  validate();
  load();
  bind();
  renderAll();
  if (!S.intro) welcome();
  registerSW();
}
boot();
})();
