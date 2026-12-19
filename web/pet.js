/* 桌面寵物 — shared engine for the desktop app (Electron) and the web demo */
(() => {
'use strict';
const bridge = window.petBridge || null;           // present only inside the desktop app
const MODE = bridge ? 'desktop' : 'web';
document.body.classList.add(MODE);

const INK = '#2a1608';
const SIZES = { s: ['小', 56], m: ['中', 72], l: ['大', 100] };
const NS = new URLSearchParams(location.search).get('ns');
const KEY = 'desktop-pet-v1' + (NS ? ':' + NS : '');
const SIZE = (() => { try { return (JSON.parse(localStorage.getItem(KEY)) || {}).size; } catch (e) { return null; } })();
const H = (SIZES[SIZE] || SIZES.m)[1];   // on-screen pet height (px), from the saved size setting
const SC = H / 100;                      // scale for things drawn around the dog (tub, poop, ball…)
document.documentElement.style.setProperty('--sc', SC);
document.documentElement.style.setProperty('--isc', 0.55 + 0.45 * SC);
const K = H / 240;                   // sprite → screen scale
const LEGS = {"white_left": {"x": 32, "y": 195, "w": 65, "h": 45}, "white_right": {"x": 59, "y": 195, "w": 66, "h": 45}, "bell_left": {"x": 31, "y": 195, "w": 63, "h": 45}, "bell_right": {"x": 69, "y": 195, "w": 62, "h": 45}};
// Hand-drawn upright (two-leg) walk cycles: 12 frames per direction on a square transparent canvas (left is
// pre-mirrored). Both dogs use the same canvas width W (border included); feet sit at (0.5, 336/360) of it.
// The frame advances with real horizontal movement: phase += |dx|·360/(10.8·W)  → one frame per 0.03 W.
// Running (only while chasing the ball) uses 16 four-leg frames, feet at (0.5, 326/360), one frame per W/24.
const RUN = { frames: 16, ay: 326 / 360 };
// where the top of the head is on every hand-drawn frame (fraction of the frame), so the poop hat stays on
const HEADS = {"golden_walk":{"right":[[0.5833,0.0708],[0.5833,0.0833],[0.5833,0.0792],[0.5875,0.0708],[0.5875,0.0625],[0.5833,0.0667],[0.5833,0.0708],[0.5833,0.0833],[0.5833,0.0792],[0.5833,0.0708],[0.5833,0.0625],[0.5833,0.0667]],"left":[[0.4125,0.0708],[0.4125,0.0833],[0.4125,0.0792],[0.4083,0.0708],[0.4083,0.0625],[0.4125,0.0667],[0.4125,0.0708],[0.4125,0.0833],[0.4125,0.0792],[0.4125,0.0708],[0.4125,0.0625],[0.4125,0.0667]]},"shiba_walk":{"right":[[0.5917,0.1083],[0.5875,0.1083],[0.5917,0.1042],[0.6042,0.1083],[0.6042,0.1083],[0.6,0.1083],[0.5917,0.1083],[0.5875,0.1083],[0.5917,0.1042],[0.6,0.1042],[0.6,0.1042],[0.5958,0.1083]],"left":[[0.4042,0.1083],[0.4083,0.1083],[0.4042,0.1042],[0.3917,0.1083],[0.3917,0.1083],[0.3958,0.1083],[0.4042,0.1083],[0.4083,0.1083],[0.4042,0.1042],[0.3958,0.1042],[0.3958,0.1042],[0.4,0.1083]]},"golden_run":{"right":[[0.6625,0.2708],[0.6625,0.2958],[0.6625,0.325],[0.6708,0.35],[0.675,0.3583],[0.6583,0.35],[0.6583,0.325],[0.65,0.3083],[0.65,0.3],[0.6542,0.3],[0.65,0.3125],[0.65,0.3208],[0.65,0.3167],[0.6417,0.3042],[0.6417,0.2833],[0.65,0.2708]],"left":[[0.3333,0.2708],[0.3333,0.2958],[0.3333,0.325],[0.325,0.35],[0.3208,0.3583],[0.3375,0.35],[0.3375,0.325],[0.3458,0.3083],[0.3458,0.3],[0.3417,0.3],[0.3458,0.3125],[0.3458,0.3208],[0.3458,0.3167],[0.3542,0.3042],[0.3542,0.2833],[0.3458,0.2708]]},"shiba_run":{"right":[[0.7042,0.2875],[0.7042,0.3042],[0.7,0.325],[0.6958,0.3417],[0.6917,0.3417],[0.6875,0.325],[0.6917,0.3083],[0.6875,0.2875],[0.6875,0.2792],[0.6917,0.2958],[0.6917,0.3125],[0.6958,0.3333],[0.7,0.3333],[0.7,0.3167],[0.7042,0.3],[0.7042,0.2875]],"left":[[0.2917,0.2875],[0.2917,0.3042],[0.2958,0.325],[0.3,0.3417],[0.3042,0.3417],[0.3083,0.325],[0.3042,0.3083],[0.3083,0.2875],[0.3083,0.2792],[0.3042,0.2958],[0.3042,0.3125],[0.3,0.3333],[0.2958,0.3333],[0.2958,0.3167],[0.2917,0.3],[0.2917,0.2875]]},"potty/golden/pee":{"right":[[0.6917,0.3],[0.6917,0.3],[0.6917,0.3042],[0.6917,0.3083],[0.6917,0.3125],[0.6917,0.3167],[0.6917,0.3208],[0.6917,0.325],[0.6917,0.325],[0.6917,0.3208],[0.6917,0.3208],[0.6917,0.3167],[0.6917,0.3167],[0.6917,0.3167],[0.6917,0.3208],[0.6917,0.3208],[0.6917,0.325],[0.6917,0.3292],[0.6917,0.3292],[0.6917,0.3333],[0.6917,0.3333],[0.6917,0.3333],[0.6917,0.3292],[0.6917,0.3292],[0.6917,0.3208],[0.6917,0.3125],[0.6917,0.3083],[0.6917,0.3],[0.6917,0.2958],[0.6917,0.2917],[0.6917,0.2917],[0.6917,0.2958]]},"potty/golden/poop":{"right":[[0.6917,0.3],[0.6917,0.3],[0.6917,0.3042],[0.6917,0.3042],[0.6917,0.3],[0.6917,0.2917],[0.6917,0.2792],[0.6917,0.2667],[0.6875,0.2583],[0.6917,0.2542],[0.6875,0.25],[0.6917,0.25],[0.6917,0.2458],[0.6917,0.25],[0.6875,0.25],[0.6917,0.2542],[0.6917,0.2542],[0.6875,0.2583],[0.6917,0.2625],[0.6875,0.2625],[0.6875,0.2667],[0.6875,0.2625],[0.6917,0.2625],[0.6917,0.2625],[0.6917,0.2625],[0.6917,0.2667],[0.6917,0.2708],[0.6917,0.2792],[0.6917,0.2833],[0.6917,0.2875],[0.6917,0.2917],[0.6917,0.2958]]},"potty/golden/diarrhea":{"right":[[0.6917,0.3],[0.6917,0.3],[0.6917,0.3042],[0.6917,0.3042],[0.6917,0.3042],[0.6917,0.3042],[0.6917,0.3],[0.6917,0.2958],[0.6917,0.2917],[0.6875,0.2875],[0.6958,0.2917],[0.6917,0.2833],[0.6833,0.275],[0.7,0.2917],[0.6917,0.2875],[0.6833,0.2792],[0.6958,0.2958],[0.6958,0.3],[0.6833,0.2875],[0.6917,0.3],[0.6958,0.3042],[0.6875,0.2958],[0.6917,0.2958],[0.6917,0.2958],[0.6917,0.2917],[0.6917,0.2917],[0.6917,0.2917],[0.6917,0.2875],[0.6917,0.2917],[0.6917,0.2917],[0.6917,0.2917],[0.6917,0.2958]]},"potty/shiba/pee":{"right":[[0.6792,0.3083],[0.6792,0.3083],[0.6792,0.3083],[0.675,0.3083],[0.675,0.3125],[0.675,0.3167],[0.675,0.325],[0.675,0.3292],[0.675,0.3292],[0.675,0.3292],[0.675,0.3292],[0.675,0.325],[0.675,0.325],[0.675,0.325],[0.675,0.3292],[0.675,0.3292],[0.675,0.3292],[0.675,0.3333],[0.675,0.3333],[0.675,0.3375],[0.6708,0.3375],[0.675,0.3375],[0.675,0.3333],[0.675,0.3333],[0.675,0.325],[0.675,0.3208],[0.675,0.3167],[0.6792,0.3125],[0.6792,0.3083],[0.6792,0.3083],[0.6792,0.3042],[0.6792,0.3083]]},"potty/shiba/poop":{"right":[[0.6792,0.3083],[0.6792,0.3083],[0.6792,0.3083],[0.6792,0.3083],[0.6792,0.3042],[0.6792,0.3],[0.6792,0.2958],[0.6875,0.2958],[0.6917,0.2875],[0.6917,0.2792],[0.6958,0.275],[0.6958,0.2708],[0.6917,0.2708],[0.6958,0.2708],[0.6958,0.275],[0.6917,0.2792],[0.6917,0.2833],[0.6917,0.2875],[0.6875,0.2917],[0.6875,0.2917],[0.6875,0.2917],[0.6875,0.2917],[0.6875,0.2917],[0.6917,0.2917],[0.6875,0.2917],[0.6833,0.2958],[0.6833,0.3],[0.6792,0.3],[0.6792,0.3],[0.6792,0.3042],[0.6792,0.3042],[0.6792,0.3083]]},"potty/shiba/diarrhea":{"right":[[0.6792,0.3083],[0.6792,0.3083],[0.6792,0.3083],[0.6792,0.3083],[0.675,0.3042],[0.675,0.3],[0.675,0.2958],[0.675,0.2792],[0.675,0.2667],[0.6708,0.2583],[0.6792,0.2667],[0.6792,0.2708],[0.6708,0.2625],[0.6833,0.2708],[0.6792,0.2667],[0.6667,0.2542],[0.6792,0.2667],[0.6792,0.2667],[0.6667,0.2542],[0.675,0.2625],[0.6625,0.25],[0.6708,0.2583],[0.675,0.2625],[0.675,0.2667],[0.675,0.275],[0.6792,0.2917],[0.6792,0.2917],[0.6792,0.2958],[0.6792,0.3],[0.6792,0.3042],[0.6792,0.3042],[0.6792,0.3083]]}};
function headAt(src, mirrored) {
  const m = /img\/(potty\/\w+\/\w+|\w+_(?:walk|run))\/(?:(left|right)\/)?(\d\d)\.png/.exec(src || '');
  const t = m && HEADS[m[1]]; if (!t) return null;
  const pt = (t[m[2] || 'right'] || t.right)[+m[3]]; if (!pt) return null;
  return mirrored ? [1 - pt[0], pt[1]] : pt;
}
const POTTY = { frames: 32, fps: 12, ay: 326 / 360, spawnAt: 13, pet: { bell: 'golden', white: 'shiba' } };
// port of Potty/potty.mjs: one instance per potty break; diarrhea look only for poop
function startPotty({ pet, action, diarrhea = false, left = false }) {
  const mode = action === 'poop' && diarrhea ? 'diarrhea' : action;
  let seconds = 0, spawned = false, ended = false;
  return {
    mode, left,
    cancel() { ended = true; },
    update(dt) {
      if (ended) return { done: true, spawn: null };
      seconds += Math.max(0, dt || 0);
      const n = Math.min(POTTY.frames - 1, Math.floor(seconds * POTTY.fps + 1e-8));
      let spawn = null;
      if (n >= POTTY.spawnAt && !spawned) { spawned = true; spawn = { kind: mode, dx: (left ? 1 : -1) * 99 / 288, dy: 0, width: 65 / 288 }; }
      ended = seconds + 1e-8 >= POTTY.frames / POTTY.fps;
      return { src: `potty/${pet}/${mode}/${String(n).padStart(2, '0')}`, frame: n, mode, left, spawn, done: ended };
    },
  };
}
const GW = { frames: 12, W: Math.round(H * 720 / (672 - 46)), ax: 0.5, ay: 336 / 360 };
const WALKS = {                     // dog id → frame folder, and where the mouth is on the 720² right-facing canvas
  bell:  { dir: 'golden_walk', run: 'golden_run', mouth: [540, 215], phase0: 0, run0: 0 },   // lolo
  white: { dir: 'shiba_walk',  run: 'shiba_run',  mouth: [490, 265], phase0: 4, run0: 5 },   // coco
};
const DOGS = {
  white: { name: 'coco', face: '#fdfdfd',
    eyes: { front: [[48,71],[94,71]], left: [[39,69]], right: [[116,69]] }, headTop: 0.16 },
  bell:  { name: 'lolo', face: '#fcd281',
    eyes: { front: [[78,52],[124,52]], left: [[39,47]], right: [[122,47]] }, headTop: 0.06 },
};
// timings (seconds). The web demo runs faster so everything shows up in a few minutes.
const T = MODE === 'web'
  ? { digestPoop: [50, 75], digestPee: [35, 55], peeChance: 0.35, randomPee: [150, 240], hungerPerSec: 0.3, dirtPerSec: 0.12,
      sleepAfter: 35, lonelyAfter: 22, chatEvery: [14, 24] }
  : { digestPoop: [60, 3600], digestPee: [60, 3600], peeChance: 0.3, randomPee: [60, 3600], hungerPerSec: 0.01, dirtPerSec: 0.0035,   // poop/pee: random 1–60 min
      sleepAfter: 120, lonelyAfter: 300, chatEvery: [80, 160] };

const rand = (a, b) => a + Math.random() * (b - a);
const pick = (a) => a[Math.floor(Math.random() * a.length)];
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const $ = (tag, cls, parent) => { const e = document.createElement(tag); if (cls) e.className = cls; if (parent) parent.appendChild(e); return e; };

/* ---------- art (original SVGs in the same thick-line style) ---------- */
/* ---------- art (original SVGs in the same thick-line style) ---------- */
const SVG = {
  poop: `<svg width="44" height="40" viewBox="0 0 44 40"><path d="M6 35c-4 0-4-7 1-8-2-5 3-8 7-7 0-6 6-9 10-7 1-4 4-7 6-8-1 4 2 6 3 9 4 1 5 6 2 8 5 1 6 8 1 13z" fill="#b5733d" stroke="${INK}" stroke-width="3.2" stroke-linejoin="round"/><path d="M12 27c5 2 14 2 20 0M15 19c4 1 9 1 13 0" fill="none" stroke="${INK}" stroke-width="2.4" stroke-linecap="round"/><circle cx="17" cy="31" r="1.8" fill="${INK}"/><circle cx="27" cy="31" r="1.8" fill="${INK}"/></svg>`,
  stink: `<svg class="stink" viewBox="0 0 40 30"><path d="M10 28c-4-4 4-6 0-11s3-7 0-12" fill="none" stroke="#8fb56a" stroke-width="2.4" stroke-linecap="round"/><path d="M20 28c-4-4 4-6 0-11s3-7 0-12" fill="none" stroke="#8fb56a" stroke-width="2.4" stroke-linecap="round"/><path d="M30 28c-4-4 4-6 0-11s3-7 0-12" fill="none" stroke="#8fb56a" stroke-width="2.4" stroke-linecap="round"/></svg>`,
  puddle: `<svg width="70" height="22" viewBox="0 0 70 22"><path d="M8 12c-6-6 8-9 16-7 6-4 20-3 26 0 10-1 18 4 12 9 2 5-12 7-22 5-8 3-22 2-28-1-6 0-8-3-4-6z" fill="#ffe57f" fill-opacity=".85" stroke="#d9b43a" stroke-width="2"/><ellipse cx="26" cy="9" rx="6" ry="2" fill="#fff" opacity=".7"/></svg>`,
  bone: `<svg width="44" height="40" viewBox="0 0 44 40"><path d="M5 9v24c0 3 7 5 17 5s17-2 17-5V9" fill="#f2b24b" stroke="${INK}" stroke-width="3" stroke-linejoin="round"/><path d="M5 14c0 3 7 5 17 5s17-2 17-5M5 29c0 3 7 5 17 5s17-2 17-5" fill="none" stroke="${INK}" stroke-width="2"/><ellipse cx="22" cy="9" rx="17" ry="5" fill="#e9e3d8" stroke="${INK}" stroke-width="3"/><ellipse cx="22" cy="9" rx="11" ry="2.6" fill="#b5733d" stroke="${INK}" stroke-width="1.6"/><g fill="${INK}"><circle cx="22" cy="25" r="3"/><circle cx="17" cy="21" r="1.6"/><circle cx="20.5" cy="19.5" r="1.6"/><circle cx="23.5" cy="19.5" r="1.6"/><circle cx="27" cy="21" r="1.6"/></g></svg>`,
  heart: `<svg width="26" height="24" viewBox="0 0 26 24"><path d="M13 21C4 15 1 11 1.5 7 2 3 7 0.5 10 3l3 3 3-3c3-2.5 8 0 8.5 4 .5 4-2.5 8-11.5 14z" fill="#ff8fa3" stroke="${INK}" stroke-width="2.6" stroke-linejoin="round"/></svg>`,
  spark: `<svg width="30" height="30" viewBox="0 0 30 30"><path d="M15 2l3 9 10 4-10 4-3 9-3-9-10-4 10-4z" fill="#fff3a8" stroke="${INK}" stroke-width="2.2" stroke-linejoin="round"/></svg>`,
  cloud: `<svg width="64" height="50" viewBox="0 0 64 50"><path d="M14 30c-9 0-9-12 0-12 0-9 12-12 16-5 4-6 16-4 16 4 9-1 11 13 1 13z" fill="#c9ccd6" stroke="${INK}" stroke-width="3" stroke-linejoin="round"/><path d="M20 36l-3 7M32 36l-3 7M44 36l-3 7" stroke="#6fa8dc" stroke-width="3" stroke-linecap="round"/></svg>`,
  think: `<svg width="70" height="56" viewBox="0 0 70 56"><ellipse cx="38" cy="22" rx="30" ry="19" fill="#fff" stroke="${INK}" stroke-width="3"/><circle cx="14" cy="46" r="5" fill="#fff" stroke="${INK}" stroke-width="2.5"/><circle cx="7" cy="53" r="2.5" fill="#fff" stroke="${INK}" stroke-width="2"/><g transform="translate(25 5) scale(.62)"><path d="M5 9v24c0 3 7 5 17 5s17-2 17-5V9" fill="#f2b24b" stroke="${INK}" stroke-width="3" stroke-linejoin="round"/><path d="M5 14c0 3 7 5 17 5s17-2 17-5M5 29c0 3 7 5 17 5s17-2 17-5" fill="none" stroke="${INK}" stroke-width="2"/><ellipse cx="22" cy="9" rx="17" ry="5" fill="#e9e3d8" stroke="${INK}" stroke-width="3"/><ellipse cx="22" cy="9" rx="11" ry="2.6" fill="#b5733d" stroke="${INK}" stroke-width="1.6"/><g fill="${INK}"><circle cx="22" cy="25" r="3"/><circle cx="17" cy="21" r="1.6"/><circle cx="20.5" cy="19.5" r="1.6"/><circle cx="23.5" cy="19.5" r="1.6"/><circle cx="27" cy="21" r="1.6"/></g></g></svg>`,
};
const hatSVG = `<svg viewBox="0 0 58 52" width="40"><path d="M5 48c-6 0-5-9 1-10-3-6 3-10 8-9 0-7 7-11 12-8 1-6 6-9 9-11-1 5 2 8 4 11 6 1 7 8 3 10 7 1 8 10 1 17z" fill="#b5733d" stroke="${INK}" stroke-width="3.4" stroke-linejoin="round"/><path d="M12 38c6 3 18 3 26 0M16 28c5 2 12 2 17 0" fill="none" stroke="${INK}" stroke-width="2.6" stroke-linecap="round"/><circle cx="20" cy="43" r="2" fill="${INK}"/><circle cx="32" cy="43" r="2" fill="${INK}"/></svg>`;

SVG.poopLoose = `<svg width="56" height="26" viewBox="0 0 56 26"><path d="M6 21c-6-1-5-8 1-8 0-6 9-8 13-4 3-5 12-5 15 0 5-3 13 0 12 6 6 0 8 7 2 8-8 3-35 3-43-2z" fill="#a8693a" stroke="${INK}" stroke-width="2.8" stroke-linejoin="round"/><path d="M15 15c4 2 9 2 13 0M31 13c3 1 7 1 10 0" fill="none" stroke="#7c4a22" stroke-width="2" stroke-linecap="round"/><circle cx="11" cy="9" r="2" fill="#a8693a" stroke="${INK}" stroke-width="1.6"/><circle cx="47" cy="10" r="1.6" fill="#a8693a" stroke="${INK}" stroke-width="1.4"/><ellipse cx="22" cy="12" rx="3" ry="1.2" fill="#fff" opacity=".45"/></svg>`;
SVG.ball = `<img src="${(window.PET_IMG_BASE || 'img/')}ball.png" width="22" height="22" alt="" draggable="false">`;
SVG.tub = `<svg width="132" height="62" viewBox="0 0 132 62"><path d="M6 14h120l-9 38c-1 5-5 8-10 8H25c-5 0-9-3-10-8z" fill="#9fd3f2" stroke="${INK}" stroke-width="3.4" stroke-linejoin="round"/><rect x="2" y="7" width="128" height="11" rx="5.5" fill="#e9f6ff" stroke="${INK}" stroke-width="3.4"/><path d="M26 30c6 3 12 3 18 0M90 34c5 3 10 3 15 0" fill="none" stroke="#fff" stroke-width="3" stroke-linecap="round"/><circle cx="24" cy="61" r="0"/></svg>`;
SVG.foam = `<svg width="140" height="26" viewBox="0 0 140 26"><path d="M6 22c-6-8 6-14 12-9 2-9 16-10 19-2 4-8 17-7 19 1 4-7 16-6 18 2 4-8 17-6 18 2 5-7 17-4 16 4 7-2 10 6 4 9z" fill="#fff" stroke="${INK}" stroke-width="2.6" stroke-linejoin="round"/></svg>`;
SVG.sponge = `<svg width="38" height="28" viewBox="0 0 38 28"><rect x="3" y="4" width="32" height="20" rx="6" fill="#ffd84d" stroke="${INK}" stroke-width="3"/><rect x="3" y="4" width="32" height="7" rx="3.5" fill="#7ccf7c" stroke="${INK}" stroke-width="3"/><circle cx="12" cy="17" r="1.6" fill="#e0b22a"/><circle cx="24" cy="18" r="1.8" fill="#e0b22a"/><circle cx="18" cy="15" r="1.2" fill="#e0b22a"/></svg>`;
SVG.shower = `<svg width="44" height="40" viewBox="0 0 44 40"><path d="M30 4c6 0 10 4 10 10v8" fill="none" stroke="${INK}" stroke-width="5" stroke-linecap="round"/><path d="M30 4c6 0 10 4 10 10v8" fill="none" stroke="#c9d3dc" stroke-width="2" stroke-linecap="round"/><path d="M4 18c0-6 6-10 14-10s14 4 14 10z" fill="#c9d3dc" stroke="${INK}" stroke-width="3" stroke-linejoin="round"/><path d="M10 24v3M18 24v4M26 24v3" stroke="#6fb8ea" stroke-width="2.6" stroke-linecap="round"/></svg>`;
SVG.towel = `<svg width="46" height="34" viewBox="0 0 46 34"><path d="M5 6c10-4 26-4 36 0l-2 22c-10 4-22 4-32 0z" fill="#ff9fb2" stroke="${INK}" stroke-width="3" stroke-linejoin="round"/><path d="M8 22c9 3 21 3 30 0" fill="none" stroke="#fff" stroke-width="2.6" stroke-dasharray="3 3"/></svg>`;
SVG.drop = `<svg width="10" height="14" viewBox="0 0 10 14"><path d="M5 1C3 5 1 7 1 9.5a4 4 0 0 0 8 0C9 7 7 5 5 1z" fill="#8fd0ff" stroke="${INK}" stroke-width="1.6"/></svg>`;
SVG.bubble = `<svg width="14" height="14" viewBox="0 0 14 14"><circle cx="7" cy="7" r="5.5" fill="#fff" fill-opacity=".85" stroke="${INK}" stroke-width="1.6"/><circle cx="5" cy="5" r="1.4" fill="#bfe6ff"/></svg>`;
SVG.fly = `<svg width="12" height="10" viewBox="0 0 12 10"><ellipse cx="3.5" cy="3" rx="3" ry="2.2" fill="#e8f3ff" stroke="${INK}" stroke-width="1.2"/><ellipse cx="8.5" cy="3" rx="3" ry="2.2" fill="#e8f3ff" stroke="${INK}" stroke-width="1.2"/><circle cx="6" cy="6.5" r="2.6" fill="${INK}"/></svg>`;

/* ---------- saved state ---------- */
const S0 = Object.assign({ dog: 'white', mood: 80, full: 60, dirt: 10, follow: false, hat: false, poops: [], puddles: [], gut: [], nextPee: 0, uid: 1, clock: 0 },
  (() => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch (e) { return {}; } })());
if (!DOGS[S0.dog]) S0.dog = 'white';
S0.hat = (S0.hatUntil || 0) > Date.now();   // the poop hat: only for whoever loses an online game, for an hour
// repair bad numbers in old saves (NaN is saved as null)
for (const [k, v] of [['mood', 80], ['full', 60], ['dirt', 10]]) if (!Number.isFinite(S0[k])) S0[k] = v;
const S = S0;
const START_AWAY = !!S0.away;
let saveT = 0;
const save = () => { S.clock = P.clock; try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) {} };

