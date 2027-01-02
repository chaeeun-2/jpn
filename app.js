'use strict';
const $ = s => document.querySelector(s);
const RUBY = /\[([^\[\]|{}]+)\|([^\[\]|{}]+)\]/g;
const plain = s => s.replace(RUBY, '$1');
const kana = s => s.replace(RUBY, '$2').replace('～', '');
const ruby = s => s.replace(RUBY, '<ruby>$1<rt>$2</rt></ruby>');
const stem = s => s.replace(/[^\]]+$/, '');            // 뒤에 붙은 가나를 뗀 부분: 大きい · 大きな → 같은 값
const hira = s => s.toLowerCase().replace(/\s+/g, '').replace(/[ァ-ヶ]/g, c => String.fromCharCode(c.charCodeAt(0) - 96));

const ICON = {
  sound: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9.5v5h3.5L12 18.5v-13L7.500 9.500zM15.500 9a4.200 4.200 0 0 1 0 6M18 6.500a7.800 7.800 0 0 1 0 11"/></svg>',
  mark: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6.500 4h11v16L12 15.800 6.500 20z"/></svg>',
  sun: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2.500v2M12 19.500v2M2.500 12h2M19.500 12h2M5.300 5.300l1.400 1.400M17.300 17.300l1.400 1.400M5.300 18.700l1.400-1.400M17.300 6.700l1.400-1.400"/></svg>',
  moon: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 14.500A8.500 8.500 0 0 1 9.500 4a8.500 8.500 0 1 0 10.500 10.500z"/></svg>',
  mix: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 7h3.500c4.500 0 6 10 10.500 10h4M3 17h3.500c1.700 0 3-1.400 4-3.200M13 10.200C14 8.400 15.300 7 17 7h4M18.500 4.500 21 7l-2.500 2.500M18.500 14.500 21 17l-2.500 2.500"/></svg>'
};

/* ── 자료 ── */
const LEVELS = Object.keys(JPN);
/* 기초모드에서는 시험필수를 탭과 진도 화면에서 숨긴다. 진도 화면 맨 아래 단추로 바꾼다. 숨겨도 기록은 그대로 남는다 */
let examMode = false;
const shown = l => l !== 'exam' || examMode;
const WORDS = {}, BY = {};
for (const lv of LEVELS) {
  WORDS[lv] = [];
  for (const g of JPN[lv].groups) for (const w of g.words) {
    w.g = g; w.lv = lv; BY[w.id] = w;
    w.hay = [plain(w.w), kana(w.w), w.ko, g.kanji, g.title, g.hunum, ...(g.on || []), ...(g.kun || [])]
      .filter(Boolean).map(hira).join('\n');
    WORDS[lv].push(w);
  }
}

/* ── 저장 (이 기기의 브라우저) ── */
const read = (k, d) => { try { return JSON.parse(localStorage.getItem('jpn.' + k)) ?? d; } catch { return d; } };
const write = (k, v) => { try { localStorage.setItem('jpn.' + k, JSON.stringify(v)); } catch { toast('이 브라우저에는 기록을 저장할 수 없습니다'); } };
/* 하루 기록 — 진도 화면(stat.js)이 읽는다 */
function track(key) { const l = read('log', {}), d = l[today()] ??= {}; d[key] = (d[key] || 0) + 1; write('log', l); }
/* 외움 기록은 퀴즈 종류마다 따로 둔다. rev = 복습 차례 { id: { s: 통과한 횟수, d: 다시 물을 날 } }, d 가 없으면 복습 끝 */
const STEPS = [3, 7, 30], WORD_STEPS = [1, 7, 30];       // 다시 묻는 간격(일). 상용한자 단어는 맞힌 다음 날부터, 한자 카드와 다른 단계는 3일 뒤부터
const stepsOf = id => BY[id]?.lv === 'joyo' ? WORD_STEPS : STEPS;
const DAY_START = 3;                                   // 하루는 새벽 3시에 바뀐다. 그 전까지는 전날이다
const dayAt = h => { const n = new Date(); return Math.floor((n - n.getTimezoneOffset() * 6e4 - h * 36e5) / 864e5); };
const today = () => dayAt(DAY_START);
/* 자정에 바뀌던 때(12-27 까지) 자정과 3시 사이에 한 것은 다음 날로 적혔다. 그 시간에 새 판을 처음 열면 전날로 한 번 옮긴다. 하루 기록은 더해서 합친다 */
if (!read('day3h', 0)) {
  const t = today(), next = dayAt(0);
  if (next !== t) {
    const l = read('log', {});
    if (l[next]) { const to = l[t] ??= {}; for (const [k, v] of Object.entries(l[next])) to[k] = k === 'joyoAll' ? 1 : (to[k] || 0) + v; delete l[next]; write('log', l); }
    for (const k of Object.keys(localStorage)) if (k.startsWith('jpn.day.')) { const n = k.slice(4), r = read(n, null); if (r?.d === next) write(n, { ...r, d: t }); }
    const s = read('joyo.set', null); if (s?.done === next) write('joyo.set', { ...s, done: t });
  }
  write('day3h', 1);
}
const book = suffix => {
  const b = { suffix, known: new Set(read('known' + suffix, [])), rev: read('rev' + suffix, {}) };
  // 복습 기능이 생기기 전에 외운 단어 — 3일 뒤부터 하루 20개씩 나눠 묻는다
  let n = 0;
  for (const id of b.known) if (!b.rev[id]) b.rev[id] = { s: 0, d: today() + STEPS[0] + Math.floor(n++ / 20) };
  if (n) write('rev' + suffix, b.rev);
  return b;
};
const BOOKS = { blank: book(''), read: book('R') };
const known = BOOKS.blank.known;
let mode = read('mode', 'blank') === 'read' ? 'read' : 'blank';
/* 한자가 거의 없는 단계(생활표현)에는 읽기 퀴즈가 없다 */
const canRead = () => WORDS[level].filter(w => w.w.includes('[')).length * 5 >= WORDS[level].length;
const kind = () => mode === 'read' && canRead() ? 'read' : 'blank';
const cur = () => BOOKS[kind()];
/* 첫 복습이 3일 뒤에서 다음 날로 바뀜(12-26) — 전에 외워 첫 복습을 기다리는 상용한자 단어의 날짜를 한 번만 이틀 당긴다. 외움 기록은 그대로다 */
if (!read('rev1day', 0)) {
  for (const b of Object.values(BOOKS)) { let n = 0; for (const id in b.rev) { const r = b.rev[id]; if (BY[id]?.lv === 'joyo' && r.s === 0 && r.d > today()) { r.d -= 2; n++; } } if (n) write('rev' + b.suffix, b.rev); }
  write('rev1day', 1);
}
/* 퀴즈나 복습에서 틀려 아직 못 맞힌 상용한자 단어. 복습에 바로 나오고, 맞히면 빠진다. miss = ['퀴즈종류 단어'] */
const miss = new Set(read('miss', null) || (r => r?.d === today() ? r.ids.filter(x => x.startsWith('joyo ')).map(x => x.slice(5)) : [])(read('day.tried', null)));
const missed = (k, id) => miss.has(k + ' ' + id) && !BOOKS[k].known.has(id);
const saveMiss = () => write('miss', [...miss]);
if (!read('miss', null)) saveMiss();
function learn(b, id, s = 0) {
  const st = stepsOf(id); b.known.add(id); b.rev[id] = s < st.length ? { s, d: today() + st[s] } : { s };
  if (miss.delete((b.suffix ? 'read ' : 'blank ') + id)) saveMiss();
  save(b);
}
function forget(b, id) { b.known.delete(id); delete b.rev[id]; save(b); }
const save = b => { write('known' + b.suffix, [...b.known]); write('rev' + b.suffix, b.rev); };
const due = id => cur().known.has(id) && cur().rev[id]?.d <= today();
const marks = new Set(read('marks', []));
const flip = (set, key, id) => { set.has(id) ? set.delete(id) : set.add(id); write(key, [...set]); };

/* 일무따는 단어 퀴즈가 아니라 듣기 탭이라 ilm.js 가 맡는다 */
examMode = !!read('exammode', false);
let level = read('level', LEVELS[0]); if ((!JPN[level] || !shown(level)) && level !== 'ilm') level = LEVELS[0];
let view = read('view', 'card') === 'list' ? 'list' : 'card';
let onlyMarks = false, filter = 'all', query = '';
let deck = [], opts = [], picked = null, dealt = 0;
const opened = new Set();
/* 상용한자 퀴즈에서 리스트를 누르면 단어가 아니라 그 퀴즈의 문장이 나온다. wordList = 거기서 「단어」로 바꿔 본 것 */
let wordList = false;
const quizList = () => level === 'joyo' && step === 'quiz' && view === 'list' && !wordList;
const onCard = () => view === 'card' || quizList();     // 오늘 분량을 기준으로 보는 화면

/* 급수(N3 · N2 · N1)가 섞인 단계에서만 급수를 고른다 */
const grades = lv => [...new Set(JPN[lv].groups.map(g => g.jlpt).filter(Boolean))];
const grade = () => { const g = read('grade.' + level, ''); return grades(level).includes(g) ? g : ''; };
/* 상용한자는 책의 unit 으로도 고른다. 0 = 전체 */
const UNITS = {}; for (const w of WORDS.joyo) (UNITS[w.g.unit] ??= []).push(w);
const unit = () => { const u = read('unit', 0); return level === 'joyo' && UNITS[u] ? u : 0; };
const inPick = g => (!grade() || g.jlpt === grade()) && (!unit() || g.unit === unit());
const words = () => bySet() && onCard() ? WORDS.joyo : reviewing() && view === 'card' ? WORDS.joyo.filter(inUnit) : WORDS[level].filter(w => inPick(w.g));   // 오늘 분량과 복습은 급수로 거르지 않는다
const gradePick = () => grades(level).length < 2 ? '' :
  `<button class="pill" data-act="grade" aria-pressed="${!!grade()}" aria-label="급수 바꾸기, 지금 ${grade() || '전체'}">${grade() || '전체 급수'}</button>`;

const shuffle = a => {
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
};

/* 섞는 범위 — 한 번 다 훑은 unit 끼리만 함께 섞는다. 아직 훑는 중인 unit 은 그 안에서만 섞고 번호 순서대로 뒤에 둔다.
   훑음 = unit 의 한자를 모두 학습했거나, 모든 단어를 한 번은 풀었거나(맞고 틀림 상관없이) 외움으로 둔 것 */
const seen = new Set(read('seen', []));
const swept = u => UNITS[u].every(w => han.has(w.g.kanji)) || UNITS[u].every(w => seen.has(w.id) || BOOKS.blank.known.has(w.id) || BOOKS.read.known.has(w.id));
let sweptNow = new Set();                              // 섞을 때 정하고, 다음에 섞을 때까지 그대로 쓴다
const block = w => !w.g.unit || sweptNow.has(w.g.unit) ? 0 : w.g.unit;
function mixUp(list) {
  sweptNow = new Set(Object.keys(UNITS).map(Number).filter(swept));
  const by = new Map(); for (const w of list) by.set(block(w), [...(by.get(block(w)) || []), w]);
  return [...by.keys()].sort((a, b) => a - b).flatMap(k => shuffle(by.get(k)));
}
/* 다시 물을 카드는 같은 범위의 맨 뒤로 보낸다 */
function putBack(w) { const i = deck.findLastIndex(x => block(x) === block(w)); deck.splice(i < 0 ? deck.length : Math.max(i + 1, ahead.length), 0, w); }

