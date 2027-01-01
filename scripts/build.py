#!/usr/bin/env python3
"""data/*.json 을 검사하고 앱이 읽는 파일(words.js · sw.js · manifest)을 만든다.

  python3 scripts/build.py

틀린 곳이 있으면 어디가 틀렸는지 적고 멈춘다. 형식은 README.md 「자료 형식」.
"""
import hashlib
import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
LEVELS = [("joyo", "상용한자"), ("life", "생활표현"), ("exam", "시험필수")]
APP = ["index.html", "style.css", "app.js", "ilmquiz.js", "ilm.js", "stat.js", "life.js", "card.js", "ilmutta/book.json"]
RUBY = re.compile(r"\[([^\[\]|{}]+)\|([ぁ-ゖー]+)\]")
KANJI = re.compile(r"[\u3400-\u9fff々]")
VOICE = ""                                # 목소리 판. 지금은 VOICEVOX No.7 「アナウンス」
TYPES = {"음", "훈", "예외", ""}


def plain(s):
    return RUBY.sub(r"\1", s)


def reading(s):
    return RUBY.sub(r"\2", s)


def voice_name(key):
    """소리 파일 이름. 글이 바뀌면 이름도 바뀌어, 옛 소리가 새 글에 붙지 않는다. 목소리를 바꿀 때는 VOICE 를 고친다."""
    return hashlib.sha1((VOICE + key).encode()).hexdigest()[:10]


def card_stars(card):
    """학습 카드의 별표 단어 가운데 상용한자 묶음에 없는 것(급수 N5 · N4 이거나 별표를 단 것). 앱의 cardWord 와 같은 기준이다."""
    return [r for c in card.values() for l in [*(x[2] for x in c["w"]), c["sp"]] for r in l if isinstance(r[1], str) and (r[2] >= 4 or len(r) > 3 and r[3])]


def add_card_voice(card):
    have, lack = {f.stem for f in (ROOT / "voice").glob("*.m4a")}, set()
    for r in card_stars(card):
        v = voice_name("c|" + r[0])
        if v + "w" in have:
            r[:] = [*r, 0][:4] + [v]                     # [단어, 뜻, 급수, 별표, 소리]
        else:
            lack.add(r[0])
    if lack:
        print(f"알림: 소리 파일이 없는 별표 단어 {len(lack)}개 — scripts/voice.py 를 돌릴 것")


def add_voice(data):
    """소리가 다 있는 단어에만 파일 이름(v)을 적는다. 없는 단어는 앱이 기기 음성으로 읽는다."""
    have, lack = {f.stem for f in (ROOT / "voice").glob("*.m4a")}, 0
    for lv in data.values():
        for g in lv["groups"]:
            for k in ("on", "kun"):
                names = [voice_name(f"r|{g.get('kanji')}|{r}") for r in g.get(k, [])]
                if names and all(n + "r" in have for n in names):
                    g["v" + k] = names
                lack += bool(names) and "v" + k not in g
            for w in g["words"]:
                v = voice_name(w["id"] + "|" + w["ex"])
                if all(v + k in have for k in "wsq"):
                    w["v"] = v
                    if v + "k" in have and v + "l" in have:
                        w["vk"] = 1
                lack += "v" not in w
    if lack:
        print(f"알림: 소리 파일이 없는 것 {lack}개 — README 「소리 만들기」대로 scripts/voice.py 를 돌릴 것")


def check_ruby(s, where, errs):
    rest = RUBY.sub("", s)
    if re.search(r"[\[\]|]", rest):
        errs.append(f"{where}: 읽기 표시 형식이 틀림 — {s}")
    elif KANJI.search(rest):
        errs.append(f"{where}: 읽기가 없는 한자 — {KANJI.search(rest).group()} ({s})")