/* ---------- DOM ---------- */
const stage = $('div', null, document.body); stage.id = 'stage';
let W = innerWidth, GROUND = innerHeight - (MODE === 'web' ? 26 : 4);
addEventListener('resize', () => { W = innerWidth; GROUND = innerHeight - (MODE === 'web' ? 26 : 4); });

const bedBack = $('div', 'bed bed-back', stage);     // behind the dog
const petEl = $('div', 'pet hit', stage);
const bodyEl = $('div', 'body', petEl);
const bedFront = $('div', 'bed bed-front', stage);   // rim + blanket in front of the dog
const blanketEl = $('div', 'blanket', bedFront);
const rimEl = $('div', 'rim', bedFront);
$('div', 'shadow', petEl);
const legBack = $('img', 'leg back', bodyEl);
const img = $('img', 'sprite', bodyEl);
const legFront = $('img', 'leg', bodyEl);
const walkImg = $('img', 'walkframe', bodyEl);
walkImg.style.width = walkImg.style.height = GW.W + 'px';
const lids = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); lids.setAttribute('class', 'lids'); bodyEl.appendChild(lids);
// dirt: mud painted only where the dog is drawn (canvas: mud pattern, then cut to the sprite's shape)
const grimeEl = $('canvas', 'grime', bodyEl);
const GRIME = (() => { let r = 7; const rnd = () => (r = (r * 16807) % 2147483647) / 2147483647;
  return Array.from({ length: 26 }, () => [rnd(), 0.25 + rnd() * 0.75, 0.03 + rnd() * 0.06, 0.45 + rnd() * 0.4]); })();