/* unit 고르기 창 */
const unitName = u => u ? `unit${u}` : onCard() && step !== 'review' ? '오늘 분량' : '전체 unit';
const unitSpan = u => `${UNITS[u][0].g.kanji} ~ ${UNITS[u].at(-1).g.kanji}`;
const unitPick = () => level !== 'joyo' ? '' : `<div class="bar units"><button class="lesson" data-act="units" aria-haspopup="dialog" aria-label="unit 고르기, 지금 ${unitName(unit())}"><b>${unitName(unit())}</b><span lang="ja">${unit() ? unitSpan(unit()) : ''}</span><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9.500l6 6 6-6"/></svg></button></div>`;
const unitSheet = document.createElement('dialog'); unitSheet.className = 'sheet'; unitSheet.setAttribute('aria-label', 'unit 고르기'); document.body.append(unitSheet);
unitSheet.addEventListener('click', e => { if (e.target === unitSheet) unitSheet.close(); });
function openUnits() {
  const row = (u, ws, icon, rs = ws.filter(w => w.w.includes('[')), gs = [...new Set(ws.map(w => w.g))]) => { const n = (b, a) => a.filter(w => b.known.has(w.id)).length;
    return `<button data-act="unit" data-v="${u}" ${u === unit() ? 'aria-current="true"' : ''}>${icon}<span><strong>${unitName(u)}${u ? ` <span lang="ja">${unitSpan(u)}</span>` : ''}</strong><small>학습 ${gs.filter(g => han.has(g.kanji)).length} / ${gs.length}자, 빈칸 ${n(BOOKS.blank, ws)} / ${ws.length}, 읽기 ${n(BOOKS.read, rs)} / ${rs.length}</small></span></button>`; };
  unitSheet.innerHTML = `<div class="grab"><h2>unit 고르기</h2><button class="pill" data-act="unitshut">닫기</button></div><div class="rows">${onCard() && step !== 'review' ? row(0, planWords('blank'), '', planWords('read'), setGroups()) : row(0, WORDS.joyo, '')}${Object.keys(UNITS).map(u => row(+u, UNITS[u], `<i>${u}</i>`)).join('')}</div>`;
  unitSheet.showModal();
}

/* ── 소리 ── */
let voice = null;
function pickVoice() {
  const all = window.speechSynthesis ? speechSynthesis.getVoices() : [];
  const score = v => (/premium|プレミアム|프리미엄/i.test(v.name) ? 40 : 0) + (/enhanced|拡張|향상/i.test(v.name) ? 30 : 0)
    + (/kyoko|o-ren|google|nanami/i.test(v.name) ? 10 : 0);
  voice = all.filter(v => /^ja/i.test(v.lang)).sort((a, b) => score(b) - score(a))[0] || null;
  return all.length;
}
if (window.speechSynthesis) { pickVoice(); speechSynthesis.addEventListener?.('voiceschanged', pickVoice); }
/* 소리를 낼 수 있는지. 못 내면 까닭을 알린다 */
function canSpeak(quiet) {
  const why = !window.speechSynthesis ? '이 브라우저는 소리를 지원하지 않습니다' : pickVoice() && !voice ? '기기에 일본어 음성이 없습니다. 설정에서 내려받아 주세요' : '';
  if (why && !quiet) toast(why);
  return !why;
}
const koVoice = () => speechSynthesis.getVoices().filter(v => /^ko/i.test(v.lang)).sort((a, b) => /premium|프리미엄|enhanced|향상|yuna|유나|google/i.test(b.name) - /premium|프리미엄|enhanced|향상|yuna|유나|google/i.test(a.name))[0] || null;
function say(...parts) {
  if (!canSpeak()) return;
  hush();
  for (const p of parts.filter(p => /[^\s。、！？「」]/.test(p))) {
    const u = new SpeechSynthesisUtterance(p);
    u.lang = 'ja-JP'; u.rate = 0.9; if (voice) u.voice = voice;
    speechSynthesis.speak(u);
  }
}
let lifeStop = null;                                   // 생활표현 「듣기」가 이어 읽는 중이면 멈춘다(life.js)
function hush() { lifeStop?.(); LINE.stop(); VOX.stop(); if (window.speechSynthesis) speechSynthesis.cancel(); }
/* 미리 만든 소리 — voice/<v><종류>.m4a. 종류: w 단어 · s 예문 · q 답 자리를 「なになに」로 읽은 예문 · k 뜻 · l 예문 뜻(우리말) · r 음독/훈독.
   scripts/voice.py 가 만들고, 이름(v)은 build.py 가 단어마다 적어 준다. 글이 바뀌면 이름도 바뀌므로 옛 소리가 나오지 않는다.
   파일이 없거나 받지 못하면 기기 음성으로 읽는다. 곧 나올 단어는 미리 받아 기기에 남긴다(보관함 이름을 jpn- 으로 시작하면 앱을 고칠 때마다 지워진다) */
const VOX = (() => {
  const STORE = 'jpnword1', KEEP = 90, au = new Audio(), urls = new Map(), getting = new Map();
  let run = 0, timer = 0, end = null;
  const path = f => `voice/${f}.m4a`;
  async function fetchOne(f) {
    const c = window.caches ? await caches.open(STORE).catch(() => null) : null, hit = c && await c.match(path(f)).catch(() => null);
    if (hit) return hit.blob();
    const r = await fetch(path(f)); if (!r.ok) throw 0;
    const copy = r.clone(), b = await r.blob(); c?.put(path(f), copy).catch(() => {}); return b;
  }
  function get(f) {
    if (urls.has(f)) return Promise.resolve(urls.get(f));
    if (!getting.has(f)) getting.set(f, fetchOne(f).then(b => {
      const u = URL.createObjectURL(b); urls.set(f, u);
      for (const [k, v] of urls) { if (urls.size <= KEEP) break; if (v !== au.src) { URL.revokeObjectURL(v); urls.delete(k); } }
      return u;
    }).finally(() => getting.delete(f)));
    return getting.get(f);
  }
  au.addEventListener('ended', () => end?.());
  au.addEventListener('pause', () => { if (end && au.paused && !au.ended && au.readyState > 2) LINE.stop(); });   // 전화 · 이어폰 분리
  /* 하나를 튼다. 누른 직후에 바로 틀어야 iPhone 이 막지 않으므로, 아직 받지 않은 소리는 받으면서 튼다 */
  function one(f, rate, then, fail) {
    const me = ++run; let tried = urls.has(f);
    const go = src => { end = () => { if (me === run) { end = null; then?.(); } }; au.src = src; au.defaultPlaybackRate = au.playbackRate = rate;
      au.play().catch(e => { if (me !== run || e.name === 'AbortError') return; if (tried || e.name === 'NotAllowedError') { end = null; return fail?.(); } tried = true; get(f).then(u => me === run && go(u), () => me === run && fail?.()); }); };
    go(urls.get(f) || path(f)); if (!tried) get(f).catch(() => {});
  }
  function play(list, fail, rate = 1) {
    hush(); const step = i => one(list[i], rate, () => { if (i + 1 < list.length) { const me = run; timer = setTimeout(() => me === run && step(i + 1), 250); } }, i ? null : fail);
    step(0);
  }
  function stop() { run++; end = null; clearTimeout(timer); if (!au.paused) au.pause(); }
  const near = list => { if (navigator.connection?.saveData) return; list.reduce((p, f) => p.then(() => get(f)).catch(() => {}), Promise.resolve()); };
  return { one, play, stop, near };
})();

/* 예문을 앞 · 빈칸에 들어갈 말 · 뒤로 나눈다. {} 은 단어 그대로, {…} 은 활용한 모양 */
function split(w) {
  const m = w.ex.match(/^(.*)\{(.*)\}(.*)$/);
  return [m[1], m[2] || w.w, m[3]];
}
/* 단어는 가나로 읽힌다 — 한자로 주면 中(なか)를 ちゅう 로 읽는 일이 생긴다 */
const wordSound = w => w.w === 'は' ? 'わ' : kana(w.w);   // 조사 は 는 わ 로 읽는다
const sayWord = w => { const dev = () => say(wordSound(w)); w.v ? VOX.play([w.v + 'w'], dev) : dev(); };
/* 빈칸 앞의 글. 단위는 앞의 숫자도 가나로 읽힌다 — 二重(ふたえ)를 にえ 로 읽는 일이 없게 */
const before = (w, a) => plain(w.pos === '단위' ? a.replace(/\[[^\[\]|]+\|([^\[\]|]+)\]$/, '$1') : a);
function saySentence(w, full) {
  const [a, b, c] = split(w), dev = () => say(before(w, a) + (full ? kana(b) : 'なになに') + plain(c));
  w.v ? VOX.play([w.v + (full ? 's' : 'q')], dev) : dev();
}

/* ── 카드 ── */
/* 「외움」 단추의 글자는 카드 · 리스트 · 일무따가 모두 이것을 쓴다. 색은 style.css 의 [aria-pressed] */
function knowText(on) { return on ? '외움 ✓' : '외움'; }
const quizWords = () => kind() === 'read' ? words().filter(w => w.w.includes('[')) : words();   // 가나뿐인 단어는 읽기를 묻지 않는다

/* 상용한자의 하루 분량은 그날 학습하는 한자(daySet)의 단어에서 빈칸 · 읽기 각 QUIZ_DAY 개다. unit 을 고르면 분량 없이 그 unit 을 푼다. 다른 단계에는 분량이 없다 */
const reviewing = () => level === 'joyo' && step === 'review';   // 상용한자는 복습을 퀴즈에 섞지 않고 따로 푼다
const bySet = () => level === 'joyo' && !unit() && !onlyMarks && step !== 'review';
const inUnit = w => !unit() || w.g.unit === unit();
/* 단어 복습은 빈칸 · 읽기를 합쳐 하루 REV_DAY 개. 날이 오래 지난 것부터, 같은 날이면 두 퀴즈에서 번갈아 고른다. 남은 것은 다음 날로 넘어간다
   day.review = { d: 날, plan: 오늘 하기로 정한 것(퀴즈 종류 + 단어), more: 「더 하기」로 늘린 개수 }. 하는 도중에 목록이 바뀌지 않게 한 번 정하면 그대로 둔다 */
