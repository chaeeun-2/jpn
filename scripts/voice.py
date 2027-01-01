#!/usr/bin/env python3
"""단어 · 예문 · 음독/훈독의 일본어 소리를 만들어 voice/ 에 넣는다. 이미 있는 것은 건너뛰므로 단어를 더한 뒤 다시 돌리면 된다.

  1. VOICEVOX 엔진을 켠다 (README 「소리 만들기」)
  2. python3 scripts/voice.py          만들기
     python3 scripts/voice.py --check  읽기만 대조하고 소리는 만들지 않기
  3. python3 scripts/build.py

목소리: VOICEVOX No.7 「アナウンス」(30번). 앱에 적힌 읽기와 엔진이 정한 읽기를 견주어 다르면 만들지 않고 알린다.
그때는 data/voice_fix.json 에 읽기를 적는다 — {"단어 id": {"w": 단어, "s": 예문, "q": 답 자리를 なになに 로 읽은 예문}}.
적는 법은 VOICEVOX 의 가나 표기: 구는 / 로, 쉼은 、로 나누고, 음이 떨어지는 글자 뒤에 ' 를 붙인다. 예: アネノ'/メワ'/フタエデ'ス
"""
import io
import itertools
import json
import math
import os
import random
import re
import struct
import subprocess
import sys
import urllib.parse
import urllib.request
import wave
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

from build import LEVELS, ROOT, RUBY, card_stars, plain, reading, voice_name

APIS = os.environ.get("VOICEVOX", "http://127.0.0.1:50021").split(",")   # 엔진을 여러 개 켜면 , 로 이어 적는다. 그만큼 빨라진다
SPEAKER, SPEED = 30, 0.9
# 소리 나는 부분의 평균 크기(dBFS)와 음량 처리. 둘 다 -13 ~ -14 LUFS 안팎이 된다.
# 낱말(w · r)에 예문의 압축(acompressor)을 쓰면 첫소리와 끝소리가 흐려진다 — 받아쓰기 오류 4% → 8% (12-29)
WORD = (-12, "volume=%.2fdB,alimiter=limit=0.8:attack=5:release=80:level=false", "64k")
SENT = (-16, "volume=%.2fdB,acompressor=threshold=-18dB:ratio=2.5:attack=8:release=120:knee=6:makeup=1,"
             "volume=9.2dB,alimiter=limit=0.76:attack=3:release=50:level=false", "40k")
OUT = ROOT / "voice"
VOWEL = {c: v for v, row in {
    "ア": "アカサタナハマヤラワガザダバパャァ", "イ": "イキシチニヒミリギジヂビピィ", "ウ": "ウクスツヌフムユルグズヅブプュゥヴ",
    "エ": "エケセテネヘメレゲゼデベペェ", "オ": "オコソトノホモヨロヲゴゾドボポョォ"}.items() for c in row}


def post(path, body=None, **query):
    r = urllib.request.Request(f"{random.choice(APIS)}{path}?{urllib.parse.urlencode({'speaker': SPEAKER, **query})}",
                               data=json.dumps(body).encode(), headers={"Content-Type": "application/json"}, method="POST")
    return urllib.request.urlopen(r, timeout=120).read()


def phrases(text, kana=False):
    return json.loads(post("/accent_phrases", text=text, is_kana="true" if kana else "false"))


def kata(s):
    return "".join(chr(ord(c) + 96) if "ぁ" <= c <= "ゖ" else c for c in s)


def sound(s):
    """소리가 같은 표기를 하나로 — 장음(おう=おー), を=お, ぢ=じ, 조사 は=わ · へ=え"""
    out = ""
    for c in re.sub(r"[^ァ-ヶー]", "", kata(s)).translate(str.maketrans("ヲヂヅハヘ", "オジズワエ")):
        v = VOWEL.get(out.rstrip("ー")[-1:])
        if v and (c == v or (c == "ウ" and v == "オ") or (c == "イ" and v == "エ")):
            c = "ー"
        out += c
    return out


def said(ps):
    return sound("".join(m["text"] for p in ps for m in p["moras"]))


def read_as(text, want):
    """엔진이 바르게 읽을 때까지 한자를 하나, 둘, 셋씩 가나로 바꿔 본다"""
    ps, marks = phrases(plain(text)), list(RUBY.finditer(text))
    if said(ps) == want or re.search(r"\d", text):       # 아라비아 숫자는 앱에 읽기가 없어 견줄 수 없다
        return ps
    for n in (1, 2, 3):
        for some in itertools.combinations(marks, n):
            t = text
            for m in reversed(some):
                t = t[:m.start()] + m[2] + t[m.end():]
            ps = phrases(plain(t))
            if said(ps) == want:
                return ps
    return None