let grimeKey = '';
function paintGrime(srcImg, wpx, hpx) {
  const key = srcImg.src + '|' + wpx + 'x' + hpx;
  if (key === grimeKey || !srcImg.complete || !srcImg.naturalWidth) return;
  grimeKey = key;
  const c = grimeEl, dpr = Math.min(2, window.devicePixelRatio || 1);
  c.width = Math.max(1, Math.round(wpx * dpr)); c.height = Math.max(1, Math.round(hpx * dpr));
  const g = c.getContext('2d'), W2 = c.width, H2 = c.height;
  g.clearRect(0, 0, W2, H2);
  const grad = g.createLinearGradient(0, 0, 0, H2);   // dustier toward the paws
  grad.addColorStop(0, 'rgba(160,115,70,0)'); grad.addColorStop(0.6, 'rgba(150,104,60,0.12)'); grad.addColorStop(1, 'rgba(115,72,35,0.5)');
  g.fillStyle = grad; g.fillRect(0, 0, W2, H2);
  for (const [x, y, rr, a] of GRIME) {   // mud splotches
    const R = rr * Math.max(W2, H2);
    const rg = g.createRadialGradient(x * W2, y * H2, 0, x * W2, y * H2, R);
    rg.addColorStop(0, `rgba(112,70,30,${a})`); rg.addColorStop(0.6, `rgba(125,82,40,${a * 0.75})`); rg.addColorStop(1, 'rgba(120,80,40,0)');
    g.fillStyle = rg; g.beginPath(); g.arc(x * W2, y * H2, R, 0, Math.PI * 2); g.fill();
  }
  g.globalCompositeOperation = 'destination-in';   // keep only the dog-shaped part
  g.drawImage(srcImg, 0, 0, W2, H2);
  g.globalCompositeOperation = 'source-over';
}
const foamEl = $('div', 'foam', bodyEl);
const wetEl = $('div', 'wet', bodyEl);
for (const [x, y] of [[30, 30], [62, 40], [44, 62], [70, 70], [25, 78]]) { const d = $('i', null, wetEl); d.innerHTML = SVG.drop; d.style.left = x + '%'; d.style.top = y + '%'; }
const hatEl = $('div', 'hat', bodyEl); hatEl.innerHTML = hatSVG;
const carryEl = $('div', 'carry', bodyEl); carryEl.innerHTML = SVG.ball;
const statEl = $('div', 'stat', stage);
const overhead = $('div', 'bubble', stage);
const sayEl = $('div', 'say', stage);
const fliesEl = $('div', 'flies', stage);
for (let i = 0; i < 3; i++) { const f = $('div', 'fly', fliesEl); f.innerHTML = SVG.fly; f.style.animationDelay = (-i * 0.7) + 's'; f.style.animationDuration = (1.6 + i * 0.4) + 's'; }

const IMGS = {};
const views = ['front', 'left', 'right', 'back'];
const base = (window.PET_IMG_BASE || 'img/');
function loadImg(k) { if (!IMGS[k]) { const i = new Image(); i.src = (window.PET_IMGS && window.PET_IMGS[k]) || base + k + '.png'; IMGS[k] = i; } }
function loadDog(d) { for (const v of views) { loadImg(d + '_' + v); if (v === 'left' || v === 'right') { loadImg(d + '_' + v + '_body'); loadImg(d + '_' + v + '_leg'); } } }
loadDog('white'); loadDog('bell');
setTimeout(() => { for (const pet of ['golden', 'shiba']) for (const m of ['pee', 'poop', 'diarrhea']) for (let i = 0; i < POTTY.frames; i++) loadImg(`potty/${pet}/${m}/${String(i).padStart(2, '0')}`); }, 4000);   // after the walk frames
for (const wk of Object.values(WALKS)) for (const dir of ['right', 'left']) {
  for (let i = 0; i < GW.frames; i++) loadImg(`${wk.dir}/${dir}/${String(i).padStart(2, '0')}`);
  for (let i = 0; i < RUN.frames; i++) loadImg(`${wk.run}/${dir}/${String(i).padStart(2, '0')}`);
}   // preload all frames once

/* ---------- runtime pet ---------- */
const P = { vx: 0, settle: 0, walk: { bell: { phase: 0, total: 0 }, white: { phase: 4, total: 0 } }, run: { bell: { phase: 0, total: 0 }, white: { phase: 5, total: 0 } }, x: W * 0.5, y: 0, vy: 0, facing: 1, mode: START_AWAY ? 'away' : 'idle', t: 0, dur: 2, lastTouch: S.clock || 0, clock: S.clock || 0,
  rub: 0, rubT: 0, zone: '', phase: 0, swing: 0, goal: null, carry: false, nextChat: (S.clock || 0) + 6, stepped: new Set() };
for (const k of ['phase', 'total']) Object.defineProperty(P, 'w' + k, { get: () => P.walk[S.dog][k], set: v => { P.walk[S.dog][k] = v; } });
const setMode = (m, dur) => { if (P.potty && m !== P.mode) { P.potty.cancel(); P.potty = null; P.pottyFrame = null; } if (m !== 'go') { P.vx = 0; P.settle = 0; } P.mode = m; P.t = 0; P.dur = dur || 0; };
function beginPotty(action) {
  setMode(action, 99);
  P.potty = startPotty({ pet: POTTY.pet[S.dog] || 'golden', action, diarrhea: action === 'poop' && !!P.loose, left: P.facing < 0 });
  P.pottyFrame = P.potty.update(0);
}
const touched = () => { P.lastTouch = P.clock; };
// walk somewhere, then do something
/* ---------- bed: walk over, hop in, sink under the blanket; wake up groggy, zone out, hop out ---------- */
const BED_COL = { white: ['#ffd9e4', '#ff9fb9', '#fff3f6'], bell: ['#d6eaff', '#8fb9ec', '#f1f8ff'] };
const BED_MODES = ['hopin', 'settle', 'sleep', 'drowsy', 'hopout'];
const BED_SINK = 0.2;   // how far (× height) the dog sinks into the bed
let bed = null, bedDog = '';
function bedArt(d) {
  const [c1, c2, c3] = BED_COL[d] || BED_COL.white;
  bedBack.innerHTML = `<svg viewBox="0 0 130 64" preserveAspectRatio="none"><path d="M6 62C4 26 22 8 65 8s61 18 59 54z" fill="${c2}" stroke="${INK}" stroke-width="3" stroke-linejoin="round"/><ellipse cx="65" cy="52" rx="50" ry="13" fill="${c3}" stroke="${INK}" stroke-width="2.4"/></svg>`;
  rimEl.innerHTML = `<svg viewBox="0 0 130 40" preserveAspectRatio="none"><path d="M3 12q0-9 11-9h102q11 0 11 9l-3 19q-1 7-9 7H15q-8 0-9-7z" fill="${c1}" stroke="${INK}" stroke-width="3" stroke-linejoin="round"/><path d="M14 11h102" stroke="${INK}" stroke-width="1.6" stroke-dasharray="4 4" fill="none" opacity=".45"/></svg>`;
  blanketEl.innerHTML = `<svg viewBox="0 0 110 40" preserveAspectRatio="none"><path d="M6 38L4 9q0-7 9-7h84q9 0 9 7l-2 29z" fill="${c3}" stroke="${INK}" stroke-width="3" stroke-linejoin="round"/><path d="M24 4v33M55 3v34M86 4v33M5 20h100" stroke="${c2}" stroke-width="2.2" fill="none"/><path d="M39 14c-2-2-5-.6-4.4 1.8.5 2 3.4 3.7 4.4 4.4 1-.7 3.9-2.4 4.4-4.4.6-2.4-2.4-3.8-4.4-1.8z" fill="${c2}" stroke="${INK}" stroke-width="1.2"/><path d="M71 26c-2-2-5-.6-4.4 1.8.5 2 3.4 3.7 4.4 4.4 1-.7 3.9-2.4 4.4-4.4.6-2.4-2.4-3.8-4.4-1.8z" fill="${c2}" stroke="${INK}" stroke-width="1.2"/></svg>`;
  bedDog = d;
}
function goToBed(dur) {
  const dir = P.x < W / 2 ? 1 : -1;
  bed = { x: clamp(P.x + dir * H * 1.1, H, W - H), show: 0, sink: 0, blanket: 0, fade: false, dur: dur || rand(25, 45), from: 0 };
  if (bedDog !== S.dog) bedArt(S.dog);
  say(pick(['想睡覺了…', '呼啊～睏睏', '去床上躺一下']), 1.8);
  go(bed.x, 0.75, () => { bed.from = P.x; setMode('hopin', 0.55); });
}
function wakeUp() {   // groggy wake-up when there is a bed, plain wake otherwise
  if (bed && P.mode === 'sleep') { setMode('drowsy', 2.3); return; }
  setMode('wake', 1.0); say('嗯…？', 1.5);
}
function stepBed(dt) {
  if (!bed) return;
  if (!bed.fade) bed.show = Math.min(1, bed.show + dt / 0.3);
  const inBed = BED_MODES.includes(P.mode) || (P.mode === 'go' && !bed.fade && bed.sink === 0);
  if (!inBed && !bed.fade) { bed.fade = true; bed.sink = 0; bed.blanket = 0; }      // interrupted (picked up, food…)
  if (bed.fade) { bed.show -= dt / 0.35; if (bed.show <= 0) { bed = null; } return; }
  const t = P.t, ease = (k) => k * k * (3 - 2 * k), seg = (a, b) => ease(clamp((t - a) / (b - a), 0, 1));
  switch (P.mode) {
    case 'hopin': {
      const k = clamp(t / P.dur, 0, 1);
      P.x = bed.from + (bed.x - bed.from) * k; P.y = Math.sin(Math.PI * k) * H * 0.42;
      if (k > 0.75) bed.sink = (k - 0.75) * 0.6;
      if (t >= P.dur) { P.y = 0; setMode('settle', 1.3); }
      break;
    }
    case 'settle':   // turns around once like dogs do, then sinks down and the blanket comes up
      bed.sink = 0.15 + 0.85 * seg(0.55, 1.15); bed.blanket = seg(0.8, 1.3);
      if (t >= P.dur) { setMode('sleep', bed.dur); }
      break;
    case 'sleep': bed.sink = 1; bed.blanket = 1; break;
    case 'drowsy':   // eyes flutter, blanket slips, zones out for a second, then blinks awake
      bed.blanket = 1 - 0.55 * seg(0.1, 0.6); bed.sink = 1 - 0.28 * seg(0.15, 0.6) - 0.37 * seg(1.7, 2.3);
      if (P.t > 0.6 && !P.zoned) { P.zoned = true; say('……', 1.1); }
      if (t >= P.dur) { P.zoned = false; bed.from = P.x; bed.to = clamp(P.x + (P.x < W / 2 ? 1 : -1) * H * 1.0, 40, W - 40); setMode('hopout', 0.5); }
      break;
    case 'hopout': {
      const k = clamp(t / P.dur, 0, 1);
      bed.sink = 0.35 * (1 - Math.min(1, k * 3)); bed.blanket = 0.45 * (1 - k);
      P.x = bed.from + (bed.to - bed.from) * k; P.y = Math.sin(Math.PI * k) * H * 0.38;
      if (t >= P.dur) { P.y = 0; bed.fade = true; setMode('yawn', 1.1); }
      break;
    }
  }
}
// eyes: closed while asleep, half-open (droopy) while groggy
function lidState() {
  if (P.mode === 'sleep' || (P.mode === 'settle' && P.t > 0.9)) return 'closed';
  if (P.mode === 'drowsy') { const t = P.t; if (t < 0.25 || (t > 0.4 && t < 0.5) || (t > 1.75 && t < 1.85)) return 'closed'; return t < 1.9 ? 'half' : null; }
  return null;
}
function go(x, speedMul, then) { P.goal = { x: clamp(x, 40, W - 40), mul: speedMul || 1, then }; setMode('go'); }