const REV_DAY = 100;
function allDue() {
  const seenDay = {};
  return ['blank', 'read'].flatMap(k => WORDS.joyo.filter(w => BOOKS[k].known.has(w.id) && BOOKS[k].rev[w.id]?.d <= today())
    .map(w => { const d = BOOKS[k].rev[w.id].d, c = k + d; return { k, w, d, key: k + ' ' + w.id, i: seenDay[c] = (seenDay[c] || 0) + 1 }; }));
}
function revPlan(due = allDue()) {
  const l = read('day.review', null), r = l?.d === today() ? l : { d: today(), plan: [], more: 0 }, room = REV_DAY + r.more - r.plan.length;
  if (room > 0) {
    const on = new Set(r.plan), add = due.filter(x => !on.has(x.key)).sort((a, b) => a.d - b.d || a.i - b.i).slice(0, room);
    if (add.length) { r.plan.push(...add.map(x => x.key)); write('day.review', r); }
  }
  return r;
}
const planDue = () => { const due = allDue(), on = new Set(revPlan(due).plan); return due.filter(x => on.has(x.key)); };
/* 틀린 단어는 하루 100개와 상관없이 바로 나온다. day.review.miss = 오늘 복습에 나온 틀린 단어 */
const missNow = () => [...miss].map(key => { const i = key.indexOf(' '), k = key.slice(0, i), w = BY[key.slice(i + 1)]; return { k, w, key }; }).filter(x => x.w && missed(x.k, x.w.id));
function revList() {                                   // 오늘 복습할 것 모두(이미 한 것까지)
  const r = revPlan(), old = r.miss || [], add = missNow().map(x => x.key).filter(x => !old.includes(x));
  if (add.length) { r.miss = [...old, ...add]; write('day.review', r); }
  return r;
}
const todayDue = () => [...missNow(), ...planDue()].filter(x => inUnit(x.w));
const backlog = () => allDue().length - planDue().length;   // 오늘 몫에 들지 않아 밀린 단어
const dueMiss = () => missNow().filter(x => x.k === kind() && inUnit(x.w)).length;
const dueIn = k => todayDue().filter(x => x.k === k).length;
let lateOn = false;                                    // 지난 학습에서 못 푼 단어를 푸는 중
const dayKey = () => `day.${level}.${kind()}`;
function dayLog() {
  const r = read(dayKey(), null);
  return r && r.d === today() ? { ...r, ids: r.ids.filter(id => cur().known.has(id)) } : { d: today(), ids: [] };
}
/* 오늘 퀴즈에서 푼 단어 — 틀려도 진도에 센다. 맞힌 것은 dayLog, 틀린 것까지는 day.tried = { d: 날, ids: ['단계 퀴즈종류 단어'] }. 같은 단어는 하루에 한 번만 센다 */
const triedAll = () => { const r = read('day.tried', null); return r?.d === today() ? r.ids : []; };
function wentToday(lv, k) {
  const r = read(`day.${lv}.${k}`, null), p = `${lv} ${k} `;
  return new Set([...(r?.d === today() ? r.ids.filter(id => BOOKS[k].known.has(id)) : []), ...triedAll().filter(x => x.startsWith(p)).map(x => x.slice(p.length))]);
}
const lifeLog = () => { const r = read('day.lifek', null); return r?.d === today() ? r.ids : []; };   // 생활표현에서 오늘 「외움」을 누른 것
function pool() {
  const all = quizWords().filter(w => !onlyMarks || marks.has(w.id)), todo = w => !cur().known.has(w.id) && (onlyMarks || !missed(kind(), w.id));   // 상용한자에서 틀린 단어는 복습으로 넘어갔다
  const fresh = (bySet() ? lateOn ? latePick() : planWords(kind()) : all).filter(todo);
  if (reviewing()) { const on = new Set(todayDue().filter(x => x.k === kind()).map(x => x.w)); return all.filter(w => on.has(w)); }
  return level === 'joyo' ? fresh : [...fresh, ...all.filter(w => due(w.id))];
}
/* 지나온 문제. trail = 앞쪽(< 로 돌아간다), ahead = 뒤로 돌아갔을 때 뒤쪽에 둔 문제(ahead[i] 는 deck[i + 1] 과 짝). 보기와 고른 답을 그대로 둔다.
   left(leftOnce) = 푼 뒤 한 번 떠난 것 — 다시 지나가도 채점하거나 뒤에 또 넣지 않는다 */
let trail = [], ahead = [], leftOnce = false, stale = false;   // stale = 리스트에서 외움 · 책갈피 · 급수를 바꿔 문제를 다시 골라야 한다
function leave() {
  const w = deck.shift(); if (!w) return null;
  if (picked && !leftOnce && (level !== 'joyo' || reviewing() || onlyMarks) && (!cur().known.has(w.id) || due(w.id))) putBack(w);   // 상용한자 퀴즈는 한 번씩만 묻는다
  return { w, opts, picked, left: !!picked };
}
function show(t) { ({ opts, picked, left: leftOnce } = t); if (deck[0] !== t.w) deck.unshift(t.w); }
function next() {
  const me = leave(); if (me) trail.push(me);
  if (ahead.length) show(ahead.shift());
  else {
    if (!deck.length) { ahead = trail.filter(t => !t.picked); trail = trail.filter(t => t.picked); deck = ahead.map(t => t.w); }   // 끝까지 가면 건너뛴 문제가 다시 나온다
    ahead.length ? show(ahead.shift()) : ask();
  }
  hush(); render(); scrollTo(0, 0);
}
function back() {
  if (!trail.length) return;
  const me = leave(); if (me) { deck.unshift(me.w); ahead.unshift(me); }
  const t = trail.pop(); deck.unshift(t.w); show(t);
  hush(); render(); scrollTo(0, 0);
}
function deal(keep) {
  if (level === 'ilm') return;
  const last = deck[0];
  trail = keep ? [...trail, last && { w: last, opts, picked, left: true }, ...ahead].filter(t => t?.picked) : []; ahead = []; stale = false;
  dealt = today(); hanDeck = shuffle(hanDue()); hanOpen = false;
  deck = mixUp(pool()); if (reviewing()) deck = [...deck.filter(w => missed(kind(), w.id)), ...deck.filter(w => !missed(kind(), w.id))];   // 복습은 틀린 단어부터
  if (level === 'joyo' && !reviewing()) deck = [...deck.filter(w => han.has(w.g.kanji)), ...deck.filter(w => !han.has(w.g.kanji))];   // unit 을 골라 풀 때도 「외움」을 누른 한자의 단어부터
  if (deck.length > 1 && deck[0] === last && (level !== 'joyo' || han.has(last.g.kanji) === han.has(deck[1].g.kanji))) putBack(deck.shift());
  ask();
}
function ask() {
  picked = null; opts = []; leftOnce = false;
  const w = deck[0]; if (!w) return;
  opts = kind() === 'read' ? readOpts(w) : blankOpts(w);
}
function blankOpts(w) {
  // 보기: 같은 한자의 단어(시험필수는 같은 급수 · 같은 품사)를 먼저 쓴다. 문법상 둘 다 답이 되는 짝(大きい · 大きな)과 뜻이 같은 말은 뺀다
  const seen = new Set([plain(w.w)]);
  const near = o => (o.lv !== w.lv ? 8 : 0) + (o.g.jlpt !== w.g.jlpt ? 4 : 0) + (w.g.kanji ? (o.g === w.g ? 0 : 2) : (o.pos === w.pos ? 0 : 2));
  const senses = s => s.replace(/\([^)]*\)/g, '').split(/[,;]/).map(x => x.trim()).filter(Boolean);
  const mine = new Set(senses(w.ko));
  const others = shuffle(Object.values(BY)).sort((a, b) => near(a) - near(b)).filter(o => {
    const p = plain(o.w);
    if (seen.has(p) || w.not?.includes(p) || o.not?.includes(plain(w.w)) || senses(o.ko).some(s => mine.has(s)) || (w.w.includes('[') && stem(o.w) === stem(w.w))) return false;
    seen.add(p); return true;
  });
  return shuffle([w, ...others.slice(0, 3)].map(o => ({ id: o.id, text: plain(o.w), subs: [kana(o.w), o.ko] })));
}

/* ── 읽기 보기 만들기: JLPT 처럼 탁음 · 장음 · 촉음만 다른 읽기와 같은 한자의 다른 읽기를 섞는다 ── */
const PAIRS = ['かが', 'きぎ', 'くぐ', 'けげ', 'こご', 'さざ', 'しじ', 'すず', 'せぜ', 'そぞ', 'ただ', 'てで', 'とど', 'はば', 'ひび', 'ふぶ', 'へべ', 'ほぼ'];
const FLIP = {}; for (const [a, b] of PAIRS) { FLIP[a] = b; FLIP[b] = a; }
const O_ROW = 'おこごそぞとどのほぼぽもよろょゅうくぐすずつぬふぶぷむゆる', E_ROW = 'えけげせぜてでねへべぺめれ';
function twist(r) {
  const out = new Set(), at = (i, n, x) => out.add(r.slice(0, i) + x + r.slice(i + n));
  for (let i = 0; i < r.length; i++) {
    const c = r[i], p = r[i - 1] || '';
    if (FLIP[c]) at(i, 1, FLIP[c]);
    if (c === 'ょ') at(i, 1, 'ゅ');
    if (c === 'ゅ') at(i, 1, 'ょ');
    if (c === 'っ') at(i, 1, '');
    if (c === 'う' && O_ROW.includes(p) && p) at(i, 1, '');
    if (c === 'い' && E_ROW.includes(p) && p) at(i, 1, '');
    if ('ょゅこそとのほもよろ'.includes(c) && !'うっん'.includes(r[i + 1] || '_') && r.length > 1) at(i + 1, 0, 'う');
  }
  return [...out].filter(x => x && !/^[んっ]/.test(x));
}
const HOMO = {}, SOUNDS = {};                          // 같은 표기의 다른 읽기(답이 될 수 있어 뺀다) · 한 글자 한자의 여러 읽기
for (const w of Object.values(BY)) {
  (HOMO[plain(w.w)] ??= new Set()).add(kana(w.w));
  for (const [, k, r] of w.w.matchAll(RUBY)) if (k.length === 1) (SOUNDS[k] ??= new Set()).add(r);
}
const ODD = /っ($|[^かきくけこさしすせそたちつてとぱぴぷぺぽ])/;     // 일본어에 없는 소리
function readCands(w) {
  const right = kana(w.w), parts = [...w.w.matchAll(RUBY)], near = new Set(), swap = new Set(), tail = new Set();
  const put = (set, m, x) => set.add(kana(w.w.slice(0, m.index) + x + w.w.slice(m.index + m[0].length)));
  for (const m of parts) {
    for (const x of twist(m[2])) put(near, m, x);
    for (const x of SOUNDS[m[1]] || []) put(swap, m, x);
  }
  const end = w.w.match(/[^\]]*$/)[0];
  if (end) for (const o of WORDS[w.lv]) if (o.w.includes('[') && o.w.endsWith(']' + end)) tail.add(kana(o.w));
  const no = new Set([right, ...HOMO[plain(w.w)], ...(w.alt || [])]);
  return [near, swap, tail].map(s => [...s].filter(x => !no.has(x) && !ODD.test(x)));
}
const alike = (a, b) => {
  let p = 0, q = 0;
  while (p < a.length && a[p] === b[p]) p++;
  while (q < a.length && a[a.length - 1 - q] === b[b.length - 1 - q]) q++;
  return p + q - Math.abs(a.length - b.length);
};
function readOpts(w) {
  const right = kana(w.w), [near, swap, tail] = readCands(w).map(shuffle), got = [];
  const take = (list, n) => { for (const x of list) if (n > 0 && got.length < 3 && !got.includes(x)) { got.push(x); n--; } };
  take(swap, 1); take(near, 2); take(tail, 1); take(near, 3); take(swap, 3); take(tail, 3);
  if (got.length < 3) {                                // 짧은 읽기 — 앞뒤 소리가 닮은 다른 단어로 채운다
    const no = new Set([right, ...HOMO[plain(w.w)], ...(w.alt || [])]);
    take(shuffle(WORDS[w.lv].filter(o => o.w.includes('[') && !no.has(kana(o.w)))).map(o => kana(o.w))
      .sort((a, b) => alike(b, right) - alike(a, right)), 3);
  }
  return shuffle([{ id: w.id, text: right, subs: [plain(w.w)] }, ...got.map((x, i) => ({ id: 'x' + i, text: x, subs: [] }))]);
}

