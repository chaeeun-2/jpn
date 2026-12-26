#!/usr/bin/env python3
"""data/*.json 을 검사하고 앱이 읽는 파일(words.js · sw.js · manifest · 아이콘)을 만든다.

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
APP = ["index.html", "style.css", "app.js"]
RUBY = re.compile(r"\[([^\[\]|{}]+)\|([ぁ-ゖー]+)\]")
KANJI = re.compile(r"[\u3400-\u9fff々]")
TYPES = {"음", "훈", "예외", ""}


def plain(s):
    return RUBY.sub(r"\1", s)


def reading(s):
    return RUBY.sub(r"\2", s)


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
            for w in g.get("words", []):
                where = f"{name} {head} {plain(w.get('w', '?'))}"
                missing = [k for k in ("w", "ko", "ex", "exko") if not w.get(k)]
                if missing:
                    errs.append(f"{where}: 빠진 칸 {missing}")
                    continue
                if w.get("type", "") not in TYPES:
                    errs.append(f"{where}: type 은 음 · 훈 · 예외 중 하나")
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
    return out, errs


def icons():
    from PIL import Image, ImageDraw, ImageFont
    font = next((p for p in ("/System/Library/Fonts/ヒラギノ明朝 ProN.ttc",
                             "/System/Library/Fonts/Hiragino Mincho ProN.ttc") if Path(p).exists()), None)
    if not font:
        sys.exit("아이콘용 글꼴(히라기노 명조)을 찾지 못함")
    n = 1024
    im = Image.new("RGB", (n, n), "#F7FAF8")
    d = ImageDraw.Draw(im)
    for a in range(0, n, 44):
        d.line([(n // 2, a), (n // 2, a + 22)], fill="#A9CDB9", width=6)
        d.line([(a, n // 2), (a + 22, n // 2)], fill="#A9CDB9", width=6)
    d.text((n / 2, n / 2), "字", font=ImageFont.truetype(font, 560, index=1), fill="#17222E", anchor="mm")
    d.ellipse([132, 132, n - 132, n - 132], outline="#DB3A26", width=38)
    for s in (180, 192, 512):
        im.resize((s, s), Image.LANCZOS).save(ROOT / "icons" / f"icon-{s}.png")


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
  e.respondWith(fetch(r, { cache: 'no-cache' }).then(res => {
    if (res.ok) { const c = res.clone(); e.waitUntil(caches.open(V).then(k => k.put(r, c))); }
    return res;
  }).catch(() => caches.match(r, { ignoreSearch: true }).then(h => h || caches.match('./index.html'))));
});
"""


def main():
    data, errs = load()
    if errs:
        sys.exit("틀린 곳 %d개\n- %s" % (len(errs), "\n- ".join(errs)))
    js = "/* 자동 생성 — scripts/build.py. 직접 고치지 말 것. */\nwindow.JPN = " \
         + json.dumps(data, ensure_ascii=False, separators=(",", ":")) + ";\n"
    (ROOT / "words.js").write_text(js, encoding="utf-8")
    if not (ROOT / "icons" / "icon-512.png").exists():
        icons()
    (ROOT / "manifest.webmanifest").write_text(json.dumps({
        "name": "한자 퀴즈", "short_name": "한자 퀴즈", "lang": "ko",
        "start_url": "./", "scope": "./", "display": "standalone",
        "background_color": "#E8EEF0", "theme_color": "#E8EEF0",
        "icons": [{"src": f"./icons/icon-{s}.png", "sizes": f"{s}x{s}", "type": "image/png"} for s in (192, 512)],
    }, ensure_ascii=False, indent=1), encoding="utf-8")
    h = hashlib.sha256(js.encode())
    for f in APP:
        h.update((ROOT / f).read_bytes())
    shell = ["./", *(f"./{f}" for f in APP), "./words.js", "./manifest.webmanifest", "./icons/icon-180.png"]
    (ROOT / "sw.js").write_text(SW % (h.hexdigest()[:12], json.dumps(shell)), encoding="utf-8")
    for v in data.values():
        print(f"{v['name']}: 묶음 {len(v['groups'])}개 · 단어 {sum(len(g['words']) for g in v['groups'])}개")


if __name__ == "__main__":
    main()