let foods = [];
let ball = null;     // {x, y, vx, vy, el, held, still}
let B = null;        // bath session

/* ---------- speech ---------- */
const LINES = {
  idle: ['最喜歡你了！', '想出去玩！', '今天也要加油喔', '嘿嘿～', '陪我玩嘛', '汪！'],
  hungry: ['好餓…罐頭呢？', '肚子咕嚕咕嚕叫…', '想吃罐頭！'],
  dirty: ['身體癢癢的…', '好像該洗澡了…'],
  stinky: ['好臭喔…', '可以清一下便便嗎…'],
  sad: ['哼！', '不理你了…'],
  ball: ['再丟一次！', '球球！球球！'],
};
function say(text, secs, prio) {
  // an important message (prio > 0, e.g. from your partner) isn't covered by everyday chatter while it shows
  if (P.sayUntil && P.clock < P.sayUntil && (P.sayPrio || 0) > (prio || 0)) return;
  P.sayPrio = prio || 0;
  sayEl.textContent = text; sayEl.classList.add('show'); P.sayUntil = P.clock + (secs || 2.6);
}

function chatter() {
  if (P.clock < P.nextChat || ['sleep', 'held', 'fall', 'bath', 'shake', 'climb', 'leave', 'away', 'arrive', ...BED_MODES].includes(P.mode)) return;
  P.nextChat = P.clock + rand(...T.chatEvery);
  if (S.mood < 35) return say(pick(LINES.sad));
  if (S.full < 25) return say(pick(LINES.hungry));
  if (S.poops.length >= 3) return say(pick(LINES.stinky));
  if (S.dirt > 65) return say(pick(LINES.dirty));
  say(pick(LINES.idle));
}

/* ---------- fx ---------- */
function fx(kind, x, y, extra, fall) {
  const e = $('div', 'fx ' + kind, stage);
  e.style.left = x + 'px'; e.style.top = y + 'px';
  if (kind === 'heart') e.innerHTML = SVG.heart;
  if (kind === 'spark') e.innerHTML = SVG.spark;
  if (kind === 'drop' || kind === 'spray') e.innerHTML = SVG.drop;
  if (kind === 'z') e.textContent = 'Z';
  if (extra != null) e.style.setProperty('--dx', extra + 'px');
  if (kind === 'spray') e.style.setProperty('--dy', rand(-60, -10) + 'px');
  if (fall != null) { e.style.setProperty('--fy', fall + 'px'); e.style.animationDuration = clamp(fall / 500, 0.12, 0.8) + 's'; }
  setTimeout(() => e.remove(), 2300);
}
const hearts = (n) => { for (let i = 0; i < n; i++) setTimeout(() => fx('heart', P.x + rand(-25, 25), GROUND - H * 0.8 + rand(-8, 8), rand(-25, 25)), i * 120); };

/* ---------- items: poop / puddles ---------- */
const itemEls = new Map();
// icon width = spawn.width × the full frame width
const pottyIcon = p => `<img class="potty-icon" src="${base}potty/${p.k}.png" style="width:${Math.round((p.sw || 65 / 288) * GW.W)}px" draggable="false">`;
function renderItems() {
  const live = new Set();
  for (const p of S.poops) {
    const id = 'p' + p.id; live.add(id);
    if (!itemEls.has(id)) {
      const e = $('div', 'item poop hit' + (p.loose ? ' loose' : '') + (p.k ? ' potty' : ''), stage); e.innerHTML = (p.k ? pottyIcon(p) : (p.loose ? SVG.poopLoose : SVG.poop)) + SVG.stink; e.title = '點我清掉';
      e.addEventListener('pointerdown', ev => { ev.stopPropagation(); clean('poops', p.id, e); });
      itemEls.set(id, e);
    }
    const e = itemEls.get(id); e.style.left = p.x + 'px'; e.style.top = (GROUND + 4) + 'px';
  }
  for (const p of S.puddles) {
    const id = 'w' + p.id; live.add(id);
    if (!itemEls.has(id)) {
      const e = $('div', 'item puddle hit' + (p.k ? ' potty' : ''), stage); e.innerHTML = p.k ? pottyIcon(p) : SVG.puddle; e.title = '點我擦乾';
      e.addEventListener('pointerdown', ev => { ev.stopPropagation(); clean('puddles', p.id, e); });
      stage.insertBefore(e, stage.firstChild);
      itemEls.set(id, e);
    }
    const e = itemEls.get(id); e.style.left = p.x + 'px'; e.style.top = (GROUND + 6) + 'px';
  }
  for (const [id, e] of itemEls) if (!live.has(id) && !e.classList.contains('pop')) { e.remove(); itemEls.delete(id); }
}
function clean(list, id, el) {
  const i = S[list].findIndex(p => p.id === id); if (i < 0) return;
  const p = S[list][i]; S[list].splice(i, 1);
  itemEls.delete((list === 'poops' ? 'p' : 'w') + id);
  el.classList.add('pop'); setTimeout(() => el.remove(), 400);
  fx('spark', p.x, GROUND - 14); fx('spark', p.x + 14, GROUND - 26);
  S.mood = clamp(S.mood + (list === 'poops' ? 6 : 4), 0, 100);
  save(); emit();
}
function cleanAll() {
  clearPrints();
  for (const p of [...S.poops]) { const e = itemEls.get('p' + p.id); if (e) clean('poops', p.id, e); }
  for (const p of [...S.puddles]) { const e = itemEls.get('w' + p.id); if (e) clean('puddles', p.id, e); }
}

/* ---------- food ---------- */
function feed(x) {
  if (B) return;
  const e = $('div', 'item hit', stage); e.innerHTML = SVG.bone;
  foods.push({ id: S.uid++, x: x != null ? x : clamp(P.x + rand(-220, 220), 60, W - 60), y: -40, vy: 0, el: e, left: 1, landed: false });
}

/* ---------- ball ---------- */
function throwBall() {
  if (B) return;
  if (!ball) {
    const e = $('div', 'ball hit', stage); e.innerHTML = SVG.ball; e.title = '拖曳然後放開，就能丟出去';
    ball = { x: P.x, y: GROUND - H * 0.6, vx: 0, vy: 0, el: e, held: false, still: 0 };
    e.addEventListener('pointerdown', ev => {
      ev.stopPropagation(); if (ev.button !== 0) return;
      e.setPointerCapture(ev.pointerId); ball.held = true; ball.trail = [];
      if (P.carry) { P.carry = false; setMode('idle', 1); }
    });
    e.addEventListener('pointermove', ev => { if (!ball.held) return; ball.x = ev.clientX; ball.y = ev.clientY; ball.trail.push([ev.clientX, ev.clientY, performance.now()]); if (ball.trail.length > 6) ball.trail.shift(); });
    e.addEventListener('pointerup', () => {
      if (!ball.held) return; ball.held = false;
      const tr = ball.trail; if (tr.length >= 2) { const a = tr[0], b = tr[tr.length - 1], dt = Math.max(16, b[2] - a[2]) / 1000; ball.vx = clamp((b[0] - a[0]) / dt, -1600, 1600); ball.vy = clamp((b[1] - a[1]) / dt, -1600, 1600); }
      ball.still = 0; ball.thrown = Math.hypot(ball.vx, ball.vy) > 150; touched();
    });
  }
  // the dog tosses it out of its mouth, or a fresh ball flies from the dog
  const dir = P.x < W / 2 ? 1 : -1;
  P.carry = false;
  ball.x = P.x; ball.y = GROUND - H * 0.6; ball.vx = dir * rand(500, 900); ball.vy = -rand(500, 750); ball.still = 0; ball.thrown = true; ball.el.style.display = 'block';
  touched();
}
function stepBall(dt) {
  if (!ball || ball.held || P.carry) return;
  ball.vy += 1500 * dt; ball.x += ball.vx * dt; ball.y += ball.vy * dt;
  const floor = GROUND - 9;
  if (ball.y > floor) { ball.y = floor; ball.vy = Math.abs(ball.vy) > 120 ? -ball.vy * 0.55 : 0; ball.vx *= 0.92; }
  if (ball.x < 12) { ball.x = 12; ball.vx = Math.abs(ball.vx) * 0.6; }
  if (ball.x > W - 12) { ball.x = W - 12; ball.vx = -Math.abs(ball.vx) * 0.6; }
  if (ball.y >= floor && Math.abs(ball.vx) < 20) { ball.vx = 0; ball.still += dt; } else ball.still = 0;
}
function mouthPos() {
  if (spriteWalking()) {
    const im = IMGS[S.dog + '_' + (P.vx > 0 ? 'right' : 'left')], w = im && im.naturalWidth ? im.naturalWidth * K : H * 0.65;
    const [mx, my] = WALKS[S.dog].mouth, fx0 = w * GW.ax - GW.W * GW.ax, fy0 = H - GW.W * GW.ay;
    return [fx0 + (P.vx > 0 ? mx : 720 - mx) / 720 * GW.W, fy0 + my / 720 * GW.W];
  }
  const view = viewFor(), dog = DOGS[S.dog], eyes = dog.eyes[view] || dog.eyes.front;
  if (view === 'left' || view === 'right') { const f = view === 'right' ? 1 : -1; return [eyes[0][0] * K + f * 14 - 6, eyes[0][1] * K + 10]; }
  return [(eyes[0][0] + eyes[1][0]) / 2 * K - 10, eyes[0][1] * K + 12];
}

/* ---------- bath ---------- */
const STAGES = { scrub: '用海綿刷刷 🧽', rinse: '點一下放水，淋到狗狗就好 🚿', dry: '用毛巾擦乾 🧺' };
function startBath() {
  if (B || ['leave', 'away', 'arrive'].includes(P.mode)) return;
  for (const f of foods) f.el.remove(); foods = [];
  if (ball) { ball.el.style.display = 'none'; } P.carry = false;
  const tubX = clamp(P.x, 90 * SC, W - 90 * SC);
  const tub = $('div', 'tub hit', stage); tub.innerHTML = SVG.tub; tub.style.left = tubX + 'px'; tub.style.top = GROUND + 'px';
  const foam = $('div', 'tubfoam', stage); foam.innerHTML = SVG.foam; foam.style.left = tubX + 'px'; foam.style.top = (GROUND - 40 * SC) + 'px';
  const tool = $('div', 'tool', stage);
  const bar = $('div', 'bathbar hit', stage);
  bar.innerHTML = `<b></b><div class="prog"><i></i></div><button title="不洗了">✕</button>`;
  bar.querySelector('button').addEventListener('click', endBath);
  B = { stage: 'scrub', prog: 0, tubX, tub, foam, tool, bar, fled: false, last: null };
  document.body.classList.add('bathing');
  go(tubX, 1.2, () => enterTub());
  setBathStage('scrub');
  captureAll(true);
}
function enterTub() {
  if (!B) return;
  P.x = B.tubX; setMode('bath');
  if (!B.fled && Math.random() < 0.35) {           // some dogs don't like baths
    B.fled = true; say('不要洗澡啦！', 2.2);
    go(B.tubX + (B.tubX < W / 2 ? 1 : -1) * rand(220, 360), 2.0, () => { setMode('flee', 99); say('抓不到我～', 2.5); });
  } else say(pick(['嗚…要洗澡喔', '水會不會冰冰的…', '好啦好啦']), 2.2);
}
function setBathStage(st) {
  B.stage = st; B.prog = 0; B.water = false;
  B.tool.innerHTML = st === 'scrub' ? SVG.sponge : st === 'rinse' ? SVG.shower : st === 'dry' ? SVG.towel : '';
  B.bar.querySelector('b').textContent = STAGES[st] || '';
}
function bathRub(dist) {
  if (!B || P.mode !== 'bath') return;
  const k = dist / (900 * SC);          // a smaller dog needs less scrubbing
  if (B.stage === 'scrub') { B.prog = clamp(B.prog + k, 0, 1); S.dirt = clamp(S.dirt - k * 70, 0, 100); if (Math.random() < 0.5) addBubble(); }
  else if (B.stage === 'dry') { B.prog = clamp(B.prog + k * 1.2, 0, 1); }
  bathCheck();
}
function bathCheck() {
  if (B.prog >= 1) {
    if (B.stage === 'scrub') { setBathStage('rinse'); say('泡泡好多～', 2); }
    else if (B.stage === 'rinse') { B.stage = 'shake'; B.tool.innerHTML = ''; B.bar.querySelector('b').textContent = '甩甩甩～'; setMode('shake', 1.6); }
    else if (B.stage === 'dry') endBath(true);
  }
}
function addBubble() {
  if (foamEl.children.length > 28) return;
  const b = $('i', null, foamEl); b.innerHTML = SVG.bubble;
  b.style.left = rand(15, 80) + '%'; b.style.top = rand(10, 70) + '%'; b.style.transform = `scale(${rand(0.7, 1.4)})`;
}
function popBubbles(keepFrac) {
  const want = Math.floor(28 * keepFrac);
  while (foamEl.children.length > want) foamEl.lastChild.remove();
}
function endBath(done) {
  if (!B) return;
  for (const k of ['tub', 'foam', 'tool', 'bar']) B[k].remove();
  foamEl.innerHTML = ''; wetEl.classList.remove('show');
  document.body.classList.remove('bathing');
  B = null; P.y = 0; captureAll(false);
  if (ball) ball.el.style.display = 'block';
  if (done === true) {
    S.dirt = 0; S.mood = clamp(S.mood + 20, 0, 100); save();
    for (let i = 0; i < 6; i++) setTimeout(() => fx('spark', P.x + rand(-30, 30), GROUND - rand(20, 90)), i * 90);
    setMode('happy', 1.2); hearts(3); say('香噴噴 ✨', 2.5);
  } else { P.vy = 0; setMode(P.y > 1 ? 'fall' : 'idle', 1); }
  emit();
}

