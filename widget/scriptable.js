// 단어 위젯 — 아이폰 Scriptable 앱에 붙여 넣는다.
// 위젯의 Parameter 칸: 비우면 일본어 전체, joyo 상용한자, life 생활표현, exam 시험필수, eng 영어
const BASE = 'https://chaeeun-2.github.io/';
const FILES = {
  joyo: ['상용한자', 'jpn/widget/joyo.json'], life: ['생활표현', 'jpn/widget/life.json'],
  exam: ['시험필수', 'jpn/widget/exam.json'], eng: ['영어', 'eng/views/widget.json']
};
const pick = a => a[Math.floor(Math.random() * a.length)];
const want = String(args.widgetParameter || '').trim().toLowerCase();
const key = FILES[want] ? want : pick(['joyo', 'life', 'exam']);
const [label, path] = FILES[key];

// 새 단어 파일을 받고, 인터넷이 안 되면 지난번에 받아 둔 것을 쓴다
async function load() {
  const fm = FileManager.local(), file = fm.joinPath(fm.documentsDirectory(), 'words-' + key + '.json');
  try {
    const req = new Request(BASE + path);
    req.timeoutInterval = 8;
    const rows = await req.loadJSON();
    if (Array.isArray(rows) && rows.length) { fm.writeString(file, JSON.stringify(rows)); return rows; }
  } catch (e) {}
  return fm.fileExists(file) ? JSON.parse(fm.readString(file)) : null;
}

const rows = await load();
const item = rows ? pick(rows) : { word: '연결 안 됨', reading: '', meaning: '인터넷을 확인해 주세요' };
const lock = String(config.widgetFamily || '').startsWith('accessory');
const small = !config.widgetFamily || config.widgetFamily === 'small';
const ink = Color.dynamic(new Color('#17222E'), new Color('#EAF0F2'));
const sub = Color.dynamic(new Color('#566572'), new Color('#9DADB7'));

const w = new ListWidget();
w.url = BASE + (key === 'eng' ? 'eng/views/wordlist.html' : 'jpn/');   // 누르면 퀴즈가 열린다
w.refreshAfterDate = new Date(Date.now() + 15 * 60 * 1000);
if (!lock) w.backgroundColor = Color.dynamic(new Color(key === 'eng' ? '#E4E7FB' : '#FFF4CC'), new Color('#1A262F'));

function line(text, font, color, max, gap) {
  if (!text) return;
  if (gap) w.addSpacer(gap);
  const t = w.addText(text);
  t.font = font; t.lineLimit = max; t.minimumScaleFactor = 0.5;
  if (!lock) { t.textColor = color; t.centerAlignText(); }
}
const reading = item.reading && item.reading !== item.word ? item.reading : '';
const big = key === 'eng' ? s => Font.boldSystemFont(s) : s => new Font('HiraginoSans-W6', s);
const mid = s => new Font('HiraginoSans-W3', s);

if (config.widgetFamily === 'accessoryInline') {
  line(item.word + (reading ? ' ' + reading : '') + ' ' + item.meaning, Font.systemFont(12), ink, 1);
} else if (lock) {
  line(item.word, big(17), ink, 1);
  line(reading, mid(12), ink, 1);
  line(item.meaning, Font.systemFont(12), ink, reading ? 1 : 2);
} else {
  line(label, Font.systemFont(10), sub, 1);
  w.addSpacer();
  line(item.word, big(small ? (key === 'eng' ? 22 : 32) : 38), ink, 1);
  line(reading, mid(small ? 14 : 17), sub, 1, 4);
  line(item.meaning, Font.systemFont(small ? 13 : 16), ink, 2, 6);
  if (!small && item.example) { line(item.example, Font.systemFont(13), sub, 2, 6); }
  w.addSpacer();
}

Script.setWidget(w);
if (!config.runsInWidget) await w.presentSmall();
Script.complete();
