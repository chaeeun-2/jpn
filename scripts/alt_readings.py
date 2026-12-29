#!/usr/bin/env python3
"""읽기 퀴즈의 틀린 보기 후보 가운데 사전에 실제로 있는 읽기를 찾아 data/alt.json 에 적는다.

  python3 scripts/build.py && python3 scripts/alt_readings.py && python3 scripts/build.py
"""
import json
import re
import subprocess
from pathlib import Path

import fugashi

ROOT = Path(__file__).resolve().parent.parent
JS = r"""
const fs = require('fs'), vm = require('vm');
const el = new Proxy(function () {}, { get: (t, k) => k === 'dataset' ? {} : k === 'classList' ? { add() {}, remove() {} } : () => {}, set: () => true });
const c = { console, setTimeout, clearTimeout, scrollTo() {}, localStorage: { getItem: () => null, setItem() {} }, navigator: {}, location: { protocol: 'file:' },
  document: { querySelector: () => el, querySelectorAll: () => [], addEventListener() {}, createElement: () => el, body: el, documentElement: { dataset: {} }, hidden: false } };
c.Audio = function () { return el; };
c.makeILM = c.makeSTAT = c.makeLIFE = () => ({ on: () => false });   // 일무따 · 진도 화면은 여기서 쓰지 않는다
c.window = c; vm.createContext(c);
vm.runInContext(fs.readFileSync('words.js', 'utf8').replace(/,"alt":\[[^\]]*\]/g, '') + fs.readFileSync('app.js', 'utf8')
  + ';window.OUT = Object.values(BY).filter(w => w.w.includes("[")).map(w => [w.id, plain(w.w), readCands(w).flat()]);', c);
console.log(JSON.stringify(c.OUT));
"""
NUM = re.compile("[一二三四五六七八九十百千]")


def hira(s):
    return "".join(chr(ord(c) - 96) if "ァ" <= c <= "ヶ" else c for c in s)


def main():
    rows = json.loads(subprocess.run(["node", "-e", JS], cwd=ROOT, capture_output=True, text=True, check=True).stdout)
    tagger, out = fugashi.Tagger(), {}
    for wid, word, cands in rows:
        found = set()
        for nodes in tagger.nbestToNodeList(word, 40):
            # 한 낱말로 실린 읽기만 본다. 숫자는 두 낱말로 쪼개진 읽기(ななじ)도 실제로 쓰인다
            if len(nodes) == 1 or (len(nodes) == 2 and NUM.search(word)):
                for key in ("kana", "kanaBase"):
                    found.add(hira("".join(getattr(n.feature, key, None) or n.surface for n in nodes)))
        hit = sorted(found & set(cands))
        if hit:
            out[wid] = hit
    (ROOT / "data" / "alt.json").write_text(json.dumps(out, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    print(f"빼야 할 읽기가 있는 단어 {len(out)}개 / {len(rows)}개")


if __name__ == "__main__":
    main()
