import { test } from 'node:test';
import assert from 'node:assert';
import { lessonProgress, saveLessonProgress, courseProgress, totalProgress, lessonKey, beginLessonRun, advanceLessonRun } from '../src/core/lessons.js';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { freshState } from '../src/core/store.js';

const COURSE = {
  id: 'sec_basics',
  lessons: [
    { id: 'phishing', scenes: [{ text: 'a', xp: 2 }, { q: 'b' }, { text: 'c', xp: 3 }] },
    { id: 'passwords', scenes: [{ text: 'a', xp: 2 }] }
  ]
};

test('lesson progress tracked per lesson', () => {
  const s = freshState();
  const key = lessonKey('sec_basics', 'phishing');
  assert.equal(lessonProgress(s, key), 0);
  saveLessonProgress(s, key, 0, 3, 2, () => {});
  assert.equal(lessonProgress(s, key), 1);
  assert.equal(courseProgress(s, COURSE).done, 0);
});

test('completing all scenes marks lesson done once, grants xp once', () => {
  const s = freshState();
  const key = lessonKey('sec_basics', 'passwords');
  const r1 = saveLessonProgress(s, key, 0, 1, 2, (st, n) => { st.xp += n; });
  assert.deepEqual(r1, { completed: true, firstTime: true });
  assert.equal(s.xp, 2);
  const r2 = saveLessonProgress(s, key, 0, 1, 2, (st, n) => { st.xp += n; });
  assert.deepEqual(r2, { completed: true, firstTime: false });
  assert.equal(s.xp, 2);
  assert.equal(courseProgress(s, COURSE).done, 1);
  assert.equal(courseProgress(s, COURSE).pct, 50);
});

test('totalProgress across courses', () => {
  const s = freshState();
  const tp = totalProgress(s, [COURSE]);
  assert.equal(tp.total, 2);
  assert.equal(tp.pct, 0);
});

/* ===== FIX theory-lesson: replay + анти-фарм XP + маппинг тем ===== */
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

test('fix: beginLessonRun — повторный старт пройденного урока начинается со сцены 1 (idx 0), prev = сохранённый прогресс', () => {
  const s = freshState();
  const key = lessonKey('sec_basics', 'phishing');
  s.lessons[key] = 3; // урок пройден полностью (3 сцены)
  const run = beginLessonRun(s, 'sec_basics', 'phishing');
  assert.equal(run.idx, 0, 'старт всегда с первой сцены');
  assert.equal(run.key, 'sec_basics/phishing', 'ключ через lessonKey (слэш)');
  assert.equal(run.prev, 3, 'prev помнит, что урок уже был пройден');
});

test('fix: advanceLessonRun — XP за сцену начисляется только если сцена не была пройдена раньше (анти-фарм)', () => {
  const s = freshState();
  const key = lessonKey('sec_basics', 'phishing');
  const lesson = COURSE.lessons[0]; // scenes: [{text,xp:2},{q},{text,xp:3}], total 3
  // первый проход: все сцены новые → XP за каждую
  s.lessons[key] = 0;
  const run = beginLessonRun(s, 'sec_basics', 'phishing');
  let xp = 0;
  const gain = (st, n) => { st.xp += n; xp += n; };
  let r = advanceLessonRun(s, run.key, 0, lesson.scenes.length, lesson.scenes[0], run.prev, gain);
  assert.equal(r.awarded, 2, 'сцена 0 новая → +2 XP');
  r = advanceLessonRun(s, run.key, 1, lesson.scenes.length, lesson.scenes[1], run.prev, gain);
  assert.equal(r.awarded, 0, 'сцена без xp → 0');
  r = advanceLessonRun(s, run.key, 2, lesson.scenes.length, lesson.scenes[2], run.prev, gain);
  assert.equal(r.awarded, 3, 'сцена 2 новая → +3 XP');
  assert.equal(r.completed, true);
  assert.equal(r.firstTime, true, 'урок завершён впервые');
  assert.equal(xp, 5, 'всего за первый проход +5 XP');
  assert.equal(s.lessons[key], 3);
  // повторный проход: start снова с 0, но prev=3 → ни одна сцена не новая → XP = 0
  const run2 = beginLessonRun(s, 'sec_basics', 'phishing');
  assert.equal(run2.idx, 0);
  assert.equal(run2.prev, 3);
  let xp2 = 0;
  const gain2 = (st, n) => { st.xp += n; xp2 += n; };
  for (let i = 0; i < lesson.scenes.length; i++) {
    r = advanceLessonRun(s, run2.key, i, lesson.scenes.length, lesson.scenes[i], run2.prev, gain2);
  }
  assert.equal(xp2, 0, 'повторный проход не даёт XP (эксплойт закрыт)');
  assert.equal(r.completed, true);
  assert.equal(r.firstTime, false, 'повторное завершение — не firstTime');
  assert.equal(s.lessons[key], 3, 'прогресс не откатывается');
  // частичный прогресс: пройдена 1 сцена (prev=1), вторая с xp:2 — сцена 0 не даст XP, сцена 2 даст
  const s2 = freshState();
  s2.lessons[key] = 1;
  const run3 = beginLessonRun(s2, 'sec_basics', 'phishing');
  let xp3 = 0;
  const gain3 = (st, n) => { st.xp += n; xp3 += n; };
  advanceLessonRun(s2, run3.key, 0, 3, lesson.scenes[0], run3.prev, gain3);
  advanceLessonRun(s2, run3.key, 1, 3, lesson.scenes[1], run3.prev, gain3);
  const r3 = advanceLessonRun(s2, run3.key, 2, 3, lesson.scenes[2], run3.prev, gain3);
  assert.equal(xp3, 3, 'XP только за новые сцены (сцена 0 уже пройдена)');
  assert.equal(r3.firstTime, true);
});

