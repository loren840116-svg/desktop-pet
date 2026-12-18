/* 桌面寵物 — online play (v2): pair with a code, visits, pets, hugs, letters, rock-paper-scissors, 默契大考驗.
   Backend: Supabase (see supabase/schema.sql). Tests can swap in a local mock with ?mock=<name>&ns=<name>. */
(() => {
'use strict';
const pet = window.__pet;
if (!pet) return;
const SUPA_URL = 'https://asqxjqzjqkstpioswnhm.supabase.co';
const SUPA_KEY = 'sb_publishable_fAkySKxt53ZRF9l81FshuA_Nc2sPJJ7';   // publishable key: meant to ship in apps; data is protected by row level security
const params = new URLSearchParams(location.search);
const MOCK = params.get('mock');
const INK = '#2a1608';
const $ = (tag, cls, parent) => { const e = document.createElement(tag); if (cls) e.className = cls; if (parent) parent.appendChild(e); return e; };
const esc = (t) => String(t).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const uuid = () => (crypto.randomUUID ? crypto.randomUUID() : 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, c => { const r = Math.random() * 16 | 0; return (c === 'x' ? r : (r & 3 | 8)).toString(16); }));
const dogName = (d) => (pet.DOGS[d] || pet.DOGS.white).name;
const later = (ms) => new Promise(r => setTimeout(r, ms));

/* =====================================================================
   Network layer. Both implementations offer the same methods.
   ===================================================================== */
function SupaNet() {
  const sb = window.supabase.createClient(SUPA_URL, SUPA_KEY, {
    auth: { persistSession: true, autoRefreshToken: true, storageKey: 'desktop-pet-auth' + (params.get('ns') ? ':' + params.get('ns') : '') },
  });
  const n = { me: null, partner: null, online: false, handlers: [], onChange: () => {} };
  let inbox = null, room = null;
  const must = ({ data, error }) => { if (error) throw new Error(error.message || String(error)); return data; };

  n.init = async (dog) => {
    const { data: { session } } = await sb.auth.getSession();
    if (!session) must(await sb.auth.signInAnonymously());
    n.me = must(await sb.rpc('ensure_profile', { p_dog: dog }));
    await n.refresh();
    inbox = sb.channel('inbox-' + n.me.id)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'events', filter: 'to_id=eq.' + n.me.id }, (p) => deliver(p.new))
      .subscribe();
    return n.me;
  };
  n.refresh = async () => {
    const pairs = must(await sb.from('pairs').select('a,b'));
    const pid = pairs[0] ? (pairs[0].a === n.me.id ? pairs[0].b : pairs[0].a) : null;
    const had = n.partner && n.partner.id;
    n.partner = pid ? must(await sb.from('profiles').select('*').eq('id', pid).single()) : null;
    n.requested = !pid && must(await sb.from('pair_requests').select('from_id').eq('to_id', n.me.id)).length > 0;
    if ((n.partner && n.partner.id) !== had) joinRoom();
    n.onChange();
  };
  function joinRoom() {
    if (room) { sb.removeChannel(room); room = null; n.online = false; }
    if (!n.partner) return;
    room = sb.channel('pair-' + [n.me.id, n.partner.id].sort().join('-'), { config: { presence: { key: n.me.id } } });
    room.on('presence', { event: 'sync' }, () => { n.online = !!room.presenceState()[n.partner && n.partner.id]; n.onChange(); })
      .subscribe((st) => { if (st === 'SUBSCRIBED') room.track({ at: Date.now() }); });
  }
  const seen = new Set();
  function deliver(ev) {
    if (!ev || seen.has(ev.id)) return; seen.add(ev.id);
    for (const h of n.handlers) h(ev);
    if (!/^rps_moved|quiz_done$/.test(ev.kind)) sb.from('events').update({ seen: true }).eq('id', ev.id).then(() => {});
  }
  n.unseen = async () => must(await sb.from('events').select('*').eq('to_id', n.me.id).eq('seen', false).order('created_at')).forEach(deliver);
  n.pair = async (code) => { const r = must(await sb.rpc('pair_with_code', { p_code: code })); await n.refresh(); return r.status; };
  n.unpair = async () => { must(await sb.rpc('unpair')); await n.refresh(); };
  n.send = async (kind, payload) => must(await sb.from('events').insert({ from_id: n.me.id, to_id: n.partner.id, kind, payload: payload || {} }));
  n.status = async (st) => { if (n.me) must(await sb.from('profiles').update({ ...st, last_seen: new Date().toISOString() }).eq('id', n.me.id)); };
  n.rpsPlay = async (game, round, move) => must(await sb.rpc('rps_play', { p_game: game, p_round: round, p_move: move, p_partner: n.partner.id }));
  n.rpsReveal = async (game, round) => must(await sb.rpc('rps_reveal', { p_game: game, p_round: round, p_partner: n.partner.id }));
  n.quizSubmit = async (quiz, qset, self, guess) => must(await sb.rpc('quiz_submit', { p_quiz: quiz, p_partner: n.partner.id, p_qset: qset, p_self: self, p_guess: guess }));
  n.quizResult = async (quiz) => must(await sb.rpc('quiz_result', { p_quiz: quiz, p_partner: n.partner.id }));
  return n;
}

