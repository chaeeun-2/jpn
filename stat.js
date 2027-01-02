'use strict';
/* 진도 화면 — 오늘 · 달력(데일리 트래커) · 전체 진도. 숫자는 이 기기에 남은 기록에서만 읽는다.
   하루 기록 log = { 날: { han: 학습한 한자, 단계(joyo · joyoR · life · exam …): 퀴즈에서 푼 단어(틀려도 셈), ilmk · lifek: 일무따 · 생활표현에서 「외움」 한 것, ilm: 푼 퀴즈, rev: 복습, joyoAll: 그날 분량(학습 · 빈칸 · 읽기)을 마침, heard: 들은 문장 } } */
function makeSTAT() {
  const DAILY = 3, sum = (d, ...ks) => ks.reduce((n, k) => n + (d[k] || 0), 0);
  const UNIT_ALL = Math.max(26, ...Object.keys(UNITS));     // 책은 모두 26 unit(1,026자). 아직 자료가 없는 unit 은 흐린 칸으로 둔다
  let back = 0, sel = 0, selU = 0, selL = 0;         // sel = 말풍선을 띄운 날(없으면 0). selU · selL = 고른 칸. 0 이면 아직 다 못 외운 첫 칸
  const dateOf = d => new Date(d * 864e5), name = d => { const t = dateOf(d); return `${t.getUTCMonth() + 1}월 ${t.getUTCDate()}일 ${'일월화수목금토'[t.getUTCDay()]}요일`; };
  const solved = d => LEVELS.reduce((n, l) => n + sum(d, l, l + 'R'), sum(d, 'han', 'ilmk', 'lifek', 'ilm', 'rev'));
  /* 달력의 색과 ✓ 는 그릴 때마다 하루 기록의 개수로 정한다. 기준을 바꿔도 기록은 고치지 않고, 지난 날도 새 기준으로 보인다
     색 — 학습 · 빈칸 · 읽기 가운데 한 가지 분량(10)부터 中, 두 가지(20)부터 多, 세 가지(30)를 넘으면 超過 */
  const MID = QUIZ_DAY, MANY = STUDY_DAY + QUIZ_DAY, FULL = STUDY_DAY + QUIZ_DAY * 2;
  const both = d => (!!d.joyoAll || (d.han || 0) >= STUDY_DAY && (d.joyo || 0) >= QUIZ_DAY && (d.joyoR || 0) >= QUIZ_DAY) && (d.ilmk || 0) >= DAILY;     // 상용한자 학습 · 빈칸 · 읽기와 일무따 외움을 모두 채운 날
  const gauge = (n, all, cls = '') => `<div class="gauge ${cls}"><i style="width:${all ? Math.min(100, n / all * 100) : 0}%"></i></div>`;
  const row = (t, n, all, more = '') => `<div class="prog"><p><span>${t}</span><span><b>${n.toLocaleString()}</b>${all ? ` / ${all.toLocaleString()}` : '개'}${more}</span></p>${all ? gauge(n, all) : ''}</div>`;
  /* 「오늘」의 목표 막대 — 절반 미만은 노랑, 목표까지는 초록, 목표를 넘기면 무지개. 숫자는 세트와 상관없이 오늘 실제로 한 것만 센다 */
  const GOAL = { han: STUDY_DAY, word: QUIZ_DAY };
  const goal = (t, n, all) => `<div class="prog"><p><span>${t}</span><span><b>${n}</b> / ${all}</span></p>${gauge(n, all, n > all ? 'over' : n < all / 2 ? 'low' : '')}</div>`;
  const didToday = k => wentToday('joyo', k).size;     // 틀린 단어도 푼 것으로 센다
  const pct = (n, all) => all ? `<em>${n && n / all < .01 ? '1% 미만' : Math.floor(n / all * 100) + '%'}</em>` : '';

  function streak(log) {                                  // 오늘 아직 안 했으면 어제까지 이어진 날
    let d = today(), n = 0; const did = x => log[x] && solved(log[x]) + (log[x].heard || 0) > 0;
    if (!did(d)) d--;
    while (did(d)) { n++; d--; }
    return n;
  }
  const KEY = `<span class="key">${['少', '中', '多', '超過'].map((k, i) => `<i class="l${i + 1}"></i><span lang="ja">${k}</span>`).join('')}</span>`;
  /* 하루 기록 — 첫 줄은 상용한자, 다음 줄은 일무따 · 생활표현. 시험필수 · 복습 · 들은 문장은 적지 않고, 그날 그것만 했으면 「그 밖의 학습」으로 묶는다 */
  function detail(log, day) {
    const d = log[day] || {}, item = (k, v) => `<span><em>${k}</em>${v}</span>`, one = (...xs) => { const on = xs.filter(x => x[1]); return on.map(([t, n]) => on.length > 1 || t === '퀴즈' ? `${t} <b>${n}</b>` : `<b>${n}</b>`).join(' / '); };
    const joyo = d.han || d.joyo || d.joyoR ? item('상용한자', [['학습', d.han], ['빈칸', d.joyo], ['읽기', d.joyoR]].map(([t, n]) => `${t} <b>${n || 0}</b>`).join(' / ')) : '';
    const rest = [['일무따', one(['외움', d.ilmk], ['퀴즈', d.ilm])], [JPN.life.name, one(['외움', d.lifek], ['퀴즈', sum(d, 'life', 'lifeR')])]].filter(x => x[1]), etc = solved(d) + (d.heard || 0);
    if (!joyo && !rest.length && etc) rest.push(['그 밖의 학습', `<b>${etc}</b>`]);
    return `${joyo ? `<p>${joyo}</p>` : ''}${rest.length ? `<p>${rest.map(x => item(...x)).join('')}</p>` : ''}${joyo || rest.length ? '' : '<p>기록 없음</p>'}`;
  }
  /* 날짜를 누르면 그 칸 위에 뜨는 말풍선. 카드 밖으로 나가지 않게 옆으로 민다 */
  function place() {
    const b = $('.bubble'), c = $('.cal [aria-pressed=true]'); if (!b || !c) return;
    const mid = c.offsetLeft + c.offsetWidth / 2, x = Math.max(0, Math.min(b.parentNode.clientWidth - b.offsetWidth, mid - b.offsetWidth / 2));
    b.style.left = x + 'px'; b.style.top = c.offsetTop - b.offsetHeight - 9 + 'px'; b.style.setProperty('--at', mid - x + 'px');
  }
  const unpop = () => { if (!sel) return; sel = 0; $('.bubble')?.remove(); $('.cal [aria-pressed=true]')?.setAttribute('aria-pressed', 'false'); };
  document.addEventListener('click', e => { if (sel && !e.target.closest('.cal button, .bubble')) unpop(); });
  document.addEventListener('keydown', e => { if (e.key === 'Escape') unpop(); });
  function calendar(log) {
    const now = dateOf(today()), first = Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - back, 1), f = new Date(first), y = f.getUTCFullYear(), m = f.getUTCMonth();
    const start = first / 864e5, days = new Date(Date.UTC(y, m + 1, 0)).getUTCDate(), cells = [];
    for (let i = 0; i < f.getUTCDay(); i++) cells.push('<span></span>');
    for (let i = 0; i < days; i++) {
      const d = start + i, r = log[d] || {}, n = solved(r), lv = n > FULL ? 4 : n >= MANY ? 3 : n >= MID ? 2 : n || r.heard ? 1 : 0;
      cells.push(`<button data-act="stat" data-v="day" data-id="${d}" class="l${lv}" ${d > today() ? 'disabled' : ''} ${d === today() ? 'aria-current="date"' : ''} aria-pressed="${d === sel}" aria-label="${name(d)}, 학습 ${n}개${lv === 4 ? `, ${FULL}개 초과` : ''}${both(r) ? ', 하루 분량 완료' : ''}"><span>${i + 1}</span><small>${both(r) ? '✓' : n || ''}</small></button>`);
    }
    return `<div class="calhead"><button class="icon" data-act="stat" data-v="move" data-id="1" aria-label="지난달">${ARROW('M14.500 6l-6 6 6 6')}</button><b>${y}년 ${m + 1}월</b><button class="icon" data-act="stat" data-v="move" data-id="-1" aria-label="다음 달" ${back ? '' : 'disabled'}>${ARROW('M9.500 6l6 6-6 6')}</button></div>
      <div class="cal">${[...'일월화수목금토'].map(x => `<i>${x}</i>`).join('')}${cells.join('')}${sel ? `<div class="bubble" role="status"><strong>${name(sel)}</strong>${detail(log, sel)}</div>` : ''}</div><div class="today-log">${detail(log, today())}</div>`;
  }
  const ARROW = d => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>`;

  /* 진도 카드는 제목을 눌러 닫고 연다. 닫은 것은 기기에 남는다 */
  const shut = new Set(read('fold', []));
  const fold = (k, name, side, body) => `<h2 class="fold"><button data-act="stat" data-v="fold" data-id="${k}" aria-expanded="${!shut.has(k)}">${name}<span>${side}</span>${ARROW('M6 9.500l6 6 6-6')}</button></h2>${shut.has(k) ? '' : body()}`;
  /* 진도 칸 — 칸마다 고리 두 개(바깥 · 안)가 외운 만큼 찬다. cell = { no, name, a: [외움, 모두], b: [외움, 모두] }, 자료가 없으면 a 가 없다. 상용한자는 w: [학습, 모두] 도 있어 가운데에 물이 찬다 */
  const joyoCells = () => Array.from({ length: UNIT_ALL }, (_, i) => {
    const no = i + 1, ws = UNITS[no]; if (!ws) return { no };
    const rs = ws.filter(w => w.w.includes('[')), n = (b, l) => [l.filter(w => b.known.has(w.id)).length, l.length];
    return { no, name: unitSpan(no), w: (gs => [gs.filter(g => han.has(g.kanji)).length, gs.length])([...new Set(ws.map(w => w.g))]), a: n(BOOKS.blank, ws), b: n(BOOKS.read, rs) };
  });
  const arc = (r, [n, all], cls) => `<circle class="track" cx="22" cy="22" r="${r}"/>${n ? `<circle class="${cls}" cx="22" cy="22" r="${r}" pathLength="100" stroke-dasharray="${n >= all ? 100 : Math.max(2, Math.min(97, n / all * 100)).toFixed(1)} 100"/>` : ''}`;
  /* 가운데 물 — 아래에서부터 찬다. 그림이 왼쪽으로 90도 돌아가 있어 여기서는 x 가 작은 쪽이 아래다. 수면은 살짝 물결친다 */
  const water = ([n, all], R = 11.4) => {
    if (!n) return ''; if (n >= all) return `<circle class="water" cx="22" cy="22" r="${R}"/>`;
    const p = Math.max(.08, Math.min(.94, n / all)), x = 22 - R + 2 * R * p, h = Math.sqrt(R * R - (x - 22) ** 2), a = Math.min(2.4, h / 3), f = v => v.toFixed(2);
    return `<path class="water" d="M${f(x)} ${f(22 - h)}A${R} ${R} 0 ${p > .5 ? 1 : 0} 0 ${f(x)} ${f(22 + h)}C${f(x + a)} ${f(22 + h / 3)} ${f(x - a)} ${f(22 - h / 3)} ${f(x)} ${f(22 - h)}Z"/>`;
  };
  function rings(act, cells, names, sel, title) {
    const has = cells.filter(c => c.a), full = c => c.a[0] >= c.a[1] && c.b[0] >= c.b[1], on = has.find(c => c.no === sel) || has.find(c => !full(c)) || has[0];
    const tot = k => has.reduce(([n, m], c) => [n + c[k][0], m + c[k][1]], [0, 0]), study = has[0].w ? tot('w') : null, num = ([n, m]) => `<b>${n.toLocaleString()}</b> / ${m.toLocaleString()}`;
    const sum = (k, i) => `<span class="ringkey k${k}">${names[i]} ${num(tot(k))}${pct(...tot(k))}</span>`;
    return `<p class="ringsum">${study ? `<span class="ringkey kw">학습 ${num(study)}${pct(...study)}</span>` : ''}${sum('a', 0)}${sum('b', 1)}</p>
      <div class="ringgrid">${cells.map(c => `<button data-act="stat" data-v="${act}" data-id="${c.no}" ${c.a ? `aria-pressed="${c === on}" class="${full(c) ? 'full' : ''}" aria-label="${title(c.no)}, ${c.w ? `학습 ${c.w[0]} / ${c.w[1]}, ` : ''}${names[0]} ${c.a[0]} / ${c.a[1]}, ${names[1]} ${c.b[0]} / ${c.b[1]}"` : `disabled aria-label="${title(c.no)}, 자료 없음"`}><svg viewBox="0 0 44 44" aria-hidden="true">${arc(19.5, c.a || [0, 1], 'ra')}${arc(14.5, c.b || [0, 1], 'rb')}${c.w ? water(c.w) : ''}</svg><span>${c.no}</span></button>`).join('')}</div>
      <p class="day"><b>${title(on.no)} <span lang="ja">${on.name}</span></b>${on.w ? `<span>학습 ${on.w[0]} / ${on.w[1]}자</span>` : ''}<span>${names[0]} ${on.a[0]} / ${on.a[1]}</span><span>${names[1]} ${on.b[0]} / ${on.b[1]}</span></p>`;
  }

  function draw() {
    const log = read('log', {}), d = log[today()] || {}, n = streak(log), late = todayDue().length + hanDue().length + LEVELS.filter(l => l !== 'joyo' && shown(l)).reduce((s, l) => s + Object.values(BOOKS).reduce((t, b) => t + WORDS[l].filter(w => b.known.has(w.id) && b.rev[w.id]?.d <= today()).length, 0), 0);
    const ilm = ILM.progress(), known = (l, b, f = () => true) => WORDS[l].filter(w => f(w) && b.known.has(w.id)).length;
    const extra = ['life', 'exam'].filter(shown).map(l => [JPN[l].name, sum(d, l, l + 'R', l + 'k')]).concat([['일무따 퀴즈', d.ilm || 0], ['복습', d.rev || 0], ['들은 문장', d.heard || 0]]);
    $('#main').innerHTML = `<section class="card stats"><h2>오늘 <span>${n ? `${n}일째 이어서` : ''}</span></h2>
        ${goal('상용한자 학습', hanLog().ids.length, GOAL.han)}${goal('상용한자 빈칸', didToday('blank'), GOAL.word)}${goal('상용한자 읽기', didToday('read'), GOAL.word)}${goal('일무따 외움', d.ilmk || 0, DAILY)}
        <div class="tiles">${extra.map(([k, v]) => `<div><b>${v}</b><span>${k}</span></div>`).join('')}</div>
        ${late ? `<p class="meta">오늘 복습할 것이 ${late}개 있습니다.</p>` : ''}</section>
      <section class="card stats"><h2>데일리 트래커${KEY}</h2>${calendar(log)}</section>
      <section class="card stats">${fold('joyo', '상용한자 진도', `unit ${UNIT_ALL}개`, () => rings('unit', joyoCells(), ['빈칸', '읽기'], selU, i => `unit${i}`))}</section>
      <section class="card stats">${fold('ilm', '일무따 진도', '60과', () => ilm ? rings('lesson', ilm.lessons, ['단어', '문장'], selL, i => `${i}과`) + '<p class="meta">퀴즈에서 한 번에 맞혔거나 「외움」을 누른 것을 셉니다.</p>' : '<p class="meta">일무따 진도를 불러오는 중입니다.</p>')}</section>
      <section class="card stats">${fold('etc', '그 밖의 진도', '', () => `${row('생활표현', known('life', BOOKS.blank), WORDS.life.length, pct(known('life', BOOKS.blank), WORDS.life.length))}
        ${(shown('exam') ? grades('exam') : []).map(gr => { const all = WORDS.exam.filter(w => w.g.jlpt === gr).length, k = known('exam', BOOKS.blank, w => w.g.jlpt === gr); return row('시험필수 ' + gr, k, all, pct(k, all)); }).join('')}`)}</section>
      <button class="modeswitch" data-act="exammode">${examMode ? '기초모드로 전환' : '시험모드로 전환'}</button><p class="credit">일본어 음성 VOICEVOX:No.7</p>`;
    place();
  }
  return { draw, act(v, id) { if (v === 'move') { back = Math.max(0, back + +id); sel = 0; } else if (v === 'fold') flip(shut, 'fold', id); else if (v === 'unit') selU = +id; else if (v === 'lesson') selL = +id; else sel = sel === +id ? 0 : +id; const y = scrollY; draw(); scrollTo(0, y); }, enter() { back = sel = 0; selU = selL = 0; } };
}
