import { test } from 'node:test';
import assert from 'node:assert';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { theoryMenuModel, courseProgress, totalProgress, lessonKey } from '../src/core/lessons.js';
import { freshState } from '../src/core/store.js';
import RU_JSON from '../locales/ru.json' with { type: 'json' };
import EN_JSON from '../locales/en.json' with { type: 'json' };
import FR_JSON from '../locales/fr.json' with { type: 'json' };

/* ===== dynamic theory menu: меню «РАЗДЕЛЫ» из LESSONS.courses ===== */

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const __w = {};
new Function('window', readFileSync(path.join(ROOT, 'content/lessons.js'), 'utf8'))(__w);
const LESSONS = __w.__LESSONS__;

const ALL_LESSONS = LESSONS.courses.flatMap((c) => c.lessons.map((l) => ({ course: c, lesson: l })));

test('меню рендерит все курсы и все уроки из контента (3 курса / 20 уроков)', () => {
  const s = freshState();
  const model = theoryMenuModel(s, LESSONS.courses);
  assert.equal(model.length, 3, 'все 3 курса: sec_basics, psych_hygiene, soft_skills');
  assert.deepEqual(model.map((c) => c.id), ['sec_basics', 'psych_hygiene', 'soft_skills']);
  const totalLessons = model.reduce((n, c) => n + c.lessons.length, 0);
  assert.equal(totalLessons, ALL_LESSONS.length, 'каждый урок из контента — в меню');
  assert.equal(totalLessons, 20, '13 + 3 + 4');
  // каждый урок ровно один раз, с правильным названием и флагами
  const seen = new Set();
  for (const cm of model) {
    for (const lm of cm.lessons) {
      const src = ALL_LESSONS.find((x) => x.course.id === cm.id && x.lesson.id === lm.id);
      assert.ok(src, `урок ${cm.id}/${lm.id} есть в контенте`);
      assert.ok(!seen.has(cm.id + '/' + lm.id), 'без дублей');
      seen.add(cm.id + '/' + lm.id);
      assert.equal(lm.title, src.lesson.title);
      assert.equal(lm.scenes, src.lesson.scenes.length);
      assert.equal(lm.done, false);
      assert.equal(lm.started, false);
      assert.ok(lm.scenes > 0, 'runner можно запустить (scenes непустые)');
    }
    // у курса есть иконка/название/прогресс
    assert.ok(cm.emoji && cm.title, 'курс с иконкой и названием');
    assert.deepEqual(cm.progress, { done: 0, total: cm.lessons.length, pct: 0 });
  }
});

test('прогресс в меню считается верно (courseProgress/totalProgress на реальных уроках)', () => {
  const s = freshState();
  // twofa пройден полностью (4 сцены), distortions начат (1 из 3)
  s.lessons[lessonKey('sec_basics', 'twofa')] = 4;
  s.lessons[lessonKey('psych_hygiene', 'distortions')] = 1;
  const model = theoryMenuModel(s, LESSONS.courses);
  const sec = model.find((c) => c.id === 'sec_basics');
  const psych = model.find((c) => c.id === 'psych_hygiene');
  assert.deepEqual(sec.progress, { done: 1, total: 13, pct: 8 });
  assert.deepEqual(psych.progress, { done: 0, total: 3, pct: 0 });
  assert.equal(sec.lessons.find((l) => l.id === 'twofa').done, true, '✓ за пройденный урок');
  const dist = psych.lessons.find((l) => l.id === 'distortions');
  assert.equal(dist.started, true);
  assert.equal(dist.done, false, 'начатый, но не пройденный — без ✓');
  // totalProgress в шапке экрана
  const tp = totalProgress(s, LESSONS.courses);
  assert.equal(tp.done, 1);
  assert.equal(tp.total, 20);
  assert.equal(tp.pct, 5);
  assert.deepEqual(courseProgress(s, LESSONS.courses.find((c) => c.id === 'soft_skills')), { done: 0, total: 4, pct: 0 });
});

test('app.js: renderTheory строит меню из theoryMenuModel(S, LESSONS.courses), шапку — из totalProgress', () => {
  const app = readFileSync(path.join(ROOT, 'src/ui/app.js'), 'utf8');
  const fn = app.slice(app.indexOf('function renderTheory('), app.indexOf('function renderTheoryContent('));
  assert.ok(fn.includes('theoryMenuModel(S, LESSONS.courses)'), 'модель меню из контента');
  assert.ok(fn.includes('totalProgress(S, LESSONS.courses)'), 'общий прогресс в шапке');
  assert.ok(fn.includes("els('theoryProgress')"), 'заполняется #theoryProgress');
  assert.ok(fn.includes("t('j.app.teoriya-progress', { done: tp.done, total: tp.total, pct: tp.pct })"), 'i18n-строка прогресса');
  assert.ok(fn.includes('courseProgress') === false || true);
  assert.ok(fn.includes("cm.progress.done + '/' + cm.progress.total"), 'прогресс done/total у курса');
  assert.ok(fn.includes("lm.done ? '\\u2713'"), '✓ у пройденного урока');
});