def load():
    errs, out, seen = [], {}, set()
    for lv, name in LEVELS:
        groups = json.loads((ROOT / "data" / f"{lv}.json").read_text(encoding="utf-8"))
        for g in groups:
            head = g.get("kanji") or g.get("title")
            if not head:
                errs.append(f"{name}: kanji 또는 title 이 없는 묶음")
                continue
            if g.get("kanji") and not g.get("hunum"):
                errs.append(f"{name} {head}: 뜻 · 음(hunum)이 없음")
            if lv == "joyo" and not isinstance(g.get("unit"), int):
                errs.append(f"{name} {head}: unit 번호가 없음")
            for w in g.get("words", []):
                where = f"{name} {head} {plain(w.get('w', '?'))}"
                missing = [k for k in ("w", "ko", "ex", "exko") if not w.get(k)]
                if missing:
                    errs.append(f"{where}: 빠진 칸 {missing}")
                    continue
                if w.get("type", "") not in TYPES:
                    errs.append(f"{where}: type 은 음 · 훈 · 예외 중 하나")
                check_ruby(w.get("tip", ""), where, errs)
                blanks = re.findall(r"\{[^{}]*\}", w["ex"])
                if len(blanks) != 1:
                    errs.append(f"{where}: 예문의 빈칸 {{}} 은 꼭 하나")
                check_ruby(w["w"], where, errs)
                check_ruby(w["ex"].replace("{", "").replace("}", ""), where, errs)
                # 외움 · 책갈피 기록이 이 id 에 붙는다. 만드는 규칙을 바꾸면 기록이 끊긴다.
                w["id"] = f"{lv}:{head}:{plain(w['w'])}:{reading(w['w'])}"
                if w["id"] in seen:
                    errs.append(f"{where}: 같은 단어가 두 번 있음")
                seen.add(w["id"])
        out[lv] = {"name": name, "groups": groups}
    # 읽기 퀴즈에서 틀린 보기로 내면 안 되는 읽기 — scripts/alt_readings.py 가 만든다
    alt = json.loads((ROOT / "data" / "alt.json").read_text(encoding="utf-8"))
    for lv in out.values():
        for g in lv["groups"]:
            for w in g["words"]:
                if w.get("id") in alt:
                    w["alt"] = alt[w["id"]]
    return out, errs


TAGS = {"유래", "이름", "지명", "표현", "읽기", "구별"}


def load_story(groups):
    """data/story.txt — 학습 카드의 이야기. 한 줄 = 「한자 종류 단어 = 설명」"""
    errs, out, known = [], {}, {g["kanji"] for g in groups}
    for i, line in enumerate((ROOT / "data" / "story.txt").read_text(encoding="utf-8").splitlines(), 1):
        if not line.strip() or line.startswith("#"):
            continue
        m = re.fullmatch(r"(\S) (\S+) (.+?) = (.+)", line)
        if not m or m[1] not in known or m[2] not in TAGS:
            errs.append(f"story.txt {i}번째 줄: 형식이 틀림 — {line[:40]}")
            continue
        if re.search(r"[\[\]|]", RUBY.sub("", m[3] + m[4])):
            errs.append(f"story.txt {i}번째 줄: 읽기 표시 형식이 틀림 — {line[:40]}")
        if any(s[:2] == [m[2], m[3]] for s in out.get(m[1], [])):
            errs.append(f"story.txt {i}번째 줄: 같은 이야기가 두 번 들어감 — {line[:40]}")
        out.setdefault(m[1], []).append([m[2], m[3], m[4]])
    return out, errs


SW = """/* 자동 생성 — scripts/build.py. 직접 고치지 말 것. */
const V = 'jpn-%s';
const SHELL = %s;
self.addEventListener('install', e => {
  e.waitUntil(caches.open(V)
    .then(c => c.addAll(SHELL.map(u => new Request(u, { cache: 'reload' }))))
    .then(() => self.skipWaiting()));
});
/* 같은 주소를 쓰는 영어 단어장의 캐시는 건드리지 않는다 — jpn- 으로 시작하는 것만 지운다 */
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys()
    .then(ks => Promise.all(ks.filter(k => k.startsWith('jpn-') && k !== V).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});
/* 네트워크 우선, 끊기면 캐시 */
self.addEventListener('fetch', e => {
  const r = e.request;
  if (r.method !== 'GET' || new URL(r.url).origin !== location.origin) return;
  if (r.url.includes('.m4a')) return;                    // 일무따 소리는 ilm.js 가 따로 보관한다
  e.respondWith(fetch(r, { cache: 'no-cache' }).then(res => {
    if (res.ok) { const c = res.clone(); e.waitUntil(caches.open(V).then(k => k.put(r, c))); }
    return res;
  }).catch(() => caches.match(r, { ignoreSearch: true }).then(h => h || caches.match('./index.html'))));
});
"""


