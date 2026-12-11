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

test('theory menu: THEORY_TOPICS/lessonMap удалены, LESSON_INTRO сохраняет intro-тексты 5 уроков (те же t()-ключи, уроки существуют)', () => {
  const app = readFileSync(path.join(ROOT, 'src/ui/app.js'), 'utf8');
  assert.ok(!app.includes('THEORY_TOPICS') && !app.includes('lessonMap') && !app.includes('startLessonByTopic'), 'хардкоженный список тем удалён — меню строится из LESSONS.courses');
  const m = app.match(/const LESSON_INTRO = \{([\s\S]*?)\n\};/);
  assert.ok(m, 'LESSON_INTRO найден');
  const keys = [...m[1].matchAll(/^  (\w+):/gm)].map((x) => x[1]);
  assert.deepEqual(keys.sort(), ['dns_webrtc', 'exploits', 'fingerprint', 'malware', 'phishing']);
  const textKeys = [...m[1].matchAll(/get text\(\) \{ return t\("([^"]+)"\); \}/g)].map((x) => x[1]).sort();
  assert.deepEqual(textKeys, [
    'j.app.dns-zaprosy-i-webrtc-2',
    'j.app.eksployty-eto-ispolzovanie-uyazvimostey-2',
    'j.app.fishing-kogda-moshenniki-pritvoryayutsya-2',
    'j.app.sayty-sobirayut-unikalnye-dannye-2',
    'j.app.vredonosnye-skripty-mogut-krast-2'
  ]);
  const w = {};
  new Function('window', readFileSync(path.join(ROOT, 'content/lessons.js'), 'utf8'))(w);
  const allIds = w.__LESSONS__.courses.flatMap((c) => c.lessons.map((l) => l.id));
  for (const k of keys) assert.ok(allIds.includes(k), 'урок ' + k + ' существует в контенте');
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