/* ---------- pointer interaction ---------- */
let mouse = { x: -1, y: -1, down: false, sx: 0, sy: 0, dragging: false, lastX: 0, lastY: 0 };
function zoneAt(x, y) {
  const r = petEl.getBoundingClientRect();
  if (x < r.left || x > r.right || y < r.top || y > r.bottom) return '';
  const fy = (y - r.top) / r.height;
  if (fy < 0.42) return 'head';
  if (fy < 0.58) return 'chin';
  return 'belly';
}
petEl.addEventListener('pointerdown', e => {
  if (e.button !== 0) return;
  closeMenu();
  mouse.down = true; mouse.sx = e.clientX; mouse.sy = e.clientY; mouse.dragging = false;
  petEl.setPointerCapture(e.pointerId);
});
petEl.addEventListener('pointermove', e => {
  if (mouse.down && !mouse.dragging && Math.hypot(e.clientX - mouse.sx, e.clientY - mouse.sy) > 6) {
    if (B && (P.mode === 'bath' || P.mode === 'shake' || P.mode === 'climb')) return;   // no picking up mid-bath or while shaking
    mouse.dragging = true; touched(); P.carry && dropBall(); setMode('held'); petEl.classList.add('held'); say(pick(['哇啊！', '放我下來～', '飛高高！']), 1.6);
  }
  if (!mouse.down && !B && ['idle', 'go', 'rub', 'chin', 'belly', 'happy'].includes(P.mode) && viewFor() === 'front' || (!mouse.down && !B && ['rub', 'chin', 'belly'].includes(P.mode))) {
    const z = zoneAt(e.clientX, e.clientY);
    if (z) {
      P.rub += Math.abs(e.clientX - mouse.lastX) + Math.abs(e.clientY - mouse.lastY) * 0.5; P.rubT = 0.45;
      if (P.rub > 140 * SC) {
        const m = z === 'head' ? 'rub' : z;
        if (P.mode !== m && !(P.mode === 'belly' && m !== 'belly')) {
          setMode(m); S.mood = clamp(S.mood + 4, 0, 100);
          if (m === 'chin') say(pick(['好舒服～', '再搔一下…']), 1.8);
          if (m === 'belly') say(pick(['肚肚給你摸！', '嘿嘿好癢～']), 1.8);
        }
        touched(); P.rub = 60 * SC; hearts(1);
      }
    }
  }
  mouse.lastX = e.clientX; mouse.lastY = e.clientY;
});
petEl.addEventListener('pointerup', e => {
  if (!mouse.down) return;
  mouse.down = false; petEl.classList.remove('held');
  if (mouse.dragging) {
    mouse.dragging = false; P.vy = 0;
    if (B && B.stage === 'dry') { P.y = 0; setMode('bath'); say('還是濕濕的…', 1.6); return; }
    if (B && Math.abs(P.x - B.tubX) < 80 * SC + 20) { P.x = B.tubX; P.y = 0; if (B.stage === 'shake') setMode('shake', 1.6); else setMode('bath'); say('被抓到了…', 2); return; }
    setMode('fall'); return;
  }
  touched(); clickPet();
});
function clickPet() {
  if (B) { if (P.mode === 'flee') say('才不要！', 1.4); return; }
  if (P.mode === 'sleep') { wakeUp(); return; }
  if (['hopin', 'settle', 'drowsy', 'hopout'].includes(P.mode)) return;
  if (S.mood < 35) { setMode('sulk', 2.2); say(pick(LINES.sad), 1.8); return; }
  S.mood = clamp(S.mood + 3, 0, 100);
  setMode('happy', 1.2); hearts(3);
}
function dropBall() {
  if (!P.carry || !ball) return;
  P.carry = false; const [mx, my] = mouthPos(); const r = petEl.getBoundingClientRect();
  ball.x = r.left + mx; ball.y = r.top + my; ball.vx = P.facing * 40; ball.vy = -80; ball.still = 0; ball.thrown = false;
}
document.addEventListener('pointermove', e => {
  const dx = e.clientX - mouse.x, dy = e.clientY - mouse.y;
  mouse.x = e.clientX; mouse.y = e.clientY;
  if (P.mode === 'held') { P.x = e.clientX; P.y = clamp(GROUND - e.clientY - H * 0.25, 0, 4000); }
  if (B) {
    B.tool.style.left = e.clientX + 'px'; B.tool.style.top = e.clientY + 'px';
    const r = petEl.getBoundingClientRect();
    if (e.clientX > r.left - 8 && e.clientX < r.right + 8 && e.clientY > r.top - 8 && e.clientY < r.bottom) bathRub(Math.abs(dx) + Math.abs(dy));
  }
  updateCapture(e);
});

// rinse: click anywhere to turn the water on / off
document.addEventListener('pointerdown', e => {
  if (!B || B.stage !== 'rinse' || P.mode !== 'bath' || e.button !== 0 || e.target.closest('.bathbar')) return;
  mouse.x = e.clientX; mouse.y = e.clientY;
  B.water = !B.water;
  B.bar.querySelector('b').textContent = B.water ? '再點一下關水 🚿' : STAGES.rinse;
});

/* context menu */
const extraActions = [];   // other modules (online.js) add menu items here
let menuEl = null;
function closeMenu() {
  if (!menuEl) return;
  menuEl.remove(); menuEl = null;
  // the menu held the whole screen so a click anywhere closes it; give the clicks back to the desktop
  if (bridge && !captureLock && !mouse.down && captured) { captured = false; bridge.setCapture(false); }
}
function actions() {
  const other = S.dog === 'white' ? 'bell' : 'white';
  const a = [
    ['🥫 餵罐頭', () => feed()],
    ['🎾 丟球', () => throwBall()],
    ['🛁 洗澡', () => startBath()],
    [(S.follow ? '✅ ' : '🐾 ') + '跟著滑鼠', () => { S.follow = !S.follow; save(); }],
    ['🧹 全部清乾淨', cleanAll],
    ['📏 大小：' + (SIZES[S.size] || SIZES.m)[0], () => { S.size = { s: 'm', m: 'l', l: 's' }[S.size in SIZES ? S.size : 'm']; save(); location.reload(); }],
    ['🔄 換成' + DOGS[other].name, () => { S.dog = other; save(); }],
  ];
  for (const x of extraActions) a.push(x());
  if (bridge) a.push(null, ['👋 關閉寵物', () => bridge.quit()]);
  return a;
}
petEl.addEventListener('contextmenu', e => {
  e.preventDefault(); closeMenu();
  menuEl = $('div', 'menu hit', stage);
  if (bridge && !captureLock && !captured) { captured = true; bridge.setCapture(true); }   // so a click on empty space reaches us and closes the menu
  for (const it of actions()) {
    if (!it) { $('hr', null, menuEl); continue; }
    const b = $('button', null, menuEl); b.textContent = it[0];
    b.addEventListener('click', () => { it[1](); closeMenu(); emit(); });
  }
  const r = menuEl.getBoundingClientRect();
  menuEl.style.left = clamp(e.clientX, 4, W - r.width - 4) + 'px';
  menuEl.style.top = clamp(e.clientY - r.height, 4, innerHeight - r.height - 4) + 'px';
});
document.addEventListener('pointerdown', e => { if (menuEl && !menuEl.contains(e.target)) closeMenu(); });
document.addEventListener('keydown', e => { if (e.key === 'Escape') closeMenu(); });
window.addEventListener('blur', closeMenu);

/* desktop: clicks pass through everything except the pet / items / menu (and the whole screen during a bath) */
let captured = null, captureLock = false;
function captureAll(on) { captureLock = on; if (bridge) { captured = on; bridge.setCapture(on); } }
function updateCapture(e) {
  if (!bridge || captureLock) return;
  const el = document.elementFromPoint(e.clientX, e.clientY);
  const want = mouse.down || (ball && ball.held) || !!menuEl || !!(el && el.closest('.hit'));
  if (want !== captured) { captured = want; bridge.setCapture(want); }
}

/* ---------- brain ---------- */
function pickIdle() {
  if (B) return setMode('flee', 99);                  // ran off mid-bath: wait to be carried back
  const sad = S.mood < 35, ignored = P.clock - P.lastTouch;
  if (ignored > T.sleepAfter && Math.random() < 0.35) return goToBed();
  if (ignored > T.lonelyAfter && mouse.x >= 0 && Math.random() < 0.4)
    return go(mouse.x - 30, 1.2, () => { setMode('nuzzle', 2.6); say(pick(['陪我玩嘛～', '理我一下嘛']), 2.2); });
  const opts = [['walk', 38], ['idle', 18], ['butt', 6], ['yawn', 6], ['sneeze', 4], ['spin', sad ? 0 : 6], ['scratch', S.dirt > 50 ? 14 : 6], ['sniff', 8], ['peek', 3]];
  let r = Math.random() * opts.reduce((s, o) => s + o[1], 0), m = 'idle';
  for (const [k, w] of opts) { if ((r -= w) < 0) { m = k; break; } }
  switch (m) {
    case 'walk': return go(P.x + rand(-360, 360), sad ? 0.6 : 1, () => setMode('idle', rand(1.5, 3.5)));
    case 'butt': return setMode('butt', 2.2);
    case 'yawn': say('哈～啊～', 1.6); return setMode('yawn', 1.8);
    case 'sneeze': return setMode('sneeze', 1.0);
    case 'spin': return setMode('spin', 2.6);
    case 'scratch': return setMode('scratch', 2.2);
    case 'sniff': P.facing = Math.random() < 0.5 ? -1 : 1; return setMode('sniff', 2.4);
    case 'peek': { const left = P.x < W / 2; return go(left ? 20 : W - 20, 1, () => { P.x = left ? 0 : W; setMode('peek', 4); say('偷看～', 2); }); }
  }
  setMode('idle', rand(2, sad ? 6 : 4));
}
function digest(dt) {
  S.full = clamp(S.full - T.hungerPerSec * dt, 0, 100);
  S.dirt = clamp(S.dirt + T.dirtPerSec * dt, 0, 100);
  const sc = MODE === 'web' ? 1 : 0.15;
  S.mood = clamp(S.mood - (S.poops.length * 0.25 + S.puddles.length * 0.12 + (S.full < 25 ? 0.3 : 0) + (S.dirt > 70 ? 0.15 : 0)) * dt * sc, 0, 100);
  if (B || ['held', 'fall', 'eat', 'poop', 'pee', 'go', 'chase', 'gotball', 'leave', 'away', 'arrive', ...BED_MODES].includes(P.mode)) return;
  const due = S.gut.findIndex(g => g.at <= P.clock);
  if (due >= 0) {
    const g = S.gut.splice(due, 1)[0];
    if (g.kind !== 'poop') return beginPotty('pee');
    P.loose = Math.random() < 0.25;
    if (P.loose) say(pick(['肚子痛痛…', '咕嚕咕嚕…不妙！', '要拉肚子了…']), 2.2);
    return beginPotty('poop');
  }
  if (!S.nextPee || S.nextPee - P.clock > T.randomPee[1]) S.nextPee = P.clock + rand(...T.randomPee);
  if (P.clock > S.nextPee) { S.nextPee = P.clock + rand(...T.randomPee); beginPotty('pee'); }
}
const FREE = ['idle', 'happy', 'butt', 'sulk', 'wake', 'yawn', 'sneeze', 'spin', 'scratch', 'sniff', 'nuzzle', 'land', 'dizzy'];