function answer(id) {
  if (picked) return;
  picked = id;
  const w = deck[0], b = cur(), again = b.known.has(w.id);
  if (w.g.unit && !seen.has(w.id)) { seen.add(w.id); write('seen', [...seen]); }
  const quiz = (!again || w.lv === 'life') && !reviewing(), first = quiz && !wentToday(level, kind()).has(w.id);
  if (first) { write('day.tried', { d: today(), ids: [...triedAll(), `${level} ${kind()} ${w.id}`] }); track(level + b.suffix); }
  if (id === w.id) {
    const s = again ? (b.rev[w.id]?.s ?? 0) + 1 : 0;
    learn(b, w.id, s);
    if (quiz) { const log = dayLog(); if (!log.ids.includes(w.id)) log.ids.push(w.id); write(dayKey(), log); }
    else track('rev');
  } else {
    if (again) forget(b, w.id);
    if (level === 'joyo') { miss.add(kind() + ' ' + w.id); saveMiss(); if (reviewing()) revList(); }
  }
  if (quiz) markDay();
  render(); $('.go')?.focus({ preventScroll: true });
  if (w.v || window.speechSynthesis && (!pickVoice() || voice)) saySentence(w, true);   // 답을 고르면 문장 전체를 읽는다. 음성이 없는 기기에서는 조용히 넘어간다
}
const typeCls = { '음': 't-on', '훈': 't-kun', '예외': 't-ex' };
const typeName = { '음': '음독', '훈': '훈독', '예외': '예외' };
const soundBtn = (act, id, label) => `<button class="icon" data-act="${act}" data-id="${id}" aria-label="${label}">${ICON.sound}</button>`;
const markBtn = w => `<button class="icon ${marks.has(w.id) ? 'on' : ''}" data-act="mark" data-id="${w.id}" aria-pressed="${marks.has(w.id)}" aria-label="책갈피">${ICON.mark}</button>`;
const readings = g => [
  g.on?.length ? `<span class="t-on">음</span> <span lang="ja">${g.on.join(' / ')}</span>` : '',
  g.kun?.length ? `<span class="t-kun">훈</span> <span lang="ja">${g.kun.join(' / ')}</span>` : ''
].filter(Boolean).join('<br>');

/* 두 사람의 대화는 말하는 사람마다 줄을 바꾼다 */
const talk = s => s.replace(/」「/g, '」<br>「');

/* ── 상용한자 학습 ── 한자 한 자를 크게 보고 뜻 · 음 · 훈을 외운다.
   한 세트 = 번호 순서대로 10자. 그 한자의 단어에서 고르게 뽑은 것(planWords)이 그날의 빈칸 · 읽기 퀴즈다.
   joyo.set = { d: 세트를 편 날, ks: 세트의 한자, add: 그날 더 학습한 한자, old: 어제 다 못 마친 세트에서 외워 둔 한자, done: 세트를 다 학습한 날(아직이면 0), upto: 「더 풀기」로 늘린 퀴즈 개수 { blank, read } }
   · 날이 바뀌면 아직 「외움」을 누르지 않은 한자로 새로 10자를 편다. 오늘 개수는 늘 0 에서 시작한다
   · 어제 세트를 다 학습했으면 퀴즈가 남았어도 넘어간다. 남은 단어는 「지난 한자의 남은 단어」로 모인다
   · 다 학습하지 못했으면 어제 외워 둔 한자(old)의 남은 퀴즈도 오늘 퀴즈에 이어서 나온다
   han = 학습한 한자, day.han = { d: 날, ids: 오늘 학습한 한자 } */
const STUDY_DAY = 10, STUDY_MORE = 5, QUIZ_DAY = 10, QUIZ_MORE = 10;
let step = ['quiz', 'review'].includes(read('step', '')) ? read('step', '') : 'study', han = new Set(read('han', [])), hanNow = '', hanAgain = false;
/* 한자 복습 — hanrev = { 한자: { s: 통과한 횟수, d: 다시 볼 날 } }. 단어와 같이 3 · 7 · 30일 뒤에 묻고, 하루 100개에는 넣지 않는다 */
const hanRev = read('hanrev', {});
{ let n = 0; for (const k of han) if (!hanRev[k]) hanRev[k] = { s: 0, d: today() + STEPS[0] + Math.floor(n++ / 10) }; if (n) write('hanrev', hanRev); }   // 복습이 생기기 전에 학습한 한자
let hanMode = !!read('hanmode', false), hanDeck = [], hanOpen = false;
const hanDue = () => JPN.joyo.groups.filter(g => han.has(g.kanji) && hanRev[g.kanji]?.d <= today() && (!unit() || g.unit === unit()));
const studying = () => level === 'joyo' && step === 'study';
function hanLog() { const r = read('day.han', null); return r?.d === today() ? { d: r.d, ids: r.ids.filter(k => han.has(k)) } : { d: today(), ids: [] }; }
function daySet() {
  const t = today(), old = read('joyo.set', null), left = (n, skip = []) => JPN.joyo.groups.map(g => g.kanji).filter(k => !han.has(k) && !skip.includes(k)).slice(0, n);
  let s = old && { ...old };
  const now = hanLog().ids, got = s ? [...s.ks, ...s.add].filter(k => han.has(k)) : now;
  // d 는 12-29 에 생겼다. d 가 없는 세트는 오늘 외우지 않은 한자가 외움으로 들어 있으면 지난날의 것이다
  if (!s || !s.ks.length || (s.d ? s.d < t : s.done ? s.done < t : got.some(k => !now.includes(k)))) {
    const mine = got.filter(k => now.includes(k)), ks = mine.slice(0, STUDY_DAY);
    s = { ks: [...ks, ...left(STUDY_DAY - ks.length)], add: mine.slice(STUDY_DAY), old: s && !s.done ? got.filter(k => !now.includes(k)) : [], done: 0 };
  }
  s.d ??= t;
  s.done = s.ks.length && s.ks.every(k => han.has(k)) ? s.done || t : 0;
  if (JSON.stringify(s) !== JSON.stringify(old)) write('joyo.set', s);
  return s;
}
const setGroups = () => { const s = daySet(), on = new Set([...s.ks, ...s.add]); return JPN.joyo.groups.filter(g => on.has(g.kanji)); };
const asks = (k, w) => k !== 'read' || w.w.includes('[');
const quizGroups = () => { const s = daySet(), on = new Set([...s.ks, ...s.add, ...(s.old || [])]); return JPN.joyo.groups.filter(g => on.has(g.kanji) && han.has(g.kanji)); };   // 「외움」을 누른 한자만 퀴즈에 나온다
const setWords = k => quizGroups().flatMap(g => g.words).filter(w => asks(k, w));
const lateWords = () => { const on = new Set(quizGroups()); return WORDS.joyo.filter(w => han.has(w.g.kanji) && !on.has(w.g) && asks(kind(), w)); };
/* 한자마다 고르게 n 개를 뽑는다. 이미 외웠거나 틀려서 복습으로 간 단어를 먼저 세고, 지금까지 적게 뽑힌 한자부터 하나씩 더한다.
   한자 안의 순서: 별표 단어 → 음 · 훈 · 예외가 번갈아. 다른 한자에도 있는 같은 단어는 한 번만 앞에 두고 나머지는 맨 뒤로 보낸다 */
