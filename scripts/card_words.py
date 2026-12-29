#!/usr/bin/env python3
"""학습 카드에 보여 줄 단어를 한자마다 읽기별로 묶는다 → data/card.json

  python3 scripts/card_words.py <급수 목록 폴더> && python3 scripts/build.py      (pip install 'wordfreq[mecab]' 필요)

- 급수 목록: https://github.com/jamsinclair/open-anki-jlpt-decks 의 src/n1~n5.csv (원자료 tanos.co.uk, CC BY). 공식 목록은 2010년부터 없다.
- 재료: data/joyo.json 의 단어 + data/more.txt. 다른 한자에 실린 단어도 N5~N3 이면 가져온다.
- 카드에 바로 보이는 단어 = 음독 · 훈독마다 둘. 급수가 쉬운 것(N5)부터, 같은 급수면 많이 쓰는 것부터.
"""
import csv
import json
import re
import sys
from pathlib import Path

from wordfreq import tokenize, zipf_frequency

ROOT = Path(__file__).resolve().parent.parent
RUBY = re.compile(r"\[([^\[\]|{}]+)\|([^\[\]|{}]+)\]")
CAP = 7                                                  # 읽기 하나에 보여 줄 단어 수
FIX = json.loads((ROOT / "data" / "card_fix.json").read_text(encoding="utf-8"))   # {"한자 on": ["표기", …]} 손으로 고른 것
VOICE = dict(zip("がぎぐげござじずぜぞだぢづでどばびぶべぼぱぴぷぺぽ", "かきくけこさしすせそたちつてとはひふへほはひふへほ"))

I_ROW = dict(zip("うくぐすつぬぶむる", "いきぎしちにびみり"))


def plain(s):
    return RUBY.sub(r"\1", s).replace("～", "")


def reading(s):
    return RUBY.sub(r"\2", s).replace("～", "")


def levels(folder):
    out = {}
    clean = lambda s: re.sub(r"[（(].*?[)）]|[〜~～\s]", "", s)
    for n in (5, 4, 3, 2, 1):
        for row in csv.DictReader(open(Path(folder) / f"n{n}.csv", encoding="utf-8")):
            for e in re.split("[;/、,]", row["expression"]):
                for r in re.split("[;/、,]", row["reading"]):
                    out.setdefault((clean(e), clean(r)), n)
    return out


def soft(r):
    return VOICE.get(r[0], r[0]) + r[1:]


def match(r, g):
    """이 단어에서 한자가 난 소리 r 이 g 의 어느 읽기인지 (음독 · 훈독, 읽기)"""
    list_ = [(t, re.sub(r"\(.*?\)|～|-", "", x)) for t, k in (("음", "on"), ("훈", "kun")) for x in g.get(k) or []]
    for test in (lambda x: x == r, lambda x: soft(x) == soft(r), lambda x: r[-1] == "っ" and len(x) == len(r) and soft(x)[:-1] == soft(r)[:-1],
                 lambda x: len(r) > 1 and soft(r).startswith(soft(x)) and len(x) > 1):
        for t, x in list_:
            if test(x):
                return t, x
    # 동사의 ます 꼴 · 촉음: 合(あ・う) → 試合(しあい), 切(き・る) → 切手(きって)
    for x in g.get("kun") or []:
        m = re.match(r"(.+)\((.)\)$", x)
        if m and soft(r) in (soft(m[1] + I_ROW.get(m[2], m[2])), soft(m[1]) + "っ"):
            return "훈", m[1]
    return None


