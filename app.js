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
const known = new Set(read('known', []));
const marks = new Set(read('marks', []));
const flip = (set, key, id, on = !set.has(id)) => { on ? set.add(id) : set.delete(id); write(key, [...set]); };

let level = read('level', LEVELS[0]); if (!JPN[level]) level = LEVELS[0];
let view = read('view', 'card') === 'list' ? 'list' : 'card';
let onlyMarks = false, filter = 'all', query = '';
let deck = [], opts = [], picked = null;
const opened = new Set();

/* 급수(N3 · N2 · N1)가 섞인 단계에서만 급수를 고른다 */
const grades = lv => [...new Set(JPN[lv].groups.map(g => g.jlpt).filter(Boolean))];
const grade = () => { const g = read('grade.' + level, ''); return grades(level).includes(g) ? g : ''; };
const words = () => { const g = grade(); return g ? WORDS[level].filter(w => w.g.jlpt === g) : WORDS[level]; };
const gradePick = () => grades(level).length < 2 ? '' :
  `<button class="pill" data-act="grade" aria-pressed="${!!grade()}" aria-label="급수 바꾸기, 지금 ${grade() || '전체'}">${grade() || '전체 급수'}</button>`;

const shuffle = a => {
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
};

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
function say(...parts) {
  if (!window.speechSynthesis) return toast('이 브라우저는 소리를 지원하지 않습니다');
  if (pickVoice() && !voice) return toast('기기에 일본어 음성이 없습니다. 설정에서 내려받아 주세요');
  speechSynthesis.cancel();
  for (const p of parts.filter(p => /[^\s。、！？]/.test(p))) {
    const u = new SpeechSynthesisUtterance(p);
    u.lang = 'ja-JP'; u.rate = 0.9; if (voice) u.voice = voice;
    speechSynthesis.speak(u);
  }
}
const hush = () => window.speechSynthesis && speechSynthesis.cancel();

/* 예문을 앞 · 빈칸에 들어갈 말 · 뒤로 나눈다. {} 은 단어 그대로, {…} 은 활용한 모양 */
function split(w) {
  const m = w.ex.match(/^(.*)\{(.*)\}(.*)$/);
  return [m[1], m[2] || w.w, m[3]];
}
/* 단어는 가나로 읽힌다 — 한자로 주면 中(なか)를 ちゅう 로 읽는 일이 생긴다 */
const sayWord = w => say(kana(w.w));
function saySentence(w, full) {
  const [a, b, c] = split(w);
  full ? say(plain(a) + kana(b) + plain(c)) : say(plain(a), plain(c));
}

/* ── 카드 ── */
const pool = () => words().filter(w => !known.has(w.id) && (!onlyMarks || marks.has(w.id)));
function deal() {
  const last = deck[0];
  deck = shuffle(pool());
  if (deck.length > 1 && deck[0] === last) deck.push(deck.shift());
  ask();
}
function ask() {
  picked = null; opts = [];
  const w = deck[0]; if (!w) return;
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
  opts = shuffle([w, ...others.slice(0, 3)]);
}
function answer(id) {
  if (picked) return;
  picked = id;
  if (id === deck[0].id) flip(known, 'known', id, true);
  render(); $('.go')?.focus({ preventScroll: true });
}
function next() {
  const w = deck.shift();
  if (w && !known.has(w.id)) deck.push(w);
  hush(); ask(); render(); scrollTo(0, 0);
}

const typeCls = { '음': 't-on', '훈': 't-kun', '예외': 't-ex' };
const typeName = { '음': '음독', '훈': '훈독', '예외': '예외' };
const soundBtn = (act, id, label) => `<button class="icon" data-act="${act}" data-id="${id}" aria-label="${label}">${ICON.sound}</button>`;
const markBtn = w => `<button class="icon ${marks.has(w.id) ? 'on' : ''}" data-act="mark" data-id="${w.id}" aria-pressed="${marks.has(w.id)}" aria-label="책갈피">${ICON.mark}</button>`;
const readings = g => [
  g.on?.length ? `<span class="t-on">음</span> <span lang="ja">${g.on.join(' / ')}</span>` : '',
  g.kun?.length ? `<span class="t-kun">훈</span> <span lang="ja">${g.kun.join(' / ')}</span>` : ''
].filter(Boolean).join('<br>');

