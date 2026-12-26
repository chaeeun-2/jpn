'use strict';
/* 일무따 퀴즈의 문제 만들기 — 화면은 ilm.js 가 그린다.
   종류: blank 문장 빈칸 · mean 단어 보고 뜻 · word 뜻 보고 단어 · hear 소리 듣고 뜻
   동사 · 형용사는 문장에 나온 모양(書き · 書いて …)대로 비우고, 보기도 같은 모양으로 바꿔 낸다. */
function makeQuiz(ALL) {
  const RB = /\[([^|\]]+)\|([^\]]+)\]/g;
  const bare = s => s.replace(RB, '$1'), yomi = s => s.replace(RB, '$2');
  const ROW = { う: 'わいえお', く: 'かきけこ', ぐ: 'がぎげご', す: 'さしせそ', つ: 'たちてと', ぬ: 'なにねの', ぶ: 'ばびべぼ', む: 'まみめも', る: 'らりれろ' };
  const ONBIN = { う: 'って', つ: 'って', る: 'って', む: 'んで', ぶ: 'んで', ぬ: 'んで', く: 'いて', ぐ: 'いで', す: 'して' };
  /* 책에 ① ⑤ 표시가 없는 동사 */
  const ONE = new Set(['食べる', '見る', '開ける', '閉める', '借りる', '着る', 'くれる', 'あげる', '考える', '気を付ける']);
  const FIVE = new Set(['行く', '帰る', '買う', '飲む', '呼ぶ', '出す', 'サボる']);
  const NOUN = new Set(['かばん', 'うち', 'たばこ', 'のり', 'りんご', 'みかん', 'しょうゆ', 'うそ', 'おじ', 'おば', 'けんか', 'ばんそうこう', 'おじいさん', 'おばあちゃん']);
  /* 우리말로는 달라 보여도 서로 바꿔 쓸 수 있어 함께 내면 안 되는 뜻 */
  const SAME = [['나', '저'], ['당신', '너'], ['별로', '그다지', '그렇게', '그토록', '전혀'], ['아내', '부인'], ['아주', '엄청', '꽤', '정말로', '매우', '더', '훨씬', '좀 더', '진짜'], ['모두', '전부'],
    ['여기', '이쪽', '이것'], ['거기', '그쪽', '그것'], ['저기', '저쪽', '저것'], ['어디', '어느 쪽', '어느 것', '무엇', '어느'], ['누구', '어느 분'], ['서류', '문서'], ['아파트', '연립주택', '집', '방'], ['사람', '분'],
    ['간단한', '쉽다'], ['가다', '돌아가다'], ['오다', '돌아오다'], ['그럼', '그래서', '그리고', '게다가'], ['이제', '곧', '벌써', '방금', '마침'], ['구두', '운동화', '스니커'], ['어떻게', '어때', '어떻습니까?'], ['고마워', '정말 고맙습니다'],
    ['안녕', '안녕하세요'], ['만들다', '요리'], ['펴다', '열다'], ['접다', '닫다'], ['세우다', '서다'], ['이야기', '말'], ['항상', '자주', '잘'], ['주다', '주시다', '건네주다', '가져다 주다'], ['사장', '부장', '과장']];
  const senses = m => { const s = m.replace(/^[①⑤]\s*/, '').replace(/\([^)]*\)/g, '').split(/[,;/]/).map(x => x.trim()).filter(Boolean); return [...s, ...SAME.flatMap((g, i) => s.some(x => g.includes(x)) ? ['#' + i] : [])]; };
  const clean = m => m.replace(/^[①⑤]\s*/, '');

  function posOf(it) {
    const p = bare(it.j);
    if (/^①/.test(it.m) || ONE.has(p)) return 'v1';
    if (p !== '持って行く' && (/^⑤/.test(it.m) || FIVE.has(p))) return p === 'くださる' || p === 'ある' ? 'v' : 'v5';
    if (/[るく]$/.test(p) && /다$/.test(it.m)) return 'v';                // する · 来る 무리 — 뜻만 묻는다
    if (/ます$/.test(p)) return 'masu';
    if (/い$/.test(p) && /다(\([^)]*\))?$/.test(it.m)) return p === 'いい' || p === 'かっこいい' || p === '気持ち悪い' ? 'i0' : 'i';
    if (/な$/.test(p) && !['どんな', '大きな', '色々な', 'みんな'].includes(p)) return 'na';
    if (NOUN.has(p) || /^[おご]?[\u3400-\u9fff々ァ-ヶーＴ]+(さん|い|り|み|ゴム|けん|え|れ)?$/.test(p) || (p.match(/[\u3400-\u9fff]/g) || []).length > 1 && /[\u3400-\u9fff]$/.test(p)) return 'n';
    return 'x';
  }
  const WORDS = ALL.filter(it => it.k === 'w' || (it.k === 'c' && !it.who)), SENT = ALL.filter(it => !WORDS.includes(it));
  for (const w of WORDS) { w.pos = posOf(w); w.sen = senses(w.m); w.kan = (bare(w.j).match(/[\u3400-\u9fff]/g) || []).join(''); }
  const fam = p => p[0] === 'v' ? 'v' : p[0] === 'i' ? 'i' : p;

  /* 활용 — 문장에서 비울 모양. 뒤에 무엇이 와야 그 모양인지도 함께 본다 */
  function bend(w, form) {
    const b = w.j.slice(0, -1), z = w.j.at(-1);
    if (w.pos === 'v5') {
      if (form === 'te' || form === 'ta') { const t = bare(w.j) === '行く' ? 'って' : ONBIN[z]; return b + (form === 'te' ? t : t.replace('て', 'た').replace('で', 'だ')); }
      return b + ({ dic: z, nai: ROW[z][0], masu: ROW[z][1], ba: ROW[z][2], ou: ROW[z][3] })[form];
    }
    if (w.pos === 'v1') return b + ({ dic: 'る', nai: '', masu: '', ba: 'れ', ou: 'よ', te: 'て', ta: 'た' })[form];
    if (w.pos === 'i') return b + ({ i: 'い', ku: 'く', kat: 'かった', ker: 'けれ' })[form];
    if (w.pos === 'na') return b;
    return w.j;
  }
  const AFTER = { masu: /^(ま[すせし]|たい|たく|たか|ながら|すぎ|に(\[行|\[来))/, nai: /^な[いかくけ]/, ba: /^ば/, ou: /^う/, te: /^/, ta: /^(?!い|く|だ)/, dic: /^/, i: /^/, ku: /^(な|て|\[)/, kat: /^/, ker: /^ば/, '': /^/ };
  const FORMS = { v5: ['te', 'ta', 'masu', 'nai', 'ba', 'ou', 'dic'], v1: ['te', 'ta', 'masu', 'nai', 'ba', 'ou', 'dic'], i: ['i', 'ku', 'kat', 'ker'], na: [''], n: [''], x: [''] };
  const byLen = [...WORDS].filter(w => FORMS[w.pos] && !/[～。]/.test(w.j)).sort((a, b) => b.j.length - a.j.length);
  const isKana = s => /^[ぁ-ゖー]+$/.test(s), isKata = s => /^[ァ-ヶーＴ]+$/.test(s);
  function blanks(s) {
    if (s.blk) return s.blk;
    const out = [], used = [];
    for (const w of byLen) {
      if (w.l.no > s.l.no) continue;                       // 아직 안 배운 과의 단어는 비우지 않는다
      for (const f of FORMS[w.pos]) {
        const t = bend(w, f); let i = -1;
        while ((i = s.j.indexOf(t, i + 1)) >= 0) {
          const pre = s.j.slice(0, i), post = s.j.slice(i + t.length), p = pre.at(-1) || '', n = post[0] || '';
          if ((pre.match(/\[/g) || []).length !== (pre.match(/\]/g) || []).length) continue;
          if (!AFTER[f].test(post) || used.some(([a, b]) => i < b && i + t.length > a)) continue;
          if (t[0] === '[' && p === ']' || /\]$/.test(t) && n === '[') continue;      // 더 긴 말의 일부
          if (isKata(t[0]) && /[ァ-ヶー]/.test(p) || isKata(t.at(-1)) && /[ァ-ヶー]/.test(n)) continue;
          if (/^[ぁ-ゖ]/.test(t) && p && !/[、。「」！？ \]はがをにもでのと]/.test(p)) continue;
          if (isKana(t) && (t.length < 2 || p === ']' || fam(w.pos) === 'v' && p && !/[、。をにがはもと]/.test(p) || w.pos === 'x' && p && !/[、。「」！？ はがをにも]/.test(p))) continue;
          if (t === 'よく' && /[てな]/.test(n)) continue;             // いい 의 활용
          used.push([i, i + t.length]); out.push({ w, f, a: i, b: i + t.length }); break;
        }
      }
    }
    return s.blk = out.filter((o, i) => out.findIndex(q => q.a === o.a) === i);
  }

  const mix = a => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  const clash = (a, b) => a.sen.some(x => b.sen.some(y => x === y || x[0] !== '#' && y[0] !== '#' && Math.min(x.length, y.length) > 1 && (x.includes(y) || y.includes(x))))
    || (a.kan && a.kan === b.kan) || yomi(a.j) === yomi(b.j);
  /* 틀린 보기 셋 — 같은 품사, 가까운 과를 먼저 */
  function others(w, ok = () => true) {
    const got = [], rank = new Map(WORDS.map(o => [o, (fam(o.pos) === fam(w.pos) ? 0 : 40) + Math.min(Math.abs(o.l.no - w.l.no), 20) + Math.random() * 8]));
    for (const o of [...WORDS].sort((a, b) => rank.get(a) - rank.get(b))) {
      if (o === w || clash(o, w) || !ok(o) || got.some(g => clash(g, o))) continue;
      got.push(o); if (got.length === 3) break;
    }
    return got;
  }
  /* 문장끼리는 뜻이 되는 말(한자 · 가타카나)이 다른 것만 섞는다 — 「학생입니까/학생이에요」는 일본어로 같은 말이다 */
  const core = s => s.core ??= [...new Set(bare(s.j).match(/[\u3400-\u9fff々]+|[ァ-ヶー]{2,}/g) || [])].sort().join();
  function make(it, type) {
    if (type === 'hear' && SENT.includes(it)) {
      const got = [];
      for (const o of mix(SENT.filter(o => Math.abs(o.l.no - it.l.no) < 2 && core(o))).sort((a, b) => (a.l !== it.l) - (b.l !== it.l) || (a.k !== it.k) - (b.k !== it.k)))
        if (core(o) !== core(it) && o.m !== it.m && !got.some(g => core(g) === core(o) || g.m === o.m)) { got.push(o); if (got.length === 3) break; }
      return { it, type, long: true, opts: mix([it, ...got].map(o => ({ id: o.id, ko: o.m, sub: o.j }))) };
    }
    if (type === 'blank') {
      const all = blanks(it), pick = [b => b.w.l === it.l && b.w.pos !== 'x', b => b.w.pos !== 'x', () => true].map(f => all.filter(f)).find(a => a.length), b = mix([...pick])[0];
      const same = o => (b.f ? fam(o.pos) === fam(b.w.pos) && FORMS[o.pos]?.includes(b.f) : b.w.pos === 'na' ? o.pos === 'na' : !['v1', 'v5', 'v', 'i', 'i0', 'na', 'masu'].includes(o.pos)) && !/[～。]/.test(o.j)
        && !it.j.includes(o.j);
      return { it, type, cut: [it.j.slice(0, b.a), it.j.slice(b.a, b.b), it.j.slice(b.b)], w: b.w,
        opts: mix([b.w, ...others(b.w, same)].map(o => ({ id: o.id, ja: bend(o, b.f), sub: clean(o.m) }))) };
    }
    const os = mix([it, ...others(it)]);
    return { it, type, w: it, opts: os.map(o => type === 'word' ? { id: o.id, ja: o.j, sub: clean(o.m) } : { id: o.id, ko: clean(o.m), sub: o.j }) };
  }
  const answer = q => q.type === 'blank' ? q.w.id : q.it.id;
  /* 이 항목으로 낼 수 있는 종류 */
  const types = it => WORDS.includes(it) ? ['mean', 'word', ...(it.b ? ['hear'] : [])] : [...(blanks(it).length ? ['blank'] : []), ...(it.b && core(it) ? ['hear'] : [])];
  /* 한 판 20문제(하루 분량이 남았으면 남은 만큼). 섞어서 낼 때는 단어 절반, 빈칸, 문장 듣기를 고루 — 덜 나온 것부터 */
  const seen = new Map();
  function round(items, type, size = 20, ok = new Set()) {
    const least = a => mix([...a]).sort((x, y) => (seen.get(x) || 0) + ok.has(x) - (seen.get(y) || 0) - ok.has(y));
    let qs;
    if (type !== 'mix') qs = least(items.filter(it => types(it).includes(type))).slice(0, size).map(it => [it, type]);
    else {
      const w = least(items.filter(it => WORDS.includes(it))), s = least(items.filter(it => !WORDS.includes(it) && types(it).length));
      const ns = Math.min(s.length, Math.max(size >> 1, size - w.length)), nw = Math.min(w.length, size - ns);
      let h = 0;
      qs = [...w.slice(0, nw).map(it => [it, mix(types(it))[0]]), ...s.slice(0, ns).map(it => { const t = types(it), hear = t.includes('hear') && (!t.includes('blank') || h < 3); if (hear) h++; return [it, hear ? 'hear' : 'blank']; })];
    }
    qs.forEach(([it]) => seen.set(it, (seen.get(it) || 0) + 1));
    return mix(qs);
  }
  return { round, make, answer, types, blanks, clean, WORDS, SENT, clash };
}
if (typeof module !== 'undefined') module.exports = makeQuiz;
