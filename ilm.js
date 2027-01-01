'use strict';
/* 일무따 — 책 소리와 문장을 한 장씩. 자료는 ilmutta/book.json, 소리는 과마다 두 벌:
   NN.m4a = 일본어 → 우리말 → 일본어 → 따라 할 시간 / NNj.m4a = 일본어만.
   문장마다 [넘어오는 곳, 문장 시작, 끝](초)이 적혀 있다. 화면 부품(ruby · soundBtn …)은 app.js 것을 쓴다. */
function makeILM() {
  const KIND = { all: '전체', w: '단어', p: '문형', c: '회화' }, SPEED = [1, 0.8, 0.6, 1.2];
  const STORE = 'jpnvoice2', OLD = 'jpnvoice';                              // 소리 보관함. jpn- 으로 시작하면 앱을 고칠 때마다 지워진다. 12-29 에 음량을 키운 새 소리로 바꾸며 이름을 바꿨다. 옛 보관함(OLD)은 새 소리를 받을 때마다 하나씩 비우고, 인터넷이 없을 때만 쓴다
  const I = d => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>`;
  const IC = { play: I('M8 5.500v13l10.500-6.500z'), pause: I('M8.500 5.500v13M15.500 5.500v13'), prev: I('M18 6v12l-8.500-6zM6.500 6v12'), next: I('M6 6v12l8.500-6zM17.500 6v12'),
    down: I('M6 9.500l6 6 6-6'), loop: I('M17 3.500 20 6.500l-3 3M4 12V9.500a3 3 0 0 1 3-3h13M7 20.500 4 17.500l3-3M20 12v2.500a3 3 0 0 1-3 3H4') };
  let book = null, failed = false, LS = [], ALL = [], ID = {};
  let kind = '', voiceMode = '', speed = 1, only = false, hide = false, loop = false, filter = 'all', query = '', openNo = 0;
  let list = [], at = 0;
  const marks = new Set(read('ilm.marks', [])), done = new Set(read('ilm.known', []));
  kind = KIND[read('ilm.kind', 'all')] ? read('ilm.kind', 'all') : 'all';
  voiceMode = read('ilm.voice', 'a') === 'b' ? 'b' : 'a';
  speed = SPEED.includes(read('ilm.speed', 1)) ? read('ilm.speed', 1) : 1;
  hide = !!read('ilm.hide', false);

  /* ── 자료 ── */
  async function load() {
    failed = false;
    try {
      const r = await fetch('ilmutta/book.json'); if (!r.ok) throw 0;
      book = await r.json(); LS = book.lessons;
      for (const l of LS) for (const it of l.items) {
        it.l = l; ID[it.id] = it; ALL.push(it);
        it.hay = hira([plain(it.j), kana(it.j), it.m].join('\n').replace(/[。、？！]/g, ''));
      }
      const last = ID[read('ilm.pos', '')];
      openNo = last ? last.l.no : 1;
      build(last);
      Q = makeQuiz(ALL); if (!RANGE[range] && !LS[range - 1]) range = openNo; if (quiz) deal();
    } catch { failed = true; }
    if (level === 'ilm' || view === 'stat') render();
  }
  function build(keep) {
    const now = keep || list[at];
    list = ALL.filter(it => (kind === 'all' || it.k === kind) && (!only || marks.has(it.id)));
    at = now ? list.indexOf(now) : 0;
    if (at < 0) at = Math.max(0, list.findIndex(it => ALL.indexOf(it) >= ALL.indexOf(now)));
  }
  const cur = () => list[at];
  const head = it => it.k === 'p' ? it.l.pats[it.p] : null;
  const label = it => it.k === 'p' ? `문형 ${it.p + 1}` : it.k === 'w' ? '단어' : it.who ? '회화' : '회화 단어';

  /* ── 퀴즈 ── 문제는 ilmquiz.js 가 만든다. 틀린 문제는 이 판 끝에 다시 나오고 「틀린 문제」에 남는다 */
  const QT = { mix: '섞어서', blank: '빈칸', mean: '뜻 고르기', word: '단어 고르기', hear: '듣기' };
  let Q = null, quiz = !!read('ilm.quiz', false), qt = QT[read('ilm.qt', 'mix')] ? read('ilm.qt', 'mix') : 'mix', range = read('ilm.range', 1);
  let queue = [], item = null, trail = [], ahead = [], q = null, picked = null,   // item = 지금 문제, trail · ahead = < > 로 오가는 지나온 문제
     total = 0, right = 0, first = 0, wrong = [];
  const miss = new Set(read('ilm.miss', []));
  const RANGE = { miss: ['틀린 문제', () => ALL.filter(it => miss.has(it.id))], marks: ['책갈피한 것', () => ALL.filter(it => marks.has(it.id))], all: ['60과 전체', () => ALL] };
  const ROUND = 20, solved = () => read('log', {})[today()]?.ilm || 0;     // 한 판 20문제. 퀴즈에는 하루 분량이 없다
  /* 하루 분량 — 단어 · 문형 · 회화를 가리지 않고 「외움」 3개. 오늘 누른 것만 day.ilm 에 적고, 취소하면 뺀다 */
  const DAILY = 3, todayIds = () => { const r = read('day.ilm', null); return r?.d === today() ? r.ids.filter(id => done.has(id)) : []; };
  const todayTag = () => { const n = todayIds().length; return `<span class="meta today">오늘 외움 <b>${n}</b> / ${DAILY}</span>`; };
  function know(id) {
    const ids = todayIds().filter(x => x !== id); flip(done, 'ilm.known', id); if (done.has(id)) ids.push(id);
    write('day.ilm', { d: today(), ids });
    const l = read('log', {}); (l[today()] ??= {}).ilmk = ids.length; write('log', l);
    if (done.has(id) && ids.length === DAILY) toast(`오늘 분량 ${DAILY}개를 모두 외웠습니다`);
  }
  const okd = new Set(read('ilm.ok', []));               // 한 번에 맞힌 것 — 진도에 세고, 다음 문제에서 뒤로 미룬다
  const inRange = () => RANGE[range] ? RANGE[range][1]() : LS[range - 1].items;
  function deal(list) {
    queue = list || Q.round(inRange(), qt, ROUND, okd).map(([it, t]) => ({ it, t })); total = queue.length; right = first = 0; wrong = []; trail = []; ahead = []; ask();
  }
  function ask() { const n = item = queue.shift() || null; picked = null; q = n ? Object.assign(Q.make(n.it, n.t), { again: n.again }) : null; }
  function show(t) { item = t.item; q = t.q; picked = t.picked; }
  function turn(d) {
    if (d < 0 && !trail.length) return;
    const me = q && { item, q, picked };
    if (d < 0) { if (me) ahead.unshift(me); show(trail.pop()); }
    else {
      if (me) trail.push(me);
      if (!ahead.length && !queue.length) { ahead = trail.filter(t => !t.picked); trail = trail.filter(t => t.picked); }   // 끝까지 가면 건너뛴 문제가 다시 나온다
      ahead.length ? show(ahead.shift()) : ask();
    }
    draw(); scrollTo(0, 0); hear();
  }
  const hear = () => { if (quiz && q?.type === 'hear' && !picked) start(q.it, true); };   // 누른 직후에만 부른다 — 저절로 소리가 나지 않게
  function choose(id) {
    if (picked || !q) return;
    picked = id; const n = item;
    if (!n.again) { right++; track('ilm'); }               // 틀려도 푼 것으로 센다. 다시 나온 문제는 또 세지 않는다
    if (id === Q.answer(q)) { if (!n.again) { first++; miss.delete(n.it.id); okd.add(n.it.id); } }
    else { if (!n.again) wrong.push({ it: n.it, t: n.t }); miss.add(n.it.id); okd.delete(n.it.id); queue.push({ ...n, again: true }); }
    write('ilm.miss', [...miss]); write('ilm.ok', [...okd]); draw(); $('.go')?.focus({ preventScroll: true });
  }

  /* ── 소리 ── */
  const vm = () => quiz && view === 'card' ? 'b' : voiceMode;   // 퀴즈에서는 우리말이 들리면 안 된다
  const au = new Audio(); au.preload = 'auto';
  const urls = new Map();                                // 과 파일 → blob 주소. 지금 과와 다음 과만 들고 있는다
  let src = '', playing = false, single = null, seekTo = null, gone = 0;
  const file = (it, mode = vm()) => !it.l ? '' : `ilmutta/${String(it.l.no).padStart(2, '0')}${mode === 'b' ? 'j' : ''}.m4a`;
  async function fetchVoice(f) {
    const c = window.caches ? await caches.open(STORE).catch(() => null) : null;
    const hit = c && await c.match(f); if (hit) return hit.blob();
    const r = await fetch(f + VER).catch(() => null), was = r?.ok ? null : await oldVoice(f); if (was) return was.blob(); if (!r?.ok) throw 0;
    const copy = r.clone(), b = await r.blob();
    if (c) await c.put(f, copy).then(() => { saved.add(f); dropOld(f); }).catch(() => {});
    return b;
  }
  const VER = '?v=2', oldVoice = f => window.caches ? caches.open(OLD).then(c => c.match(f)).catch(() => null) : null, dropOld = f => caches.open(OLD).then(c => c.delete(f)).catch(() => {});
  const getting = new Map(), had = new Set(), saved = new Set();           // saved = 이 기기에 받아 둔 소리
  if (window.caches) caches.open(STORE).then(c => c.keys()).then(ks => ks.forEach(k => saved.add('ilmutta/' + new URL(k.url).pathname.split('/').pop()))).catch(() => {});
  if (window.caches) caches.has(OLD).then(y => y && caches.open(OLD).then(c => c.keys()).then(ks => ks.length ? ks.forEach(k => had.add('ilmutta/' + new URL(k.url).pathname.split('/').pop())) : caches.delete(OLD))).catch(() => {});
  function ready(f) {
    if (urls.has(f)) return Promise.resolve(urls.get(f));
    if (!getting.has(f)) getting.set(f, fetchVoice(f).then(b => { const u = URL.createObjectURL(b); urls.set(f, u); return u; }).finally(() => getting.delete(f)));
    return getting.get(f);
  }
  function keepNear() {                                  // 다음 과 소리를 미리 받아 둔다 — 화면이 꺼진 채로도 끊기지 않게
    const asking = quiz && view === 'card', it = asking ? q?.it : cur(); if (!it) return;
    const want = [file(it)], n = asking ? [...ahead.map(t => t.item), ...queue].find(x => x.it !== it)?.it : list.slice(at).find(x => x.l !== it.l); if (n) want.push(file(n));
    want.forEach(f => ready(f).catch(() => {}));
    for (const [f, u] of urls) if (!want.includes(f) && f !== src) { URL.revokeObjectURL(u); urls.delete(f); }
  }
  async function start(it, one, from) {
    hush();
    if (!it.a) {                                         // 책 소리에 없는 말은 기기 음성으로
      stop(); say(kana(it.j)); return;
    }
    const f = file(it), run = ++gone; single = one ? it : null; playing = true;
    const t = it[vm()][from ?? 1];
    if (src !== f && !urls.has(f) && (saved.has(f) || had.has(f) && navigator.onLine === false)) {      // 받아 둔 소리는 인터넷을 거치지 않고 꺼내 쓴다
      src = ''; au.pause(); paintPlay();
      return ready(f).then(() => { if (run === gone && playing) start(it, one, from); }).catch(() => { saved.delete(f); stop(); toast('소리를 꺼내지 못했습니다. 다시 눌러 주세요'); });
    }
    if (src !== f) {
      au.pause();
      /* 이미 받은 소리면 그대로, 아니면 받으면서 바로 튼다 (기다리면 iPhone 이 재생을 막는다) */
      src = f; seekTo = t; ready(f).catch(() => {});
      au.src = urls.get(f) || f + VER;
    } else au.currentTime = t;
    au.defaultPlaybackRate = au.playbackRate = speed;
    paintPlay(); info(it);
    try { await au.play(); } catch (e) {
      if (run !== gone || e.name === 'AbortError') return;
      stop(); toast(navigator.onLine === false ? '아직 받지 않은 소리입니다. 인터넷에 연결해 주세요' : '소리를 틀지 못했습니다. 다시 눌러 주세요');
    }
  }
  au.addEventListener('loadedmetadata', () => { if (seekTo != null) { au.currentTime = seekTo; seekTo = null; } au.playbackRate = speed; });
  function stop() { gone++; playing = false; single = null; au.pause(); paintPlay(); }
  function tick() {
    if (!playing || src !== file(single || cur() || {}) || seekTo != null || au.seeking) return;
    const it = single || cur(); if (!it?.a) return;
    if (au.currentTime < it[vm()][2] - .06 && !au.ended) return;
    if (au.ended && au.duration - it[vm()][2] > 1 || au.currentTime > it[vm()][2] + 3) {   // 중간부터 틀지 못해 엉뚱한 곳으로 간 경우 — 다 받은 뒤 그 문장부터 다시
      const f = src, one = !!single; if (au.src.startsWith('blob:')) return stop();
      playing = false; au.pause(); ready(f).then(() => { if (src === f) { src = ''; start(it, one); } }).catch(() => stop()); return;
    }
    track('heard');
    if (single) return stop();
    if (loop) return start(it);
    let n = at + 1; while (n < list.length && !list[n].a) n++;
    if (n >= list.length) { stop(); return toast('끝까지 들었습니다'); }
    const prev = it, nx = list[n]; at = n;
    // 바로 이어지는 문장은 소리를 끊지 않고 그대로 흘려보낸다
    if (nx.l === prev.l && Math.abs(nx[vm()][0] - prev[vm()][2]) < .1 && !au.ended) info(nx); else start(nx, false, 0);
    moved();
  }
  au.addEventListener('timeupdate', tick); au.addEventListener('ended', tick);
  setInterval(() => { if (playing && !document.hidden) tick(); }, 80);
  au.addEventListener('pause', () => { if (playing && au.paused && src === file(single || cur() || {}) && !au.ended && au.src && au.readyState > 2 && seekTo == null) { playing = false; paintPlay(); } });   // 전화 · 이어폰 분리
  function info(it) {
    if (!('mediaSession' in navigator)) return;
    navigator.mediaSession.metadata = new MediaMetadata({ title: plain(it.j), artist: it.m, album: `일무따 ${it.l.no}과`, artwork: [{ src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png' }] });
    navigator.mediaSession.playbackState = playing ? 'playing' : 'paused';
  }
  if ('mediaSession' in navigator) for (const [k, fn] of [['play', () => quizList() ? LINE.start() : quiz && view === 'card' ? q && (picked || q.type === 'hear') && start(q.it, true) : cur() && start(cur())], ['pause', () => { LINE.stop(); stop(); }], ['previoustrack', () => quizList() ? LINE.move(-1) : go(-1)], ['nexttrack', () => quizList() ? LINE.move(1) : go(1)]])
    try { navigator.mediaSession.setActionHandler(k, fn); } catch {}

  function moved() { write('ilm.pos', cur()?.id || ''); keepNear(); if (level === 'ilm' && view === 'card') render(); else paintRow(); }
  function go(d) {
    if (!list.length || quiz && view === 'card') return;
    const was = playing && !single; at = (at + d + list.length) % list.length;
    if (was) start(cur()); else if (playing) stop();
    moved();
  }

  /* ── 모두 받기 ── */
  let saving = null;
  async function saveAll() {
    if (saving) { saving.off = true; return; }
    if (!window.caches) return toast('이 브라우저에는 소리를 저장할 수 없습니다');
    const c = await caches.open(STORE), have = new Set((await c.keys()).map(r => new URL(r.url).pathname.split('/').pop()));
    const all = ['a', 'b'].flatMap(m => LS.map(l => file({ l }, m))), todo = all.filter(f => !have.has(f.split('/').pop()));
    if (!todo.length) return toast('이미 60과를 모두 받았습니다. 인터넷 없이도 나옵니다');
    saving = { off: false, n: all.length - todo.length, all: all.length }; toast('모두 200MB쯤 됩니다. 와이파이에서 받으세요. 다시 누르면 멈춥니다'); navigator.storage?.persist?.(); paintSave();
    let bad = false;
    const work = async () => { while (todo.length && !saving.off && !bad) { const f = todo.shift(); try { const r = await fetch(f + VER); if (!r.ok) throw 0; await c.put(f, r); saved.add(f); dropOld(f); saving.n++; paintSave(); } catch { bad = true; } } };
    await Promise.all([work(), work(), work()]);
    const off = saving.off; saving = null; paintSave();
    toast(bad ? '받다가 끊겼습니다. 다시 누르면 이어서 받습니다' : off ? '멈췄습니다. 다시 누르면 이어서 받습니다' : '60과를 모두 받았습니다. 인터넷 없이도 나옵니다');
  }
  function paintSave() { const b = $('#ilmsave'); if (b) b.textContent = saving ? `받는 중 ${Math.floor(saving.n / saving.all * 100)}%` : '소리 모두 받기'; }

  /* ── 화면 ── */
  const wait = () => failed ? '<div class="empty"><h2>일무따를 불러오지 못했습니다</h2><p>인터넷 연결을 확인해 주세요.</p><button class="pill" data-act="ilm" data-v="reload">다시 불러오기</button></div>' : '<div class="empty"><p>불러오는 중입니다.</p></div>';
  const btn = (v, on, html, more = '') => `<button class="pill" data-act="ilm" data-v="${v}" aria-pressed="${on}" ${more}>${html}</button>`;
  /* 전체 · 단어 · 문형 · 회화 · 퀴즈는 위쪽 「일무따」 탭의 상자에서 고른다(app.js). 화면에는 지금 고른 것의 이름만 둔다 */
  const now = () => quiz && view !== 'list' ? 'quiz' : kind;
  const title = () => `<h2 class="mode">${now() === 'quiz' ? '퀴즈' : KIND[kind]}</h2>`;
  const picker = no => `<button class="lesson" data-act="ilm" data-v="sheet" aria-haspopup="dialog" aria-label="과 고르기, 지금 ${RANGE[no] ? RANGE[no][0] : no + '과'}">${RANGE[no] ? `<span>${RANGE[no][0]}</span>` : `<b>${no}과</b><span><span lang="ja">${plain(LS[no - 1].t)}</span> ${LS[no - 1].m}</span>`}${IC.down}</button>`;
  /* 과 고르기 창 — 아래에서 올라온다. 퀴즈에서는 틀린 문제 · 책갈피 · 전체도 고를 수 있다 */
  const sheet = document.createElement('dialog'); sheet.className = 'sheet'; sheet.setAttribute('aria-label', '과 고르기'); document.body.append(sheet);
  sheet.addEventListener('click', e => { if (e.target === sheet) sheet.close(); });
  function openSheet() {
    const asking = quiz && view === 'card', now = asking ? range : view === 'list' ? openNo : cur()?.l.no;
    const row = (id, a, b) => `<button data-act="ilm" data-v="lesson" data-id="${id}" ${String(id) === String(now) ? 'aria-current="true"' : ''}>${a}<span>${b}</span></button>`;
    sheet.innerHTML = `<div class="grab"><h2>${asking ? '퀴즈 범위' : '과 고르기'}</h2><button class="pill" data-act="ilm" data-v="shut">닫기</button></div><div class="rows">
      ${asking ? Object.entries(RANGE).map(([k, [n, f]]) => row(k, '', `<strong>${n}</strong><small>${k === 'all' ? '모든 과에서 20문제씩' : f().length + '개'}</small>`)).join('') : ''}
      ${LS.map(l => row(l.no, `<i>${l.no}</i>`, `<strong lang="ja">${plain(l.t)}</strong><small>${l.m}</small>`)).join('')}</div>`;
    sheet.showModal();
    const on = sheet.querySelector('[aria-current]'); if (on) on.scrollIntoView({ block: 'center' });
  }
  function toLesson(id) {
    sheet.close();
    if (quiz && view === 'card') { stop(); range = RANGE[id] ? id : +id; write('ilm.range', range); deal(); draw(); return hear(); }
    const no = +id, on = playing && !single; openNo = no;
    if (view === 'list') { query = ''; $('#q').value = ''; if (filter === 'marks' || filter === 'known') filter = 'all'; return draw(); }
    let i = list.findIndex(it => it.l.no >= no); if (i < 0) i = list.length - 1; if (i < 0) return;
    stop(); at = i; if (on) start(cur()); moved();
  }
  const voiceBtn = () => btn('voice', voiceMode === 'b', voiceMode === 'b' ? '일본어만' : '일본어+우리말', 'aria-label="듣는 방식 바꾸기"');
  const mk = it => `<button class="icon ${marks.has(it.id) ? 'on' : ''}" data-act="ilm" data-v="mark" data-id="${it.id}" aria-pressed="${marks.has(it.id)}" aria-label="책갈피">${ICON.mark}</button>`;
  const snd = it => `<button class="icon" data-act="ilm" data-v="one" data-id="${it.id}" aria-label="이 문장 듣기">${ICON.sound}</button>`;

  function quizCard() {
    const bar = `<div class="bar">${title()}<span class="gap"></span><span class="meta today">오늘 <b>${solved()}</b>문제</span></div>
      <div class="bar">${picker(range)}</div>
      <div class="bar"><div class="seg" role="group" aria-label="문제 종류">${Object.entries(QT).map(([k, n]) => `<button data-act="ilm" data-v="qt" data-id="${k}" aria-pressed="${qt === k}">${n}</button>`).join('')}</div></div>
      ${total ? `<div class="gauge"><i style="width:${right / total * 100}%"></i></div>` : ''}`;
    const end = (h, p, b) => bar + `<div class="empty"><h2>${h}</h2><p>${p}</p>${b}</div>`;
    if (!total) return range === 'miss' && !miss.size ? end('틀린 문제가 없습니다', '퀴즈에서 틀린 문제가 여기에 모입니다.', '')
      : range === 'marks' && !marks.size ? end('책갈피한 것이 없습니다', '카드 오른쪽 위 책갈피를 누르면 여기에 모입니다.', '')
      : end('낼 수 있는 문제가 없습니다', '이 범위에는 이 종류의 문제가 없습니다.', '<button class="pill" data-act="ilm" data-v="qt" data-id="mix">섞어서 풀기</button>');
    if (!q) return end(`${total}문제를 마쳤습니다`, `한 번에 맞힌 문제는 ${first}개, 틀린 문제는 ${wrong.length}개입니다.`,
      `${wrong.length ? '<button class="go more" data-act="ilm" data-v="redo">틀린 문제만 다시</button><button class="pill" data-act="ilm" data-v="again">새 문제로 한 판 더</button>' : '<button class="go more" data-act="ilm" data-v="again">새 문제로 한 판 더</button>'}
       ${LS[range] && !RANGE[range] ? `<button class="pill" data-act="ilm" data-v="lesson" data-id="${range + 1}">${range + 1}과 풀기</button>` : ''}
       ${trail.length ? `<div class="ends"><button data-act="ilm" data-v="qprev">${arrow('M19 12H5M11 6l-6 6 6 6')}앞 문제 보기</button></div>` : ''}`);
    const it = q.it, key = Q.answer(q), ok = picked === key, w = q.w;
    const ASK = { blank: '빈칸에 들어갈 말', mean: '이 단어의 뜻', word: '이 뜻의 단어', hear: '듣고 뜻 고르기' };
    const body = q.type === 'blank' ? `<p class="sent" lang="ja">${ruby(q.cut[0])}${picked ? `<span class="hit ${ok ? 'ok' : 'no'}">${ruby(q.cut[1])}</span>` : '<span class="cells" role="img" aria-label="빈칸"><i></i><i></i><i></i></span>'}${ruby(q.cut[2])}</p>
        <div class="row"><p>${it.m}</p>${picked ? snd(it) : ''}</div>`
      : q.type === 'mean' ? `<div class="row"><p class="sent" lang="ja">${ruby(it.j)}</p>${snd(it)}</div>`
      : q.type === 'word' ? `<p class="say">${Q.clean(it.m)}</p>`
      : `<div class="ear"><button class="bigplay" data-act="ilm" data-v="one" data-id="${it.id}" aria-label="소리 듣기">${ICON.sound}</button></div>`;
    const tail = !picked ? '' : q.type === 'mean' ? '' : q.type === 'blank' ? `<div class="answer"><div><span class="w" lang="ja">${ruby(w.j)}</span><div class="meta">${Q.clean(w.m)}</div></div></div>`
        : `<div class="answer"><div><span class="w" lang="ja">${ruby(it.j)}</span><div class="meta">${Q.clean(it.m)}</div></div>${snd(it)}</div>`;
    return bar + `<section class="card quiz"><div class="top"><span class="ask"><small>${ASK[q.type]}${RANGE[range] ? ` · ${it.l.no}과` : ''}</small> ${q.again && !picked ? '<span class="tag">다시</span>' : ''}</span>${mk(it)}</div>${body}${tail}</section>
      <div class="opts ${q.long ? 'long' : ''} ${q.opts[0].ko ? 'ko' : ''}">${q.opts.map(o => `<button data-act="ilm" data-v="choose" data-id="${o.id}" ${picked ? 'disabled' : ''} class="${picked ? (o.id === key ? 'right' : o.id === picked ? 'wrong' : '') : ''}">
        <span ${o.ja ? 'lang="ja"' : ''}>${o.ja ? ruby(o.ja) : o.ko}</span>${picked ? `<small ${o.ja ? '' : 'lang="ja"'}>${o.ja ? o.sub : plain(o.sub)}</small>` : ''}</button>`).join('')}</div>
      ${turnBar(picked, trail.length, 'data-act="ilm" data-v="qprev"', 'data-act="ilm" data-v="qnext"')}`;
  }

  function card() {
    if (!book) return wait();
    if (quiz) return quizCard();
    const it = cur();
    const bar = `<div class="bar">${title()}<span class="gap"></span>${todayTag()}${btn('only', only, '책갈피만')}</div>
      <div class="gauge ${todayIds().length > DAILY ? 'over' : ''}"><i style="width:${Math.min(100, todayIds().length / DAILY * 100)}%"></i></div>
      <div class="bar">${picker(it ? it.l.no : 1)}</div>
      <div class="bar">${voiceBtn()}${btn('speed', speed !== 1, speed + '배', 'aria-label="빠르기 바꾸기"')}${btn('hide', hide, '뜻 가리기')}<span class="gap"></span><button class="pill" id="ilmsave" data-act="ilm" data-v="save"></button></div>`;
    if (!it) return bar + '<div class="empty"><h2>책갈피한 문장이 없습니다</h2><p>카드 오른쪽 위 책갈피를 누르면 여기에 모입니다.</p><button class="pill" data-act="ilm" data-v="only">전체로 듣기</button></div>';
    const h = head(it), mates = list.filter(x => x.l === it.l);
    return bar + `<section class="card ilm">
      <div class="top"><span class="ask"><small>${label(it)} · ${mates.indexOf(it) + 1} / ${mates.length}</small></span>${mk(it)}</div>
      ${h ? `<p class="pat"><b lang="ja">${h[0].map(ruby).join('<br>')}</b><span>${h[1].join('<br>')}</span></p>` : it.who ? `<p class="pat"><b lang="ja">${ruby(it.who)}</b></p>` : ''}
      <p class="sent" lang="ja">${ruby(it.j)}</p>
      <div class="row"><p>${hide ? `<button class="veil" data-act="ilm" data-v="peek">뜻 보기</button>` : it.m}</p>${snd(it)}</div>
    </section>
    <div class="deck"><button class="icon" data-act="ilm" data-v="loop" aria-pressed="${loop}" aria-label="한 문장 반복">${IC.loop}</button>
      <button class="icon" data-act="ilm" data-v="prev" aria-label="앞 문장">${IC.prev}</button>
      <button class="big" id="ilmplay" data-act="ilm" data-v="play"></button>
      <button class="icon" data-act="ilm" data-v="next" aria-label="다음 문장">${IC.next}</button>
      <button class="know" data-act="ilm" data-v="know" data-id="${it.id}" aria-pressed="${done.has(it.id)}">${knowText(done.has(it.id))}</button></div>`;
  }
  function paintPlay() {
    const b = $('#ilmplay'), on = playing && !single;
    if (b) { b.innerHTML = on ? IC.pause : IC.play; b.setAttribute('aria-label', on ? '멈추기' : '이어 듣기'); }
    if ('mediaSession' in navigator) navigator.mediaSession.playbackState = playing ? 'playing' : 'paused';
    paintRow();
  }
  function paintRow() {
    if (level !== 'ilm' || view !== 'list') return;
    document.querySelectorAll('.item.now').forEach(e => e.classList.remove('now'));
    const it = single || cur(); if (playing && it) document.getElementById('i' + it.id)?.classList.add('now');
  }

  const FILTER = { all: ['전체', () => true], todo: ['못 외움', it => !done.has(it.id)], known: ['외운 문장', it => done.has(it.id)], marks: ['책갈피', it => marks.has(it.id)] };
  function listing() {
    if (!book) return wait();
    return `<input class="search" id="q" type="search" placeholder="60과 전체에서 검색" aria-label="검색" autocomplete="off">
      <div class="bar tight">${title()}<span class="gap"></span><span id="ilmtoday"></span>${voiceBtn()}</div>
      <div class="bar tight">${picker(openNo)}</div>
      <div class="chips" id="chips"></div><div id="rows"></div>`;
  }
  function fill() {
    if (!book || !$('#rows')) return;
    const q = hira(query.replace(/[。、？！]/g, '')), of = it => kind === 'all' || it.k === kind;
    /* 검색 · 책갈피 · 외운 문장은 60과 전체에서, 그 밖에는 고른 과만 */
    const wide = q || filter === 'marks' || filter === 'known', base = (wide ? ALL : LS[openNo - 1].items).filter(of);
    $('#ilmtoday').innerHTML = todayTag();
    $('#chips').innerHTML = Object.entries(FILTER).map(([k, [n, f]]) => `<button class="pill" data-act="ilm" data-v="filter" data-id="${k}" aria-pressed="${filter === k}">${n} ${(k === 'marks' || k === 'known' ? ALL : LS[openNo - 1].items).filter(of).filter(f).length}</button>`).join('');
    const hit = base.filter(it => FILTER[filter][1](it) && it.hay.includes(q)), show = hit.slice(0, 300), groups = [];
    for (const it of show) {
      const key = it.l.no + it.k + (it.k === 'p' ? it.p : it.who ? 'd' : '');
      if (groups.at(-1)?.key !== key) groups.push({ key, it, items: [] });
      groups.at(-1).items.push(it);
    }
    $('#rows').innerHTML = groups.map(g => {
      const h = head(g.it);
      return `<section class="group ilm"><h2><span>${h ? `<span lang="ja">${h[0].map(ruby).join('<br>')}</span>` : label(g.it)}<span class="meta">${wide ? g.it.l.no + '과 ' : ''}${h ? h[1].join('<br>') : ''}</span></span></h2>
      ${g.items.map(it => `<div class="item" id="i${it.id}"><div class="line">
        <button class="open" data-act="ilm" data-v="from" data-id="${it.id}" aria-label="여기부터 이어 듣기: ${plain(it.j)}">${it.who ? `<span class="who" lang="ja">${plain(it.who)}</span>` : ''}<span class="w" lang="ja">${ruby(it.j)}</span><span class="ko">${it.m}</span></button>
        ${snd(it)}${mk(it)}<button class="know" data-act="ilm" data-v="know" data-id="${it.id}" aria-pressed="${done.has(it.id)}">${knowText(done.has(it.id))}</button></div></div>`).join('')}</section>`;
    }).join('') + (hit.length > show.length ? `<p class="meta more">${hit.length}개 가운데 300개만 보여 줍니다.</p>` : '') || `<div class="empty"><p>${q ? '검색 결과가 없습니다.' : '여기에 해당하는 문장이 없습니다.'}</p></div>`;
    paintRow();
  }
  function draw() {
    if (!book && !failed && !draw.asked) { draw.asked = true; load(); }
    $('#main').innerHTML = view === 'card' ? card() : listing();
    if (view === 'list' && book) { $('#q').value = query; fill(); }
    if (book) { paintPlay(); paintSave(); keepNear(); }
  }

  const DO = {
    reload() { draw.asked = false; failed = false; draw(); },
    quiz() {
      if (quiz) return; stop(); quiz = true; write('ilm.quiz', true);
      if (!book) { range = 0; return draw(); }            // 책을 읽은 뒤 듣던 과로 정한다
      range = cur()?.l.no || 1; write('ilm.range', range); deal(); draw(); hear();
    },
    qt(k) { stop(); qt = k; write('ilm.qt', k); deal(); draw(); hear(); },
    choose, redo() { deal(wrong); draw(); hear(); }, again() { deal(); draw(); hear(); },
    qnext() { stop(); turn(1); }, qprev() { stop(); turn(-1); },
    sheet: openSheet, shut: () => sheet.close(), lesson: toLesson,
    kind(k) { if (view === 'card' || quiz) stop(); quiz = false; write('ilm.quiz', false); kind = k; write('ilm.kind', k); build(); draw(); },
    only() { stop(); only = !only; build(); draw(); },
    voice() {
      const on = playing && !single; stop(); voiceMode = voiceMode === 'a' ? 'b' : 'a'; write('ilm.voice', voiceMode); draw();
      if (on && cur()) start(cur());
    },
    speed() { speed = SPEED[(SPEED.indexOf(speed) + 1) % SPEED.length]; write('ilm.speed', speed); au.defaultPlaybackRate = au.playbackRate = speed; draw(); },
    hide() { hide = !hide; write('ilm.hide', hide); draw(); },
    peek() { const p = $('.card .row p'); if (p) p.textContent = cur().m; },
    save: saveAll,
    loop() { loop = !loop; draw(); if (loop) toast('이 문장을 되풀이합니다'); },
    prev: () => go(-1), next: () => go(1),
    play() { if (playing && !single) stop(); else if (cur()) start(cur()); },
    one(id) { const it = ID[id]; if (single === it && playing) stop(); else start(it, true); },
    from(id) {                                           // 리스트에서 문장을 누르면 거기부터 이어 듣는다
      const it = ID[id]; if (playing && !single && cur() === it) return stop();
      if (only) { only = false; build(it); } else if (!list.includes(it)) build(it); else at = list.indexOf(it);
      start(it); moved();
    },
    mark(id) { flip(marks, 'ilm.marks', id); view === 'list' ? fill() : draw(); },
    know(id) { know(id); view === 'list' ? fill() : draw(); },
    filter(k) { filter = k; fill(); }
  };
  return {
    progress() {                                         // 진도 화면이 묻는다. 책을 아직 안 읽었으면 읽고 다시 그린다
      if (!book) { if (!failed && !draw.asked) { draw.asked = true; load(); } return null; }
      const ws = new Set(Q.WORDS), n = a => [a.filter(it => okd.has(it.id) || done.has(it.id)).length, a.length];
      return { lessons: LS.map(l => ({ no: l.no, name: plain(l.t), a: n(l.items.filter(it => ws.has(it))), b: n(l.items.filter(it => !ws.has(it))) })) };
    },
    kinds: () => ({ ...KIND, quiz: '퀴즈' }), now, pick(k) { k === 'quiz' ? DO.quiz() : DO.kind(k); },
    draw, stop, act: (v, id) => DO[v](id), search(v) { query = v; fill(); },
    enter() { query = ''; }, toView(v) { if (quiz) stop(); if (v === 'list' && cur()) openNo = cur().l.no; }
  };
}