// Same API, backed by localStorage + BroadcastChannel, so two tabs can play together in tests.
function MockNet(name) {
  const bc = new BroadcastChannel('mocknet'), K = 'mocknet-db';
  const db = () => { try { return JSON.parse(localStorage.getItem(K)) || {}; } catch (e) { return {}; } };
  const put = (d) => localStorage.setItem(K, JSON.stringify(d));
  const tx = (f) => { const d = Object.assign({ profiles: {}, pairs: [], reqs: [], events: [], rps: {}, quiz: {}, seq: 1 }, db()); const r = f(d); put(d); return r; };
  const n = { me: null, partner: null, online: false, handlers: [], onChange: () => {} };
  const paired = (d, x, y) => d.pairs.some(p => (p[0] === x && p[1] === y) || (p[0] === y && p[1] === x));
  let lastBeat = 0;
  bc.onmessage = (m) => {
    const msg = m.data;
    if (msg.t === 'ev' && n.me && msg.ev.to_id === n.me.id) deliver(msg.ev);
    if (msg.t === 'beat' && n.partner && msg.id === n.partner.id) { lastBeat = Date.now(); if (!n.online) { n.online = true; n.onChange(); } }
    if (msg.t === 'pairs') n.refresh();
  };
  setInterval(() => { if (n.me) bc.postMessage({ t: 'beat', id: n.me.id }); if (n.online && Date.now() - lastBeat > 3000) { n.online = false; n.onChange(); } }, 700);
  const seen = new Set();
  function deliver(ev) { if (seen.has(ev.id)) return; seen.add(ev.id); for (const h of n.handlers) h(ev); tx(d => { const e = d.events.find(x => x.id === ev.id); if (e) e.seen = true; }); }
  const emitEv = (from, to, kind, payload) => { const ev = tx(d => { const e = { id: d.seq++, from_id: from, to_id: to, kind, payload: payload || {}, seen: false, created_at: new Date().toISOString() }; d.events.push(e); return e; }); bc.postMessage({ t: 'ev', ev }); };
  n.init = async (dog) => {
    n.me = tx(d => {
      let p = Object.values(d.profiles).find(x => x.name === name);
      if (!p) { p = { id: 'id-' + name, name, code: (name + 'XXXXXX').slice(0, 6).toUpperCase(), dog, mood: 80, dirt: 0, hat_until: null, last_seen: new Date().toISOString() }; d.profiles[p.id] = p; }
      return p;
    });
    await n.refresh(); return n.me;
  };
  n.refresh = async () => {
    const d = Object.assign({ profiles: {}, pairs: [], reqs: [] }, db());
    const pr = d.pairs.find(p => p.includes(n.me.id));
    n.partner = pr ? d.profiles[pr[0] === n.me.id ? pr[1] : pr[0]] : null;
    n.requested = !pr && d.reqs.some(r => r[1] === n.me.id);
    n.onChange();
  };
  n.unseen = async () => { for (const e of (db().events || []).filter(e => e.to_id === n.me.id && !e.seen)) deliver(e); };
  n.pair = async (code) => {
    const st = tx(d => {
      const o = Object.values(d.profiles).find(p => p.code === code.trim().toUpperCase());
      if (!o) throw new Error('code_not_found');
      if (o.id === n.me.id) throw new Error('own_code');
      if (!d.reqs.some(r => r[0] === n.me.id && r[1] === o.id)) d.reqs.push([n.me.id, o.id]);
      if (d.reqs.some(r => r[0] === o.id && r[1] === n.me.id)) {
        d.pairs = d.pairs.filter(p => !p.includes(n.me.id) && !p.includes(o.id)); d.pairs.push([n.me.id, o.id]);
        d.reqs = d.reqs.filter(r => !r.includes(n.me.id) && !r.includes(o.id)); return 'paired';
      }
      return 'waiting';
    });
    bc.postMessage({ t: 'pairs' }); await n.refresh(); return st;
  };
  n.unpair = async () => { tx(d => { d.pairs = d.pairs.filter(p => !p.includes(n.me.id)); }); bc.postMessage({ t: 'pairs' }); await n.refresh(); };
  n.send = async (kind, payload) => { if (!tx(d => paired(d, n.me.id, n.partner.id))) throw new Error('not_paired'); emitEv(n.me.id, n.partner.id, kind, payload); };
  n.status = async (st) => { tx(d => Object.assign(d.profiles[n.me.id], st, { last_seen: new Date().toISOString() })); };
  const reveal = (d, g, r) => { const m = (d.rps[g + ':' + r] || {}); const mine = m[n.me.id] || null; return { round: r, mine, theirs: mine ? (m[n.partner.id] || null) : null }; };
  n.rpsPlay = async (g, r, move) => { const res = tx(d => { const k = g + ':' + r; d.rps[k] = d.rps[k] || {}; d.rps[k][n.me.id] = d.rps[k][n.me.id] || move; return reveal(d, g, r); }); emitEv(n.me.id, n.partner.id, 'rps_moved', { game: g, round: r }); return res; };
  n.rpsReveal = async (g, r) => reveal(db(), g, r);
  const qres = (d, q) => { const m = (d.quiz[q] || {})[n.me.id], t = (d.quiz[q] || {})[n.partner.id]; return m && t ? { done: true, qset: m.qset, mine: { self: m.self, guess: m.guess }, theirs: { self: t.self, guess: t.guess } } : { done: false, submitted: !!m }; };
  n.quizSubmit = async (q, qset, self, guess) => { const r = tx(d => { d.quiz[q] = d.quiz[q] || {}; d.quiz[q][n.me.id] = d.quiz[q][n.me.id] || { qset, self, guess }; return qres(d, q); }); emitEv(n.me.id, n.partner.id, 'quiz_done', { quiz: q }); return r; };
  n.quizResult = async (q) => qres(db(), q);
  return n;
}