test('fix: тема теории ↔ урок: lessonMap в app.js ведёт на существующие уроки, каждая тема → свой урок', () => {
  const app = readFileSync(path.join(ROOT, 'src/ui/app.js'), 'utf8');
  const m = app.match(/const lessonMap = \{([^}]+)\}/);
  assert.ok(m, 'lessonMap найден');
  const map = {};
  for (const pair of m[1].split(',')) {
    const [k, v] = pair.split(':').map((x) => x.trim().replace(/'/g, ''));
    if (k && v) map[k] = v;
  }
  const topics = ['fingerprint', 'phishing', 'scripts', 'exploits', 'dns'];
  for (const t of topics) assert.ok(map[t], 'тема ' + t + ' замаплена');
  const w = {};
  new Function('window', readFileSync(path.join(ROOT, 'content/lessons.js'), 'utf8'))(w);
  const lessons = w.__LESSONS__;
  const secIds = lessons.courses.find((c) => c.id === 'sec_basics').lessons.map((l) => l.id);
  for (const t of topics) assert.ok(secIds.includes(map[t]), `урок '${map[t]}' для темы '${t}' существует в контенте`);
  assert.equal(map.fingerprint, 'fingerprint', 'fingerprint → fingerprint');
  assert.equal(map.scripts, 'malware', 'scripts → malware (не browser/social)');
  assert.equal(map.exploits, 'exploits', 'exploits → exploits');
  assert.equal(map.dns, 'dns_webrtc', 'dns → dns_webrtc (не passwords/browser)');
  assert.equal(map.phishing, 'phishing', 'phishing → phishing');
  assert.equal(map.passwords, 'passwords', 'passwords → passwords (урок про пароли)');
  // новый урок «browser» в контенте с 4 сценами
  const browser = lessons.courses.find((c) => c.id === 'sec_basics').lessons.find((l) => l.id === 'browser');
  assert.ok(browser, 'урок browser есть');
  assert.equal(browser.scenes.length, 4);
  assert.ok(browser.scenes.some((sc) => sc.xp > 0), 'в уроке есть сцены с XP');
});

test('fix: LessonRunnerUI в app.js — start с beginLessonRun (idx 0), advance через advanceLessonRun, finish с firstTime-тостом', () => {
  const app = readFileSync(path.join(ROOT, 'src/ui/app.js'), 'utf8');
  const cls = app.slice(app.indexOf('class LessonRunnerUI'), app.indexOf('/* ============ SHOP'));
  assert.ok(cls.includes('beginLessonRun(this.state, course.id, lesson.id)'), 'start → beginLessonRun');
  assert.ok(cls.includes('idx: run.idx'), 'idx берётся из run (0)');
  assert.ok(!cls.includes("course.id + ':' + lesson.id"), 'старый ключ с «:» убран');
  assert.ok(cls.includes('advanceLessonRun(this.state, key, idx'), 'advance → advanceLessonRun');
  assert.ok(cls.includes("t('j.app.urok-proyden-xp', { xp: gained })"), 'finish: тост с реальным XP при первом завершении');
  assert.ok(cls.includes("t('j.app.urok-povtoren')"), 'finish: повтор — отдельный тост без XP');
  assert.ok(!cls.includes("urok-proyden-10-xp-2"), 'хардкод «+10 XP» убран');
  assert.ok(!cls.includes("onToast('+5 XP')"), 'фиктивный «+5 XP» за ответ убран');
});

test('fix: локали — j.app.urok-proyden-xp {xp} и c.lessons.*.browser во всех языках', () => {
  const ph = (x) => (String(x).match(/\{[a-zA-Z0-9_]+\}/g) || []).sort().join(',');
  const ru = JSON.parse(readFileSync(path.join(ROOT, 'locales/ru.json'), 'utf8'));
  assert.ok(ru['j.app.urok-proyden-xp'].includes('{xp}'));
  assert.ok(ru['c.lessons.courses.sec_basics.lessons.browser.title']);
  for (const l of ['en', 'fr']) {
    const d = JSON.parse(readFileSync(path.join(ROOT, 'locales', l + '.json'), 'utf8'));
    for (const k of ['j.app.urok-proyden-xp', 'j.app.urok-povtoren', 'c.lessons.courses.sec_basics.lessons.browser.title', 'c.lessons.courses.sec_basics.lessons.browser.scenes.1.q']) {
      assert.ok(k in d && String(d[k]).trim(), l + ':' + k);
      assert.equal(ph(d[k]), ph(ru[k]), k + ' (' + l + ')');
    }
  }
});