// stepping in poop / pee gets the dog dirty
function stepIn() {
  for (const p of [...S.poops, ...S.puddles]) if (Math.abs(p.x - P.x) < 12 && !P.stepped.has(p.id)) {
    P.stepped.add(p.id); S.dirt = clamp(S.dirt + 15, 0, 100); say(pick(['噁！踩到了…', '腳腳髒掉了…']), 1.8);
    if (S.poops.includes(p)) { P.prints = 4 + Math.floor(Math.random() * 3); P.printAt = P.x; }   // poopy paws: 4–6 prints from here on
  }
}
/* ---------- poopy footprints ---------- */
const prints = [];
const PAW = `<svg viewBox="0 0 20 16"><ellipse cx="10" cy="10.5" rx="5" ry="4.2"/><circle cx="3.6" cy="5.4" r="2"/><circle cx="7.6" cy="2.6" r="2"/><circle cx="12.4" cy="2.6" r="2"/><circle cx="16.4" cy="5.4" r="2"/></svg>`;
function trackPrints() {
  if (!P.prints || P.y > 2) { if (!P.prints) P.printAt = null; return; }
  if (P.printAt == null) P.printAt = P.x;
  const stride = GW.W * 0.34;
  if (Math.abs(P.x - P.printAt) < stride) return;
  P.printAt = P.x; P.prints--;
  const e = $('div', 'pawprint', stage); e.innerHTML = PAW;
  const lr = (P.printFlip = !P.printFlip) ? 1 : -1;
  e.style.left = P.x + 'px'; e.style.top = (GROUND - 6 * SC - 2 - lr * 1.5) + 'px';
  e.style.width = (13 * SC + 4) + 'px';
  e.style.transform = `translate(-50%, -50%) rotate(${(P.facing > 0 ? 90 : -90) + lr * 8}deg)`;
  stage.insertBefore(e, stage.firstChild);
  prints.push(e);
  setTimeout(() => { e.classList.add('fade'); setTimeout(() => { e.remove(); prints.splice(prints.indexOf(e), 1); }, 1500); }, 25000);
}
function clearPrints() { for (const e of prints.splice(0)) e.remove(); P.prints = 0; }
// A dog with a drawn walk cycle walks with momentum: ease in, ease into the stop,
// and on a reversal slow down, stand, then turn. Returns true once it has arrived (or a screen edge stops it).
function walkStep(tx, mul, dt) {
  const d = tx - P.x, want = Math.sign(d);
  const vmax = GW.W * 0.36 * (S.mood < 35 ? 0.6 : 1) * mul;   // 0.36 W per second = 12 frames per second
  const A = GW.W * 4;                                          // px/s²
  if (want === 0) { P.vx = 0; return P.settle <= 0; }          // exactly on the goal
  if (P.vx !== 0 && want !== 0 && Math.sign(P.vx) !== want) { // heading the other way: brake first
    const v = Math.max(0, Math.abs(P.vx) - A * dt);
    P.vx = v ? Math.sign(P.vx) * v : 0;
    if (!v) P.settle = 0.18;
  } else if (P.settle > 0) {                                   // standing still before turning round
    P.settle -= dt;
  } else if (want !== 0) {
    P.facing = want;
    const target = Math.min(vmax, Math.sqrt(2 * A * Math.abs(d)));
    let v = Math.abs(P.vx);
    v = v < target ? Math.min(target, v + A * dt) : Math.max(target, v - A * dt);
    P.vx = want * Math.max(v, 4);
  }
  let nx = P.x + P.vx * dt;
  if (P.vx !== 0 && Math.sign(P.vx) === want && Math.abs(P.vx * dt) >= Math.abs(d)) nx = tx;   // don't overshoot the goal
  nx = clamp(nx, 30, W - 30);                                  // collision with the screen edges
  const dx = nx - P.x; P.x = nx;
  walkAdvance(dx);
  if (P.vx !== 0 && dx === 0) { P.vx = 0; return true; }      // walked into a wall
  return Math.abs(tx - P.x) < 1e-6 && P.settle <= 0 && (P.vx === 0 || Math.sign(P.vx) === want || want === 0);
}
// frame phase follows real horizontal displacement only (dragging, teleports and window moves never call this)
function walkAdvance(dx) {
  const k = Math.abs(dx) * 360 / (10.8 * GW.W);
  P.wphase = (P.wphase + k) % GW.frames; P.wtotal += k;
}
const spriteWalking = () => !!WALKS[S.dog] && P.mode === 'go' && P.vx !== 0;

// Chasing the ball: four-leg run, accelerating toward the ball's x. Only a ball that is low enough and
// within reach of the mouth can be picked up — never one still up in the air. Then the dog stands up again.
function chaseStep(dt) {
  if (!ball || ball.held || !ball.thrown || ball.el.style.display === 'none') { setMode('idle', 1); return; }
  const Wd = GW.W, reach = Wd * 0.3, d = ball.x - P.x;
  if (Math.abs(d) < reach && ball.y >= GROUND - H * 0.3 && Math.abs(ball.vy) < 400) return pickUp();
  const A = Wd * 3, vmax = Wd * (S.mood < 35 ? 0.7 : 1);              // W per second = 24 frames per second
  const gap = Math.max(0, Math.abs(d) - reach * 0.5);                  // aim to stop with the ball just under the mouth
  const target = Math.sign(d) * Math.min(vmax, Math.sqrt(2 * A * gap));
  P.vx += clamp(target - P.vx, -A * dt, A * dt);
  const nx = clamp(P.x + P.vx * dt, 30, W - 30);                       // screen edges
  const dx = nx - P.x; P.x = nx;
  if (dx === 0) P.vx = 0;
  if (dx !== 0) { P.facing = Math.sign(dx); runAdvance(dx); stepIn(); }
}
function runAdvance(dx) { const r = P.run[S.dog]; const k = Math.abs(dx) * 24 / GW.W; r.phase = (r.phase + k) % RUN.frames; r.total += k; }
function pickUp() {
  P.vx = 0; P.carry = true; ball.thrown = false; ball.vx = ball.vy = 0;
  setMode('gotball', 2.2); say(pick(['撿到了！', '球球！', '再丟一次！']), 1.8); hearts(2); touched();
}
const running = () => (P.mode === 'chase' || P.mode === 'leave' || P.mode === 'arrive') && P.vx !== 0;

/* ---------- away: your dog runs off to play on the partner's desktop, and runs back home ---------- */
function leaveHome() {
  if (B || P.mode === 'away' || P.mode === 'leave') return false;
  if (P.carry) dropBall();
  P.leaveDir = P.x < W / 2 ? -1 : 1; S.away = true; save();
  setMode('leave'); say('出門玩囉！', 1.4);
  return true;
}
function comeHome() {
  if (!S.away && P.mode !== 'away' && P.mode !== 'leave') return;
  S.away = false; save();
  const dir = P.leaveDir || -1;
  P.x = dir < 0 ? -GW.W : W + GW.W; P.y = 0; P.vx = 0; P.arriveTo = dir < 0 ? W * 0.25 : W * 0.75;
  setMode('arrive');
}
function awayStep(dt) {
  const Wd = GW.W, A = Wd * 4, V = Wd * 2;   // runs a bit faster than when chasing a ball
  if (P.mode === 'leave') {
    P.vx += clamp(P.leaveDir * V - P.vx, -A * dt, A * dt);
    const dx = P.vx * dt; P.x += dx; if (dx) { P.facing = Math.sign(dx); runAdvance(dx); }
    if (P.x < -Wd || P.x > W + Wd) { P.vx = 0; setMode('away'); }
  } else if (P.mode === 'arrive') {
    const d = P.arriveTo - P.x, target = Math.sign(d) * Math.min(V, Math.sqrt(2 * A * Math.abs(d)));
    P.vx += clamp(target - P.vx, -A * dt, A * dt);
    const dx = P.vx * dt; P.x += dx; if (dx) { P.facing = Math.sign(dx); runAdvance(dx); }
    if (Math.abs(d) < 3 || (Math.abs(P.vx) < 5 && Math.abs(d) < Wd * 0.2)) { P.vx = 0; setMode('happy', 1.4); hearts(3); say('我回來了！', 2, 1); }
  }
}

function step(dt) {
  P.clock += dt; P.t += dt;
  for (const f of foods) if (!f.landed) { f.vy += 1800 * dt; f.y += f.vy * dt; if (f.y >= GROUND) { f.y = GROUND; f.landed = true; } }
  stepBall(dt);
  stepBed(dt);
  if (P.mode !== 'held' && P.mode !== 'fall') digest(dt);
  chatter();
  if (P.sayUntil && P.clock > P.sayUntil) { sayEl.classList.remove('show'); P.sayUntil = 0; }

  // wants: food first, then a ball lying around
  const food = foods.find(f => f.landed);
  if (!B && food && (FREE.includes(P.mode) || (P.mode === 'go' && !P.goal.food))) {
    if (P.carry) dropBall();
    go(food.x, 1.8, () => { P.food = food; setMode('eat', 3); }); P.goal.food = true;
  } else if (!B && ball && ball.thrown && !ball.held && !P.carry && ball.el.style.display !== 'none' && FREE.includes(P.mode) && P.mode !== 'land' && P.mode !== 'dizzy') {
    setMode('chase');
  }
  if (S.follow && !B && P.mode === 'idle' && mouse.x >= 0 && Math.abs(mouse.x - P.x) > 60) go(mouse.x, 1.6, () => setMode('idle', 0.3));
  if (P.rubT > 0) { P.rubT -= dt; if (P.rubT <= 0) P.rub = 0; }

  const speed = S.mood < 35 ? 32 : 55;
  if (P.mode === 'leave' || P.mode === 'arrive') awayStep(dt);
  trackPrints();
  switch (P.mode) {
    case 'idle': case 'happy': case 'butt': case 'sulk': case 'wake': case 'yawn': case 'spin': case 'scratch': case 'sniff': case 'nuzzle':
      if (P.mode === 'nuzzle' && Math.random() < dt * 2) hearts(1);
      if (P.t > P.dur) { if (P.mode === 'idle') pickIdle(); else setMode('idle', rand(1.5, 3)); }
      break;
    case 'sneeze':
      if (P.t > 0.55 && !P.sneezed) { P.sneezed = true; say('哈啾！', 1.2); for (let i = 0; i < 4; i++) fx('spray', P.x + P.facing * 10, GROUND - H * 0.6, rand(-40, 40)); }
      if (P.t > P.dur) { P.sneezed = false; setMode('idle', 1.5); }
      break;
    case 'peek':
      if (P.t > P.dur) go(P.x < W / 2 ? 120 : W - 120, 1, () => setMode('idle', 2));
      break;
    case 'go': case 'flee': {
      if (P.mode === 'flee') { if (Math.random() < dt * 0.6) P.facing *= -1; break; }
      const g = P.goal; if (!g) { setMode('idle', 1); break; }
      const tx = S.follow && !g.food && !B && !P.carry && g.mul === 1.6 ? clamp(mouse.x, 40, W - 40) : g.x;
      const d = tx - P.x;
      if (WALKS[S.dog]) {
        if (walkStep(tx, g.mul, dt)) { P.goal = null; P.vx = 0; if (g.then) g.then(); else setMode('idle', 1); }
        else stepIn();
        break;
      }
      if (Math.abs(d) < 6) { P.goal = null; if (g.then) g.then(); else setMode('idle', 1); }
      else {
        P.facing = Math.sign(d);
        const mv = Math.min(Math.abs(d), speed * g.mul * dt); P.x += P.facing * mv; P.phase += mv / 26 * Math.PI;
        stepIn();
      }
      break;
    }
    case 'eat':
      if (P.food) { P.food.left = 1 - P.t / P.dur; if (Math.random() < dt * 6) { const c = $('div', 'fx crumb', stage); c.style.left = P.x + rand(-16, 16) + 'px'; c.style.top = GROUND - 20 + 'px'; c.style.setProperty('--dx', rand(-20, 20) + 'px'); setTimeout(() => c.remove(), 700); } }
      if (P.t > P.dur) {
        if (P.food) { P.food.el.remove(); foods = foods.filter(f => f !== P.food); P.food = null; }
        S.full = clamp(S.full + 35, 0, 100); S.mood = clamp(S.mood + 8, 0, 100);
        if (!S.gut.some(g => g.kind === 'poop')) S.gut.push({ kind: 'poop', at: P.clock + rand(...T.digestPoop) });   // one poop per meal at most
        if (Math.random() < T.peeChance && !S.gut.some(g => g.kind === 'pee')) S.gut.push({ kind: 'pee', at: P.clock + rand(...T.digestPee) });
        hearts(2); setMode('happy', 1.0); say(pick(['好好吃！', '吃飽飽～']), 1.8); save();
      }
      break;
    case 'poop': case 'pee': {
      if (!P.potty) { setMode('idle', 1); break; }
      const f = P.potty.update(dt); if (f.src) P.pottyFrame = f;
      if (f.spawn) {                         // spawn first, then done — so a dropped frame still leaves the mess
        const x = clamp(P.x + f.spawn.dx * GW.W, 20, W - 20), sw = f.spawn.width;
        if (P.mode === 'poop') S.poops.push({ id: S.uid++, x, loose: f.spawn.kind === 'diarrhea', k: f.spawn.kind, sw });
        else S.puddles.push({ id: S.uid++, x, k: 'pee', sw });
        P.stepped.add(S.uid - 1); save();
      }
      if (f.done) {
        const wasPoop = P.mode === 'poop', loose = P.potty.mode === 'diarrhea';
        P.potty = null; P.pottyFrame = null;
        if (!wasPoop) setMode('idle', 1.5);
        else if (loose) { S.mood = clamp(S.mood - 6, 0, 100); P.loose = false; save(); say('拉肚子了…好虛', 2.2); setMode('dizzy', 1.2); }
        else { save(); setMode('happy', 0.8); }
      }
      break;
    }
    case 'sleep':
      if (Math.random() < dt * 0.9) fx('z', P.x + 22 * SC + 8, GROUND - H * (bed ? 0.62 : 0.9));
      if (P.t > P.dur) wakeUp();
      break;
    case 'rub': case 'chin': case 'belly':
      if (P.rubT <= 0 && P.t > (P.mode === 'belly' ? 1.2 : 0.2)) setMode('happy', 0.6);
      break;
    case 'held': break;
    case 'chase': chaseStep(dt); break;
    case 'gotball': if (P.t > P.dur) { dropBall(); setMode('idle', 1.5); } break;
    case 'fall':
      P.vy += 1800 * dt; P.y -= P.vy * dt;
      if (P.y <= 0) { const hard = P.vy > 700; P.y = 0; P.vy = 0; setMode(hard ? 'dizzy' : 'land', hard ? 1.2 : 0.3); if (hard) say('頭暈暈…', 1.5); }
      break;
    case 'land': case 'dizzy':
      if (P.t > P.dur) setMode(B && B.stage === 'dry' ? 'bath' : 'idle', 1.5);
      break;
    case 'bath':
      if (B && B.stage === 'dry') wetEl.style.opacity = String(1 - B.prog);
      if (B && B.stage === 'rinse' && B.water && mouse.x >= 0) {
        const nx = mouse.x + 5, ny = mouse.y + 10, r = petEl.getBoundingClientRect();
        const hit = nx > r.left - 14 && nx < r.right + 14 && ny < r.bottom - 12;
        const land = hit ? r.top + r.height * 0.25 : GROUND;            // water stops where it lands
        if (Math.random() < dt * 40) fx('drop', nx + rand(-9, 9), ny, rand(-4, 4), Math.max(10, land - ny));
        if (hit) { B.prog = clamp(B.prog + dt / 2.5, 0, 1); popBubbles(1 - B.prog); bathCheck(); }
      }
      break;
    case 'shake':
      if (Math.random() < dt * 30) fx('spray', P.x + rand(-20, 20), GROUND - rand(20, 70), rand(-90, 90));
      if (P.t > P.dur && B) {
        setBathStage('dry'); wetEl.classList.add('show'); wetEl.style.opacity = '1';
        const out = clamp(B.tubX + (B.tubX < W / 2 ? 1 : -1) * 165 * SC, 40, W - 40);   // hops out of the tub to be towelled
        say('洗好囉～', 0.8);
        P.facing = out > B.tubX ? 1 : -1; B.cx0 = P.x; B.cx1 = clamp(B.tubX + P.facing * 52 * SC, 40, W - 40); B.cx2 = clamp(B.tubX + P.facing * 115 * SC, 40, W - 40); B.out = out; P.cs = 'crouch';
        setMode('climb', 2.15);                                   // paws on the rim, then a hop over it
      }
      break;
    case 'climb': {
      if (!B) { P.y = 0; setMode('idle', 1); break; }
      const k = clamp(P.t / P.dur, 0, 1);
      const ct = P.t, f = P.facing, RIM = 52 * SC, ez = x => x * x * (3 - 2 * x);
      if (ct < 0.3) { P.cs = 'crouch'; P.x = B.cx0; P.y = 0; }                       // crouch, eyeing the rim
      else if (ct < 0.85) { P.cs = 'reach'; const j = ez((ct - 0.3) / 0.55); P.y = j * 26 * SC; P.x = B.cx0 + f * 8 * SC * j; }   // front paws up on the rim, scrabbling
      else if (ct < 1.25) { if (P.cs !== 'pull') say('嘿咻！', 1); P.cs = 'pull'; const j = ez((ct - 0.85) / 0.4); P.y = 26 * SC + (RIM - 26 * SC) * j; P.x = B.cx0 + f * 8 * SC + (B.cx1 - B.cx0 - f * 8 * SC) * j; }   // hauls itself up
      else if (ct < 1.5) { P.cs = 'perch'; P.y = RIM; P.x = B.cx1; }               // wobbles on the edge
      else if (ct < 1.9) { P.cs = 'hop'; const j = (ct - 1.5) / 0.4; P.x = B.cx1 + (B.cx2 - B.cx1) * j; P.y = RIM * (1 - j) + Math.sin(j * Math.PI) * 24 * SC; }   // hops down
      else { if (P.cs !== 'land') for (let i = 0; i < 6; i++) fx('spray', P.x + rand(-22, 22), GROUND - 6, rand(-60, 60)); P.cs = 'land'; P.y = 0; P.x = B.cx2; }   // splashy landing
      
      
      if (P.y > 4 && Math.random() < dt * 14) { const y0 = GROUND - P.y - rand(15, 55); fx('drop', P.x + rand(-18, 18), y0, rand(-4, 4), GROUND - y0); }
      if (k >= 1) { P.y = 0; P.x = B.cx2; P.cs = ''; go(B.out, 1.2, () => { if (B) { setMode('bath'); say('還是濕濕的…', 1.8); } }); }
      break;
    }
  }
  if (!['peek', 'go', 'leave', 'away', 'arrive'].includes(P.mode)) P.x = clamp(P.x, 30, W - 30);
  if (S.hat && (S.hatUntil || 0) < Date.now()) { S.hat = false; S.hatUntil = 0; save(); say('大便帽終於拿掉了～', 2); }
  saveT += dt; if (saveT > 5) { saveT = 0; save(); }
}

