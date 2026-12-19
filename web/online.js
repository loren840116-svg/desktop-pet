/* 桌面寵物 — online play (v5): pair with a code, visit each other's desktop, pets, hugs, letters, chat,
   rock-paper-scissors, 海帶拳, 默契大考驗.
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
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'events', filter: 'to_id=eq.' + n.me.id }, (p) => deliver(p.new, true))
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
  function deliver(ev, live) {
    if (!ev || seen.has(ev.id)) return; seen.add(ev.id);
    for (const h of n.handlers) h(ev, !!live);
    if (!/^rps_moved|quiz_done$/.test(ev.kind)) sb.from('events').update({ seen: true }).eq('id', ev.id).then(() => {});
  }
  n.unseen = async () => must(await sb.from('events').select('*').eq('to_id', n.me.id).eq('seen', false).order('created_at')).forEach(e => deliver(e, false));
  n.chatHistory = async () => must(await sb.from('events').select('id,from_id,to_id,payload,created_at').eq('kind', 'chat')
    .gte('created_at', new Date(Date.now() - 7 * 864e5).toISOString()).order('created_at', { ascending: false }).limit(200)).reverse();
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
    if (msg.t === 'ev' && n.me && msg.ev.to_id === n.me.id) deliver(msg.ev, true);
    if (msg.t === 'beat' && n.partner && msg.id === n.partner.id) { lastBeat = Date.now(); if (!n.online) { n.online = true; n.onChange(); } }
    if (msg.t === 'pairs') n.refresh();
  };
  setInterval(() => { if (n.me) bc.postMessage({ t: 'beat', id: n.me.id }); if (n.online && Date.now() - lastBeat > 3000) { n.online = false; n.onChange(); } }, 700);
  const seen = new Set();
  function deliver(ev, live) { if (seen.has(ev.id)) return; seen.add(ev.id); for (const h of n.handlers) h(ev, !!live); tx(d => { const e = d.events.find(x => x.id === ev.id); if (e) e.seen = true; }); }
  const emitEv = (from, to, kind, payload) => { const ev = tx(d => { const e = { id: d.seq++, from_id: from, to_id: to, kind, payload: payload || {}, seen: false, created_at: new Date().toISOString() }; d.events.push(e); return e; }); bc.postMessage({ t: 'ev', ev }); };
  n.init = async (dog) => {
    n.me = tx(d => {
      let p = Object.values(d.profiles).find(x => x.name === name);
      if (!p) { p = { id: 'id-' + name, name, code: (name + 'XXXXXX').slice(0, 6).toUpperCase(), dog, mood: 80, dirt: 0, hat_until: null, visiting: false, last_seen: new Date().toISOString() }; d.profiles[p.id] = p; }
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
  n.unseen = async () => { for (const e of (db().events || []).filter(e => e.to_id === n.me.id && !e.seen)) deliver(e, false); };
  n.chatHistory = async () => (db().events || []).filter(e => e.kind === 'chat' && (e.to_id === n.me.id || e.from_id === n.me.id)).slice(-200);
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
   Art & data
   ===================================================================== */