/* =====================================================================
   Art
   ===================================================================== */
const ENVELOPE = `<svg width="40" height="30" viewBox="0 0 40 30"><rect x="2" y="3" width="36" height="24" rx="3" fill="#fff6e3" stroke="${INK}" stroke-width="2.6"/><path d="M3 5l17 13L37 5" fill="none" stroke="${INK}" stroke-width="2.4" stroke-linejoin="round"/><path d="M20 21c-4-3-6-5-5.6-7 .3-1.7 2.6-2.4 3.8-1.1l1.8 1.8 1.8-1.8c1.2-1.3 3.5-.6 3.8 1.1.4 2-1.6 4-5.6 7z" fill="#ff8fa3" stroke="${INK}" stroke-width="1.4"/></svg>`;
const HANDS = { rock: '✊', paper: '✋', scissors: '✌️' };
const HAND_NAME = { rock: '石頭', paper: '布', scissors: '剪刀' };
const QUIZ = [
  ['早餐比較常吃', '中式', '西式'], ['放假比較想', '出門玩', '在家耍廢'], ['比較怕', '蟑螂', '打雷'], ['比較喜歡', '貓', '狗'],
  ['火鍋湯底', '麻辣鍋', '昆布鍋'], ['旅行去', '海邊', '山上'], ['手搖飲甜度', '半糖以上', '微糖以下'], ['看電影選', '恐怖片', '愛情片'],
  ['睡覺喜歡抱', '枕頭', '棉被'], ['吵架後', '先冷靜一下', '馬上講開'], ['比較喜歡', '夏天', '冬天'], ['每天比較常喝', '咖啡', '茶'],
  ['自己是', '夜貓子', '早鳥'], ['吃東西', '先吃喜歡的', '喜歡的留最後'], ['洗澡在', '早上', '晚上'], ['起床需要', '一個鬧鐘就醒', '好幾個鬧鐘'],
  ['約會比較想', '吃好料', '看風景'], ['下雨天', '待在家', '照樣出門'], ['甜點選', '蛋糕', '冰淇淋'], ['鹹酥雞必點', '雞排', '甜不辣'],
];

/* =====================================================================
   UI
   ===================================================================== */
const net = MOCK ? MockNet(MOCK) : (window.supabase && pet.bridge ? SupaNet() : null);   // online play is desktop-only
let ready = false, failed = false;
const ui = $('div', 'net-layer', document.body);
let panel = null, modal = null;