function cardView() {
  const all = words(), w = deck[0], kn = all.filter(x => known.has(x.id)).length;
  if (!all.length) return `<div class="empty"><h2>${JPN[level].name} 단어가 아직 없습니다</h2><p>캡처나 PDF를 라임에게 주면<br>이 단계에 퀴즈가 생깁니다.</p></div>`;
  const bar = `<div class="bar"><span class="count">외움 <b>${kn}</b> / ${all.length}</span>${gradePick()}
    <button class="pill" data-act="onlymarks" aria-pressed="${onlyMarks}">책갈피만</button>
    <button class="pill" data-act="shuffle">${ICON.mix}셔플</button></div>`;
  if (!w) {
    const none = onlyMarks && !all.some(x => marks.has(x.id));
    return bar + (none
      ? `<div class="empty"><h2>책갈피한 단어가 없습니다</h2><p>카드 오른쪽 위 책갈피를 누르면 여기에 모입니다.</p><button class="pill" data-act="onlymarks">전체 단어로 풀기</button></div>`
      : `<div class="empty"><h2>${onlyMarks ? '책갈피한 단어를' : '이 단계의 단어를'} 모두 외웠습니다</h2><p>리스트에서 「외움」을 다시 누르면 퀴즈에 돌아옵니다.</p><button class="pill" data-act="seeknown">외운 단어 보기</button></div>`);
  }
  const [a, b, c] = split(w), ok = picked === w.id;
  const slot = picked ? `<span class="hit ${ok ? 'ok' : 'no'}">${ruby(b)}</span>`
    : `<span class="cells" role="img" aria-label="빈칸"><i></i><i></i><i></i></span>`;
  return bar + `<section class="card">
    <div class="top"><span class="ask">${w.ko}</span>${markBtn(w)}</div>
    <p class="sent" lang="ja">${ruby(a)}${slot}${ruby(c)}</p>
    <div class="row"><p>${w.exko}</p>${soundBtn('saysent', w.id, '예문 듣기')}</div>
    ${picked ? `<p class="note ${ok ? 'ok' : ''}" role="status">${ok ? '정답. 외운 단어로 옮겼습니다.' : '오답. 이 단어는 뒤에서 다시 나옵니다.'}</p>` : ''}
    ${picked ? `<div class="answer">${w.g.kanji ? `<div class="kan" lang="ja"><span>${w.g.kanji}</span></div>` : ''}
      <div><span class="w" lang="ja">${ruby(w.w)}</span>${w.type ? ` <span class="meta ${typeCls[w.type]}">${typeName[w.type]}</span>` : ''}
      <div class="meta">${w.g.hunum || w.g.title || ''}<br>${readings(w.g)}</div></div>
      ${soundBtn('sayword', w.id, '단어 듣기')}</div>` : ''}
  </section>
  <div class="opts">${opts.map(o => `<button lang="ja" data-act="pick" data-id="${o.id}" ${picked ? 'disabled' : ''}
    class="${picked ? (o === w ? 'right' : o.id === picked ? 'wrong' : '') : ''}"><span>${plain(o.w)}</span>${picked ? `<small>${kana(o.w)}</small><small lang="ko">${o.ko}</small>` : ''}</button>`).join('')}</div>
  <button class="go ${picked ? '' : 'quiet'}" data-act="next">${picked ? '다음' : '건너뛰기'}</button>`;
}

