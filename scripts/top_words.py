#!/usr/bin/env python3
"""학습 카드의 음독 · 훈독 옆에 보여 줄 대표 단어를 고른다. 상용한자 자료의 단어 가운데 가장 많이 쓰이는 것 둘까지 → data/top.json

  python3 scripts/top_words.py && python3 scripts/build.py      (pip install 'wordfreq[mecab]' 필요, 임시 가상환경이면 된다)

빈도는 wordfreq(일본어 위키 · 자막 · 뉴스 · SNS)의 표기 빈도. 자동으로 고른 것이 어색하면 FIX 에 적는다.
"""
import json
import re
from pathlib import Path

from wordfreq import tokenize, zipf_frequency

ROOT = Path(__file__).resolve().parent.parent
RUBY = re.compile(r"\[([^\[\]|{}]+)\|([^\[\]|{}]+)\]")
FIX = {"明 on": ["説明"], "来 kun": ["来る"], "新 kun": ["新しい"], "店 kun": ["店"], "聞 on": ["新聞"]}                                                 # {"한자 on": ["표기", "표기"]}


def plain(s):
    return RUBY.sub(r"\1", s).replace("～", "")


def score(w):
    p = plain(w["w"])
    # 여러 낱말로 쪼개지는 말은 빈도가 부풀려지므로 낮춘다
    return zipf_frequency(p, "ja") - (1 if len(tokenize(p, "ja")) > 1 else 0) + (.2 if w.get("star") else 0)


def main():
    out = {}
    for g in json.loads((ROOT / "data" / "joyo.json").read_text(encoding="utf-8")):
        for key, kind in (("on", "음"), ("kun", "훈")):
            ws = sorted((w for w in g["words"] if w.get("type") == kind), key=score, reverse=True)
            fix, got = FIX.get(f"{g['kanji']} {key}"), []
            if fix:
                got = [next(w for w in ws if plain(w["w"]) == p) for p in fix]
            for w in ws if not fix else []:
                if len(got) < 2 and plain(w["w"]) not in [plain(x["w"]) for x in got]:
                    got.append(w)
            if got and g.get(key):
                out.setdefault(g["kanji"], {})[key] = [w["w"] for w in got]
    (ROOT / "data" / "top.json").write_text(json.dumps(out, ensure_ascii=False, indent=0) + "\n", encoding="utf-8")
    print(f"한자 {len(out)}자의 대표 단어를 적음")


if __name__ == "__main__":
    main()