function closePanel() { if (panel) { panel.remove(); panel = null; } }
function openPanel() { closePanel(); panel = $('div', 'net-panel hit', ui); renderPanel(); }
function renderPanel(msg) {
  if (!panel) return;
  const head = `<div class="np-head"><b>💞 連線</b><button class="np-x" data-a="close" title="關閉">✕</button></div>`;
  if (!net || failed) {
    panel.innerHTML = head + `<p class="np-msg">${!net ? '連線功能只在桌面版 App 裡能用喔。' : '連不上伺服器，等一下再試試看。'}</p>` + (net ? `<button data-a="retry">重試</button>` : '');
  } else if (!ready) {
    panel.innerHTML = head + `<p class="np-msg">連線中…</p>`;
  } else if (!net.partner) {
    panel.innerHTML = head + `
      <div class="np-label">我的好友碼</div>
      <div class="np-code"><span>${esc(net.me.code)}</span><button data-a="copy">複製</button></div>
      <div class="np-label">輸入對方的好友碼</div>
      <div class="np-row"><input class="np-in" maxlength="6" placeholder="例如 AB3K9Z" autocomplete="off" spellcheck="false"><button data-a="pair">配對</button></div>
      <p class="np-msg">${esc(msg || (net.requested ? '對方已經輸入你的碼了！輸入對方的碼就完成配對 💞' : '兩個人都輸入對方的碼，就會配對成功。'))}</p>`;
  } else {
    const p = net.partner, ago = Math.round((Date.now() - new Date(p.last_seen).getTime()) / 60000);
    const hat = p.hat_until && new Date(p.hat_until).getTime() > Date.now();
    panel.innerHTML = head + `
      <div class="np-partner"><img src="${esc(pet.DOGS_IMG(p.dog, 'front') || '')}" alt=""><div>
        <div><b>${esc(dogName(p.dog))}</b> <span class="np-dot ${net.online ? 'on' : ''}"></span> ${net.online ? '在線上' : (ago < 2 ? '剛剛還在' : ago < 60 ? ago + ' 分鐘前在線' : '離線中')}</div>
        <div class="np-stat">❤️ ${p.mood}　🛁 ${100 - p.dirt}${hat ? '　💩 戴著大便帽' : ''}</div></div></div>
      <div class="np-grid">
        <button data-a="visit">💌 想你</button><button data-a="pet">🤚 摸摸牠</button><button data-a="hug">🤗 抱抱</button>
        <button data-a="letter">✉️ 寫信</button><button data-a="rps" ${net.online ? '' : 'disabled title="對方在線上才能玩"'}>✊ 猜拳 PK</button><button data-a="quiz">🧠 默契考驗</button>
      </div>
      <p class="np-msg">${esc(msg || '')}</p>
      <button class="np-link" data-a="unpair">解除配對</button>`;
  }
}
ui.addEventListener('click', async (e) => {
  const b = e.target.closest('[data-a]'); if (!b || b.disabled) return;
  const a = b.dataset.a;
  try {
    if (a === 'close') closePanel();
    else if (a === 'retry') { failed = false; renderPanel(); start(); }
    else if (a === 'copy') { try { await navigator.clipboard.writeText(net.me.code); renderPanel('已複製，傳給對方吧！'); } catch (x) { renderPanel('複製不了，請手動記下好友碼。'); } }
    else if (a === 'pair') {
      const code = panel.querySelector('.np-in').value.trim();
      if (code.length !== 6) return renderPanel('好友碼是 6 個字喔。');
      b.disabled = true;
      const st = await net.pair(code);
      if (st === 'paired') { pet.say('配對成功！', 2.5, 1); pet.hearts(5); syncStatus(); renderPanel('配對成功！💞'); }
      else renderPanel('送出了！等對方也輸入你的碼 ' + net.me.code + ' 就完成配對。');
    }
    else if (a === 'unpair') { if (b.dataset.sure) { await net.unpair(); renderPanel('已解除配對。'); } else { b.dataset.sure = 1; b.textContent = '確定要解除配對嗎？再點一次'; } }
    else if (a === 'visit') { await net.send('visit'); pet.say(`跑去找${dogName(net.partner.dog)}了！`, 2.2, 1); pet.hearts(2); renderPanel('送出想你 💌'); }
    else if (a === 'pet') { await net.send('pet'); renderPanel(`摸了${dogName(net.partner.dog)}一下 🤚`); }
    else if (a === 'hug') { await net.send('hug'); pet.hearts(3); renderPanel('抱抱送出 🤗'); }
    else if (a === 'letter') composeLetter();
    else if (a === 'rps') { const game = uuid(); await net.send('rps_invite', { game }); rpsOpen(game, true); }
    else if (a === 'quiz') { const quiz = uuid(), qset = pick5(); await net.send('quiz_invite', { quiz, qset }); quizOpen(quiz, qset); }
  } catch (err) { renderPanel(errText(err)); }
});
ui.addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target.classList.contains('np-in')) panel.querySelector('[data-a=pair]').click(); });
const errText = (err) => ({ code_not_found: '找不到這個好友碼，再確認一下。', own_code: '這是你自己的碼喔 😆', too_many_tries: '試太多次了，休息一下再來。', not_paired: '你們還沒配對。' })[(err && err.message || '').match(/[a-z_]+$/)?.[0]] || '出了點問題，再試一次。';
const pick5 = () => { const idx = QUIZ.map((_, i) => i).sort(() => Math.random() - 0.5); return idx.slice(0, 5); };

