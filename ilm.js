'use strict';
/* 일무따 — 책 소리와 문장을 한 장씩. 자료는 ilmutta/book.json, 소리는 과마다 두 벌:
   NN.m4a = 일본어 → 우리말 → 일본어 → 따라 할 시간 / NNj.m4a = 일본어만.
   문장마다 [넘어오는 곳, 문장 시작, 끝](초)이 적혀 있다. 화면 부품(ruby · soundBtn …)은 app.js 것을 쓴다. */
function makeILM() {
  const KIND = { all: '전체', w: '단어', p: '문형', c: '회화' }, SPEED = [1, 0.8, 0.6, 1.2];
  const STORE = 'jpnvoice';                              // 소리 보관함. jpn- 으로 시작하면 앱을 고칠 때마다 지워진다
  const I = d => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>`;
  const IC = { play: I('M8 5.500v13l10.500-6.500z'), pause: I('M8.500 5.500v13M15.500 5.500v13'), prev: I('M18 6v12l-8.500-6zM6.500 6v12'), next: I('M6 6v12l8.500-6zM17.500 6v12'),
    loop: I('M17 3.500 20 6.500l-3 3M4 12V9.500a3 3 0 0 1 3-3h13M7 20.500 4 17.500l3-3M20 12v2.500a3 3 0 0 1-3 3H4') };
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
    } catch { failed = true; }
    if (level === 'ilm') render();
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

  /* ── 소리 ── */
  const au = new Audio(); au.preload = 'auto';
  const urls = new Map();                                // 과 파일 → blob 주소. 지금 과와 다음 과만 들고 있는다
  let src = '', playing = false, single = null, seekTo = null, gone = 0;
  const file = (it, mode = voiceMode) => !it.l ? '' : `ilmutta/${String(it.l.no).padStart(2, '0')}${mode === 'b' ? 'j' : ''}.m4a`;
  async function fetchVoice(f) {
    const c = window.caches ? await caches.open(STORE).catch(() => null) : null;
    const hit = c && await c.match(f); if (hit) return hit.blob();
    const r = await fetch(f); if (!r.ok) throw 0;
    const copy = r.clone(), b = await r.blob();
    if (c) await c.put(f, copy).then(() => saved.add(f)).catch(() => {});
    return b;
  }
  const getting = new Map(), saved = new Set();           // saved = 이 기기에 받아 둔 소리
  if (window.caches) caches.open(STORE).then(c => c.keys()).then(ks => ks.forEach(k => saved.add('ilmutta/' + new URL(k.url).pathname.split('/').pop()))).catch(() => {});
  function ready(f) {
    if (urls.has(f)) return Promise.resolve(urls.get(f));
    if (!getting.has(f)) getting.set(f, fetchVoice(f).then(b => { const u = URL.createObjectURL(b); urls.set(f, u); return u; }).finally(() => getting.delete(f)));
    return getting.get(f);
  }
  function keepNear() {                                  // 다음 과 소리를 미리 받아 둔다 — 화면이 꺼진 채로도 끊기지 않게
    const it = cur(); if (!it) return;
    const want = [file(it)], n = list.slice(at).find(x => x.l !== it.l); if (n) want.push(file(n));
    want.forEach(f => ready(f).catch(() => {}));
    for (const [f, u] of urls) if (!want.includes(f) && f !== src) { URL.revokeObjectURL(u); urls.delete(f); }
  }
  async function start(it, one, from) {
    hush();
    if (!it.a) {                                         // 책 소리에 없는 말은 기기 음성으로
      stop(); say(kana(it.j)); return;
    }
    const f = file(it), run = ++gone; single = one ? it : null; playing = true;
    const t = it[voiceMode][from ?? 1];
    if (src !== f && !urls.has(f) && saved.has(f)) {      // 받아 둔 소리는 인터넷을 거치지 않고 꺼내 쓴다
      src = ''; au.pause(); paintPlay();
      return ready(f).then(() => { if (run === gone && playing) start(it, one, from); }).catch(() => { saved.delete(f); stop(); toast('소리를 꺼내지 못했습니다. 다시 눌러 주세요'); });
    }
    if (src !== f) {
      au.pause();
      /* 이미 받은 소리면 그대로, 아니면 받으면서 바로 튼다 (기다리면 iPhone 이 재생을 막는다) */
      src = f; seekTo = t; ready(f).catch(() => {});
      au.src = urls.get(f) || f;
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
    if (au.currentTime < it[voiceMode][2] - .06 && !au.ended) return;
    if (au.ended && au.duration - it[voiceMode][2] > 1 || au.currentTime > it[voiceMode][2] + 3) {   // 중간부터 틀지 못해 엉뚱한 곳으로 간 경우 — 다 받은 뒤 그 문장부터 다시
      const f = src, one = !!single; if (au.src.startsWith('blob:')) return stop();
      playing = false; au.pause(); ready(f).then(() => { if (src === f) { src = ''; start(it, one); } }).catch(() => stop()); return;
    }
    if (single) return stop();
    if (loop) return start(it);
    let n = at + 1; while (n < list.length && !list[n].a) n++;
    if (n >= list.length) { stop(); return toast('끝까지 들었습니다'); }
    const prev = it, nx = list[n]; at = n;
    // 바로 이어지는 문장은 소리를 끊지 않고 그대로 흘려보낸다
    if (nx.l === prev.l && Math.abs(nx[voiceMode][0] - prev[voiceMode][2]) < .1 && !au.ended) info(nx); else start(nx, false, 0);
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
  if ('mediaSession' in navigator) for (const [k, fn] of [['play', () => cur() && start(cur())], ['pause', () => stop()], ['previoustrack', () => go(-1)], ['nexttrack', () => go(1)]])
    try { navigator.mediaSession.setActionHandler(k, fn); } catch {}

  function moved() { write('ilm.pos', cur()?.id || ''); keepNear(); if (level === 'ilm' && view === 'card') render(); else paintRow(); }
  function go(d) {
    if (!list.length) return;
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
    saving = { off: false, n: all.length - todo.length, all: all.length }; toast('모두 170MB쯤 됩니다. 와이파이에서 받으세요. 다시 누르면 멈춥니다'); navigator.storage?.persist?.(); paintSave();
    let bad = false;
    const work = async () => { while (todo.length && !saving.off && !bad) { const f = todo.shift(); try { const r = await fetch(f); if (!r.ok) throw 0; await c.put(f, r); saved.add(f); saving.n++; paintSave(); } catch { bad = true; } } };
    await Promise.all([work(), work(), work()]);
    const off = saving.off; saving = null; paintSave();
    toast(bad ? '받다가 끊겼습니다. 다시 누르면 이어서 받습니다' : off ? '멈췄습니다. 다시 누르면 이어서 받습니다' : '60과를 모두 받았습니다. 인터넷 없이도 나옵니다');
  }
  function paintSave() { const b = $('#ilmsave'); if (b) b.textContent = saving ? `받는 중 ${Math.floor(saving.n / saving.all * 100)}%` : '소리 모두 받기'; }

  /* ── 화면 ── */
  const wait = () => failed ? '<div class="empty"><h2>일무따를 불러오지 못했습니다</h2><p>인터넷 연결을 확인해 주세요.</p><button class="pill" data-act="ilm" data-v="reload">다시 불러오기</button></div>' : '<div class="empty"><p>불러오는 중입니다.</p></div>';
  const btn = (v, on, html, more = '') => `<button class="pill" data-act="ilm" data-v="${v}" aria-pressed="${on}" ${more}>${html}</button>`;
  const seg = `kindseg`;
  const kinds = () => `<div class="seg" id="${seg}" role="group" aria-label="무엇을 볼지">${Object.entries(KIND).map(([k, n]) => `<button data-act="ilm" data-v="kind" data-id="${k}" aria-pressed="${kind === k}">${n}</button>`).join('')}</div>`;
  const picker = no => `<select class="lesson" id="ilmno" aria-label="과 고르기">${LS.map(l => `<option value="${l.no}" ${l.no === no ? 'selected' : ''}>${l.no}과 ${plain(l.t)} ${l.m}</option>`).join('')}</select>`;
  const voiceBtn = () => btn('voice', voiceMode === 'b', voiceMode === 'b' ? '일본어만' : '일본어+우리말', 'aria-label="듣는 방식 바꾸기"');
  const mk = it => `<button class="icon ${marks.has(it.id) ? 'on' : ''}" data-act="ilm" data-v="mark" data-id="${it.id}" aria-pressed="${marks.has(it.id)}" aria-label="책갈피">${ICON.mark}</button>`;
  const snd = it => `<button class="icon" data-act="ilm" data-v="one" data-id="${it.id}" aria-label="이 문장 듣기">${ICON.sound}</button>`;

  function card() {
    if (!book) return wait();
    const it = cur();
    const bar = `<div class="bar">${kinds()}<span class="gap"></span>${btn('only', only, '책갈피만')}</div>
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
      <button class="know" data-act="ilm" data-v="know" data-id="${it.id}" aria-pressed="${done.has(it.id)}">외움</button></div>`;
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
      <div class="bar tight">${kinds()}<span class="gap"></span>${voiceBtn()}</div>
      <div class="bar tight">${picker(openNo)}</div>
      <div class="chips" id="chips"></div><div id="rows"></div>`;
  }
  function fill() {
    if (!book || !$('#rows')) return;
    const q = hira(query.replace(/[。、？！]/g, '')), of = it => kind === 'all' || it.k === kind;
    /* 검색 · 책갈피 · 외운 문장은 60과 전체에서, 그 밖에는 고른 과만 */
    const wide = q || filter === 'marks' || filter === 'known', base = (wide ? ALL : LS[openNo - 1].items).filter(of);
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
        ${snd(it)}${mk(it)}<button class="know" data-act="ilm" data-v="know" data-id="${it.id}" aria-pressed="${done.has(it.id)}">외움</button></div></div>`).join('')}</section>`;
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
    kind(k) { if (view === 'card') stop(); kind = k; write('ilm.kind', k); build(); draw(); },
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
    know(id) { flip(done, 'ilm.known', id); view === 'list' ? fill() : draw(); },
    filter(k) { filter = k; fill(); }
  };
  document.addEventListener('change', e => {
    if (e.target.id !== 'ilmno') return;
    const no = +e.target.value, on = playing && !single; openNo = no;
    if (view === 'list') { query = ''; $('#q').value = ''; if (filter === 'marks' || filter === 'known') filter = 'all'; return fill(); }
    let i = list.findIndex(it => it.l.no >= no); if (i < 0) i = list.length - 1;
    stop(); at = i; if (on) start(cur()); moved();
  });
  return {
    draw, stop, act: (v, id) => DO[v](id), search(v) { query = v; fill(); },
    enter() { query = ''; }, toView(v) { if (v === 'list' && cur()) openNo = cur().l.no; }
  };
}