function spread(groups, k, n) {
  const b = BOOKS[k], went = w => b.known.has(w.id) || missed(k, w.id), first = {}, on = [];
  for (const w of groups.flatMap(g => g.words)) if (!first[w.w] || w.star && !first[w.w].star) first[w.w] = w;
  const rows = groups.map(g => {
    const rest = g.words.filter(w => asks(k, w)), line = [], types = {}, cost = w => (first[w.w] === w ? 0 : 1e4) + (w.star ? 0 : 1e2) + (types[w.type] || 0);
    while (rest.length) { const w = rest.reduce((x, y) => cost(y) < cost(x) ? y : x); rest.splice(rest.indexOf(w), 1); types[w.type] = (types[w.type] || 0) + 1; line.push(w); }
    const got = line.filter(went); on.push(...got);
    return { n: got.length, left: line.filter(w => !went(w)) };
  });
  while (on.length < n) {
    const r = rows.filter(x => x.left.length).reduce((x, y) => x && x.n <= y.n ? x : y, null); if (!r) break;
    on.push(r.left.shift()); r.n++;
  }
  return on;
}
/* 오늘 전에 이미 푼 단어(early)는 하루 분량(QUIZ_DAY)에 넣지 않는다 */
const early = k => { const now = wentToday('joyo', k); return setWords(k).filter(w => (BOOKS[k].known.has(w.id) || missed(k, w.id)) && !now.has(w.id)).length; };
const planWords = k => spread(quizGroups(), k, early(k) + Math.max(QUIZ_DAY, daySet().upto?.[k] || 0));
const latePick = () => { const gs = [...new Set(lateWords().map(w => w.g))], k = kind(), un = w => !BOOKS[k].known.has(w.id) && !missed(k, w.id); return spread(gs, k, lateWords().filter(w => !un(w)).length + QUIZ_MORE).filter(un); };
const quizDone = k => { const went = wentToday('joyo', k); return went.size >= QUIZ_DAY || setWords(k).every(w => BOOKS[k].known.has(w.id) || missed(k, w.id) || went.has(w.id)); };
/* 오늘 학습과 두 퀴즈의 하루 분량을 모두 마쳤으면 하루 기록에 적는다 (달력의 ✓) */
function markDay() {
  if (!daySet().done || !quizDone('blank') || !quizDone('read')) return;
  const l = read('log', {}); (l[today()] ??= {}).joyoAll = 1; write('log', l);
}
/* 학습 화면의 카드 — 오늘 세트, unit 을 골랐으면 그 unit 전체 */
let againSet = [];                                     // 「한자 다시보기」로 보는 한자. 누를 때 정하고 보는 동안 그대로 둔다
const studySet = () => hanAgain ? againSet : level === 'joyo' && unit() ? JPN.joyo.groups.filter(inPick) : setGroups();
function learnHan(k, fromList) {
  const set = studySet(), log = hanLog(), off = han.has(k);
  off ? han.delete(k) : han.add(k);
  if (off) delete hanRev[k]; else hanRev[k] = { s: 0, d: today() + STEPS[0] };
  write('hanrev', hanRev);
  log.ids = log.ids.filter(x => x !== k); if (!off) log.ids.push(k);
  write('han', [...han]); write('day.han', log);
  const s = daySet();                                    // 세트 밖의 한자를 카드로 학습하면 오늘 분량에 더한다. 리스트에서 표시한 것은 더하지 않는다
  if (!s.ks.includes(k)) { s.add = s.add.filter(x => x !== k); if (!off && !fromList) s.add.push(k); write('joyo.set', s); }
  const l = read('log', {}); (l[today()] ??= {}).han = log.ids.length; write('log', l); markDay();
  if (off || fromList) return;
  const i = set.findIndex(g => g.kanji === k), rest = [...set.slice(i + 1), ...set.slice(0, i)];
  hanNow = (hanAgain ? set[i + 1] : rest.find(g => !han.has(g.kanji)))?.kanji || '';
  if (!hanNow) hanAgain = false;
}
const sayHan = (g, k) => { const dev = () => say(...g[k].map(s => s.replace(/[()～-]/g, ''))), v = g['v' + k]; v ? VOX.play(v.map(x => x + 'r'), dev) : dev(); };
/* 카드의 단어와 이야기는 card.js. 단어 하나 = [한자, 그 한자 묶음에서의 차례, 급수, 별표] 또는 [단어, 뜻, 급수, 별표, 소리 이름] */
const cardOf = g => window.CARD?.[g.kanji] || { on: [], kun: [], w: [], sp: [], s: [] };
const cardWord = ([a, b, n, s, v]) => { const w = typeof b === 'number' ? JPN.joyo.groups.find(g => g.kanji === a).words[b] : { w: a, ko: b }; return { w: w.w, ko: w.ko, v: w.v || v || '', star: n >= 4 || !!s || !!w.star }; };
const brief = s => s.replace(/\([^)]*\)/g, '').split(/[,;]/)[0].trim() || s;
/* 읽기 옆의 필수 단어 둘 — 한 줄에 나란히 */
const eg = (g, k) => cardOf(g)[k]?.length ? `<p class="eg">${cardOf(g)[k].map(cardWord).map(w => `<span><b lang="ja">${ruby(w.w)}</b>${brief(w.ko)}</span>`).join('')}</p>` : '';
/* 「더 많은 단어」와 「재밌는 이야기」는 닫아 두고, 누른 것만 편다. 다른 한자로 가면 다시 닫힌다 */
let told = { k: '', on: [] };
const TALES = { word: '더 많은 단어', story: '재밌는 이야기' }, STORY_ORDER = ['유래', '이름', '지명', '표현', '읽기', '구별'];
function tales(g) {
  const c = cardOf(g), words = l => `<ul class="wl">${l.map(cardWord).map(w => `<li><i>${w.star ? '⭐' : ''}</i><b lang="ja">${ruby(w.w)}</b><span>${w.ko}</span>${w.star ? `<button class="icon" data-act="saycard" data-v="${w.v}" data-id="${kana(w.w).replace('～', '')}" aria-label="${plain(w.w)} 듣기">${ICON.sound}</button>` : ''}</li>`).join('')}</ul>`;
  const body = {
    word: c.w.map(([ty, r, l]) => `<h4 class="${typeCls[ty]}"><span lang="ja">${r}</span>${/ん$/.test(r) ? '으로' : '로'} 읽는 단어</h4>${words(l)}`).join('') + (c.sp.length ? `<h4 class="t-ex">특이하게 읽는 단어</h4>${words(c.sp)}` : ''),
    story: STORY_ORDER.flatMap(t => (c.s || []).filter(x => x[0] === t)).map(([t, w, s]) => `<div class="tale"><b lang="ja">${ruby(w)}</b> <small>${t}</small><p>${ruby(s)}</p></div>`).join('')
  };
  const has = Object.keys(TALES).filter(t => body[t]), on = told.k === g.kanji ? told.on : [];
  return has.length ? `<div class="talebar">${has.map(t => `<button data-act="tale" data-v="${t}" data-id="${g.kanji}" aria-expanded="${on.includes(t)}">${TALES[t]}<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9.500l6 6 6-6"/></svg></button>`).join('')}</div>${has.filter(t => on.includes(t)).map(t => `<section class="tales">${body[t]}</section>`).join('')}` : '';
}
function yomi(g) {
  const line = (k, name, cls) => g[k]?.length ? `<div class="yomi"><span class="${cls}">${name}</span><p lang="ja">${g[k].map(x => `<span>${x.replace(/\((.*?)\)/g, '<i>$1</i>')}</span>`).join('')}</p>${eg(g, k)}<button class="icon" data-act="sayhan" data-v="${k}" data-id="${g.kanji}" aria-label="${name} 듣기">${ICON.sound}</button></div>` : '';
  return line('on', '음독', 't-on') + line('kun', '훈독', 't-kun') + tales(g);
}
/* 상용한자 화면의 맨 위 — 왼쪽은 하루 목표에 견준 오늘 개수(넘으면 무지개, 계속 센다), 오른쪽은 지금 보는 unit 에서 외운 개수 */
const STEP = { study: '학습', quiz: '퀴즈', review: '복습' };
function topBar(n, goal, u, what) {
  u = unit() || u || setGroups().at(-1)?.unit || 1;
  const all = what === 'han' ? [...new Set(UNITS[u].map(w => w.g))] : UNITS[u].filter(w => asks(what, w)), on = all.filter(x => what === 'han' ? han.has(x.kanji) : BOOKS[what].known.has(x.id)).length, tail = what === 'han' ? '자' : '';
  return `<div class="bar"><h2 class="mode">${STEP[step]}</h2><span class="gap"></span><span class="meta today">오늘 <b>${n}</b> / ${goal}${tail}</span><span class="meta today">unit${u} <b>${on}</b> / ${all.length}${tail}</span></div>
    <div class="gauge ${n > goal ? 'over' : ''}"><i style="width:${goal ? Math.min(100, n / goal * 100) : 0}%"></i></div>${unitPick()}`;
}
/* 오늘 한 것만 센다. 학습은 오늘 「외움」을 누른 한자, 퀴즈는 오늘 푼 단어(틀린 것도). 진도 화면의 「오늘」과 같은 숫자다 */
const didHan = () => hanLog().ids.length;
const didQuiz = k => wentToday('joyo', k).size;
const hanPassed = () => { const l = read('day.hanrev', null); return l?.d === today() ? l.ids : []; };   // 오늘 복습에서 통과한 한자
/* 복습 칸의 빈칸 · 읽기 · 한자 고르기 */
const revSeg = () => `<div class="seg" role="group" aria-label="복습 종류">${[['han', '한자', hanDue().length], ['blank', '빈칸', dueIn('blank')], ['read', '읽기', dueIn('read')]].map(([k, n, c]) =>
  `<button data-act="mode" data-v="${k}" aria-pressed="${k === (hanMode ? 'han' : kind())}">${n} ${c}</button>`).join('')}</div>`;
/* 복습을 마친 화면 — 남은 다른 복습, 그것도 없으면 밀린 단어를 더 하는 단추 */
function revEnd() {
  const now = hanMode ? 'han' : kind(), left = [['han', '한자', hanDue().length], ['blank', '빈칸', dueIn('blank')], ['read', '읽기', dueIn('read')]].filter(x => x[0] !== now && x[2]);
  const more = backlog();
  return left.map(([k, n, c], i) => `<button class="${i ? 'pill' : 'go more'}" data-act="mode" data-v="${k}">${n} 복습 ${c}개 하기</button>`).join('')
    + (more && !dueIn('blank') && !dueIn('read') ? `<button class="pill" data-act="revmore">밀린 단어 ${more}개 중 ${Math.min(REV_DAY, more)}개 더 하기</button>` : '')
    || '<button class="pill" data-act="step" data-v="quiz">퀴즈로 가기</button>';
}
function hanReview() {
  const g = hanDeck[0], done = JPN.joyo.groups.filter(x => inUnit({ g: x }) && hanPassed().includes(x.kanji) && !hanDeck.includes(x)).length, bar = `${topBar(done, done + hanDeck.length, g?.unit, 'han')}<div class="bar">${revSeg()}</div>`;
  if (!g) return bar + `<div class="empty"><h2>지금 복습할 한자가 없습니다</h2><p>학습한 한자는 3일, 7일, 30일 뒤에 여기에 나옵니다.</p>${revEnd()}</div>`;
  return bar + `<section class="card study"><div class="hanja" lang="ja">${g.kanji}</div>${hanOpen ? `<h2>${g.hunum}</h2>${yomi(g)}` : '<button class="veil hanveil" data-act="hanopen">뜻과 읽기 보기</button>'}</section>
    ${hanOpen ? '<div class="deck two"><button class="know hango" data-act="hancheck" data-v="0">몰랐음</button><button class="know hango" data-act="hancheck" data-v="1">알고 있음</button></div>' : ''}`;
}
/* 퀴즈 맨 아래 — < 앞 문제, 가운데 다음(풀기 전에는 건너뛰기), > 뒤 문제. 일무따 퀴즈도 같이 쓴다 */
const turnBar = (done, canBack, prev, next) => `<div class="turn ${done ? 'on' : ''}"><button class="icon" ${prev} ${canBack ? '' : 'disabled'} aria-label="앞 문제">${arrow('M14.500 6l-6 6 6 6')}</button><button class="go ${done ? '' : 'quiet'}" ${next}>${done ? '다음' : '건너뛰기'}</button><button class="icon" ${next} aria-label="뒤 문제">${arrow('M9.500 6l6 6-6 6')}</button></div>`;
const arrow = d => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>`;
function studyView() {
  const set = studySet(), n = set.filter(g => han.has(g.kanji)).length, all = JPN.joyo.groups, free = unit(), got = all.filter(g => han.has(g.kanji)).length;
  const now = set.find(x => x.kanji === hanNow) || set.find(x => !han.has(x.kanji)) || set.at(-1), bar = `${topBar(didHan(), STUDY_DAY, now?.unit, 'han')}${free && grade() ? `<div class="bar"><span class="gap"></span>${gradePick()}</div>` : ''}`;
  if (n === set.length && !hanAgain) return bar + `<div class="empty"><h2>${!set.length ? free ? '여기에 해당하는 한자가 없습니다' : '한자를 모두 학습했습니다' : free ? `${unitName(free)} 한자를 모두 학습했습니다` : '오늘 학습을 마쳤습니다'}</h2>
    <p lang="ja" class="hanlist">${set.map(g => g.kanji).join(' ')}</p><button class="go more" data-act="step" data-v="quiz">퀴즈 풀기</button>
    <div class="ends">${n ? `<button data-act="hanagain">${arrow('M19 12H5M11 6l-6 6 6 6')}한자 다시보기</button>` : ''}<span class="gap"></span>${!free && got < all.length ? `<button data-act="hanmore">${Math.min(STUDY_MORE, all.length - got)}자 더 학습하기${arrow('M5 12h14M13 6l6 6-6 6')}</button>` : ''}</div></div>`;
  const g = set.find(x => x.kanji === hanNow) || (hanAgain ? set[0] : set.find(x => !han.has(x.kanji))); hanNow = g.kanji;
  const move = (v, label, d) => `<button class="icon" data-act="hanmove" data-v="${v}" aria-label="${label}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg></button>`;
  return bar + `<section class="card study">${hanAgain ? `<p class="meta">${set.indexOf(g) + 1} / ${set.length}</p>` : ''}<div class="hanja" lang="ja">${g.kanji}</div><h2>${g.hunum}</h2>
      ${yomi(g)}</section>
    <div class="deck">${move(-1, '앞 한자', 'M14.500 6l-6 6 6 6')}<button class="know hango" data-act="han" data-id="${g.kanji}" aria-pressed="${han.has(g.kanji)}">${knowText(han.has(g.kanji))}</button>${move(1, '다음 한자', 'M9.500 6l6 6-6 6')}</div>`;
}