/* ---------- modals ---------- */
function openModal(html, cls) { closeModal(); modal = $('div', 'net-modal hit ' + (cls || ''), ui); modal.innerHTML = html; return modal; }
function closeModal() { if (modal) { modal.remove(); modal = null; } }

function composeLetter() {
  const m = openModal(`<div class="nm-title">✉️ 寫信給${esc(dogName(net.partner.dog))}</div>
    <textarea class="nm-text" maxlength="120" placeholder="想說的話…（最多 120 字）"></textarea>
    <div class="nm-row"><button data-m="cancel">取消</button><button data-m="send" class="nm-main">讓狗狗叼過去</button></div>`);
  m.querySelector('textarea').focus();
  m.onclick = async (e) => {
    const b = e.target.closest('[data-m]'); if (!b) return;
    if (b.dataset.m === 'cancel') return closeModal();
    const text = m.querySelector('textarea').value.trim(); if (!text) return;
    b.disabled = true;
    try { await net.send('letter', { text }); closeModal(); pet.say('信叼過去囉！', 2, 1); renderPanel('信送出了 ✉️'); } catch (err) { b.disabled = false; renderPanel(errText(err)); }
  };
}
function showLetter(l) {
  const m = openModal(`<div class="nm-title">✉️ ${esc(dogName(l.dog))}的信</div><div class="nm-letter">${esc(l.text)}</div>
    <div class="nm-time">${new Date(l.at).toLocaleString('zh-TW', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' })}</div>
    <div class="nm-row"><button data-m="ok" class="nm-main">收到了 ❤️</button></div>`);
  m.onclick = (e) => { if (e.target.closest('[data-m]')) { closeModal(); pet.hearts(3); } };
}
function prompt(text, yes, no, onYes, onNo, timeout) {
  const t = $('div', 'net-prompt hit', ui);
  t.innerHTML = `<div>${esc(text)}</div><div class="nm-row"><button data-p="no">${esc(no)}</button><button data-p="yes" class="nm-main">${esc(yes)}</button></div>`;
  const done = (ok) => { if (!t.isConnected) return; t.remove(); (ok ? onYes : onNo || (() => {}))(); };
  t.onclick = (e) => { const b = e.target.closest('[data-p]'); if (b) done(b.dataset.p === 'yes'); };
  if (timeout) setTimeout(() => done(false), timeout);
  return t;
}

/* ---------- rock-paper-scissors: best of three, loser wears the poop hat for an hour ---------- */
let rps = null;
function rpsOpen(game, inviter) {
  rps = { game, round: 1, score: [0, 0], mine: null, busy: false, waitingStart: inviter, lastSeen: Date.now() };
  rpsRender(inviter ? `等${dogName(net.partner.dog)}接受挑戰…` : '');
}
function rpsRender(msg, reveal) {
  if (!rps) return;
  const pn = dogName(net.partner.dog);
  const m = openModal(`<div class="nm-title">✊ 猜拳 PK（三戰兩勝）</div>
    <div class="rps-score">你 <b>${rps.score[0]}</b> : <b>${rps.score[1]}</b> ${esc(pn)}</div>
    <div class="rps-arena">${reveal ? `<span class="rps-hand mine">${HANDS[reveal.mine]}</span><span class="rps-vs">VS</span><span class="rps-hand theirs">${HANDS[reveal.theirs]}</span>` : ''}</div>
    <div class="rps-round">第 ${rps.round} 回合</div>
    <div class="rps-btns">${Object.keys(HANDS).map(k => `<button data-r="${k}" ${rps.mine || rps.waitingStart || rps.done ? 'disabled' : ''}>${HANDS[k]}<small>${HAND_NAME[k]}</small></button>`).join('')}</div>
    <p class="np-msg">${esc(msg || '')}</p>
    <div class="nm-row"><button data-m="quit">${rps.done ? '關閉' : '不玩了'}</button></div>`, 'rps');
  m.onclick = async (e) => {
    const q = e.target.closest('[data-m]');
    if (q) { if (!rps.done) net.send('rps_cancel', { game: rps.game }).catch(() => {}); rps = null; closeModal(); return; }
    const b = e.target.closest('[data-r]'); if (!b || b.disabled || rps.mine) return;
    rps.mine = b.dataset.r; rpsRender(`你出了${HAND_NAME[rps.mine]}，等${pn}出拳…`);
    try { const r = await net.rpsPlay(rps.game, rps.round, rps.mine); if (r.theirs) rpsResolve(r); } catch (err) { rpsRender(errText(err)); }
  };
}
async function rpsCheck(round) {
  if (!rps || rps.busy || round !== rps.round || !rps.mine) return;
  const r = await net.rpsReveal(rps.game, rps.round);
  if (r.theirs) rpsResolve(r);
}
function rpsResolve(r) {
  if (!rps || rps.busy || r.round !== rps.round) return;
  rps.busy = true;
  const beats = { rock: 'scissors', scissors: 'paper', paper: 'rock' };
  const pn = dogName(net.partner.dog);
  let msg = '平手！再來一次';
  if (beats[r.mine] === r.theirs) { rps.score[0]++; msg = '這回合你贏！'; }
  else if (beats[r.theirs] === r.mine) { rps.score[1]++; msg = `這回合${pn}贏…`; }
  const over = rps.score[0] === 2 || rps.score[1] === 2 || rps.round >= 9;
  if (over) {
    rps.done = true;
    if (rps.score[0] > rps.score[1]) { msg = '🎉 你贏了！'; pet.hearts(5); pet.say('我贏了！汪！', 2.5, 1); }
    else if (rps.score[1] > rps.score[0]) { msg = `${pn}贏了…你要戴大便帽一小時 💩`; pet.setHat(true, Date.now() + 3600e3); pet.say('嗚…大便帽好臭', 2.5, 1); syncStatus(); }
    else msg = '平手！';
  }
  rpsRender(msg, r);
  if (!over) setTimeout(() => { if (!rps) return; rps.round++; rps.mine = null; rps.busy = false; rpsRender(''); }, 1600);
}