/* ── 리스트 ── */
const FILTERS = { all: ['전체', () => true], todo: ['못 외움', w => !known.has(w.id)], known: ['외운 단어', w => known.has(w.id)], marks: ['책갈피', w => marks.has(w.id)] };
function listView() {
  return `<input class="search" id="q" type="search" placeholder="한자, 읽기, 뜻 검색" aria-label="검색" autocomplete="off">
    <div class="chips" id="chips"></div><div id="rows"></div>`;
}
function fillList() {
  $('#chips').innerHTML = gradePick() + Object.entries(FILTERS).map(([k, [n, f]]) =>
    `<button class="pill" data-act="filter" data-v="${k}" aria-pressed="${filter === k}">${n} ${words().filter(f).length}</button>`).join('');
  const q = hira(query);
  const html = JPN[level].groups.map(g => {
    if (grade() && g.jlpt !== grade()) return '';
    const ws = g.words.filter(w => FILTERS[filter][1](w) && w.hay.includes(q));
    if (!ws.length) return '';
    return `<section class="group"><h2>${g.kanji ? `<span class="kan" lang="ja"><span>${g.kanji}</span></span>` : ''}<span>${g.hunum || g.title}<span class="meta">${readings(g)}</span></span></h2>
      ${ws.map(w => {
        const [a, b, c] = split(w), op = opened.has(w.id);
        return `<div class="item"><div class="line">
          <button class="open" data-act="open" data-id="${w.id}" aria-expanded="${op}"><span class="w" lang="ja">${ruby(w.w)}</span><span class="ko">${w.type ? `<span class="${typeCls[w.type]}">${w.type}</span> ` : ''}${w.ko}</span></button>
          ${soundBtn('sayword', w.id, '단어 듣기')}${markBtn(w)}
          <button class="know" data-act="know" data-id="${w.id}" aria-pressed="${known.has(w.id)}">외움</button></div>
          ${op ? `<div class="exa"><div class="row"><span class="sent" lang="ja">${ruby(a)}<b>${ruby(b)}</b>${ruby(c)}</span>${soundBtn('sayfull', w.id, '예문 듣기')}</div><p class="ko">${w.exko}</p></div>` : ''}</div>`;
      }).join('')}</section>`;
  }).join('');
  $('#rows').innerHTML = html || `<div class="empty"><p>${!WORDS[level].length ? `${JPN[level].name} 단어가 아직 없습니다.` : query ? '검색 결과가 없습니다.' : '여기에 해당하는 단어가 없습니다.'}</p></div>`;
}

/* ── 그리기 · 누르기 ── */
function render() {
  $('#levels').innerHTML = LEVELS.map(l => `<button data-act="level" data-v="${l}" aria-pressed="${l === level}">${JPN[l].name}</button>`).join('');
  document.querySelectorAll('nav button').forEach(b => b.setAttribute('aria-pressed', b.dataset.v === view));
  $('#main').innerHTML = view === 'card' ? cardView() : listView();
  if (view === 'list') { $('#q').value = query; fillList(); }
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
    view === 'card' ? (deal(), render()) : fillList();
  },
  theme() { const d = document.documentElement.dataset; d.theme = d.theme === 'dark' ? 'light' : 'dark'; write('theme', d.theme); paintTheme(); },
  level(v) { level = v; write('level', v); query = ''; hush(); deal(); render(); scrollTo(0, 0); },
  view(v) {
    if (v === view) return;
    view = v; write('view', v); hush();
    if (v === 'card') deal();                          // 리스트에서 바꾼 외움 · 책갈피를 반영
    render(); scrollTo(0, 0);
  },
  shuffle() { hush(); deal(); render(); if (deck.length) toast(`남은 ${deck.length}개를 섞었습니다`); },
  onlymarks() { onlyMarks = !onlyMarks; deal(); render(); },
  seeknown() { filter = 'known'; ACT.view('list'); },
  next, pick: (v, id) => answer(id),
  filter(v) { filter = v; fillList(); },
  open(v, id) { opened.has(id) ? opened.delete(id) : opened.add(id); fillList(); },
  mark(v, id) { flip(marks, 'marks', id); view === 'list' ? fillList() : render(); },
  know(v, id) { flip(known, 'known', id); fillList(); },
  sayword: (v, id) => sayWord(BY[id]),
  sayfull: (v, id) => saySentence(BY[id], true),
  saysent: (v, id) => saySentence(BY[id], !!picked)    // 풀기 전에는 빈칸을 읽지 않는다
};
document.addEventListener('click', e => {
  const b = e.target.closest('[data-act]');
  if (b && !b.disabled) ACT[b.dataset.act](b.dataset.v, b.dataset.id);
});
document.addEventListener('input', e => { if (e.target.id === 'q') { query = e.target.value; fillList(); } });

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