def main():
    lv = levels(sys.argv[1])

    def level(w):
        a, b = plain(w), reading(w)
        for f in (lambda s: s, lambda s: s.rstrip("だに"), lambda s: s.lstrip("おご"), lambda s: s + "する"):
            if (f(a), f(b)) in lv:
                return lv[f(a), f(b)]
        return 0

    J = json.loads((ROOT / "data" / "joyo.json").read_text(encoding="utf-8"))
    pool = []                                            # (단어, 뜻, 급수, 별표, 어디 것 (한자, 차례) 또는 None, 종류)
    for g in J:
        for i, w in enumerate(g["words"]):
            pool.append({"w": w["w"], "ko": w["ko"], "n": level(w["w"]), "star": bool(w.get("star")), "at": (g["kanji"], i), "t": w.get("type")})
    for line in (ROOT / "data" / "more.txt").read_text(encoding="utf-8").splitlines():
        if line and line[0] != "#":
            m = re.fullmatch(r"([-1-5]) (.+?) = (.+)", line)
            pool.append({"w": m[2], "ko": m[3], "n": 0 if m[1] == "-" else int(m[1]), "star": False, "at": None, "t": None, "life": m[1] == "-"})
    freq = lambda w: zipf_frequency(plain(w["w"]), "ja") - (1 if len(tokenize(plain(w["w"]), "ja")) > 1 else 0)
    ref = lambda w: ([w["at"][0], w["at"][1], w["n"]] if w["at"] else [w["w"], w["ko"], w["n"]])
    out, odd = {}, []
    for g in J:
        k, groups, special, seen = g["kanji"], {}, [], {}
        mine = lambda w: w["at"] and w["at"][0] == k
        for w in sorted((w for w in pool if k in plain(w["w"])), key=lambda w: not mine(w)):   # 이 한자에 실린 것이 먼저
            key = (plain(w["w"]).rstrip("だ"), reading(w["w"]).rstrip("だ"))
            if key in seen or not (mine(w) or w["n"] >= 3 or w.get("life")):
                continue
            seen[key] = 1
            seg = next((r for h, r in RUBY.findall(w["w"]) if h == k), None)
            hit = match(seg, g) if seg else None
            if not hit and mine(w) and w["t"] in ("음", "훈"):
                whole = next((r for h, r in RUBY.findall(w["w"]) if k in h), reading(w["w"]))
                hit = match(whole, g)
                hit = hit if hit and hit[0] == w["t"] else None
            if hit and w["t"] != "예외":
                groups.setdefault(hit, []).append(w)
            else:
                special.append(w)
                if seg:
                    odd.append(f"{k}:{w['w']}")
        rank = lambda w: (-(w["n"] or .5), -w["star"], -freq(w))
        first = []                                       # 별표가 하나도 없는 한자는 카드에 바로 보이는 첫 단어에 별표를 붙인다
        card = {"w": [], "sp": [ref(w) for w in sorted(special, key=rank)[:CAP]]}
        for t, key in (("음", "on"), ("훈", "kun")):
            ws = sorted((w for (tt, _), l in groups.items() if tt == t for w in l), key=rank)
            fix, got = FIX.get(f"{k} {key}"), []
            if fix:
                got = [next(w for w in ws if plain(w["w"]) == p) for p in fix]
            for w in ws if not fix else []:
                a = plain(w["w"]).rstrip("だ")
                if len(got) < 2 and all(a not in plain(x["w"]) and plain(x["w"]).rstrip("だ") not in a or len(a) == 1 or len(plain(x["w"])) == 1 for x in got):
                    got.append(w)
            card[key] = [ref(w) for w in got]
            first += got[:1]
            for (tt, r), l in sorted(groups.items(), key=lambda x: min(map(rank, x[1]))):
                if tt == t:
                    card["w"].append([t, r, [ref(w) for w in sorted(l, key=rank)[:CAP]]])
        if not any(w["n"] >= 4 or w["star"] for l in groups.values() for w in l):
            marked = [ref(w) for w in first]
            for l in [card["on"], card["kun"], card["sp"], *(x[2] for x in card["w"])]:
                for r in l:
                    if r in marked:
                        r.append(1)
        out[k] = card
    (ROOT / "data" / "card.json").write_text("{\n" + ",\n".join(f"{json.dumps(k, ensure_ascii=False)}: {json.dumps(v, ensure_ascii=False)}" for k, v in out.items()) + "\n}\n", encoding="utf-8")
    print(f"한자 {len(out)}자. 읽기 표에 없는 소리라 「특이한 읽기」로 보낸 것 {len(odd)}개: {' '.join(odd)}")


if __name__ == "__main__":
    main()
