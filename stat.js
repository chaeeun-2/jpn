'use strict';
/* 진도 화면 — 오늘 · 달력(데일리 트래커) · 전체 진도. 숫자는 이 기기에 남은 기록에서만 읽는다.
   하루 기록 log = { 날: { 단계(joyo · joyoR · life · exam …): 새로 외운 단어, ilmk: 일무따에서 「외움」 한 것, ilm: 푼 퀴즈, rev: 복습, heard: 들은 문장 } } */
function makeSTAT() {
  const DAILY = 20, sum = (d, ...ks) => ks.reduce((n, k) => n + (d[k] || 0), 0);
  let back = 0, sel = today();
  const dateOf = d => new Date(d * 864e5), name = d => { const t = dateOf(d); return `${t.getUTCMonth() + 1}월 ${t.getUTCDate()}일 ${'일월화수목금토'[t.getUTCDay()]}요일`; };
  const solved = d => LEVELS.reduce((n, l) => n + sum(d, l, l + 'R'), sum(d, 'ilmk', 'ilm', 'rev'));
  const both = d => Math.min(d.joyo || 0, d.joyoR || 0) >= (GOAL('joyo') || 30) && (d.ilmk || 0) >= DAILY;     // 상용한자 빈칸 · 읽기와 일무따 외움을 모두 채운 날
  const gauge = (n, all) => `<div class="gauge"><i style="width:${all ? Math.min(100, n / all * 100) : 0}%"></i></div>`;
  const row = (t, n, all, more = '') => `<div class="prog"><p><span>${t}</span><span><b>${n.toLocaleString()}</b>${all ? ` / ${all.toLocaleString()}` : '개'}${more}</span></p>${all ? gauge(n, all) : ''}</div>`;
  const pct = (n, all) => all ? `<em>${n && n / all < .01 ? '1% 미만' : Math.floor(n / all * 100) + '%'}</em>` : '';

  function streak(log) {                                  // 오늘 아직 안 했으면 어제까지 이어진 날
    let d = today(), n = 0; const did = x => log[x] && solved(log[x]) + (log[x].heard || 0) > 0;
    if (!did(d)) d--;
    while (did(d)) { n++; d--; }
    return n;
  }
  function detail(log) {
    const d = log[sel] || {}, parts = [...LEVELS.flatMap(l => [[JPN[l].name + (d[l + 'R'] ? ' 빈칸' : ''), d[l]], [JPN[l].name + ' 읽기', d[l + 'R']]]), ['일무따 외움', d.ilmk], ['일무따 퀴즈', d.ilm], ['복습', d.rev], ['들은 문장', d.heard]].filter(x => x[1]);
    return `<p class="day"><b>${name(sel)}</b> ${parts.length ? parts.map(([k, n]) => `<span>${k} ${n}</span>`).join('') : '<span>기록 없음</span>'}</p>`;
  }
  function calendar(log) {
    const now = dateOf(today()), first = Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - back, 1), f = new Date(first), y = f.getUTCFullYear(), m = f.getUTCMonth();
    const start = first / 864e5, days = new Date(Date.UTC(y, m + 1, 0)).getUTCDate(), cells = [];
    for (let i = 0; i < f.getUTCDay(); i++) cells.push('<span></span>');
    for (let i = 0; i < days; i++) {
      const d = start + i, r = log[d] || {}, n = solved(r), lv = n >= 40 ? 3 : n >= 20 ? 2 : n || r.heard ? 1 : 0;
      cells.push(`<button data-act="stat" data-v="day" data-id="${d}" class="l${lv}" ${d > today() ? 'disabled' : ''} ${d === today() ? 'aria-current="date"' : ''} aria-pressed="${d === sel}" aria-label="${name(d)}, 학습 ${n}개${both(r) ? ', 하루 분량 완료' : ''}"><span>${i + 1}</span><small>${both(r) ? '✓' : n || ''}</small></button>`);
    }
    return `<div class="calhead"><button class="icon" data-act="stat" data-v="move" data-id="1" aria-label="지난달">${ARROW('M14.500 6l-6 6 6 6')}</button><b>${y}년 ${m + 1}월</b><button class="icon" data-act="stat" data-v="move" data-id="-1" aria-label="다음 달" ${back ? '' : 'disabled'}>${ARROW('M9.500 6l6 6-6 6')}</button></div>
      <div class="cal">${[...'일월화수목금토'].map(x => `<i>${x}</i>`).join('')}${cells.join('')}</div>${detail(log)}
      <p class="key"><span class="l1"></span>1개부터 <span class="l2"></span>20개부터 <span class="l3"></span>40개부터<span class="r">✓ 하루 분량 완료</span></p>`;
  }
  const ARROW = d => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>`;

  function draw() {
    const log = read('log', {}), d = log[today()] || {}, n = streak(log), g = GOAL('joyo'), late = LEVELS.reduce((s, l) => s + Object.values(BOOKS).reduce((t, b) => t + WORDS[l].filter(w => b.known.has(w.id) && b.rev[w.id]?.d <= today()).length, 0), 0);
    const ilm = ILM.progress(), known = (l, b, f = () => true) => WORDS[l].filter(w => f(w) && b.known.has(w.id)).length;
    const extra = ['life', 'exam'].map(l => [JPN[l].name, sum(d, l, l + 'R')]).concat([['일무따 퀴즈', d.ilm || 0], ['복습', d.rev || 0], ['들은 문장', d.heard || 0]]);
    const kan = WORDS.joyo.filter(w => w.w.includes('[')).length;
    $('#main').innerHTML = `<section class="card stats"><h2>오늘 <span>${n ? `${n}일째 이어서` : ''}</span></h2>
        ${row('상용한자 빈칸', d.joyo || 0, g)}${row('상용한자 읽기', d.joyoR || 0, g)}${row('일무따 외움', d.ilmk || 0, DAILY)}
        <div class="tiles">${extra.map(([k, v]) => `<div><b>${v}</b><span>${k}</span></div>`).join('')}</div>
        ${late ? `<p class="meta">지금 복습할 단어가 ${late}개 있습니다.</p>` : ''}</section>
      <section class="card stats"><h2>데일리 트래커</h2>${calendar(log)}</section>
      <section class="card stats"><h2>전체 진도</h2>
        ${row('상용한자 빈칸', known('joyo', BOOKS.blank), WORDS.joyo.length, pct(known('joyo', BOOKS.blank), WORDS.joyo.length))}
        ${row('상용한자 읽기', known('joyo', BOOKS.read), kan, pct(known('joyo', BOOKS.read), kan))}
        ${Object.entries(UNITS).map(([u, ws]) => { const rs = ws.filter(w => w.w.includes('[')), n = (b, a) => a.filter(w => b.known.has(w.id)).length;
          return `<div class="unit">${row(`unit${u} 빈칸`, n(BOOKS.blank, ws), ws.length, pct(n(BOOKS.blank, ws), ws.length))}${row(`unit${u} 읽기`, n(BOOKS.read, rs), rs.length, pct(n(BOOKS.read, rs), rs.length))}</div>`; }).join('')}
        ${ilm ? row('일무따 단어', ilm.w, ilm.W, pct(ilm.w, ilm.W)) + row('일무따 문장', ilm.s, ilm.S, pct(ilm.s, ilm.S)) : '<p class="meta">일무따 진도를 불러오는 중입니다.</p>'}
        ${row('생활표현', known('life', BOOKS.blank), WORDS.life.length, pct(known('life', BOOKS.blank), WORDS.life.length))}
        ${grades('exam').map(gr => { const all = WORDS.exam.filter(w => w.g.jlpt === gr).length, k = known('exam', BOOKS.blank, w => w.g.jlpt === gr); return row('시험필수 ' + gr, k, all, pct(k, all)); }).join('')}
        <p class="meta">일무따는 퀴즈에서 한 번에 맞혔거나 「외움」을 누른 것을 셉니다.</p></section>`;
  }
  return { draw, act(v, id) { if (v === 'move') { back = Math.max(0, back + +id); } else sel = +id; const y = scrollY; draw(); scrollTo(0, y); }, enter() { back = 0; sel = today(); } };
}