/* ---------- render ---------- */
let lastView = '', lastLids = '';
function viewFor() {
  switch (P.mode) {
    case 'go': case 'chase': case 'pee': case 'flee': case 'climb': case 'sniff': case 'scratch': case 'nuzzle': return P.facing < 0 ? 'left' : 'right';
    case 'spin': return Math.floor(P.t * 7) % 4 < 2 ? 'left' : 'right';
    case 'settle': return P.t < 0.55 ? ['right', 'back', 'left', 'front'][Math.min(3, Math.floor(P.t / 0.14))] : 'front';
    case 'butt': case 'poop': case 'sulk': return 'back';
    default: return 'front';
  }
}
function render() {
  const view = viewFor(), dog = DOGS[S.dog], key = S.dog + '_' + view;
  const im = IMGS[key];
  const w = im && im.naturalWidth ? im.naturalWidth * K : H * 0.65;
  const side = view === 'left' || view === 'right';
  if (key !== lastView) {
    img.src = side ? IMGS[key + '_body'].src : im.src; lastView = key;
    legFront.style.display = legBack.style.display = side ? 'block' : 'none';
    if (side) {
      const m = LEGS[key];
      for (const l of [legFront, legBack]) { l.src = IMGS[key + '_leg'].src; l.style.left = m.x * K + 'px'; l.style.top = m.y * K + 'px'; l.style.width = m.w * K + 'px'; l.style.height = m.h * K + 'px'; }
    }
  }
  if (side) {
    const walking = P.mode === 'go' || P.mode === 'flee' || P.mode === 'spin' || (P.mode === 'climb' && P.cs === 'reach');
    P.swing += ((walking ? 1 : 0) - P.swing) * 0.2;
    const phase = P.mode === 'climb' ? P.clock * 22 : P.mode === 'spin' || P.mode === 'flee' ? P.clock * 14 : P.phase;
    const a = Math.sin(phase) * 17 * P.swing;
    const fwd = view === 'right' ? 1 : -1;
    let front = -fwd * a;
    if (P.mode === 'climb') { const sc = Math.sin(P.clock * 24) * 18; if (P.cs === 'reach') front = -fwd * (40 + sc); else if (P.cs === 'pull') front = -fwd * 40; else if (P.cs === 'hop') front = -fwd * 30; }
    legFront.style.transform = `translateY(${-Math.max(0, Math.sin(phase)) * 2 * P.swing}px) rotate(${front}deg)`;
    let back = fwd * a;
    if (P.mode === 'pee') back = fwd * 38;                                    // lifts a back leg to pee
    if (P.mode === 'scratch') back = -fwd * (30 + Math.sin(P.clock * 40) * 18); // scratches an itch
    if (P.mode === 'climb') { if (P.cs === 'pull') back = fwd * (25 + Math.sin(P.clock * 24) * 15); else if (P.cs === 'hop') back = fwd * 30; }
    legBack.style.transform = `translateX(${-fwd * 9 * K}px) translateY(${-Math.max(0, -Math.sin(phase)) * 2 * P.swing}px) rotate(${back}deg)`;
  }
  const rn = running(), pf = P.pottyFrame, lw = spriteWalking() || rn || !!pf;
  walkImg.style.display = lw ? 'block' : 'none';
  img.style.visibility = lw ? 'hidden' : 'visible';
  walkImg.style.transform = pf && pf.left ? 'scaleX(-1)' : '';
  if (pf) {
    legFront.style.display = legBack.style.display = 'none'; lastView = '';
    const im = IMGS[pf.src], src = im ? im.src : base + pf.src + '.png';
    if (walkImg.dataset.src !== src) { walkImg.src = src; walkImg.dataset.src = src; walkImg.dataset.frame = pf.frame; walkImg.dataset.dir = pf.left ? 'left' : 'right'; walkImg.dataset.kind = pf.mode; }
    walkImg.style.left = (w * GW.ax - GW.W * GW.ax) + 'px';
    walkImg.style.top = (H - GW.W * POTTY.ay) + 'px';
  } else if (lw) {
    legFront.style.display = legBack.style.display = 'none'; lastView = '';
    const dir = P.vx > 0 ? 'right' : 'left';
    const i = rn ? Math.floor(P.run[S.dog].phase + 1e-9) % RUN.frames : Math.floor(P.wphase + 1e-9) % GW.frames;
    const src = IMGS[`${rn ? WALKS[S.dog].run : WALKS[S.dog].dir}/${dir}/${String(i).padStart(2, '0')}`].src;
    if (walkImg.dataset.src !== src) { walkImg.src = src; walkImg.dataset.src = src; walkImg.dataset.frame = i; walkImg.dataset.dir = dir; walkImg.dataset.kind = rn ? 'run' : 'walk'; }
    walkImg.style.left = (w * GW.ax - GW.W * GW.ax) + 'px';
    walkImg.style.top = (H - GW.W * (rn ? RUN.ay : GW.ay)) + 'px';
  }
  petEl.style.width = w + 'px'; petEl.style.height = H + 'px';
  petEl.style.transform = `translate(${P.x - w / 2}px, ${GROUND - H - P.y}px)`;
  petEl.style.display = P.mode === 'away' ? 'none' : '';
  // bed
  bedBack.style.display = bedFront.style.display = bed ? 'block' : 'none';
  if (bed) {
    const bw = H * 1.3, sc = 0.6 + 0.4 * clamp(bed.show, 0, 1), op = clamp(bed.show, 0, 1);
    bedBack.style.width = bw + 'px'; bedBack.style.height = H * 0.62 + 'px';
    bedBack.style.transform = `translate(${bed.x - bw / 2}px, ${GROUND - H * 0.62}px) scale(${sc})`; bedBack.style.opacity = op;
    bedFront.style.width = bw + 'px'; bedFront.style.height = H * 0.6 + 'px';
    bedFront.style.transform = `translate(${bed.x - bw / 2}px, ${GROUND - H * 0.6}px) scale(${sc})`; bedFront.style.opacity = op;
    rimEl.style.height = H * 0.3 + 'px';
    blanketEl.style.width = bw * 0.84 + 'px'; blanketEl.style.left = bw * 0.08 + 'px'; blanketEl.style.height = H * 0.17 + 'px'; blanketEl.style.bottom = H * 0.22 + 'px';
    const inside = BED_MODES.includes(P.mode);
    if (inside !== (bedFront.previousSibling === petEl)) { if (inside) petEl.after(bedFront); else stage.insertBefore(bedFront, bedBack); }   // walk past in front, sleep inside
    blanketEl.style.transform = `scaleY(${clamp(bed.blanket, 0, 1)})`;
  }

  // body motion
  const t = P.clock; let tx = 0, ty = 0, rot = 0, sx = 1, sy = 1, flip = false;
  switch (P.mode) {
    case 'idle': sy = 1 + Math.sin(t * 2.4) * 0.012; break;
    case 'chase': break;
    case 'gotball': ty = -Math.abs(Math.sin(P.t * 7)) * 4; break;
    case 'go': if (!lw) { ty = -Math.abs(Math.sin(P.phase)) * 2.5; rot = Math.sin(P.phase) * 1.5; } break;
    case 'flee': ty = -Math.abs(Math.sin(t * 14)) * 4; break;
    case 'happy': ty = -Math.abs(Math.sin(P.t * 9)) * 15; sy = 1 + Math.sin(P.t * 18) * 0.03; break;
    case 'rub': rot = Math.sin(t * 9) * 5; sy = 0.97; break;
    case 'chin': rot = 8 + Math.sin(t * 3) * 2; ty = -2; break;
    case 'belly': flip = true; rot = Math.sin(t * 10) * 3; sy = 0.94 + Math.sin(t * 2.2) * 0.015; break;
    case 'held': rot = Math.sin(t * 16) * 12; break;
    case 'fall': sy = 1.06; sx = 0.95; break;
    case 'land': { const k = 1 - P.t / P.dur; sy = 1 - 0.18 * k; sx = 1 + 0.15 * k; break; }
    case 'dizzy': rot = Math.sin(P.t * 12) * 8 * (1 - P.t / P.dur); sy = 0.96; break;
    case 'sleep': if (bed) { sy = 1 + Math.sin(t * 1.4) * 0.015; break; } sy = 0.9 + Math.sin(t * 1.4) * 0.02; sx = 1.04; break;
    case 'drowsy': rot = P.t > 0.6 && P.t < 1.7 ? Math.sin((P.t - 0.6) * 4) * 4 : 0; ty = P.t > 0.6 && P.t < 1.7 ? Math.sin((P.t - 0.6) * 8) * 0.8 : 0; break;
    case 'hopin': case 'hopout': sy = 1 + Math.sin(P.t / P.dur * Math.PI) * 0.05; break;
    case 'wake': sy = 1 + Math.sin(P.t * 10) * 0.04; break;
    case 'butt': rot = Math.sin(P.t * 10) * 6; break;
    case 'sulk': rot = Math.sin(P.t * 4) * 2; sy = 0.96; break;
    case 'eat': sy = 1 - Math.abs(Math.sin(t * 12)) * 0.07; ty = 3; break;
    case 'poop': if (pf) break; sy = 0.86 + Math.sin(t * (P.loose ? 55 : 30)) * (P.loose ? 0.03 : 0.015); sx = 1.08; if (P.loose) rot = Math.sin(t * 40) * 2.5; break;
    case 'pee': if (!pf) rot = -P.facing * 4; break;
    case 'yawn': { const k = Math.sin(Math.min(1, P.t / P.dur) * Math.PI); sy = 1 + k * 0.08; sx = 1 - k * 0.03; break; }
    case 'sneeze': { if (P.t < 0.55) { rot = -6 * (P.t / 0.55); sy = 1.04; } else { const k = Math.max(0, 1 - (P.t - 0.55) * 4); rot = 10 * k; sy = 1 - 0.08 * k; } break; }
    case 'spin': ty = -Math.abs(Math.sin(t * 14)) * 3; tx = Math.sin(P.t * 5) * 14; break;
    case 'scratch': rot = -P.facing * 3; sy = 0.96; break;
    case 'sniff': rot = P.facing * 9; ty = 2; break;
    case 'nuzzle': rot = P.facing * (6 + Math.sin(t * 8) * 6); break;
    case 'peek': break;
    case 'bath': sy = 0.98 + Math.sin(t * 2) * 0.01; break;
    case 'shake': rot = Math.sin(t * 45) * 14; sx = 1.04; break;
    case 'climb': { const f = P.facing, ct = P.t;
      if (P.cs === 'crouch') { const j = Math.min(1, ct / 0.3); sy = 1 - 0.12 * j; sx = 1 + 0.07 * j; }
      else if (P.cs === 'reach') { const j = Math.min(1, (ct - 0.3) / 0.25); rot = -f * 22 * j; sy = 0.88 + 0.14 * j; sx = 1.07 - 0.07 * j; tx = Math.sin(t * 34) * 1.2; }
      else if (P.cs === 'pull') { const j = (ct - 0.85) / 0.4; rot = -f * 22 * (1 - j); sy = 1.02 - 0.06 * Math.sin(j * Math.PI); }
      else if (P.cs === 'perch') { const j = (ct - 1.25) / 0.25; rot = Math.sin(j * Math.PI * 4) * 5 * (1 - j); }
      else if (P.cs === 'hop') { const j = (ct - 1.5) / 0.4; rot = f * 14 * Math.sin(j * Math.PI); sy = 1.05; sx = 0.96; }
      else { const j = clamp((ct - 1.9) / 0.25, 0, 1); sy = 1 - 0.18 * (1 - j); sx = 1 + 0.14 * (1 - j); }
      
      
      break; }
  }
  const sinkPx = bed && !bed.fade ? bed.sink * H * BED_SINK : 0;
  ty += sinkPx;
  bodyEl.style.clipPath = sinkPx > 0 ? `inset(-40% -40% ${sinkPx / Math.max(0.5, sy)}px -40%)` : '';   // the part below the bed floor isn't drawn
  bodyEl.style.width = w + 'px'; bodyEl.style.height = H + 'px';
  bodyEl.style.transform = (flip ? `translate(${-P.facing * H * 0.42}px, ${-w * 0.38}px) rotate(${P.facing * (82 + rot)}deg) scale(1, ${sy})` : `translate(${tx}px, ${ty}px) rotate(${rot}deg) scale(${sx}, ${sy})`);

  // closed eyes: sleeping, chin scratches, yawns
  const ls = lidState();
  const closed = ls === 'closed' || (!ls && (['sleep', 'chin', 'yawn', 'shake'].includes(P.mode) || (P.mode === 'sneeze' && P.t > 0.4)));
  const lidKey = (closed || ls === 'half') && dog.eyes[view] ? key + (closed ? '' : ':half') : '';
  if (lidKey !== lastLids) {
    lastLids = lidKey; lids.innerHTML = '';
    if (lidKey) {
      lids.setAttribute('viewBox', `0 0 ${w} ${H}`);
      for (const [ex, ey] of dog.eyes[view]) {
        const x = ex * K, y = ey * K;
        if (closed) lids.innerHTML += `<circle cx="${x}" cy="${y}" r="4" fill="${dog.face}"/><path d="M${x - 4} ${y - 1}q4 4 8 0" fill="none" stroke="${INK}" stroke-width="2" stroke-linecap="round"/>`;
        else lids.innerHTML += `<path d="M${x - 4.6} ${y + 0.6}a4.6 4.6 0 0 1 9.2 0z" fill="${dog.face}"/><path d="M${x - 4.4} ${y + 0.6}h8.8" stroke="${INK}" stroke-width="2" stroke-linecap="round"/>`;   // droopy, half-open
      }
    }
  }
  // dirt: mud spots + flies
  const d = S.dirt;
  const grimeOn = d > 15 && P.mode !== 'belly';
  grimeEl.style.display = grimeOn ? 'block' : 'none';
  if (grimeOn) {
    const onFrame = walkImg.style.display === 'block', src = onFrame ? walkImg : img;
    const gw = onFrame ? GW.W : w, gh = onFrame ? GW.W : H;
    paintGrime(src, Math.round(gw), Math.round(gh));
    grimeEl.style.width = gw + 'px'; grimeEl.style.height = gh + 'px';
    grimeEl.style.left = onFrame ? walkImg.style.left : '0px'; grimeEl.style.top = onFrame ? walkImg.style.top : '0px';
    grimeEl.style.transform = onFrame ? walkImg.style.transform : '';
    grimeEl.style.opacity = String(clamp((d - 15) / 80, 0, 1));
  }
  fliesEl.style.display = d > 60 && !B ? 'block' : 'none';
  fliesEl.style.left = P.x + 'px'; fliesEl.style.top = (GROUND - H - P.y + 6) + 'px';

  // poop hat (v2 losers only)
  hatEl.style.display = S.hat && P.mode !== 'belly' ? 'block' : 'none';
  const frameHead = walkImg.style.display === 'block' ? headAt(walkImg.dataset.src, walkImg.style.transform.includes('-1')) : null;
  if (S.hat && frameHead) {
    hatEl.style.left = parseFloat(walkImg.style.left) + frameHead[0] * GW.W + 'px';
    hatEl.style.top = parseFloat(walkImg.style.top) + frameHead[1] * GW.W + 'px';
  } else if (S.hat) {
    const eyes = dog.eyes[view];
    const hx = view === 'front' ? (eyes[0][0] + eyes[1][0]) / 2 * K : view === 'left' ? w * 0.47 : view === 'right' ? w * 0.53 : w / 2;
    hatEl.style.left = hx + 'px'; hatEl.style.top = H * dog.headTop + 'px';
  }
  // ball in mouth
  carryEl.style.display = P.carry ? 'block' : 'none';
  if (P.carry) { const [mx, my] = mouthPos(); carryEl.style.left = mx + 'px'; carryEl.style.top = my + 'px'; }
  if (ball) { ball.el.style.left = ball.x + 'px'; ball.el.style.top = ball.y + 'px'; ball.el.style.visibility = P.carry ? 'hidden' : 'visible'; }

  // foods
  for (const f of foods) { f.el.style.left = f.x + 'px'; f.el.style.top = (f.y + 4) + 'px'; f.el.style.transform = `translate(-50%,-100%) scale(${(0.5 + 0.5 * f.left) * (0.55 + 0.45 * SC)})`; }

  // overhead bubble: sad cloud / hungry thought
  let ob = '';
  if (!sayEl.classList.contains('show')) {
    if (P.mode === 'sulk' || (S.mood < 35 && P.mode === 'idle')) ob = 'cloud';
    else if (S.full < 25 && ['idle', 'butt'].includes(P.mode)) ob = 'think';
  }
  if (overhead.dataset.k !== ob) { overhead.dataset.k = ob; overhead.innerHTML = ob ? SVG[ob] : ''; }
  const headY = GROUND - H - P.y - (S.hat ? 22 : 2);
  overhead.style.left = (P.x + (ob === 'think' ? 32 : 0)) + 'px'; overhead.style.top = headY + 'px';
  sayEl.style.left = clamp(P.x, 70, W - 70) + 'px'; sayEl.style.top = (headY - 4) + 'px';

  // hover status (desktop)
  const r = petEl.getBoundingClientRect();
  const hov = mouse.x > r.left && mouse.x < r.right && mouse.y > r.top && mouse.y < r.bottom && !mouse.down && !B;
  statEl.classList.toggle('show', hov && MODE === 'desktop' && !sayEl.classList.contains('show'));
  if (hov) { statEl.textContent = `${dog.name}　❤️ ${Math.round(S.mood)}　🥫 ${Math.round(S.full)}　🛁 ${Math.round(100 - S.dirt)}　💩 ${S.poops.length}`; statEl.style.left = P.x + 'px'; statEl.style.top = (headY - 6) + 'px'; }

  if (B) {
    const toolOn = P.mode === 'bath' && ['scrub', 'rinse', 'dry'].includes(B.stage);
    B.tool.style.display = toolOn ? 'block' : 'none';
    document.body.classList.toggle('bathing', toolOn);
    if (B.stage === 'rinse' && mouse.x >= 0) { B.tool.style.left = mouse.x + 'px'; B.tool.style.top = mouse.y + 'px'; }
  }
  if (B) { B.bar.style.left = clamp(B.tubX, 120, W - 120) + 'px'; B.bar.style.top = (GROUND - H - 70) + 'px'; B.bar.querySelector('.prog i').style.width = (B.prog * 100) + '%'; }
  renderItems();
}