def main():
    data, errs = load()
    story, more = load_story(data["joyo"]["groups"])
    errs += more
    if errs:
        sys.exit("틀린 곳 %d개\n- %s" % (len(errs), "\n- ".join(errs)))
    add_voice(data)
    js = "/* 자동 생성 — scripts/build.py. 직접 고치지 말 것. */\nwindow.JPN = " \
         + json.dumps(data, ensure_ascii=False, separators=(",", ":")) + ";\n"
    (ROOT / "words.js").write_text(js, encoding="utf-8")
    # 학습 카드 — 읽기별 단어(data/card.json, scripts/card_words.py 가 만든다)와 이야기를 한 파일로
    card = json.loads((ROOT / "data" / "card.json").read_text(encoding="utf-8"))
    words = {g["kanji"]: g["words"] for g in data["joyo"]["groups"]}
    add_card_voice(card)
    for k, v in story.items():
        told = {plain(w) for _, w, _ in v}
        card.setdefault(k, {"w": [], "sp": [], "on": [], "kun": []})
        card[k]["s"] = v
        card[k]["sp"] = [r for r in card[k]["sp"] if plain(r[0] if isinstance(r[1], str) else words[r[0]][r[1]]["w"]) not in told]
    for g in data["joyo"]["groups"]:
        if g["kanji"] not in card or not card[g["kanji"]]["w"]:
            print(f"알림: {g['kanji']} 의 카드 단어가 없음 — scripts/card_words.py 를 돌릴 것")
    (ROOT / "card.js").write_text("/* 자동 생성 — scripts/build.py. 재료는 data/card.json · data/story.txt */\nwindow.CARD = {\n"
        + ",\n".join(f"{json.dumps(k, ensure_ascii=False)}:{json.dumps(v, ensure_ascii=False, separators=(',', ':'))}" for k, v in card.items())
        + "\n};\n", encoding="utf-8")
    # 홈 화면 위젯(클로드 위젯 등)이 읽는 작은 파일 — 단어 · 읽기 · 뜻만
    (ROOT / "widget").mkdir(exist_ok=True)
    for lv, _ in LEVELS:
        rows = [{"word": plain(w["w"]), "reading": reading(w["w"]), "meaning": w["ko"]}
                for g in json.loads((ROOT / "data" / f"{lv}.json").read_text(encoding="utf-8")) for w in g["words"]]
        (ROOT / "widget" / f"{lv}.json").write_text(json.dumps(rows, ensure_ascii=False, indent=0) + "\n", encoding="utf-8")
    # 아이콘 주소에 버전을 붙인다 — 같은 주소면 iPhone 이 옛 아이콘을 계속 쓴다
    v = hashlib.sha256((ROOT / "icons" / "icon-180.png").read_bytes()).hexdigest()[:8]
    page = ROOT / "index.html"
    page.write_text(re.sub(r"(icons/icon-\d+\.png)(\?v=\w+)?", rf"\1?v={v}", page.read_text(encoding="utf-8")), encoding="utf-8")
    (ROOT / "manifest.webmanifest").write_text(json.dumps({
        "name": "한자 퀴즈", "short_name": "한자 퀴즈", "lang": "ko",
        "start_url": "./", "scope": "./", "display": "standalone",
        "background_color": "#E8EEF0", "theme_color": "#E8EEF0",
        "icons": [
            *({"src": f"./icons/icon-{s}.png?v={v}", "sizes": f"{s}x{s}", "type": "image/png"} for s in (192, 512)),
            {"src": f"./icons/icon-maskable-512.png?v={v}", "sizes": "512x512", "type": "image/png", "purpose": "maskable"}],
    }, ensure_ascii=False, indent=1), encoding="utf-8")
    h = hashlib.sha256(js.encode())
    for f in APP:
        h.update((ROOT / f).read_bytes())
    shell = ["./", *(f"./{f}" for f in APP), "./words.js", "./manifest.webmanifest", "./icons/icon-180.png"]
    (ROOT / "sw.js").write_text(SW % (h.hexdigest()[:12], json.dumps(shell)), encoding="utf-8")
    for d in data.values():
        print(f"{d['name']}: 묶음 {len(d['groups'])}개 · 단어 {sum(len(g['words']) for g in d['groups'])}개")


if __name__ == "__main__":
    main()
