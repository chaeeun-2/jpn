'use strict';
/* 생활표현 「듣기」 — 표현과 예문을 한 장씩 넘겨 보며 이어 듣는다. 화면은 일무따와 같은 모양이고, 소리는 미리 만든 파일(VOX)이고, 없으면 기기 음성이다.
   듣는 차례: 표현 → 뜻(우리말) → 예문 → 예문 뜻(우리말). 「일본어만」이면 우리말을 뺀다.
   「외움」은 리스트 · 퀴즈와 같은 기록(BOOKS)을 쓴다. 화면 부품(ruby · markBtn …)과 저장은 app.js 것을 쓴다. */
function makeLIFE() {
  const SPEED = [1, 0.8, 0.6, 1.2], I = d => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>`;
  const IC = { play: I('M8 5.500v13l10.500-6.500z'), pause: I('M8.500 5.500v13M15.500 5.500v13'), prev: I('M18 6v12l-8.500-6zM6.500 6v12'), next: I('M6 6v12l8.500-6zM17.500 6v12'),
    down: I('M6 9.500l6 6 6-6'), loop: I('M17 3.500 20 6.500l-3 3M4 12V9.500a3 3 0 0 1 3-3h13M7 20.500 4 17.500l3-3M20 12v2.500a3 3 0 0 1-3 3H4') };
  const groups = JPN.life.groups;
  let step = read('life.step', 'listen') === 'quiz' ? 'quiz' : 'listen';
  let both = read('life.voice', 'a') !== 'b', speed = SPEED.includes(read('life.speed', 1)) ? read('life.speed', 1) : 1, hide = !!read('life.hide', false);
  let only = false, loop = false, peek = '', list = WORDS.life, at = Math.max(0, list.indexOf(BY[read('life.pos', '')]));
  const cur = () => list[at];
  function build(keep = cur()) { list = WORDS.life.filter(w => !only || marks.has(w.id)); at = Math.max(0, list.indexOf(keep)); }

  /* ── 소리 ── run 이 바뀌면 앞서 읽던 것은 이어지지 않는다 */
  let playing = false, run = 0, timer = 0, now = null;
  const koText = s => s.replace(/\([^)]*\)/g, '').replace(/[~「」]/g, ' ').trim();
  function parts(w) {
    const [a, b, c] = split(w), v = k => w.v && (k < 'm' ? w.vk : 1) ? w.v + k : '', ja = [['ja', wordSound(w), v('w')], ['ja', before(w, a) + kana(b) + plain(c), v('s')]];
    return both && (w.vk || koVoice()) ? [ja[0], ['ko', koText(w.ko), v('k')], ja[1], ['ko', koText(w.exko), v('l')]] : ja;
  }
  function speak([lang, text, file], then) {
    const me = run; if (!file) return device(lang, text, then);
    VOX.one(file, lang === 'ja' ? speed : 1, () => me === run && then(), () => me === run && (canSpeak() ? device(lang, text, then) : stop()));
  }
  function device(lang, text, then) {
    const me = run, u = now = new SpeechSynthesisUtterance(text), v = lang === 'ja' ? voice : koVoice();   // now — 붙들어 두지 않으면 끝났다는 신호가 안 올 때가 있다
    let over = false; const end = () => { if (over || me !== run) return; over = true; clearTimeout(timer); then(); };
    u.lang = lang === 'ja' ? 'ja-JP' : 'ko-KR'; if (v) u.voice = v; u.rate = lang === 'ja' ? .9 * speed : 1; u.onend = u.onerror = end;
    const guard = () => { timer = setTimeout(() => me !== run ? 0 : speechSynthesis.speaking ? guard() : end(), 3000 + text.length * 400); }; guard();
    speechSynthesis.speak(u);
  }
  function start() {
    if (!cur() || !cur().v && !canSpeak()) return;
    hush(); playing = true; paint(); const me = ++run, w = cur(), ps = parts(w);
    const go = i => {
      if (me !== run) return;
      if (i < ps.length) return speak(ps[i], () => { timer = setTimeout(() => go(i + 1), 350); });
      track('heard'); timer = setTimeout(() => {           // 따라 말할 틈을 두고 다음 표현으로
        if (me !== run) return;
        if (loop) return start();
        if (at + 1 >= list.length) { stop(); return toast('끝까지 들었습니다'); }
        at++; moved(); start();
      }, 1200);
    };
    go(0);
  }
  function stop() { run++; clearTimeout(timer); if (!playing) return; playing = false; VOX.stop(); window.speechSynthesis && speechSynthesis.cancel(); paint(); }
  function paint() { const b = $('#lifeplay'); if (b) { b.innerHTML = playing ? IC.pause : IC.play; b.setAttribute('aria-label', playing ? '멈추기' : '이어 듣기'); } }

  /* ── 화면 ── */
  function moved() { peek = ''; write('life.pos', cur()?.id || ''); if (on() && view === 'card') { render(); scrollTo(0, 0); } }
  function go(d) { if (!list.length) return; const was = playing; stop(); at = (at + d + list.length) % list.length; moved(); if (was) start(); }
  const btn = (v, on, html, more = '') => `<button class="pill" data-act="life" data-v="${v}" aria-pressed="${on}" ${more}>${html}</button>`;
  const got = ws => ws.filter(w => known.has(w.id)).length;
  /* 맨 위 — 왼쪽은 오늘 한 것, 오른쪽은 지금까지 외운 것. 듣기에서는 「외움」을 누른 개수, 퀴즈에서는 푼 문제를 센다 */
  const top = (n, more = '') => `<div class="bar"><h2 class="mode">${KIND[step]}</h2><span class="gap"></span>${more}<span class="meta today">오늘 <b>${n}</b></span><span class="meta today">외움 <b>${got(WORDS.life)}</b> / ${WORDS.life.length}</span></div>
    <div class="gauge"><i style="width:${got(WORDS.life) / WORDS.life.length * 100}%"></i></div>`;
  function card() {
    const w = cur(), tools = `<div class="bar">${btn('voice', !both, both ? '일본어+우리말' : '일본어만', 'aria-label="듣는 방식 바꾸기"')}${btn('speed', speed !== 1, speed + '배', 'aria-label="빠르기 바꾸기"')}${btn('hide', hide, '뜻 가리기')}<span class="gap"></span>${btn('only', only, '책갈피만')}</div>`;
    if (!w) return top(lifeLog().length + '개') + tools + '<div class="empty"><h2>책갈피한 표현이 없습니다</h2><p>카드 오른쪽 위 책갈피를 누르면 여기에 모입니다.</p><button class="pill" data-act="life" data-v="only">전체로 듣기</button></div>';
    const [a, b, c] = split(w), mates = list.filter(x => x.g === w.g), veil = hide && peek !== w.id;
    return `${top(lifeLog().length + '개')}
      <div class="bar"><button class="lesson" data-act="life" data-v="sheet" aria-haspopup="dialog" aria-label="묶음 고르기, 지금 ${w.g.title}"><span>${w.g.title}</span>${IC.down}</button></div>${tools}
      <section class="card life"><div class="top"><span class="ask"><small>${mates.indexOf(w) + 1} / ${mates.length}</small></span>${markBtn(w)}</div>
        <p class="expr" lang="ja">${ruby(w.w)}</p>
        ${veil ? '<button class="veil" data-act="life" data-v="peek">뜻 보기</button>' : `<p class="mean">${w.ko}</p>${w.tip ? `<p class="meta">${ruby(w.tip)}</p>` : ''}`}
        <div class="exam"><p class="sent" lang="ja">${talk(ruby(a))}<b>${ruby(b)}</b>${talk(ruby(c))}</p>
          <div class="row"><p>${veil ? '' : talk(w.exko)}</p>${soundBtn('sayfull', w.id, '예문 듣기')}</div></div></section>
      <div class="deck"><button class="icon" data-act="life" data-v="loop" aria-pressed="${loop}" aria-label="한 표현 반복">${IC.loop}</button>
        <button class="icon" data-act="life" data-v="prev" aria-label="앞 표현">${IC.prev}</button>
        <button class="big" id="lifeplay" data-act="life" data-v="play" aria-label="${playing ? '멈추기' : '이어 듣기'}">${playing ? IC.pause : IC.play}</button>
        <button class="icon" data-act="life" data-v="next" aria-label="다음 표현">${IC.next}</button>
        <button class="know" data-act="know" data-id="${w.id}" aria-pressed="${known.has(w.id)}">${knowText(known.has(w.id))}</button></div>`;
  }
  const sheet = document.createElement('dialog'); sheet.className = 'sheet'; sheet.setAttribute('aria-label', '묶음 고르기'); document.body.append(sheet);
  sheet.addEventListener('click', e => { if (e.target === sheet) sheet.close(); });
  const KIND = { listen: '듣기', quiz: '퀴즈' }, on = () => level === 'life' && step === 'listen';
  const DO = {
    listen: () => pick('listen'), quiz: () => pick('quiz'),
    sheet() {
      sheet.innerHTML = `<div class="grab"><h2>묶음 고르기</h2><button class="pill" data-act="life" data-v="shut">닫기</button></div><div class="rows">${groups.map((g, i) =>
        `<button data-act="life" data-v="group" data-id="${i}" ${g === cur()?.g ? 'aria-current="true"' : ''}><i>${i + 1}</i><span><strong>${g.title}</strong><small>외움 ${got(g.words)} / ${g.words.length}</small></span></button>`).join('')}</div>`;
      sheet.showModal();
    },
    shut: () => sheet.close(),
    group(i) { sheet.close(); const was = playing; stop(); only = false; build(groups[i].words[0]); moved(); if (was) start(); },
    voice() { const was = playing; stop(); both = !both; write('life.voice', both ? 'a' : 'b'); render(); if (both && !cur()?.vk && canSpeak(true) && !koVoice()) toast('기기에 한국어 음성이 없어 일본어만 읽습니다'); if (was) start(); },
    speed() { const was = playing; stop(); speed = SPEED[(SPEED.indexOf(speed) + 1) % SPEED.length]; write('life.speed', speed); render(); if (was) start(); },
    hide() { hide = !hide; peek = ''; write('life.hide', hide); render(); },
    peek() { peek = cur().id; render(); },
    only() { stop(); only = !only; build(); moved(); },
    loop() { loop = !loop; render(); if (loop) toast('이 표현을 되풀이합니다'); },
    prev: () => go(-1), next: () => go(1), play: () => playing ? stop() : start()
  };
  function pick(k) { step = k; write('life.step', k); }
  const near = () => [0, 1, 2, 3].map(i => list[at + i]).filter(w => w?.v).flatMap(w => (both && w.vk ? 'wksl' : 'ws').split('').map(k => w.v + k));   // 곧 읽을 소리
  return { KIND, on, near, now: () => step, card, top, pick, stop, act: (v, id) => DO[v](id) };
}