/* ---------- loop ---------- */
let last = performance.now(), paused = false;
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000); last = now;
  if (!paused) { step(dt); render(); }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
addEventListener('beforeunload', save);

/* ---------- tray menu commands (desktop) ---------- */
if (bridge && bridge.onCommand) bridge.onCommand(c => {
  if (c === 'feed') feed();
  if (c === 'ball') throwBall();
  if (c === 'bath') startBath();
  if (c === 'clean') cleanAll();
  if (c === 'follow') S.follow = !S.follow;
  if (c === 'switch') S.dog = S.dog === 'white' ? 'bell' : 'white';
  save(); emit();
});

/* ---------- auto-update (desktop): switch to the new version at a calm moment ---------- */
if (bridge && bridge.onUpdateReady) bridge.onUpdateReady(() => {
  const tryApply = () => {
    const busy = B || mouse.down || (ball && ball.held) || ['held', 'fall', 'eat', 'poop', 'pee', 'climb', 'shake'].includes(P.mode);
    if (busy) return setTimeout(tryApply, 2000);
    save(); bridge.applyUpdate();
  };
  tryApply();
});

/* ---------- hooks for the web toolbar and for tests ---------- */
const listeners = [];
function emit() { for (const l of listeners) l(S, P); }
setInterval(emit, 400);
window.__pet = { headAt, get prints() { return prints; }, leaveHome, comeHome, startPotty, renderItems, save, goToBed, wakeUp, get bed() { return bed; }, beginPotty, POTTY,
  S, P, T, DOGS, GW, RUN, WALKS, go, step, render, actions, feed, cleanAll, clickPet, throwBall, startBath, endBath, setMode, say,
  get B() { return B; }, get ball() { return ball; },
  setHat(v, untilMs) { S.hat = !!v; S.hatUntil = v ? (untilMs || Date.now() + 3600e3) : 0; save(); },   // the loser of an online game
  hearts, fx, emit, touched, extraActions, art: { SVG, hatSVG }, H, SC, GW, WALKS, DOGS_IMG: (d, v) => IMGS[d + '_' + v] && IMGS[d + '_' + v].src,
  get ground() { return GROUND; }, get W() { return W; }, get mouse() { return mouse; }, viewFor, mode: MODE, bridge,
  captureAll,
  onChange: f => listeners.push(f),
  pause(v) { paused = v; },
  sim(seconds, dt = 1 / 30) { for (let i = 0; i < seconds / dt; i++) step(dt); render(); emit(); },
  rect: () => petEl.getBoundingClientRect(),
  reset() { try { localStorage.removeItem(KEY); } catch (e) {} location.reload(); },
};
})();