def jobs():
    fixed, out = json.loads((ROOT / "data" / "voice_fix.json").read_text(encoding="utf-8")), []
    for lv, _ in LEVELS:
        for g in json.loads((ROOT / "data" / f"{lv}.json").read_text(encoding="utf-8")):
            head = g.get("kanji") or g["title"]
            for w in g["words"]:
                i = f"{lv}:{head}:{plain(w['w'])}:{reading(w['w'])}"
                a, b, c = re.match(r"^(.*)\{(.*)\}(.*)$", w["ex"], re.S).groups()
                name = voice_name(i + "|" + w["ex"])
                for k, t in (("w", w["w"]), ("s", a + (b or w["w"]) + c), ("q", a + "なになに" + c)):
                    out.append((name + k, t, fixed.get(i, {}).get(k), i))
            for k in ("on", "kun"):
                for r in g.get(k, []):
                    out.append((voice_name(f"r|{g['kanji']}|{r}") + "r", re.sub("[()～-]", "", r), fixed.get(f"r|{g['kanji']}|{r}", {}).get("r"), f"r|{g['kanji']}|{r}"))
    for t in dict.fromkeys(r[0] for r in card_stars(json.loads((ROOT / "data" / "card.json").read_text(encoding="utf-8")))):
        out.append((voice_name("c|" + t) + "w", t.replace("～", ""), fixed.get("c|" + t, {}).get("w"), "c|" + t))
    return out


def mora(text, cons, vowel):
    return {"text": text, "consonant": cons, "consonant_length": .1 if cons else None, "vowel": vowel, "vowel_length": .1, "pitch": 0}


def make(name, ps):
    """낱말은 「はい、낱말、です」로 읽힌 뒤 낱말만 잘라 쓴다. 홀로 읽히면 첫소리와 끝의 ん 이 흐려진다 — 받아쓰기 오류 7.9% → 1.5% (낱말 120개, 12-29)"""
    alone, (level, filt, rate) = name[-1] in "wr", WORD if name[-1] in "wr" else SENT
    pre, gap = .1, .35
    if alone:
        pause = {**mora("、", None, "pau"), "vowel_length": .3}
        phrase = lambda ms, rest: {"moras": ms, "accent": 1, "pause_mora": rest, "is_interrogative": False}
        ps = [phrase([mora("ハ", "h", "a"), mora("イ", None, "i")], pause), *ps[:-1], {**ps[-1], "pause_mora": pause},
              phrase([mora("デ", "d", "e"), mora("ス", "s", "U")], None)]
    ps = json.loads(post("/mora_data", ps))
    wav = post("/synthesis", {"accent_phrases": ps, "speedScale": SPEED, "pitchScale": 0, "intonationScale": 1, "volumeScale": 1,
                              "prePhonemeLength": pre, "postPhonemeLength": .2, "pauseLength": gap if alone else None, "pauseLengthScale": 1,
                              "outputSamplingRate": 24000, "outputStereo": False})
    with wave.open(io.BytesIO(wav)) as f:
        x = struct.unpack(f"<{f.getnframes()}h", f.readframes(f.getnframes()))
    if alone:
        long = lambda p: sum((m["consonant_length"] or 0) + m["vowel_length"] for m in p["moras"])
        start = (pre + long(ps[0]) + gap) / SPEED
        end = start + (sum(long(p) + (gap if p["pause_mora"] else 0) for p in ps[1:-1]) - gap) / SPEED
        x = x[int((start - .12) * 24000):int((end + .15) * 24000)]
    power = [sum(v * v for v in x[i:i + 480]) / 480 for i in range(0, len(x) - 479, 480)]
    loud = [p for p in power if p > max(power) * .01]
    gain = level - 10 * math.log10(sum(loud) / len(loud) / 32768 ** 2)
    if alone:
        filt += f",afade=t=in:d=0.02,afade=t=out:st={len(x) / 24000 - .03:.3f}:d=0.03"
    tmp = OUT / f"{name}.tmp"
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-f", "s16le", "-ar", "24000", "-ac", "1", "-i", "-", "-af", filt % gain, "-c:a", "aac", "-b:a", rate, "-ac", "1",
                    "-movflags", "+faststart", "-f", "mp4", str(tmp)], input=struct.pack(f"<{len(x)}h", *x), check=True)
    tmp.rename(OUT / f"{name}.m4a")


def one(job):
    name, text, fix, i = job
    ps = phrases(fix, True) if fix else phrases(text) if text == "は" else read_as(text, sound(reading(text)))
    if ps is None:
        return f"{i} ({name[-1]}) — {plain(text)} → {said(phrases(plain(text)))}"
    if name.endswith("q") and not fix:                  # 답 자리는 늘 첫소리를 높여 「ナ'ニナニ」로
        for p in ps:
            if "".join(m["text"] for m in p["moras"]).startswith("ナニナニ"):
                p["accent"] = 1
    if "--check" not in sys.argv:
        make(name, ps)


def main():
    OUT.mkdir(exist_ok=True)
    all_ = jobs()
    todo = [j for j in all_ if not (OUT / f"{j[0]}.m4a").exists()]
    print(f"모두 {len(all_)}개, 만들 것 {len(todo)}개")
    with ThreadPoolExecutor(2 * len(APIS)) as ex:
        bad = [r for r in ex.map(one, todo) if r]
    if bad:
        print("앱의 읽기와 달라서 만들지 않은 것 %d개 — data/voice_fix.json 에 적을 것\n- %s" % (len(bad), "\n- ".join(bad)))
    keep = {j[0][:10] for j in all_}
    old = [f.name for f in OUT.glob("*.m4a") if f.stem[:10] not in keep]
    if old:
        print(f"이제 쓰지 않는 소리 {len(old)}개: {' '.join(old[:20])}")


if __name__ == "__main__":
    main()