/* ---------- 默契大考驗 ---------- */
let quiz = null;
function quizOpen(id, qset) {
  quiz = { id, qset, self: qset.map(() => -1), guess: qset.map(() => -1), sent: false };
  quizRender();
}
function quizRender(msg) {
  const pn = dogName(net.partner.dog);
  const rows = quiz.qset.map((qi, i) => {
    const [q, a, b] = QUIZ[qi];
    const opt = (key, v, label) => `<button data-q="${key}:${i}:${v}" class="${quiz[key][i] === v ? 'on' : ''}" ${quiz.sent ? 'disabled' : ''}>${esc(label)}</button>`;
    return `<div class="qz-q"><div class="qz-t">${i + 1}. ${esc(q)}</div>
      <div class="qz-row"><span>我</span>${opt('self', 0, a)}${opt('self', 1, b)}</div>
      <div class="qz-row"><span>猜${esc(pn)}</span>${opt('guess', 0, a)}${opt('guess', 1, b)}</div></div>`;
  }).join('');
  const m = openModal(`<div class="nm-title">🧠 默契大考驗</div><div class="qz-sub">回答你自己的答案，也猜猜${esc(pn)}會選什麼</div>
    <div class="qz-list">${rows}</div><p class="np-msg">${esc(msg || '')}</p>
    <div class="nm-row"><button data-m="close">${quiz.sent ? '關閉' : '晚點再做'}</button>${quiz.sent ? '' : '<button data-m="send" class="nm-main">交卷</button>'}</div>`, 'quiz');
  m.onclick = async (e) => {
    const q = e.target.closest('[data-q]');
    if (q && !quiz.sent) { const [k, i, v] = q.dataset.q.split(':'); quiz[k][+i] = +v; return quizRender(); }
    const b = e.target.closest('[data-m]'); if (!b) return;
    if (b.dataset.m === 'close') { closeModal(); return; }
    if ([...quiz.self, ...quiz.guess].includes(-1)) return quizRender('每一題都要選兩個喔！');
    quiz.sent = true;
    try { const r = await net.quizSubmit(quiz.id, quiz.qset, quiz.self, quiz.guess); r.done ? quizShow(r) : quizRender(`交卷了！等${pn}也寫完…`); } catch (err) { quiz.sent = false; quizRender(errText(err)); }
  };
}
async function quizCheck(id) {
  if (!quiz || quiz.id !== id || !quiz.sent) return;
  const r = await net.quizResult(id); if (r.done) quizShow(r);
}
function quizShow(r) {
  const pn = dogName(net.partner.dog);
  const mineRight = r.qset.filter((_, i) => r.mine.guess[i] === r.theirs.self[i]).length;
  const theirsRight = r.qset.filter((_, i) => r.theirs.guess[i] === r.mine.self[i]).length;
  const pct = Math.round((mineRight + theirsRight) / (r.qset.length * 2) * 100);
  const rows = r.qset.map((qi, i) => { const [q, a, b] = QUIZ[qi], o = [a, b]; return `<div class="qz-res"><b>${esc(q)}</b>：你 ${esc(o[r.mine.self[i]])}${r.theirs.guess[i] === r.mine.self[i] ? ' ✅' : ' ❌'}　${esc(pn)} ${esc(o[r.theirs.self[i]])}${r.mine.guess[i] === r.theirs.self[i] ? ' ✅' : ' ❌'}</div>`; }).join('');
  const m = openModal(`<div class="nm-title">🧠 默契指數 ${pct}%</div><div class="qz-sub">你猜中 ${mineRight} 題，${esc(pn)}猜中 ${theirsRight} 題</div>${rows}
    <div class="nm-row"><button data-m="ok" class="nm-main">${pct >= 80 ? '天生一對 💞' : pct >= 50 ? '還不錯！' : '要多了解彼此 😆'}</button></div>`, 'quiz');
  pet.hearts(Math.max(1, Math.round(pct / 20)));
  quiz = null;
  m.onclick = (e) => { if (e.target.closest('[data-m]')) closeModal(); };
}