function cardView() {
  if (studying()) return studyView();
  if (LIFE.on()) return LIFE.card();
  if (reviewing() && hanMode) return hanReview();
  if (!WORDS[level].length) return `<div class="empty"><h2>${JPN[level].name} 단어가 아직 없습니다</h2><p>캡처나 PDF를 라임에게 주면<br>이 단계에 퀴즈가 생깁니다.</p></div>`;
  const all = quizWords(), w = deck[0], kn = all.filter(x => cur().known.has(x.id)).length;
  const rv = reviewing(), left = rv ? [...new Set([...deck, ...trail.filter(t => !t.picked).map(t => t.w)])].filter(x => !cur().known.has(x.id) || due(x.id)).length : level === 'joyo' ? 0 : all.filter(x => due(x.id)).length, set = bySet() ? planWords(kind()) : null, got = set ? set.filter(x => cur().known.has(x.id)).length : 0;
  const seg = (v, n) => `<button data-act="mode" data-v="${v}" aria-pressed="${mode === v}">${n}</button>`;
  const joyoTop = () => {
    if (!rv) return topBar(didQuiz(kind()), QUIZ_DAY, w?.g.unit, kind());
    const r = revList(), plan = r.plan, extra = r.miss || [], mine = l => [...new Set([...l, ...extra])].filter(x => x.startsWith(kind() + ' ')).map(x => BY[x.slice(kind().length + 1)]).filter(x => x && inUnit(x)).length;
    return topBar(Math.max(0, mine(plan) - left), mine(plan.slice(0, REV_DAY)) || mine(plan), w?.g.unit, kind());   // 「더 하기」로 늘린 몫은 초과로 센다
  };
  const bar = `${level === 'joyo' ? joyoTop() : level === 'life' ? LIFE.top(wentToday(level, kind()).size + '문제', left ? `<span class="meta today">복습 <b>${left}</b></span>` : '') : `<div class="stat"><span>오늘 <b>${wentToday(level, kind()).size}</b>개</span>${left ? `<span>복습 <b>${left}</b></span>` : ''}<span class="r">외움 <b>${kn}</b> / ${all.length}</span></div>`}
    <div class="bar">${rv ? revSeg() : canRead() ? `<div class="seg" role="group" aria-label="퀴즈 종류">${seg('blank', '빈칸')}${seg('read', '읽기')}</div>` : ''}<span class="gap"></span>${set || rv ? '' : gradePick()}
    ${rv ? '' : `<button class="pill" data-act="onlymarks" aria-pressed="${onlyMarks}">책갈피만</button>`}
    <button class="pill" data-act="shuffle">${ICON.mix}셔플</button></div>`;
  if (!w) {
    const end = (h, p, b) => bar + `<div class="empty"><h2>${h}</h2><p>${p}</p>${b}${trail.length ? `<div class="ends"><button data-act="back">${arrow('M19 12H5M11 6l-6 6 6 6')}앞 문제 보기</button></div>` : ''}</div>`;
    if (!all.length) return end('여기에 해당하는 단어가 없습니다', '위에서 unit이나 급수를 바꿔 주세요.', '');
    if (rv) {
      const days = all.map(x => cur().known.has(x.id) && cur().rev[x.id]?.d || 0).filter(d => d > today()), over = backlog();
      return end(revList().plan.length || revList().miss?.length ? '오늘 복습을 마쳤습니다' : '지금 복습할 단어가 없습니다', over ? `밀린 단어 ${over}개는 내일부터 오래된 것 먼저 나옵니다.` : days.length ? `다음 복습은 ${Math.min(...days) - today()}일 뒤에 나옵니다.` : '퀴즈에서 틀린 단어는 바로, 맞힌 단어는 다음 날 여기에 나옵니다.', revEnd());
    }
    if (onlyMarks && !all.some(x => marks.has(x.id))) return end('책갈피한 단어가 없습니다', '카드 오른쪽 위 책갈피를 누르면 여기에 모입니다.', '<button class="pill" data-act="onlymarks">전체 단어로 풀기</button>');
    const bad = level === 'joyo' && !onlyMarks ? dueMiss() : 0, redo = c => bad ? `<button class="${c}" data-act="redo">틀린 단어 ${bad}개 복습하기</button>` : '';
    if (set && kn < all.length) {
      const rest = daySet().ks.filter(k => !han.has(k)).length, late = lateWords().filter(x => !cur().known.has(x.id) && !missed(kind(), x.id)).length, more = setWords(kind()).length - set.length;
      return end(quizGroups().length ? rest ? '외운 한자의 퀴즈를 마쳤습니다' : '오늘 퀴즈를 마쳤습니다' : '아직 퀴즈에 나올 한자가 없습니다', !quizGroups().length ? '학습에서 「외움」을 누른 한자의 단어가 나옵니다.' : rest ? `학습할 한자가 ${rest}자 남았습니다. 「외움」을 누르면 그 한자의 퀴즈가 이어서 나옵니다.` : '내일은 새 한자 10자와 그 퀴즈가 나옵니다.',
        `${rest ? '<button class="go more" data-act="step" data-v="study">학습하기</button>' : ''}${redo(rest ? 'pill' : 'go more')}${more ? `<button class="${rest || bad ? 'pill' : 'go more'}" data-act="quizmore">${Math.min(QUIZ_MORE, more)}개 더 풀기</button>` : ''}${late ? `<button class="pill" data-act="late">지난 한자의 남은 단어 ${late}개 중 ${Math.min(QUIZ_MORE, late)}개 풀기</button>` : ''}`);
    }
    if (bad) return end('퀴즈를 모두 풀었습니다', '틀린 단어는 복습에서 맞히면 외움이 됩니다.', redo('go more'));
    return end(`${onlyMarks ? '책갈피한 단어를' : unit() ? unitName(unit()) + ' 단어를' : '이 단계의 단어를'} 모두 외웠습니다`, '복습할 날이 되면 퀴즈에 다시 나옵니다.', '<button class="pill" data-act="seeknown">외운 단어 보기</button>');
  }
  const [a, b, c] = split(w), ok = picked === w.id, reading = kind() === 'read';
  const slot = picked ? `<span class="hit ${ok ? 'ok' : 'no'}">${ruby(b)}</span>`
    : reading ? `<span class="target">${plain(b)}</span>`
    : '<span class="cells" role="img" aria-label="빈칸"><i></i><i></i><i></i></span>';
  const tag = due(w.id) && !picked ? '<span class="tag">복습</span>' : '';
  return bar + `<section class="card">
    <div class="top"><span class="ask">${reading ? `<span class="big" lang="ja">${plain(w.w)}</span> <small>${w.ko}</small>` : w.ko} ${tag}</span>${markBtn(w)}</div>
    <p class="sent" lang="ja">${talk(ruby(a))}${slot}${talk(ruby(c))}</p>
    <div class="row"><p>${talk(w.exko)}</p>${soundBtn('saysent', w.id, '예문 듣기')}</div>
    ${picked ? `<div class="answer">${w.g.kanji ? `<div class="kan" lang="ja"><span>${w.g.kanji}</span></div>` : ''}
      <div><span class="w" lang="ja">${ruby(w.w)}</span>${w.type ? ` <span class="meta ${typeCls[w.type]}">${typeName[w.type]}</span>` : ''}
      <div class="meta">${w.g.hunum || w.g.title || ''}${w.tip ? `<br>${ruby(w.tip)}` : ''}<br>${readings(w.g)}</div></div>
      ${soundBtn('sayword', w.id, '단어 듣기')}</div>` : ''}
  </section>
  <div class="opts">${opts.map(o => `<button lang="ja" data-act="pick" data-id="${o.id}" ${picked ? 'disabled' : ''}
    class="${picked ? (o.id === w.id ? 'right' : o.id === picked ? 'wrong' : '') : ''}"><span>${o.text}</span>${picked ? o.subs.filter(x => x !== o.text).map(x => `<small>${x}</small>`).join('') : ''}</button>`).join('')}</div>
  ${turnBar(picked, trail.length, 'data-act="back"', 'data-act="next"')}`;
}