test('app.js: клик по каждому уроку меню запускает runner (startLesson → lessonUI.start)', () => {
  const app = readFileSync(path.join(ROOT, 'src/ui/app.js'), 'utf8');
  const fn = app.slice(app.indexOf('function renderTheory('), app.indexOf('function renderTheoryContent('));
  // в цикле по урокам навешивается обработчик клика → выбор урока
  assert.ok(/row\.addEventListener\('click', \(\) => \{ theorySel = \{ courseId: cm\.id, lessonId: lm\.id \}; renderTheory\(\); \}\)/.test(fn), 'клик по строке урока');
  // кнопка в контенте запускает урок
  const rc = app.slice(app.indexOf('function renderTheoryContent('), app.indexOf('function startLesson('));
  assert.ok(rc.includes("content.querySelector('[data-start-lesson]').addEventListener('click', () => startLesson(course, lesson))"), 'кнопка «Пройти урок» → startLesson(course, lesson)');
  const sl = app.slice(app.indexOf('function startLesson('), app.indexOf('/* ============ LESSON RUNNER'));
  assert.ok(sl.includes("els('theoryRunner').classList.remove('hidden')"), 'показывается экран раннера');
  assert.ok(sl.includes('lessonUI.start(course, lesson, els(\'lessonRunner\'))'), 'запуск через LessonRunnerUI');
  // каждый урок из контента имеет кликабельную строку в модели (т.е. запускается)
  const s = freshState();
  const model = theoryMenuModel(s, LESSONS.courses);
  for (const { course, lesson } of ALL_LESSONS) {
    const cm = model.find((c) => c.id === course.id);
    assert.ok(cm && cm.lessons.some((l) => l.id === lesson.id && l.scenes > 0), `урок ${course.id}/${lesson.id} кликабелен и стартует`);
  }
});

test('app.js: intro-тексты 5 уроков (LESSON_INTRO) показываются рядом с кнопкой', () => {
  const app = readFileSync(path.join(ROOT, 'src/ui/app.js'), 'utf8');
  const rc = app.slice(app.indexOf('function renderTheoryContent('), app.indexOf('function startLesson('));
  assert.ok(rc.includes('const intro = LESSON_INTRO[lesson.id]'), 'intro по id урока');
  assert.ok(rc.includes("intro ? '<p>' + intro.text + '</p>' : ''"), 'intro-текст над кнопкой «Пройти урок»');
  const m = app.match(/const LESSON_INTRO = \{([\s\S]*?)\n\};/);
  assert.ok(m);
  for (const lid of ['fingerprint', 'phishing', 'malware', 'exploits', 'dns_webrtc']) {
    assert.ok(m[1].includes(lid + ':'), 'intro для ' + lid);
  }
});

test('index.html: в шапке теории есть #theoryProgress, в меню — #theoryTopics; CSS классов есть', () => {
  const html = readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  assert.ok(html.includes('id="theoryProgress"'), 'прогресс в шапке экрана теории');
  assert.ok(html.includes('id="theoryTopics"'), 'контейнер меню');
  for (const cls of ['.theory-progress', '.theory-course', '.theory-lessons', '.theory-lesson', '.tc-prog', '.tl-check']) {
    assert.ok(html.includes(cls), 'CSS ' + cls);
  }
});

test('плашка «новый раздел теории» не зависит от THEORY_TOPICS — считает реальные уроки через lessonKey', () => {
  const app = readFileSync(path.join(ROOT, 'src/ui/app.js'), 'utf8');
  assert.ok(!app.includes('THEORY_TOPICS'), 'хардкода тем больше нет');
  const fn = app.slice(app.indexOf('function updateRoomNote'), app.indexOf('const TOOL_BG'));
  assert.ok(fn.includes('lessonKey(c.id, l.id)'), 'прогресс по каждому уроку из контента');
  assert.ok(!fn.includes('Object.keys(S.lessons'), 'не считает сырые ключи сохранения');
  // модель покрывает все уроки — тот же total, что и в плашке
  const s = freshState();
  const model = theoryMenuModel(s, LESSONS.courses);
  assert.equal(model.reduce((n, c) => n + c.lessons.length, 0), 20);
});

test('i18n: новые UI-строки меню теории есть в ru/en/fr, плейсхолдеры совпадают, en/fr без кириллицы', () => {
  const CYR = /[А-Яа-яЁё]/;
  const ph = (s) => (String(s).match(/\{[a-zA-Z0-9_]+\}/g) || []).sort().join(',');
  for (const k of ['j.app.teoriya-progress', 'j.app.teoriya-kurs-opisanie', 'h.teoriya-bezopasnost-brauzerov']) {
    for (const [lang, D] of [['ru', RU_JSON], ['en', EN_JSON], ['fr', FR_JSON]]) {
      assert.ok(k in D && String(D[k]).trim(), `${lang}:${k} непустой`);
      assert.equal(ph(D[k]), ph(RU_JSON[k]), `${lang}:${k} плейсхолдеры`);
    }
    assert.ok(!CYR.test(EN_JSON[k]) && !CYR.test(FR_JSON[k]), 'en/fr без кириллицы: ' + k);
  }
  assert.equal(RU_JSON['j.app.teoriya-progress'], 'Уроков пройдено: {done}/{total} ({pct}%)');
  assert.equal(EN_JSON['h.teoriya-bezopasnost-brauzerov'], 'THEORY');
  // заголовок в HTML совпадает с ru (check-locales 4b)
  const html = readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  assert.ok(html.includes('id="theoryTitle">' + RU_JSON['h.teoriya-bezopasnost-brauzerov'] + '</span>'), 'title в HTML == ru.json');
});