const ENVELOPE = `<svg width="40" height="30" viewBox="0 0 40 30"><rect x="2" y="3" width="36" height="24" rx="3" fill="#fff6e3" stroke="${INK}" stroke-width="2.6"/><path d="M3 5l17 13L37 5" fill="none" stroke="${INK}" stroke-width="2.4" stroke-linejoin="round"/><path d="M20 21c-4-3-6-5-5.6-7 .3-1.7 2.6-2.4 3.8-1.1l1.8 1.8 1.8-1.8c1.2-1.3 3.5-.6 3.8 1.1.4 2-1.6 4-5.6 7z" fill="#ff8fa3" stroke="${INK}" stroke-width="1.4"/></svg>`;
const GAMES = {
  rps:  { title: '✊ 猜拳 PK（三戰兩勝）', invite: 'rps_invite', accept: 'rps_accept', cancel: 'rps_cancel', ask: '想跟你猜拳！輸的戴大便帽 💩',
          moves: ['rock', 'paper', 'scissors'], icon: { rock: '✊', paper: '✋', scissors: '✌️' }, name: { rock: '石頭', paper: '布', scissors: '剪刀' } },
  kelp: { title: '🌊 海帶拳（被纏住就輸）', invite: 'kelp_invite', accept: 'kelp_accept', cancel: 'kelp_cancel', ask: '想跟你玩海帶拳！輸的戴大便帽 💩',
          moves: ['up', 'down', 'side'], icon: { up: '⬆️', down: '⬇️', side: '↔️' }, name: { up: '上', down: '下', side: '左右' } },
};
const KIND_GAME = { rps_invite: 'rps', rps_accept: 'rps', rps_cancel: 'rps', kelp_invite: 'kelp', kelp_accept: 'kelp', kelp_cancel: 'kelp' };
const QUIZ = [
  ['早餐比較常吃', '中式', '西式'], ['放假比較想', '出門玩', '在家耍廢'], ['比較怕', '蟑螂', '打雷'], ['比較喜歡', '貓', '狗'],
  ['火鍋湯底', '麻辣鍋', '昆布鍋'], ['旅行去', '海邊', '山上'], ['手搖飲甜度', '半糖以上', '微糖以下'], ['看電影選', '恐怖片', '愛情片'],
  ['睡覺喜歡抱', '枕頭', '棉被'], ['吵架後', '先冷靜一下', '馬上講開'], ['比較喜歡', '夏天', '冬天'], ['每天比較常喝', '咖啡', '茶'],
  ['自己是', '夜貓子', '早鳥'], ['吃東西', '先吃喜歡的', '喜歡的留最後'], ['洗澡在', '早上', '晚上'], ['起床需要', '一個鬧鐘就醒', '好幾個鬧鐘'],
  ['約會比較想', '吃好料', '看風景'], ['下雨天', '待在家', '照樣出門'], ['甜點選', '蛋糕', '冰淇淋'], ['鹹酥雞必點', '雞排', '甜不辣'],
];
const KEEP = 7 * 864e5;              // letters and chat are kept for 7 days
const GUEST_MAX = 10;                // a visiting dog can leave at most 10 poops and 10 puddles
const fmtTime = (t) => new Date(t).toLocaleString('zh-TW', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' });

/* =====================================================================
   UI basics: layer, draggable windows, prompts
   ===================================================================== */
const net = MOCK ? MockNet(MOCK) : (window.supabase && pet.bridge ? SupaNet() : null);   // online play is desktop-only
let ready = false, failed = false;
const ui = $('div', 'net-layer', document.body);
const promptBox = $('div', 'net-prompts', ui);
let panel = null, modal = null, chatWin = null, visitBar = null;
const S = pet.S;
const pn = () => dogName(net && net.partner ? net.partner.dog : 'white');

// drag a window by its title bar; the spot is remembered per window kind
const POS_KEY = 'desktop-pet-winpos' + (params.get('ns') ? ':' + params.get('ns') : '');
const winPos = (() => { try { return JSON.parse(localStorage.getItem(POS_KEY)) || {}; } catch (e) { return {}; } })();
function placeAt(el, x, y) {
  const r = el.getBoundingClientRect();
  x = Math.max(4, Math.min(innerWidth - r.width - 4, x)); y = Math.max(4, Math.min(innerHeight - Math.min(r.height, 60), y));
  Object.assign(el.style, { left: x + 'px', top: y + 'px', right: 'auto', bottom: 'auto', transform: 'none' });
}
function draggable(el, key) {
  el.classList.add('drag');
  if (winPos[key]) requestAnimationFrame(() => el.isConnected && placeAt(el, winPos[key][0], winPos[key][1]));
  el.addEventListener('pointerdown', (e) => {
    const h = e.target.closest('.drag-handle'); if (!h || e.target.closest('button, input, textarea') || e.button !== 0) return;
    e.preventDefault();
    const r = el.getBoundingClientRect(), ox = e.clientX - r.left, oy = e.clientY - r.top;
    pet.captureAll(true); el.classList.add('dragging');
    const move = (ev) => placeAt(el, ev.clientX - ox, ev.clientY - oy);
    const up = () => {
      removeEventListener('pointermove', move); removeEventListener('pointerup', up);
      el.classList.remove('dragging'); pet.captureAll(false);
      const rr = el.getBoundingClientRect(); winPos[key] = [rr.left, rr.top];
      try { localStorage.setItem(POS_KEY, JSON.stringify(winPos)); } catch (x) {}
    };
    addEventListener('pointermove', move); addEventListener('pointerup', up);
  });
}

// one prompt per topic; a newer one replaces the older
const prompts = {};
function prompt(key, text, yes, no, onYes, onNo, timeout) {
  if (prompts[key]) prompts[key].drop();
  const t = $('div', 'net-prompt hit', promptBox);
  t.innerHTML = `<div>${esc(text)}</div><div class="nm-row"><button data-p="no">${esc(no)}</button><button data-p="yes" class="nm-main">${esc(yes)}</button></div>`;
  const p = { el: t, drop: () => { t.remove(); if (prompts[key] === p) delete prompts[key]; } };
  const done = (ok) => { if (!t.isConnected) return; p.drop(); (ok ? onYes : onNo || (() => {}))(); };
  p.accept = () => done(true);
  t.onclick = (e) => { const b = e.target.closest('[data-p]'); if (b) done(b.dataset.p === 'yes'); };
  if (timeout) setTimeout(() => done(false), timeout);
  prompts[key] = p;
  return p;
}
function toast(text) {
  const t = $('div', 'net-toast', ui); t.textContent = text;
  setTimeout(() => t.classList.add('out'), 2600); setTimeout(() => t.remove(), 3100);
}

/* =====================================================================
   Panel
   ===================================================================== */
function closePanel() { if (panel) { panel.remove(); panel = null; } }
function openPanel() { if (panel) return renderPanel(); panel = $('div', 'net-panel hit', ui); draggable(panel, 'panel'); renderPanel(); }
function renderPanel(msg) {
  if (!panel) return;
  const head = `<div class="np-head drag-handle"><b>💞 連線</b><button class="np-x" data-a="close" title="關閉">✕</button></div>`;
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
    const p = net.partner, ago = Math.round((Date.now() - new Date(p.last_seen).getTime()) / 60000), n = esc(pn());
    const hat = p.hat_until && new Date(p.hat_until).getTime() > Date.now();
    const off = net.online ? '' : 'disabled title="對方在線上才能用"';
    const unread = S.chatUnread ? `<i class="np-badge">${S.chatUnread}</i>` : '';
    const newMail = (S.letters || []).filter(l => !l.opened).length;
    const q = S.quiz;
    const quizLine = q ? (q.sent ? `🧠 默契考驗：交卷了，等${n}寫完…` : q.mine ? `🧠 默契考驗：還沒寫完喔` : `🧠 默契考驗：${n}在等你寫！`) : '';
    panel.innerHTML = head + `
      <div class="np-partner"><img src="${esc(pet.DOGS_IMG(p.dog, 'front') || '')}" alt=""><div>
        <div><b>${n}</b> <span class="np-dot ${net.online ? 'on' : ''}"></span> ${net.online ? '在線上' : (ago < 2 ? '剛剛還在' : ago < 60 ? ago + ' 分鐘前在線' : '離線中')}</div>
        <div class="np-stat">❤️ ${p.mood}　🛁 ${100 - p.dirt}${hat ? '　💩 戴著大便帽' : ''}${p.visiting ? '　🐾 在你家玩' : ''}</div></div></div>
      ${S.away ? `<button class="np-wide" data-a="home">🏡 回家</button>` : `<button class="np-wide" data-a="go" ${off}>🏠 去${n}家玩</button>`}
      <div class="np-grid">
        <button data-a="miss">💌 想你</button><button data-a="pet">🤚 摸摸牠</button><button data-a="hug">🤗 抱抱</button>
        <button data-a="chat">💬 聊天${unread}</button><button data-a="letter">✉️ 寫信</button><button data-a="mail">📬 信箱${newMail ? `<i class="np-badge">${newMail}</i>` : ''}</button>
        <button data-a="rps" ${off}>✊ 猜拳</button><button data-a="kelp" ${off}>🌊 海帶拳</button><button data-a="quiz">🧠 默契考驗</button>
      </div>
      ${quizLine ? `<p class="np-msg np-quiz">${quizLine}</p>` : ''}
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
    else if (a === 'unpair') {
      if (b.dataset.sure) { if (S.away) await goHome(); await net.unpair(); renderPanel('已解除配對。'); }
      else { b.dataset.sure = 1; b.textContent = '確定要解除配對嗎？再點一次'; }
    }
    else if (a === 'go') await goVisit();
    else if (a === 'home') await goHome();
    else if (a === 'miss') { await net.send('visit'); pet.hearts(2); renderPanel('送出想你 💌'); }
    else if (a === 'pet') { await net.send('pet'); renderPanel(`摸了${pn()}一下 🤚`); }
    else if (a === 'hug') { await net.send('hug'); pet.hearts(3); renderPanel('抱抱送出 🤗'); }
    else if (a === 'chat') openChat();
    else if (a === 'letter') composeLetter();
    else if (a === 'mail') openMailbox();
    else if (a === 'rps' || a === 'kelp') await duelButton(a);
    else if (a === 'quiz') await quizButton();
  } catch (err) { renderPanel(errText(err)); }
});
ui.addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target.classList.contains('np-in')) panel.querySelector('[data-a=pair]').click(); });
const errText = (err) => ({ code_not_found: '找不到這個好友碼，再確認一下。', own_code: '這是你自己的碼喔 😆', too_many_tries: '試太多次了，休息一下再來。', not_paired: '你們還沒配對。' })[(err && err.message || '').match(/[a-z_]+$/)?.[0]] || '出了點問題，再試一次。';

/* ---------- modals (one at a time, draggable by the title) ---------- */
function openModal(html, cls) {
  const keep = modal && modal.dataset.kind === (cls || '') ? modal.getBoundingClientRect() : null;
  closeModal();
  modal = $('div', 'net-modal hit ' + (cls || ''), ui); modal.dataset.kind = cls || ''; modal.innerHTML = html;
  const t = modal.querySelector('.nm-title'); if (t) t.classList.add('drag-handle');
  draggable(modal, 'modal-' + (cls || 'x'));
  if (keep) placeAt(modal, keep.left, keep.top);   // re-render in place
  return modal;
}
function closeModal() { if (modal) { modal.remove(); modal = null; } }

/* =====================================================================
   Visiting: your dog runs off your screen and plays on theirs until you call it home
   ===================================================================== */
async function goVisit() {
  if (S.away || !net.partner) return;
  if (!pet.leaveHome()) return renderPanel('狗狗現在走不開（洗澡中？）');
  S.visitCount = { poop: net.partner.guest_poops || 0, pee: net.partner.guest_pees || 0 }; pet.save();
  try { await net.status({ visiting: true, hat_until: S.hat && S.hatUntil ? new Date(S.hatUntil).toISOString() : null }); await net.send('visit_start', { hat: !!S.hat, hatUntil: S.hat && S.hatUntil ? new Date(S.hatUntil).toISOString() : null }); }
  catch (err) { S.away = false; pet.comeHome(); throw err; }
  renderPanel(); showVisitBar();
}
async function goHome() {
  if (!S.away && pet.P.mode !== 'away' && pet.P.mode !== 'leave') return;
  pet.comeHome(); hideVisitBar(); renderPanel();
  await net.status({ visiting: false }).catch(() => {});   // flag first, so their next refresh agrees
  net.send('visit_end').catch(() => {});
}
let lastGuestSend = 0;
function syncVisitCount() {   // their desktop reports how many of your messes are still there
  if (!S.away || !net.partner || Date.now() - lastGuestSend < 10e3) return;
  const c = { poop: Math.min(GUEST_MAX, net.partner.guest_poops || 0), pee: Math.min(GUEST_MAX, net.partner.guest_pees || 0) };
  const old = S.visitCount || {};
  if (old.poop !== c.poop || old.pee !== c.pee) { S.visitCount = c; pet.save(); renderVisitBar(); }
}
function showVisitBar() {
  if (visitBar) visitBar.remove();
  visitBar = $('div', 'net-visit hit', ui); draggable(visitBar, 'visit');
  renderVisitBar();
}
function hideVisitBar() { if (visitBar) { visitBar.remove(); visitBar = null; } }
function renderVisitBar(msg) {
  if (!visitBar) return;
  const c = S.visitCount || { poop: 0, pee: 0 };
  visitBar.innerHTML = `<div class="nv-title drag-handle">🐾 在${esc(pn())}家玩</div>
    <div class="nv-row"><button data-v="poop" ${c.poop >= GUEST_MAX ? 'disabled' : ''}>💩 大便 <small>${c.poop}/${GUEST_MAX}</small></button>
    <button data-v="pee" ${c.pee >= GUEST_MAX ? 'disabled' : ''}>💦 尿尿 <small>${c.pee}/${GUEST_MAX}</small></button>
    <button data-v="home" class="nm-main">🏡 回家</button></div><div class="nv-msg">${esc(msg || (c.poop >= GUEST_MAX || c.pee >= GUEST_MAX ? `${pn()}家已經滿了，等${pn()}清掉才能再拉` : ''))}</div>`;
  visitBar.onclick = async (e) => {
    const b = e.target.closest('[data-v]'); if (!b || b.disabled) return;
    const v = b.dataset.v;
    if (v === 'home') return goHome();
    const c2 = S.visitCount = S.visitCount || { poop: 0, pee: 0 };
    if (c2[v] >= GUEST_MAX) return;
    b.disabled = true;
    try { await net.send(v === 'poop' ? 'guest_poop' : 'guest_pee'); c2[v]++; lastGuestSend = Date.now(); pet.save(); renderVisitBar(v === 'poop' ? `噗～在${pn()}家拉了一坨 😈` : `在${pn()}家尿了一灘 😈`); }
    catch (err) { renderVisitBar(errText(err)); }
  };
}

/* ---------- the partner's dog on your desktop ---------- */
const guests = [];
let resident = null;            // the partner's dog while it's visiting
const POTTY_PET = { bell: 'golden', white: 'shiba' };
function makeGuest(dog, opts) {
  const W = pet.GW.W, H = pet.H, wk = pet.WALKS[dog] || pet.WALKS.white;
  const el = $('div', 'guest', ui);   // not clickable, so it never blocks cleaning up underneath it
  const img = $('img', null, el); img.draggable = false;
  const tag = $('div', 'guest-say', el);
  const hat = $('div', 'guest-hat', el); hat.innerHTML = pet.art.hatSVG;
  const carry = $('div', 'guest-carry', el); carry.innerHTML = ENVELOPE; carry.style.display = opts.letter ? 'block' : 'none';
  const myX = pet.P.mode === 'away' ? pet.W / 2 : pet.P.x;
  const fromLeft = opts.fromLeft != null ? opts.fromLeft : myX > pet.W / 2;   // comes in on the side away from your dog… unless told otherwise
  const g = {
    dog, wk, el, img, tag, hat, carry, opts, W, H,
    x: fromLeft ? -W : pet.W + W, dir: fromLeft ? 1 : -1, vx: 0,
    target: opts.target != null ? opts.target : Math.max(W, Math.min(pet.W - W, fromLeft ? myX - W * 1.1 : myX + W * 1.1)),
    stage: 'in', t: 0, run: wk.run0 || 0, walk: wk.phase0 || 0, pose: '', potty: null, queue: [], hatOn: !!opts.hat,
  };
  if (Math.abs(g.target - myX) < W * 0.8) g.target = Math.max(W, Math.min(pet.W - W, myX + (fromLeft ? -1 : 1) * W * 1.1));
  g.say = (s, secs) => { tag.textContent = s; tag.classList.add('show'); clearTimeout(g.sayT); g.sayT = setTimeout(() => tag.classList.remove('show'), (secs || 2.2) * 1000); };
  guests.push(g);
  let last = performance.now();
  (function tick(now) {
    if (!el.isConnected) return;
    const dt = Math.min(0.05, (now - last) / 1000); last = now;
    guestStep(g, dt); guestDraw(g);
    requestAnimationFrame(tick);
  })(last);
  return g;
}
function bounce(g) { g.bounceT = 0.5; }
function setPose(g, kind, src, flip) {
  const { img, W, H } = g, key = kind + src + flip;
  if (g.pose === key) return; g.pose = key;
  img.src = src;
  if (kind === 'stand') { img.style.width = 'auto'; img.style.height = H + 'px'; img.style.left = '0'; img.style.top = -H + 'px'; img.style.transform = 'translateX(-50%)'; }
  else {
    const ay = kind === 'walk' ? pet.GW.ay : pet.RUN.ay;   // potty frames share the run anchor
    img.style.width = img.style.height = W + 'px'; img.style.left = -W / 2 + 'px'; img.style.top = -W * ay + 'px';
    img.style.transform = flip ? 'scaleX(-1)' : '';
  }
}
function guestStep(g, dt) {
  g.t += dt; if (g.bounceT > 0) g.bounceT -= dt;
  const W = g.W;
  if (g.stage === 'in' || g.stage === 'out' || g.stage === 'stroll') {
    const goal = g.stage === 'out' ? (g.dir > 0 ? -W * 1.2 : pet.W + W * 1.2) : g.target;
    const d = goal - g.x;
    if (g.stage === 'stroll') {   // short upright walk while hanging out
      const step = Math.sign(d) * Math.min(Math.abs(d), W * 0.6 * dt);
      g.x += step; g.walk = (g.walk + Math.abs(step) * 360 / (10.8 * W)) % 12; if (step) g.face = step > 0 ? 1 : -1;
      if (Math.abs(d) < 0.5) { if (g.wantFace) { g.face = g.wantFace; g.wantFace = 0; } g.stage = 'stay'; g.t = 0; }
      return;
    }
    const A = W * 3, vmax = W * 1.2;
    const want = g.stage === 'out' ? Math.sign(d) * vmax : Math.sign(d) * Math.min(vmax, Math.sqrt(2 * A * Math.abs(d)));
    g.vx += Math.max(-A * dt, Math.min(A * dt, want - g.vx));
    const step = g.vx * dt; g.x += step; if (step) g.face = Math.sign(step);
    g.run = (g.run + Math.abs(step) * 24 / W) % 16;
    if (g.stage === 'out' && (g.x < -W || g.x > pet.W + W)) { g.el.remove(); guests.splice(guests.indexOf(g), 1); if (resident === g) resident = null; return; }
    if (g.stage === 'in' && Math.abs(d) < 2) { g.x = g.target; g.vx = 0; g.stage = 'stay'; g.t = 0; arrived(g); }
    return;
  }
  if (g.stage === 'potty') {
    const f = g.potty.update(dt);
    if (f.src) g.pottyFrame = f;
    if (f.spawn) spawnGuestMess(g, f.spawn);
    if (f.done) { g.potty = null; g.pottyFrame = null; g.stage = 'stay'; g.t = 0; g.say(g.lastMess === 'poop' ? '嘿嘿，送你的 💩' : '標記完成！'); }
    return;
  }
  if (g.stage === 'stay') {
    if (g.queue.length) { const job = g.queue.shift(); job(); return; }
    if (g.opts.resident) {
      if (g.t > 3 + Math.random() * 4) {   // wander a little now and then
        g.t = 0;
        if (Math.random() < 0.6) { g.target = Math.max(W, Math.min(pet.W - W, g.x + (Math.random() < 0.5 ? -1 : 1) * W * (0.6 + Math.random()))); g.stage = 'stroll'; }
        else if (Math.random() < 0.4) g.say(['你家好舒服～', '汪汪！', '嗅嗅…', `${dogName(S.dog)}在哪？`][Math.floor(Math.random() * 4)]);
      }
    } else if (g.t > 1.6) { g.stage = 'out'; g.vx = 0; }   // couriers head back the way they came
  }
}
function guestDraw(g) {
  const { wk, W, H } = g, side = (g.face || g.dir) >= 0 ? 'right' : 'left';
  let lift = 0;
  if (g.stage === 'potty' && g.pottyFrame) setPose(g, 'potty', `img/${g.pottyFrame.src}.png`, g.pottyFrame.left);
  else if (g.stage === 'in' || g.stage === 'out') setPose(g, 'run', `img/${wk.run}/${side}/${String(Math.floor(g.run + 1e-9) % 16).padStart(2, '0')}.png`, false);
  else if (g.stage === 'stroll') setPose(g, 'walk', `img/${wk.dir}/${side}/${String(Math.floor(g.walk + 1e-9) % 12).padStart(2, '0')}.png`, false);
  else { setPose(g, 'stand', pet.DOGS_IMG(g.dog, 'front'), false); lift = g.bounceT > 0 ? Math.abs(Math.sin(g.bounceT * 12)) * 8 : Math.abs(Math.sin(g.t * 2.4)) * 1.5; }
  g.el.style.transform = `translate(${g.x}px, ${pet.ground - lift}px)`;
  const standing = g.pose.startsWith('stand');
  g.hat.style.display = g.hatOn ? 'block' : 'none';
  if (g.hatOn) {
    const hp = standing ? null : pet.headAt(g.img.getAttribute('src'), g.img.style.transform.includes('-1'));
    if (hp) { g.hat.style.left = (hp[0] - 0.5) * W + 'px'; g.hat.style.top = parseFloat(g.img.style.top) + hp[1] * W + 'px'; }
    else { const dd = pet.DOGS[g.dog] || {}; g.hat.style.left = '0px'; g.hat.style.top = -H + H * (dd.headTop || 0.1) + 'px'; }
  }
  g.tag.style.top = -(standing ? H : W * 0.85) + 'px';
  if (g.carry.style.display !== 'none') {   // envelope held in the mouth while running
    const f = (g.face || g.dir) >= 0 ? 1 : -1;
    g.carry.style.left = f * W * 0.3 + 'px'; g.carry.style.top = -W * 0.62 + Math.sin(g.run / 16 * Math.PI * 4) * 2 + 'px';
  }
}
function arrived(g) {
  const o = g.opts;
  if (o.letter) { g.say('有信喔！'); g.carry.style.display = 'none'; dropLetter(o.letter, g.x + (g.face || 1) * g.W * 0.45); }
  if (o.resident) { g.say('來你家玩了！', 2.6); pet.hearts(3); pet.say(`${dogName(g.dog)}來我家玩了！`, 2.5, 1); }
}
function freeSpot(g) {   // pick a free spot for the mess first, then where the dog must stand so it lands there
  const W = g.W, back = W * 99 / 288, taken = [...S.poops, ...S.puddles].map(i => i.x);
  const lo = W * 0.9, hi = pet.W - W * 0.9;
  let best = null, bestScore = -Infinity;
  for (let k = 0; k < 40; k++) {
    const m = lo + Math.random() * (hi - lo);
    const gap = taken.length ? Math.min(...taken.map(t => Math.abs(t - m))) : W * 3;
    const score = Math.min(gap, W * 1.2) - Math.abs(m - g.x) * 0.08;   // roomy first, then not too far away
    if (score > bestScore) { bestScore = score; best = m; }
  }
  let dir = Math.sign(best - g.x) || g.face || 1;            // walking that way, so the mess drops behind
  let x = best + dir * back;
  if (x < W * 0.6 || x > pet.W - W * 0.6) { dir = -dir; x = best + dir * back; }
  g.wantFace = dir;
  return Math.max(W * 0.6, Math.min(pet.W - W * 0.6, x));
}
function guestPotty(g, action) {
  g.queue.push(() => {   // 1) stroll to a free spot
    const items = action === 'poop' ? S.poops : S.puddles;
    if (items.filter(i => i.guest).length >= GUEST_MAX) { g.say('拉不出來了…'); return; }
    g.target = freeSpot(g); g.stage = 'stroll'; g.t = 0;
    g.queue.unshift(() => potty(g, action));
  });
  if (g.stage === 'stroll') { g.target = g.x; }
}
function potty(g, action) {   // 2) then go
  {
    g.stage = 'potty'; g.lastMess = action; g.t = 0;
    g.potty = pet.startPotty({ pet: POTTY_PET[g.dog] || 'golden', action, diarrhea: false, left: (g.face || 1) < 0 });
    g.pottyFrame = g.potty.update(0);
  }
}
function spawnGuestMess(g, sp) {
  const x = Math.max(20, Math.min(pet.W - 20, g.x + sp.dx * g.W)), list = g.lastMess === 'poop' ? S.poops : S.puddles;
  if (list.filter(i => i.guest).length >= GUEST_MAX) return;
  list.push({ id: S.uid++, x, k: sp.kind, sw: sp.width, guest: true });
  pet.save(); pet.renderItems();
  if (g.lastMess === 'poop') setTimeout(() => pet.say(pick2(['欸！不要在我家大便啦！', '好臭…是誰！', '這個要我清喔？']), 2.4, 1), 700);
}
const pick2 = (a) => a[Math.floor(Math.random() * a.length)];
function residentWanted() {
  if (!net || !net.partner || !net.partner.visiting) return false;
  if (net.online) { lastSeenOnline = Date.now(); return true; }
  return Date.now() - lastSeenOnline < 60e3;   // don't chase the guest out over a short blip
}
let lastSeenOnline = 0;
function reconcileResident(greet) {
  const want = residentWanted();
  const hat = !!(net.partner && net.partner.hat_until && new Date(net.partner.hat_until).getTime() > Date.now());
  if (resident) resident.hatOn = hat;
  if (want && !resident) resident = makeGuest(net.partner.dog, { resident: true, hat });
  else if (!want && resident) { const g = resident; resident = null; g.say('掰掰～我回家了'); g.queue = []; g.stage = 'out'; g.vx = 0; g.dir = g.x < pet.W / 2 ? 1 : -1; }
}

/* =====================================================================
   Letters: carried over by a running dog, kept for 7 days in the mailbox
   ===================================================================== */
function composeLetter() {
  const m = openModal(`<div class="nm-title">✉️ 寫信給${esc(pn())}</div>
    <textarea class="nm-text" maxlength="300" placeholder="想說的話…（最多 300 字）"></textarea>
    <div class="nm-row"><button data-m="cancel">取消</button><button data-m="send" class="nm-main">讓狗狗叼過去</button></div>`, 'letter');
  m.querySelector('textarea').focus();
  m.onclick = async (e) => {
    const b = e.target.closest('[data-m]'); if (!b) return;
    if (b.dataset.m === 'cancel') return closeModal();
    const text = m.querySelector('textarea').value.trim(); if (!text) return;
    b.disabled = true;
    try {
      await net.send('letter', { text });
      S.sent = S.sent || []; S.sent.push({ id: uuid(), text, at: new Date().toISOString(), to: net.partner.dog }); pet.save();
      closeModal(); pet.say('信叼過去囉！', 2, 1); renderPanel('信送出了 ✉️');
    } catch (err) { b.disabled = false; renderPanel(errText(err)); }
  };
}
function dropLetter(l, x) {
  S.letters = S.letters || [];
  if (!S.letters.some(o => o.id === l.id)) { S.letters.push({ id: l.id, text: l.text, dog: l.dog, at: l.at, x, opened: false }); pet.save(); }
  renderLetters(); renderPanel();
}
function renderLetters() {
  ui.querySelectorAll('.letter-item').forEach(e => e.remove());
  for (const l of (S.letters || []).filter(l => !l.opened)) {
    const e = $('div', 'letter-item hit', ui); e.innerHTML = ENVELOPE; e.title = '點開來看';
    e.style.left = Math.max(30, Math.min(pet.W - 30, l.x)) + 'px'; e.style.top = pet.ground + 'px';
    e.onclick = () => openLetter(l.id);
  }
}
function openLetter(id) {
  const l = (S.letters || []).find(o => o.id === id); if (!l) return;
  if (!l.opened) { l.opened = true; pet.save(); renderLetters(); renderPanel(); pet.hearts(3); }
  showLetter(`✉️ ${dogName(l.dog)}的信`, l.text, l.at, true);
}
function showLetter(title, text, at, back) {
  const m = openModal(`<div class="nm-title">${esc(title)}</div><div class="nm-letter">${esc(text)}</div>
    <div class="nm-time">${fmtTime(at)}　·　${Math.max(1, Math.ceil((new Date(at).getTime() + KEEP - Date.now()) / 864e5))} 天後自動刪除</div>
    <div class="nm-row">${back ? '<button data-m="box">📬 信箱</button>' : ''}<button data-m="ok" class="nm-main">收到了 ❤️</button></div>`, 'letter');
  m.onclick = (e) => { const b = e.target.closest('[data-m]'); if (!b) return; if (b.dataset.m === 'box') openMailbox(); else closeModal(); };
}
function openMailbox() {
  purgeOld();
  const got = (S.letters || []).map(l => ({ ...l, dir: 'in' })), sent = (S.sent || []).map(l => ({ ...l, dir: 'out' }));
  const all = [...got, ...sent].sort((a, b) => new Date(b.at) - new Date(a.at));
  const rows = all.length ? all.map(l => `<button class="mb-row ${l.dir === 'in' && !l.opened ? 'new' : ''}" data-l="${esc(l.dir)}:${esc(l.id)}">
      <span>${l.dir === 'in' ? '📩 ' + esc(dogName(l.dog)) + ' 寄來' : '📤 寄給' + esc(dogName(l.to))}${l.dir === 'in' && !l.opened ? ' <i>新</i>' : ''}</span>
      <small>${fmtTime(l.at)}</small><em>${esc(l.text.slice(0, 26))}${l.text.length > 26 ? '…' : ''}</em></button>`).join('')
    : '<p class="np-msg">還沒有信。寫一封給對方吧！</p>';
  const m = openModal(`<div class="nm-title">📬 信箱</div><div class="qz-sub">信會保留 7 天，之後自動刪除</div><div class="mb-list">${rows}</div>
    <div class="nm-row"><button data-m="ok">關閉</button></div>`, 'mailbox');
  m.onclick = (e) => {
    const r = e.target.closest('[data-l]');
    if (r) { const [dir, id] = r.dataset.l.split(':'); if (dir === 'in') openLetter(id); else { const l = S.sent.find(o => o.id === id); if (l) showLetter(`📤 寄給${dogName(l.to)}的信`, l.text, l.at, true); } return; }
    if (e.target.closest('[data-m]')) closeModal();
  };
}
function purgeOld() {
  const cut = Date.now() - KEEP, fresh = (l) => new Date(l.at).getTime() > cut;
  const before = (S.letters || []).length + (S.sent || []).length + (S.chat || []).length;
  S.letters = (S.letters || []).filter(fresh); S.sent = (S.sent || []).filter(fresh); S.chat = (S.chat || []).filter(fresh);
  if ((S.letters.length + S.sent.length + S.chat.length) !== before) { pet.save(); renderLetters(); }
}

/* =====================================================================
   Chat
   ===================================================================== */
function addChat(m) {   // m: { id, mine, text, at }
  S.chat = S.chat || [];
  if (S.chat.some(o => o.id === m.id)) return false;
  S.chat.push(m); S.chat.sort((a, b) => new Date(a.at) - new Date(b.at));
  if (S.chat.length > 300) S.chat = S.chat.slice(-300);
  pet.save(); return true;
}
async function openChat() {
  S.chatUnread = 0; pet.save(); renderPanel();
  if (!chatWin) {
    chatWin = $('div', 'net-chat hit', ui);
    chatWin.innerHTML = `<div class="nc-head drag-handle"><b>💬 和${esc(pn())}聊天</b><button class="np-x" data-c="close">✕</button></div>
      <div class="nc-list"></div>
      <div class="nc-row"><input class="nc-in" maxlength="200" placeholder="說點什麼…（Enter 送出）" autocomplete="off"><button data-c="send" class="nm-main">送出</button></div>
      <div class="nc-note">訊息保留 7 天</div>`;
    draggable(chatWin, 'chat');
    chatWin.onclick = (e) => { const b = e.target.closest('[data-c]'); if (!b) return; if (b.dataset.c === 'close') closeChat(); else sendChat(); };
    chatWin.querySelector('.nc-in').addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); sendChat(); } });
  }
  renderChat();
  chatWin.querySelector('.nc-in').focus();
  try {   // fill in anything missed from the server (last 7 days)
    for (const ev of await net.chatHistory()) addChat({ id: 's' + ev.id, mine: ev.from_id === net.me.id, text: String(ev.payload.text || ''), at: ev.created_at });
    renderChat();
  } catch (e) {}
}
function closeChat() { if (chatWin) { chatWin.remove(); chatWin = null; } }
function renderChat() {
  if (!chatWin) return;
  purgeOld();
  const list = chatWin.querySelector('.nc-list');
  let day = '';
  list.innerHTML = (S.chat || []).map(m => {
    const d = new Date(m.at).toLocaleDateString('zh-TW', { month: 'numeric', day: 'numeric' });
    const sep = d !== day ? `<div class="nc-day">${(day = d)}</div>` : '';
    return sep + `<div class="nc-msg ${m.mine ? 'me' : 'them'}${m.pending ? ' pending' : ''}"><span>${esc(m.text)}</span><small>${new Date(m.at).toLocaleTimeString('zh-TW', { hour: '2-digit', minute: '2-digit' })}</small></div>`;
  }).join('') || `<p class="np-msg">還沒有訊息，跟${esc(pn())}打聲招呼吧！</p>`;
  list.scrollTop = list.scrollHeight;
}
async function sendChat() {
  const inp = chatWin && chatWin.querySelector('.nc-in'); if (!inp) return;
  const text = inp.value.trim(); if (!text) return;
  inp.value = '';
  const m = { id: 'l' + uuid(), mine: true, text, at: new Date().toISOString(), pending: true };
  addChat(m); renderChat();
  try { await net.send('chat', { text }); m.pending = false; pet.save(); }
  catch (err) { S.chat = S.chat.filter(o => o !== m); inp.value = text; toast('沒送出去，再試一次'); }
  renderChat();
}
function onChat(ev, live) {
  const text = String(ev.payload.text || '').slice(0, 500);
  if (!addChat({ id: 's' + ev.id, mine: false, text, at: ev.created_at })) return;
  if (chatWin) { renderChat(); return; }
  S.chatUnread = (S.chatUnread || 0) + 1; pet.save(); renderPanel();
  if (live) { pet.say(`💬 ${pn()}：${text.length > 22 ? text.slice(0, 22) + '…' : text}`, 4, 1); if (resident) resident.say('💬'); }
}

/* =====================================================================
   Duels: 猜拳 and 海帶拳 (hidden moves on the server, revealed when both have played)
   ===================================================================== */
let duel = null;                     // { type, game, round, score:[me, them], mine, busy, waiting, inviter, done }
const myInvites = new Set();
async function duelButton(type) {
  if (duel) { if (duel.type === type) return duelRender(); return renderPanel('先把現在這場玩完喔！'); }
  if (prompts[type]) return prompts[type].accept();          // they already asked: just accept
  const game = uuid(); myInvites.add(game);
  duel = { type, game, round: 1, score: [0, 0], mine: null, busy: false, waiting: true, inviter: true, done: false };
  duelRender(`等${pn()}接受挑戰…`);
  try { await net.send(GAMES[type].invite, { game }); } catch (err) { duel = null; closeModal(); renderPanel(errText(err)); }
}
function startDuel(type, game, inviter) {
  duel = { type, game, round: 1, score: [0, 0], mine: null, busy: false, waiting: false, inviter, done: false };
  duelRender('開始！');
}
const attackerIsMe = () => duel.type === 'kelp' && ((duel.round % 2 === 1) === duel.inviter);
function duelRender(msg, reveal) {
  if (!duel) return;
  const G = GAMES[duel.type], n = esc(pn());
  let role = '';
  if (duel.type === 'kelp' && !duel.waiting && !duel.done) role = attackerIsMe() ? `<div class="kelp-role atk">🌊 你是海帶！選一個方向甩過去，${n}選到同方向就被你纏住</div>` : `<div class="kelp-role def">🙈 你要閃！選一個方向閃開，跟海帶同方向就被纏住</div>`;
  let arena = '';
  if (reveal) arena = duel.type === 'kelp'
    ? `<span class="rps-hand mine">${G.icon[reveal.mine]}<small>${reveal.atk ? '你甩' : '你閃'}</small></span><span class="rps-vs">VS</span><span class="rps-hand theirs">${G.icon[reveal.theirs]}<small>${reveal.atk ? n + '閃' : n + '甩'}</small></span>`
    : `<span class="rps-hand mine">${G.icon[reveal.mine]}</span><span class="rps-vs">VS</span><span class="rps-hand theirs">${G.icon[reveal.theirs]}</span>`;
  const m = openModal(`<div class="nm-title">${G.title}</div>
    ${duel.type === 'rps' ? `<div class="rps-score">你 <b>${duel.score[0]}</b> : <b>${duel.score[1]}</b> ${n}</div>` : ''}
    <div class="rps-arena">${arena}</div>
    <div class="rps-round">第 ${duel.round} 回合</div>${role}
    <div class="rps-btns ${duel.type}">${G.moves.map(k => `<button data-r="${k}" ${duel.mine || duel.waiting || duel.done ? 'disabled' : ''}>${G.icon[k]}<small>${G.name[k]}</small></button>`).join('')}</div>
    <p class="np-msg">${esc(msg || '')}</p>
    <div class="nm-row"><button data-m="quit">${duel.done ? '關閉' : '不玩了'}</button></div>`, 'duel');
  m.onclick = async (e) => {
    if (!duel) return;
    const q = e.target.closest('[data-m]');
    if (q) { if (!duel.done) net.send(G.cancel, { game: duel.game }).catch(() => {}); duel = null; closeModal(); return; }
    const b = e.target.closest('[data-r]'); if (!b || b.disabled || duel.mine) return;
    duel.mine = b.dataset.r; duelRender(`你出了${G.name[duel.mine]}，等${pn()}…`);
    try { const r = await net.rpsPlay(duel.game, duel.round, duel.mine); if (r.theirs) duelResolve(r); } catch (err) { duel.mine = null; duelRender(errText(err)); }
  };
}
async function duelCheck(game, round) {
  if (!duel || duel.game !== game || duel.busy || round !== duel.round || !duel.mine) return;
  const r = await net.rpsReveal(duel.game, duel.round);
  if (r.theirs) duelResolve(r);
}
function duelResolve(r) {
  if (!duel || duel.busy || r.round !== duel.round) return;
  duel.busy = true;
  const n = pn();
  let msg, over = false, won = null;
  if (duel.type === 'rps') {
    const beats = { rock: 'scissors', scissors: 'paper', paper: 'rock' };
    msg = '平手！再來一次';
    if (beats[r.mine] === r.theirs) { duel.score[0]++; msg = '這回合你贏！'; }
    else if (beats[r.theirs] === r.mine) { duel.score[1]++; msg = `這回合${n}贏…`; }
    over = duel.score[0] === 2 || duel.score[1] === 2 || duel.round >= 9;
    if (over) won = duel.score[0] === duel.score[1] ? null : duel.score[0] > duel.score[1];
  } else {
    const atk = attackerIsMe(); r.atk = atk;
    if (r.mine === r.theirs) { over = true; won = atk; }
    else { msg = atk ? `${n}閃過了！換你閃` : `閃過了！換你當海帶`; over = duel.round >= 30; }
  }
  if (over) {
    duel.done = true;
    if (won === true) { msg = duel.type === 'kelp' ? `🌊 纏住${n}了！你贏了！` : '🎉 你贏了！'; pet.hearts(5); pet.say('我贏了！汪！', 2.5, 1); }
    else if (won === false) { msg = `${duel.type === 'kelp' ? '被海帶纏住了…' : ''}${n}贏了…你要戴大便帽一小時 💩`; pet.setHat(true, Date.now() + 3600e3); pet.say('嗚…大便帽好臭', 2.5, 1); syncStatus(); }
    else msg = '平手！';
  }
  duelRender(msg, r);
  if (!over) setTimeout(() => { if (!duel || duel.done) return; duel.round++; duel.mine = null; duel.busy = false; duelRender(''); }, 1700);
}
function onDuelEvent(ev, live) {
  const type = KIND_GAME[ev.kind], G = GAMES[type], game = ev.payload.game;
  if (ev.kind === G.invite) {
    if (!live) return;                                        // old invites from while you were away
    if (duel && duel.type === type && duel.waiting && duel.inviter) {
      // both asked at the same time: both sides settle on the smaller game id
      if (game < duel.game) { duel.game = game; duel.inviter = false; net.send(G.accept, { game }).catch(() => {}); startDuel(type, game, false); }
      return;
    }
    if (duel) return;
    prompt(type, `${pn()}${G.ask}`, '來吧！', '下次', async () => {
      if (duel) return;
      try { await net.send(G.accept, { game }); startDuel(type, game, false); } catch (err) { toast(errText(err)); }
    }, () => net.send(G.cancel, { game }).catch(() => {}), 60e3);
    prompts[type].game = game;
  } else if (ev.kind === G.accept) {
    if (duel && duel.type === type && !duel.done && duel.waiting && (duel.game === game || myInvites.has(game))) startDuel(type, game, true);
  } else if (ev.kind === G.cancel) {
    if (prompts[type] && prompts[type].game === game) prompts[type].drop();
    if (duel && duel.game === game && !duel.done) { duel = null; closeModal(); pet.say(`${pn()}現在不想玩…`, 2, 1); }
  }
}

/* =====================================================================
   默契大考驗 — one quiz at a time, kept until both have answered
   ===================================================================== */
const pick5 = () => QUIZ.map((_, i) => i).sort(() => Math.random() - 0.5).slice(0, 5);
const newQuiz = (id, qset, mine) => ({ id, qset, self: qset.map(() => -1), guess: qset.map(() => -1), sent: false, mine, at: Date.now() });
async function quizButton() {
  if (S.quiz) return quizRender();
  if (prompts.quiz) return prompts.quiz.accept();
  S.quiz = newQuiz(uuid(), pick5(), true); pet.save();
  quizRender();
  try { await net.send('quiz_invite', { quiz: S.quiz.id, qset: S.quiz.qset }); } catch (err) { S.quiz = null; pet.save(); closeModal(); renderPanel(errText(err)); }
  renderPanel();
}
function quizRender(msg) {
  const q = S.quiz; if (!q) return;
  const n = esc(pn());
  const rows = q.qset.map((qi, i) => {
    const [t, a, b] = QUIZ[qi];
    const opt = (key, v, label) => `<button data-q="${key}:${i}:${v}" class="${q[key][i] === v ? 'on' : ''}" ${q.sent ? 'disabled' : ''}>${esc(label)}</button>`;
    return `<div class="qz-q"><div class="qz-t">${i + 1}. ${esc(t)}</div>
      <div class="qz-row"><span>我</span>${opt('self', 0, a)}${opt('self', 1, b)}</div>
      <div class="qz-row"><span>猜${n}</span>${opt('guess', 0, a)}${opt('guess', 1, b)}</div></div>`;
  }).join('');
  const m = openModal(`<div class="nm-title">🧠 默契大考驗</div><div class="qz-sub">${q.sent ? `交卷了！等${n}也寫完，結果會自動跳出來（關掉也沒關係）` : `回答你自己的答案，也猜猜${n}會選什麼`}</div>
    <div class="qz-list">${rows}</div><p class="np-msg">${esc(msg || '')}</p>
    <div class="nm-row"><button data-m="close">${q.sent ? '關閉' : '晚點再做'}</button>${q.sent ? '' : '<button data-m="send" class="nm-main">交卷</button>'}</div>`, 'quiz');
  m.onclick = async (e) => {
    const qq = S.quiz; if (!qq) return;
    const b0 = e.target.closest('[data-q]');
    if (b0 && !qq.sent) { const [k, i, v] = b0.dataset.q.split(':'); qq[k][+i] = +v; pet.save(); return quizRender(); }
    const b = e.target.closest('[data-m]'); if (!b) return;
    if (b.dataset.m === 'close') { closeModal(); return; }
    if ([...qq.self, ...qq.guess].includes(-1)) return quizRender('每一題都要選兩個喔！');
    qq.sent = true; pet.save();
    try {
      const r = await net.quizSubmit(qq.id, qq.qset, qq.self, qq.guess);
      if (r.done) quizShow(r); else { quizRender(); pet.say(`交卷了！等${pn()}`, 2, 1); }
    } catch (err) { qq.sent = false; pet.save(); quizRender(errText(err)); }
    renderPanel();
  };
}
function onQuizInvite(ev) {
  const { quiz: id, qset, sent } = ev.payload || {};
  if (!id || !Array.isArray(qset)) return;
  const q = S.quiz;
  if (q && q.id === id) return;
  if (q && q.sent) {                       // I already handed in mine: point them to it
    net.send('quiz_invite', { quiz: q.id, qset: q.qset, sent: true }).catch(() => {});
    return;
  }
  const take = !q || sent || id < q.id;    // two invites crossing: both keep the smaller id (or the one already answered)
  if (!take) return;
  const wasOpen = modal && modal.dataset.kind === 'quiz';
  S.quiz = newQuiz(id, qset, false); pet.save(); renderPanel();
  if (wasOpen) quizRender(`改成跟${pn()}同一份考卷囉！`);
  else prompt('quiz', `${pn()}邀你做默契大考驗 🧠`, '現在做', '晚點', () => quizRender());
}
async function onQuizDone(ev, live) {
  const id = ev.payload && ev.payload.quiz, q = S.quiz;
  if (!q || q.id !== id) return;
  if (!q.sent) { if (live) { pet.say(`${pn()}交卷了，換你囉！`, 2.6, 1); toast(`🧠 ${pn()}寫完默契考驗了，換你！`); } return; }
  const r = await net.quizResult(id); if (r.done) quizShow(r);
}
function quizShow(r) {
  const n = pn();
  const mineRight = r.qset.filter((_, i) => r.mine.guess[i] === r.theirs.self[i]).length;
  const theirsRight = r.qset.filter((_, i) => r.theirs.guess[i] === r.mine.self[i]).length;
  const pct = Math.round((mineRight + theirsRight) / (r.qset.length * 2) * 100);
  const rows = r.qset.map((qi, i) => { const [q, a, b] = QUIZ[qi], o = [a, b]; return `<div class="qz-res"><b>${esc(q)}</b>：你 ${esc(o[r.mine.self[i]])}${r.theirs.guess[i] === r.mine.self[i] ? ' ✅' : ' ❌'}　${esc(n)} ${esc(o[r.theirs.self[i]])}${r.mine.guess[i] === r.theirs.self[i] ? ' ✅' : ' ❌'}</div>`; }).join('');
  const m = openModal(`<div class="nm-title">🧠 默契指數 ${pct}%</div><div class="qz-sub">你猜中 ${mineRight} 題，${esc(n)}猜中 ${theirsRight} 題</div>${rows}
    <div class="nm-row"><button data-m="ok" class="nm-main">${pct >= 80 ? '天生一對 💞' : pct >= 50 ? '還不錯！' : '要多了解彼此 😆'}</button></div>`, 'quiz');
  pet.hearts(Math.max(1, Math.round(pct / 20))); pet.say(`默契指數 ${pct}%！`, 3, 1);
  S.quiz = null; S.quizLast = { pct, at: Date.now() }; pet.save(); renderPanel();
  m.onclick = (e) => { if (e.target.closest('[data-m]')) closeModal(); };
}

/* =====================================================================
   Incoming events
   ===================================================================== */
let missed = [];
function onEvent(ev, live) {
  const from = net.partner && ev.from_id === net.partner.id ? net.partner : null;
  if (!from) return;
  const extra = { hat: from.hat_until && new Date(from.hat_until).getTime() > Date.now() };
  if (KIND_GAME[ev.kind]) return onDuelEvent(ev, live);
  switch (ev.kind) {
    case 'visit':      // 想你
      if (!live) { missed.push('visit'); break; }
      pet.hearts(4); pet.say(`${dogName(from.dog)}說想你 💌`, 2.6, 1); if (resident) { resident.say('想你！'); bounce(resident); }
      break;
    case 'hug':
      if (!live) { missed.push('hug'); break; }
      pet.hearts(6); pet.say('抱抱！好溫暖', 2.5, 1); if (resident) { resident.say('抱抱～'); bounce(resident); }
      break;
    case 'pet': if (live) { pet.setMode('happy', 1.4); pet.hearts(4); pet.say(`${dogName(from.dog)}摸摸你～`, 2.5, 1); } else missed.push('pet'); break;
    case 'letter': {
      const l = { id: ev.id, text: String(ev.payload.text || '').slice(0, 300), dog: from.dog, at: ev.created_at };
      if (resident) { resident.say('有信喔！'); bounce(resident); dropLetter(l, resident.x + (resident.face || 1) * resident.W * 0.45); }
      else if (live) makeGuest(from.dog, { letter: l, hat: extra.hat, fromLeft: pet.P.x > pet.W / 2 });
      else dropLetter(l, pet.W * (0.25 + Math.random() * 0.5));
      break;
    }
    case 'visit_start': from.visiting = true; lastSeenOnline = Date.now(); if (ev.payload && ev.payload.hatUntil) from.hat_until = ev.payload.hatUntil; reconcileResident(); break;
    case 'visit_end': from.visiting = false; reconcileResident(); break;
    case 'guest_poop': case 'guest_pee':
      if (!live) break;
      if (!resident) { from.visiting = true; lastSeenOnline = Date.now(); reconcileResident(); }
      if (resident) guestPotty(resident, ev.kind === 'guest_poop' ? 'poop' : 'pee');
      break;
    case 'chat': onChat(ev, live); break;
    case 'rps_moved': if (duel) duelCheck(ev.payload.game, ev.payload.round); break;
    case 'quiz_invite': onQuizInvite(ev); break;
    case 'quiz_done': onQuizDone(ev, live); break;
  }
}
function reportMissed() {
  const c = (k) => missed.filter(x => x === k).length, n = net.partner ? pn() : '';
  const parts = [c('visit') && `想你 ${c('visit')} 次`, c('pet') && `摸摸 ${c('pet')} 次`, c('hug') && `抱抱 ${c('hug')} 次`].filter(Boolean);
  const chats = S.chatUnread || 0;
  missed = [];
  if (!parts.length && !chats) return;
  setTimeout(() => { pet.say(`你不在的時候，${n}：${[...parts, chats && `傳了 ${chats} 則訊息`].filter(Boolean).join('、')} 💞`, 4, 1); pet.hearts(3); }, 1500);
}

/* =====================================================================
   Status sync & start-up
   ===================================================================== */
let lastSync = 0, lastGuestCounts = '';
function guestCounts() { return { guest_poops: Math.min(GUEST_MAX, S.poops.filter(p => p.guest).length), guest_pees: Math.min(GUEST_MAX, S.puddles.filter(p => p.guest).length) }; }
setInterval(() => {   // cleaning one up frees a slot for the visitor
  if (!ready || !net.partner) return;
  const c = guestCounts(), k = c.guest_poops + ':' + c.guest_pees;
  if (k !== lastGuestCounts) { lastGuestCounts = k; net.status(c).catch(() => { lastGuestCounts = ''; }); }
}, 2000);
function syncStatus() {
  if (!ready) return;
  lastSync = Date.now();
  net.status({ dog: S.dog, mood: Math.round(S.mood), dirt: Math.round(S.dirt), hat_until: S.hat && S.hatUntil ? new Date(S.hatUntil).toISOString() : null, visiting: !!S.away, ...guestCounts() }).catch(() => {});
}
async function start() {
  if (!net) return;
  try {
    net.handlers = [onEvent];
    let hadPartner = false;
    net.onChange = () => {
      renderPanel(); if (!ready) return;
      reconcileResident(); syncVisitCount();
      if (hadPartner && !net.partner && S.away) goHome();   // unpaired while visiting: come home
      hadPartner = !!net.partner;
    };
    await net.init(pet.S.dog);
    ready = true; failed = false; renderPanel();
    await net.unseen(); reportMissed();
    syncStatus(); reconcileResident();
    if (S.quiz && S.quiz.sent) { const r = await net.quizResult(S.quiz.id).catch(() => null); if (r && r.done) quizShow(r); }
  } catch (err) { failed = true; renderPanel(); setTimeout(start, 60e3); }
}
setInterval(() => { if (ready) { if (Date.now() - lastSync > 60e3) syncStatus(); net.refresh().catch(() => {}); } purgeOld(); }, MOCK ? 3000 : 30e3);
pet.extraActions.push(() => ['💞 連線' + (ready && net.partner ? (S.chatUnread ? `（${S.chatUnread} 則新訊息）` : net.online ? '（在線）' : '') : ''), () => openPanel()]);
purgeOld(); renderLetters();
if (S.away) { if (pet.P.mode !== 'away') pet.P.mode = 'away'; showVisitBar(); }
start();

window.__online = { guests, get resident() { return resident; }, get net() { return net; }, get ready() { return ready; }, openPanel, openChat, openMailbox, goVisit, goHome,
  get duel() { return duel; }, get prompts() { return prompts; }, QUIZ, GAMES, renderPanel, makeGuest };
})();