/* ── 리스트 ── */
const FILTERS = { all: ['전체', () => true], todo: ['못 외움', w => !known.has(w.id)], known: ['외운 단어', w => known.has(w.id)], marks: ['책갈피', w => marks.has(w.id)] };
const listSeg = () => level === 'joyo' && step === 'quiz' ? `<div class="seg" role="group" aria-label="리스트 종류">${[['', '문장'], ['word', '단어']].map(([v, n]) => `<button data-act="listof" data-v="${v}" aria-pressed="${wordList === !!v}">${n}</button>`).join('')}</div>` : '';
/* 지금 퀴즈의 단어 — 오늘 푼 것 → 지나온 것 → 남은 것. 카드에서 나오는 차례와 같다. unit 을 골랐거나 「책갈피만」이면 이미 외운 것도 뒤에 붙인다 */
function quizOrder() {
  const k = kind(), p = `joyo ${k} `, went = [...new Set([...triedAll().filter(x => x.startsWith(p)).map(x => x.slice(p.length)), ...wentToday('joyo', k)])].map(id => BY[id]).filter(Boolean);
  const now = [...trail.map(t => t.w), ...deck], all = bySet() ? lateOn ? now : planWords(k) : quizWords().filter(w => !onlyMarks || marks.has(w.id)), on = new Set(all);
  return [...new Set([...went.filter(w => on.has(w)), ...now, ...(bySet() ? [] : all)])];
}
/* 문장 이어 듣기 — 처음부터 끝까지. 멈추면 그 자리에서 다시 잇는다 */
const LINE = (() => {
  let list = [], at = 0, on = false, run = 0, timer = 0, held = null;
  const text = w => { const [a, b, c] = split(w); return before(w, a) + kana(b) + plain(c); };
  function device(w, then) {                            // 소리 파일이 없거나 못 받으면 기기 음성
    if (!canSpeak()) return stop();
    const u = held = new SpeechSynthesisUtterance(text(w)); u.lang = 'ja-JP'; u.rate = .9; if (voice) u.voice = voice;
    u.onend = then; u.onerror = () => stop(); speechSynthesis.speak(u);
  }
  function go(i) {
    at = i; const w = list[i], me = ++run;
    const then = () => {
      if (me !== run) return; track('heard');
      if (i + 1 >= list.length) { stop(); at = 0; paint(); return toast('끝까지 들었습니다'); }
      if (document.hidden) go(i + 1); else timer = setTimeout(() => me === run && go(i + 1), 700);   // 화면이 꺼져 있으면 틈을 두지 않는다 — iPhone 이 멈춰 세운다
    };
    w.v ? VOX.one(w.v + 's', 1, then, () => me === run && device(w, then)) : device(w, then);
    VOX.near(near()); paint(true); info(w);
  }
  function info(w) {
    if (!('mediaSession' in navigator)) return;
    navigator.mediaSession.metadata = new MediaMetadata({ title: text(w), artist: w.exko, album: '상용한자 퀴즈', artwork: [{ src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png' }] });
    navigator.mediaSession.playbackState = 'playing';
  }
  function start(i = at) { if (!list[i]) return; hush(); on = true; go(i); }
  function stop() { if (!on) return; on = false; run++; clearTimeout(timer); VOX.stop(); window.speechSynthesis && speechSynthesis.cancel(); if ('mediaSession' in navigator) navigator.mediaSession.playbackState = 'paused'; paint(); }
  function move(d) { const i = Math.max(0, Math.min(list.length - 1, at + d)); if (on) return start(i); at = i; paint(true); }
  function set(l) { const w = list[at]; list = l; at = Math.max(0, list.indexOf(w)); }
  const near = () => list.slice(at, at + 5).filter(w => w.v).map(w => w.v + 's');
  function paint(follow) {
    const b = $('#lineplay'); if (!b) return;
    b.innerHTML = on ? arrow('M8.500 5.500v13M15.500 5.500v13') : arrow('M8 5.500v13l10.500-6.500z'); b.setAttribute('aria-label', on ? '멈추기' : '처음부터 끝까지 이어 듣기');
    $('#linecount').innerHTML = `<b>${at + 1}</b> / ${list.length}`;
    document.querySelectorAll('.item.now').forEach(e => e.classList.remove('now'));
    const row = document.querySelectorAll('#rows .item')[at]; if (!row || !on && !at && !follow) return;
    row.classList.add('now'); if (follow) row.scrollIntoView({ block: 'center', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  }
  return { set, start, stop, move, near, paint, toggle: () => on ? stop() : start() };
})();
function lineView() {
  const seg = (v, n) => `<button data-act="mode" data-v="${v}" aria-pressed="${kind() === v}">${n}</button>`;
  return `${topBar(didQuiz(kind()), QUIZ_DAY, deck[0]?.g.unit, kind())}
    <div class="bar">${listSeg()}<div class="seg" role="group" aria-label="퀴즈 종류">${seg('blank', '빈칸')}${seg('read', '읽기')}</div><span class="gap"></span>${bySet() ? '' : gradePick()}<button class="pill" data-act="onlymarks" aria-pressed="${onlyMarks}">책갈피만</button></div><div id="rows"></div>`;
}
function fillLines() {
  const l = quizOrder(); LINE.set(l);
  $('#rows').innerHTML = l.length ? `<section class="group lines">${l.map(w => { const [a, b, c] = split(w);
    return `<div class="item"><div class="line"><button class="open" data-act="linefrom" data-id="${w.id}" aria-label="여기부터 이어 듣기: ${plain(a + b + c)}"><span class="sent" lang="ja">${talk(ruby(a))}<b>${ruby(b)}</b>${talk(ruby(c))}</span><span class="ko">${talk(w.exko)}</span></button>${soundBtn('sayfull', w.id, '이 문장 듣기')}${markBtn(w)}</div></div>`; }).join('')}</section>
    <div class="deck player"><span class="meta today" id="linecount"></span><button class="icon" data-act="linemove" data-v="-1" aria-label="앞 문장">${arrow('M18 6v12l-8.500-6zM6.500 6v12')}</button><button class="big" id="lineplay" data-act="lineplay"></button><button class="icon" data-act="linemove" data-v="1" aria-label="다음 문장">${arrow('M6 6v12l8.500-6zM17.500 6v12')}</button><span class="side"></span></div>`
    : onlyMarks ? '<div class="empty"><h2>책갈피한 문장이 없습니다</h2><p>문장 오른쪽 책갈피를 누르면 여기에 모입니다.</p></div>'
    : bySet() ? '<div class="empty"><h2>아직 퀴즈에 나올 한자가 없습니다</h2><p>학습에서 「외움」을 누른 한자의 문장이 나옵니다.</p><button class="go more" data-act="step" data-v="study">학습하기</button></div>' : '<div class="empty"><p>여기에 해당하는 문장이 없습니다.</p></div>';
  LINE.paint();
}
function listView() {
  if (quizList()) return lineView();
  return `<input class="search" id="q" type="search" placeholder="한자, 읽기, 뜻 검색" aria-label="검색" autocomplete="off">
    ${unitPick()}${listSeg() ? `<div class="bar">${listSeg()}</div>` : ''}<div class="chips" id="chips"></div><div id="rows"></div>`;
}
function fillList() {
  if (quizList()) return fillLines();
  $('#chips').innerHTML = gradePick() + Object.entries(FILTERS).map(([k, [n, f]]) =>
    `<button class="pill" data-act="filter" data-v="${k}" aria-pressed="${filter === k}">${n} ${words().filter(f).length}</button>`).join('');
  const q = hira(query);
  const html = JPN[level].groups.map(g => {
    if (!inPick(g)) return '';
    const ws = g.words.filter(w => FILTERS[filter][1](w) && w.hay.includes(q));
    if (!ws.length) return '';
    return `<section class="group"><h2>${g.kanji ? `<span class="kan" lang="ja"><span>${g.kanji}</span></span>` : ''}<span>${g.hunum || g.title}<span class="meta">${readings(g)}</span></span>${level === 'joyo' ? `<button class="know" data-act="hanlist" data-id="${g.kanji}" aria-pressed="${han.has(g.kanji)}" aria-label="한자 ${g.kanji} 외움">${knowText(han.has(g.kanji))}</button>` : ''}</h2>
      ${ws.map(w => {
        const [a, b, c] = split(w), op = opened.has(w.id);
        return `<div class="item"><div class="line">
          <button class="open" data-act="open" data-id="${w.id}" aria-expanded="${op}"><span class="w" lang="ja">${ruby(w.w)}</span><span class="ko">${w.type ? `<span class="${typeCls[w.type]}">${w.type}</span> ` : ''}${w.ko}${BOOKS.read.known.has(w.id) ? ' <span class="readok">읽기 ✓</span>' : ''}</span></button>
          ${soundBtn('sayword', w.id, '단어 듣기')}${markBtn(w)}
          <button class="know" data-act="know" data-id="${w.id}" aria-pressed="${known.has(w.id)}">${knowText(known.has(w.id))}</button></div>
          ${op ? `<div class="exa"><div class="row"><span class="sent" lang="ja">${ruby(a)}<b>${ruby(b)}</b>${ruby(c)}</span>${soundBtn('sayfull', w.id, '예문 듣기')}</div><p class="ko">${w.exko}</p>${w.tip ? `<p class="ko">${ruby(w.tip)}</p>` : ''}</div>` : ''}</div>`;
      }).join('')}</section>`;
  }).join('');
  $('#rows').innerHTML = html || `<div class="empty"><p>${!WORDS[level].length ? `${JPN[level].name} 단어가 아직 없습니다.` : query ? '검색 결과가 없습니다.' : '여기에 해당하는 단어가 없습니다.'}</p></div>`;
}

/* ── 그리기 · 누르기 ── */
function render() {
  $('#levels').innerHTML = ['joyo', 'ilm', 'life', 'exam'].filter(shown).map(l => {
    const on = l === level && view !== 'stat';
    return MENU[l] ? `<button data-act="menu" data-v="${l}" class="droptab" aria-haspopup="true" aria-expanded="${menuOf === l}" aria-controls="ilmmenu" aria-pressed="${on}">${l === 'ilm' ? '일무따' : JPN[l].name}<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9.500l6 6 6-6"/></svg></button>`
      : `<button data-act="level" data-v="${l}" aria-pressed="${on}">${JPN[l].name}</button>`;
  }).join('');
  document.querySelectorAll('nav button').forEach(b => b.setAttribute('aria-pressed', b.dataset.v === view));
  if (view === 'stat') return STAT.draw();
  if (level === 'ilm') return ILM.draw();
  $('#main').innerHTML = view === 'card' ? cardView() : listView();
  if (view === 'list') { if ($('#q')) $('#q').value = query; fillList(); if (quizList()) VOX.near(LINE.near()); } else VOX.near(nearSounds());
}
/* 지금 화면과 바로 다음에 나올 소리 */
function nearSounds() {
  if (studying() || reviewing() && hanMode) { const g = JPN.joyo.groups.find(x => x.kanji === hanNow); const c = g && told.k === g.kanji && told.on.includes('word') ? cardOf(g) : null;
    return [...['on', 'kun'].flatMap(k => g?.['v' + k] || []).map(v => v + 'r'), ...(c ? [...c.w.flatMap(x => x[2]), ...c.sp].map(cardWord).filter(w => w.star && w.v).map(w => w.v + 'w') : [])]; }
  if (LIFE.on()) return LIFE.near();
  return deck.slice(0, 6).filter(w => w.v).flatMap(w => [w.v + 's', w.v + 'w', w.v + 'q']);
}
/* 「상용한자」 · 「일무따」 · 「생활표현」 탭을 누르면 아래로 열리는 상자. 세 탭이 한 상자를 같이 쓴다 */
let menuOf = '';                                       // 지금 상자를 연 탭
const MENU = {                                         // act = 고르면 부르는 것, now = 지금 고른 것
  joyo: { act: 'step', all: () => STEP, now: () => view === 'card' ? step : '' },
  ilm: { act: 'enter', all: () => ILM.kinds(), now: () => ILM.now() },
  life: { act: 'lifestep', all: () => LIFE.KIND, now: () => view === 'card' ? LIFE.now() : '' }
};
const dropTab = l => $(`.droptab[data-v=${l}]`);
function shutMenu() { $('#ilmmenu').hidden = true; if (menuOf) dropTab(menuOf)?.setAttribute('aria-expanded', 'false'); menuOf = ''; }
function openMenu(l) {
  shutMenu(); menuOf = l;
  const m = $('#ilmmenu'), t = dropTab(l), joyo = l === 'joyo', me = MENU[l], here = level !== l || view === 'stat' ? '' : me.now(), due = joyo ? todayDue().length + hanDue().length : 0;
  m.dataset.of = l; m.setAttribute('aria-label', `${l === 'ilm' ? '일무따' : JPN[l].name}에서 볼 것`);
  m.innerHTML = Object.entries(me.all()).map(([k, n]) => `<button data-act="${me.act}" data-v="${k}" ${k === here ? 'aria-current="true"' : ''}><span>${n}${k === 'review' && due ? ` <small>${due}</small>` : ''}</span>${k === here ? '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.500l4.500 4.500L19 7.500"/></svg>' : ''}</button>`).join('');
  m.hidden = false; t.setAttribute('aria-expanded', 'true');
  const h = m.offsetParent.getBoundingClientRect(), r = t.getBoundingClientRect();
  m.style.left = Math.max(12, Math.min(h.width - 12 - m.offsetWidth, r.left - h.left + r.width / 2 - m.offsetWidth / 2)) + 'px'; m.style.top = r.bottom - h.top + 6 + 'px';
}
function paintTheme() {
  const dark = document.documentElement.dataset.theme === 'dark', b = $('#theme');
  b.innerHTML = dark ? ICON.sun : ICON.moon;
  b.setAttribute('aria-label', dark ? '라이트 모드로' : '다크 모드로');
  $('meta[name=theme-color]').content = dark ? '#111A21' : '#E8EEF0';
}
let tt;
function toast(m) { const t = $('#toast'); t.textContent = m; t.classList.add('show'); clearTimeout(tt); tt = setTimeout(() => t.classList.remove('show'), 2600); }

const ACT = {
  grade() {
    const all = ['', ...grades(level)];
    write('grade.' + level, all[(all.indexOf(grade()) + 1) % all.length]); hush();
    onCard() ? (deal(), render()) : (stale = true, fillList());
  },
  step(v) {                                             // 메뉴에서 고르면 다른 탭 · 리스트 · 진도 화면에서도 그 카드로 간다
    shutMenu(); if (level !== 'joyo') { ILM.stop(); ILM.enter(); level = 'joyo'; write('level', level); query = ''; }
    if (view !== 'card') { if (view === 'list') ILM.toView('card'); view = 'card'; write('view', view); }
    step = v; write('step', v); if (v === 'review') onlyMarks = false; hanAgain = lateOn = false; hush(); if (v !== 'study') deal(); render(); scrollTo(0, 0); },
  han(v, id) { const off = han.has(id); hush(); learnHan(id); render(); if (!off) scrollTo(0, 0); },
  tale(v, id) { const on = told.k === id ? told.on : []; told = { k: id, on: on.includes(v) ? on.filter(x => x !== v) : [...on, v] }; const y = scrollY; render(); scrollTo(0, y); $(`[data-act=tale][data-v=${v}]`)?.focus({ preventScroll: true }); },
  hanlist(v, id) { learnHan(id, true); stale = true; fillList(); },    // 리스트에서 한자의 외움을 켜고 끈다
  hanmove(v) { const s = studySet(), i = s.findIndex(g => g.kanji === hanNow); hanNow = s[(i + +v + s.length) % s.length].kanji; hush(); render(); scrollTo(0, 0); },
  hanagain() {                                         // 오늘 분량이면 그 한자가 든 unit 에서 지금까지 학습한 한자 전부
    const us = new Set(studySet().map(g => g.unit)); againSet = unit() ? studySet() : JPN.joyo.groups.filter(g => us.has(g.unit) && han.has(g.kanji));
    hanAgain = true; hanNow = ''; render(); scrollTo(0, 0);
  },
  hanmore() {
    const s = daySet(), on = [...s.ks, ...s.add];
    s.add.push(...JPN.joyo.groups.map(g => g.kanji).filter(k => !han.has(k) && !on.includes(k)).slice(0, STUDY_MORE)); write('joyo.set', s); hanNow = ''; render();
  },
  redo() { hanMode = false; write('hanmode', false); ACT.step('review'); },   // 방금 틀린 단어를 복습으로
  quizmore() { const s = daySet(), k = kind(); s.upto = { ...s.upto, [k]: planWords(k).length - early(k) + QUIZ_MORE }; write('joyo.set', s); lateOn = false; deal(true); render(); scrollTo(0, 0); },   // 오늘 한자의 다른 단어를 더 푼다
  late() { lateOn = true; deal(); render(); scrollTo(0, 0); },
  hanopen() { hanOpen = true; render(); },
  hancheck(v) {                                       // 알고 있으면 다음 차례로, 몰랐으면 처음부터 — 오늘 뒤에서 다시 나온다
    const g = hanDeck.shift(), r = hanRev[g.kanji], n = +v ? r.s + 1 : -1;
    hanRev[g.kanji] = n < 0 ? { s: -1, d: today() } : n < STEPS.length ? { s: n, d: today() + STEPS[n] } : { s: n };
    write('hanrev', hanRev); if (n < 0) hanDeck.push(g); else { track('rev'); write('day.hanrev', { d: today(), ids: [...new Set([...hanPassed(), g.kanji])] }); }
    hush(); hanOpen = false; render(); scrollTo(0, 0);
  },
  revmore() { const l = revPlan(); l.more += REV_DAY; write('day.review', l); deal(); if (!dueIn(kind())) ACT.mode(kind() === 'read' ? 'blank' : 'read'); else { hanMode = false; write('hanmode', false); render(); } scrollTo(0, 0); },
  sayhan(v, id) { const g = JPN.joyo.groups.find(x => x.kanji === id); if (g) sayHan(g, v); },
  units: openUnits, unitshut: () => unitSheet.close(),
  unit(v) { unitSheet.close(); lateOn = hanAgain = false; hanNow = ''; write('unit', +v); hush(); deal(); render(); scrollTo(0, 0); },
  theme() { const d = document.documentElement.dataset; d.theme = d.theme === 'dark' ? 'light' : 'dark'; write('theme', d.theme); paintTheme(); },
  ilm: (v, id) => ILM.act(v, id),
  stat: (v, id) => STAT.act(v, id),
  exammode() {
    examMode = !examMode; write('exammode', examMode);
    if (!shown(level)) { level = LEVELS[0]; write('level', level); query = ''; deal(); }
    const y = scrollY; render(); scrollTo(0, y); toast(examMode ? '시험모드입니다. 시험필수가 나옵니다' : '기초모드입니다. 시험필수를 숨겼습니다');
  },
  menu(v) { menuOf === v ? shutMenu() : openMenu(v); },
  enter(k) {                                          // 상자에서 고르면 그 화면으로. 퀴즈는 카드 뷰에만 있다
    shutMenu();
    if (view === 'stat') view = read('view', 'card') === 'list' ? 'list' : 'card';
    if (k === 'quiz' && view !== 'card') { view = 'card'; write('view', view); }
    if (level !== 'ilm') { hush(); query = ''; ILM.enter(); level = 'ilm'; write('level', level); }
    ILM.pick(k); render(); scrollTo(0, 0);
  },
  lifestep(v) {                                         // 생활표현의 듣기 · 퀴즈
    shutMenu(); if (level !== 'life') { ILM.stop(); ILM.enter(); level = 'life'; write('level', level); query = ''; }
    if (view !== 'card') { if (view === 'list') ILM.toView('card'); view = 'card'; write('view', view); }
    hush(); LIFE.pick(v); deal(); render(); scrollTo(0, 0);
  },
  life: (v, id) => LIFE.act(v, id),
  level(v) {
    if (view === 'stat') { view = read('view', 'card') === 'list' ? 'list' : 'card'; if (v === level) { deal(); render(); return scrollTo(0, 0); } }   // 진도 화면에서 탭을 누르면 그 탭으로
    if (v === level) return; ILM.stop(); ILM.enter(); level = v; write('level', v); query = ''; hush(); deal(); render(); scrollTo(0, 0);
  },
  view(v, id) {
    if (v === view && !id) return;
    if (v === 'list') wordList = id === 'word';
    view = v; hush(); ILM.toView(v); if (v === 'stat') STAT.enter(); else write('view', v);
    if (v === 'card' && !(level === 'joyo' && step === 'quiz' && dealt === today() && !stale)) deal();                          // 리스트에서 바꾼 외움 · 책갈피를 반영. 상용한자 퀴즈는 바꾼 것이 없으면 보던 문제로 돌아온다
    render(); scrollTo(0, 0);
  },
  listof(v) { hush(); wordList = !!v; if (!wordList && stale) deal(); render(); scrollTo(0, 0); },   // 리스트의 문장 · 단어
  lineplay: () => LINE.toggle(), linemove: v => LINE.move(+v), linefrom: (v, id) => LINE.start(quizOrder().findIndex(w => w.id === id)),
  shuffle() { hush(); deal(true); render(); if (deck.length) toast(`남은 ${deck.length}개를 섞었습니다`); },
  onlymarks() { onlyMarks = !onlyMarks; hush(); deal(); render(); },
  seeknown() { filter = 'known'; ACT.view('list', 'word'); },
  next, back, pick: (v, id) => answer(id),
  filter(v) { filter = v; fillList(); },
  open(v, id) { opened.has(id) ? opened.delete(id) : opened.add(id); fillList(); },
  mark(v, id) { flip(marks, 'marks', id); if (view === 'list' && onlyMarks) stale = true; view === 'list' ? fillList() : render(); },
  know(v, id) { if (view === 'list') stale = true;
                                       // 리스트의 외움은 빈칸 · 읽기를 함께 바꾼다
    const off = known.has(id);
    for (const b of Object.values(BOOKS)) off ? forget(b, id) : b.known.has(id) || (b.suffix && !BY[id].w.includes('[')) || learn(b, id);
    if (BY[id].lv === 'life') {                          // 생활표현은 오늘 「외움」을 누른 것도 센다. 취소하면 뺀다
      const ids = lifeLog().filter(x => x !== id); if (!off) ids.push(id);
      write('day.lifek', { d: today(), ids }); const l = read('log', {}); (l[today()] ??= {}).lifek = ids.length; write('log', l);
    }
    markDay(); view === 'list' ? fillList() : render();
  },
  mode(v) { lateOn = false; hanMode = v === 'han'; write('hanmode', hanMode); if (!hanMode) { mode = v; write('mode', v); } hush(); deal(); render(); },
  sayword: (v, id) => sayWord(BY[id]),
  saycard: (v, id) => { const dev = () => say(id); v ? VOX.play([v + 'w'], dev) : dev(); },
  sayfull: (v, id) => saySentence(BY[id], true),
  saysent: (v, id) => saySentence(BY[id], !!picked)    // 풀기 전에는 답 자리를 「なになに」로 읽는다
};
document.addEventListener('click', e => {
  const b = e.target.closest('[data-act]');
  if (!$('#ilmmenu').hidden && !e.target.closest('#ilmmenu, .droptab')) { shutMenu(); if (!b) return; }
  if (b && !b.disabled) ACT[b.dataset.act](b.dataset.v, b.dataset.id);
});
document.addEventListener('keydown', e => { if (e.key === 'Escape' && !$('#ilmmenu').hidden) { const t = dropTab(menuOf); shutMenu(); t?.focus(); } });
document.addEventListener('input', e => { if (e.target.id === 'q') { if (level === 'ilm') return ILM.search(e.target.value); query = e.target.value; fillList(); } });

/* 앱을 켜 둔 채 날이 바뀌면 새 하루 분량과 복습을 편다 */
document.addEventListener('visibilitychange', () => {
  if (!document.hidden && view === 'stat') return render();
  if (!document.hidden && dealt !== today() && (onCard() || level === 'ilm')) { if (quizList()) hush(); deal(); dealt = today(); render(); }
});

const ILM = makeILM(), STAT = makeSTAT(), LIFE = makeLIFE(); lifeStop = LIFE.stop;
/* 하루 기록이 생기기 전에 남은 오늘 분량을 한 번 옮긴다 */
if (!read('log', null)) {
  const l = {};
  for (const lv of LEVELS) for (const [k, s] of [['blank', ''], ['read', 'R']]) { const r = read(`day.${lv}.${k}`, null); if (r?.ids?.length) (l[r.d] ??= {})[lv + s] = r.ids.length; }
  write('log', l);
}
if (!read('joyo.set', null)) write('unit', 0);           // 하루 분량이 학습 기준으로 바뀐 날, 오늘 분량 화면에서 시작한다
deal(); render(); paintTheme();
/* 홈 화면 앱은 다시 열어도 새로고침되지 않는다 — 열 때마다 새 버전을 확인하고, 있으면 한 번 새로 읽는다 */
if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === '127.0.0.1')) {
  const had = !!navigator.serviceWorker.controller;
  let done = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (had && !done) { done = true; location.reload(); } });
  navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).then(reg => {
    document.addEventListener('visibilitychange', () => { if (!document.hidden) reg.update().catch(() => {}); });
  });
}