/* ---------- the partner's dog visiting your desktop ---------- */
const guests = [];
function visit(dog, kind, extra) {
  const W = pet.GW.W, H = pet.H, wk = pet.WALKS[dog] || pet.WALKS.white;
  const el = $('div', 'guest', ui);
  const img = $('img', null, el); img.style.width = img.style.height = W + 'px';
  const tag = $('div', 'guest-say', el);
  const hat = $('div', 'guest-hat', el); hat.innerHTML = pet.art.hatSVG; hat.style.display = extra && extra.hat ? 'block' : 'none';
  const carry = $('div', 'guest-carry', el); carry.innerHTML = kind === 'letter' ? ENVELOPE : ''; carry.style.display = kind === 'letter' ? 'block' : 'none';
  // comes in from the edge nearest your dog, passes it and stops on the side facing the middle of the screen
  const myX = pet.P.x, gap = W * 0.85, edge = W * 0.6;
  const fromLeft = myX < pet.W / 2;
  const target = Math.max(edge, Math.min(pet.W - edge, myX + (fromLeft ? 1 : -1) * gap));
  const g = { el, img, x: fromLeft ? -W / 2 : pet.W + W / 2, target, phase: wk.phase0 || 0, stage: 'in', t: 0, dir: fromLeft ? 1 : -1 };
  guests.push(g);
  const say = (s) => { tag.textContent = s; tag.classList.add('show'); setTimeout(() => tag.classList.remove('show'), 2200); };
  let last = performance.now();
  (function tick(now) {
    const dt = Math.min(0.05, (now - last) / 1000); last = now; g.t += dt;
    const ground = pet.ground;
    if (g.stage === 'in' || g.stage === 'out') {
      const goal = g.stage === 'in' ? g.target : (g.dir > 0 ? -W : pet.W + W);
      const d = goal - g.x, step = Math.sign(d) * Math.min(Math.abs(d), W * 0.36 * 1.8 * dt);
      g.x += step; g.phase = (g.phase + Math.abs(step) * 360 / (10.8 * W)) % 12;   // same upright-walk rule as your own dog
      const side = step >= 0 ? 'right' : 'left';
      img.src = `img/${wk.dir}/${side}/${String(Math.floor(g.phase + 1e-9) % 12).padStart(2, '0')}.png`;
      if (Math.abs(d) < 0.5) {
        if (g.stage === 'out') { el.remove(); guests.splice(guests.indexOf(g), 1); return; }
        g.stage = 'stay'; g.t = 0; img.src = pet.DOGS_IMG(dog, 'front');
        if (kind === 'visit') { say('想你！'); pet.hearts(3); pet.say(`${dogName(dog)}來找我玩了！`, 2.5, 1); }
        if (kind === 'hug') { say('抱抱～'); pet.hearts(6); pet.say('抱抱！好溫暖', 2.5, 1); }
        if (kind === 'letter') { say('有信喔！'); carry.style.display = 'none'; dropLetter(extra, g.x + g.dir * W * 0.45); }
      }
    } else if (g.stage === 'stay') {
      img.style.transform = `translateY(${-Math.abs(Math.sin(g.t * 6)) * 6}px)`;
      if (g.t > 4) { g.stage = 'out'; img.style.transform = ''; }   // leaves the way it came
    }
    const imgW = W;
    el.style.transform = `translate(${g.x - imgW / 2}px, ${ground - W * pet.GW.ay}px)`;
    hat.style.left = (imgW * 0.5) + 'px'; hat.style.top = (W * pet.GW.ay - H * 0.95) + 'px';
    requestAnimationFrame(tick);
  })(last);
}
// letters wait on the ground (and across restarts) until opened
function dropLetter(l, x) {
  const S = pet.S; S.letters = S.letters || [];
  if (!S.letters.some(o => o.id === l.id)) { S.letters.push({ id: l.id, text: l.text, dog: l.dog, at: l.at, x }); pet.emit(); }
  renderLetters();
}
function renderLetters() {
  ui.querySelectorAll('.letter-item').forEach(e => e.remove());
  for (const l of pet.S.letters || []) {
    const e = $('div', 'letter-item hit', ui); e.innerHTML = ENVELOPE; e.title = '點開來看';
    e.style.left = Math.max(30, Math.min(pet.W - 30, l.x)) + 'px'; e.style.top = pet.ground + 'px';
    e.onclick = () => { pet.S.letters = pet.S.letters.filter(o => o.id !== l.id); renderLetters(); showLetter(l); };
  }
}

/* ---------- incoming events ---------- */
function onEvent(ev) {
  const age = Date.now() - new Date(ev.created_at).getTime();
  const from = net.partner && ev.from_id === net.partner.id ? net.partner : null;
  if (!from) return;
  const fresh = age < 3 * 60e3;
  const extra = { hat: from.hat_until && new Date(from.hat_until).getTime() > Date.now() };
  switch (ev.kind) {
    case 'visit': if (fresh) visit(from.dog, 'visit', extra); else missed.push('visit'); break;
    case 'hug': if (fresh) visit(from.dog, 'hug', extra); else missed.push('hug'); break;
    case 'pet': if (fresh) { pet.setMode('happy', 1.4); pet.hearts(4); pet.say(`${dogName(from.dog)}摸摸你～`, 2.5, 1); } else missed.push('pet'); break;
    case 'letter': visit(from.dog, 'letter', { ...extra, id: ev.id, text: String(ev.payload.text || '').slice(0, 120), dog: from.dog, at: ev.created_at }); break;
    case 'rps_invite':
      if (age > 90e3 || rps) break;
      prompt(`${dogName(from.dog)}想跟你猜拳！輸的戴大便帽 💩`, '來吧！', '下次', async () => { await net.send('rps_accept', { game: ev.payload.game }); rpsOpen(ev.payload.game, false); }, () => net.send('rps_cancel', { game: ev.payload.game }).catch(() => {}), 60e3);
      break;
    case 'rps_accept': if (rps && rps.game === ev.payload.game) { rps.waitingStart = false; rpsRender('開始！出拳吧'); } break;
    case 'rps_cancel': if (rps && rps.game === ev.payload.game && !rps.done) { rps = null; closeModal(); pet.say(`${dogName(from.dog)}現在不想玩…`, 2, 1); } break;
    case 'rps_moved': if (rps && rps.game === ev.payload.game) rpsCheck(ev.payload.round); break;
    case 'quiz_invite':
      if (age > 24 * 3600e3) break;
      prompt(`${dogName(from.dog)}邀你做默契大考驗 🧠`, '現在做', '晚點', () => quizOpen(ev.payload.quiz, ev.payload.qset));
      break;
    case 'quiz_done': quizCheck(ev.payload.quiz); break;
  }
}
let missed = [];
function reportMissed() {
  if (!missed.length || !net.partner) return;
  const c = (k) => missed.filter(x => x === k).length, n = dogName(net.partner.dog);
  const parts = [c('visit') && `想你 ${c('visit')} 次`, c('pet') && `摸摸 ${c('pet')} 次`, c('hug') && `抱抱 ${c('hug')} 次`].filter(Boolean);
  missed = [];
  setTimeout(() => { pet.say(`你不在的時候，${n}：${parts.join('、')} 💞`, 4, 1); pet.hearts(3); }, 1500);
}

/* ---------- status sync & start-up ---------- */
let lastSync = 0;
function syncStatus() {
  if (!ready) return;
  const S = pet.S; lastSync = Date.now();
  net.status({ dog: S.dog, mood: Math.round(S.mood), dirt: Math.round(S.dirt), hat_until: S.hat && S.hatUntil ? new Date(S.hatUntil).toISOString() : null }).catch(() => {});
}
async function start() {
  if (!net) return;
  try {
    net.handlers = [onEvent];
    net.onChange = () => renderPanel();
    await net.init(pet.S.dog);
    ready = true; failed = false; renderPanel();
    await net.unseen(); reportMissed();
    syncStatus();
  } catch (err) { failed = true; renderPanel(); setTimeout(start, 60e3); }
}
setInterval(() => { if (ready) { if (Date.now() - lastSync > 60e3) syncStatus(); net.refresh().catch(() => {}); } }, MOCK ? 3000 : 30e3);
pet.extraActions.push(() => ['💞 連線' + (ready && net.partner ? (net.online ? '（在線）' : '') : ''), () => openPanel()]);
renderLetters();
start();

window.__online = { guests, get net() { return net; }, get ready() { return ready; }, openPanel, visit, get rps() { return rps; }, get quiz() { return quiz; }, QUIZ };
})();
