import { test } from 'node:test';
import assert from 'node:assert';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { shuffleAnswers, shuffleOrder } from '../src/core/game.js';
import { beginLessonRun, advanceLessonRun, lessonKey, lessonProgress } from '../src/core/lessons.js';
import { freshState } from '../src/core/store.js';

/* ===== shuffle answers: порядок вариантов случайный, правильный определяется верно ===== */

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

// детерминированный rand (LCG) для воспроизводимых прогонов
function lcg(seed) {
  let x = seed >>> 0;
  return () => { x = (1664525 * x + 1013904223) >>> 0; return x / 4294967296; };
}

test('(а) shuffleAnswers: при любой позиции ok правильный вариант после перемешивания определяется верно', () => {
  for (const n of [2, 3, 4]) {
    const a = Array.from({ length: n }, (_, i) => 'opt' + i);
    for (let ok = 0; ok < n; ok++) {
      for (let k = 0; k < 200; k++) {
        const sh = shuffleAnswers(a, ok, lcg(1000 + ok * 100 + k));
        assert.equal(sh.a.length, n);
        assert.deepEqual([...sh.a].sort(), [...a].sort(), 'перестановка без потерь');
        assert.ok(Number.isInteger(sh.ok) && sh.ok >= 0 && sh.ok < n);
        assert.equal(sh.a[sh.ok], a[ok], `ok=${ok}: sh.a[sh.ok] === исходный правильный вариант`);
      }
    }
  }
  // Math.random тоже ок
  for (let k = 0; k < 100; k++) {
    const sh = shuffleAnswers(['a', 'b', 'c'], 1);
    assert.equal(sh.a[sh.ok], 'b');
  }
});

test('shuffleOrder — перестановка индексов', () => {
  for (let k = 0; k < 50; k++) {
    const o = shuffleOrder(5, lcg(k));
    assert.deepEqual([...o].sort(), [0, 1, 2, 3, 4]);
  }
  assert.deepEqual(shuffleOrder(0), []);
  assert.deepEqual(shuffleOrder(1), [0]);
});

test('(б) повторный показ того же вопроса даёт другой порядок хотя бы иногда', () => {
  const a = ['x', 'y', 'z'];
  const orders = new Set();
  for (let k = 0; k < 30; k++) orders.add(shuffleAnswers(a, 1).a.join('|'));
  assert.ok(orders.size > 1, `30 перемешиваний дали ${orders.size} разных порядков (>1)`);
  // детерминированный rand: тот же seed → тот же порядок (sanity)
  const s1 = shuffleAnswers(a, 1, lcg(42));
  const s2 = shuffleAnswers(a, 1, lcg(42));
  assert.deepEqual(s1, s2);
  assert.equal(s1.a[s1.ok], 'y');
});

test('(в) прогресс и XP считаются как раньше (shuffle не влияет на логику урока)', () => {
  const w = {};
  new Function('window', readFileSync(path.join(ROOT, 'content/lessons.js'), 'utf8'))(w);
  const course = w.__LESSONS__.courses.find((c) => c.id === 'sec_basics');
  const lesson = course.lessons.find((l) => l.id === 'twofa');
  const s = freshState();
  const run = beginLessonRun(s, course.id, lesson.id);
  let xp = 0;
  const gain = (st, n) => { st.xp += n; xp += n; };
  let r;
  for (let i = 0; i < lesson.scenes.length; i++) {
    const sc = lesson.scenes[i];
    if (sc.q) {
      // как в showScene: перемешали, проверяем по новому индексу
      const sh = shuffleAnswers(sc.a, sc.ok);
      assert.equal(sh.a[sh.ok], sc.a[sc.ok], 'правильный вариант на месте после shuffle');
    }
    r = advanceLessonRun(s, run.key, i, lesson.scenes.length, sc, run.prev, gain);
  }
  const expectedXp = lesson.scenes.reduce((n, sc) => n + (sc.xp || 0), 0);
  assert.equal(xp, expectedXp, 'XP = сумма scene.xp, как раньше');
  assert.equal(r.completed, true);
  assert.equal(r.firstTime, true);
  assert.equal(lessonProgress(s, lessonKey(course.id, lesson.id)), lesson.scenes.length);
  // повторный проход: порядок снова случайный, но XP = 0 (анти-фарм сохранён)
  const run2 = beginLessonRun(s, course.id, lesson.id);
  let xp2 = 0;
  for (let i = 0; i < lesson.scenes.length; i++) {
    const sc = lesson.scenes[i];
    if (sc.q) { const sh = shuffleAnswers(sc.a, sc.ok); assert.equal(sh.a[sh.ok], sc.a[sc.ok]); }
    advanceLessonRun(s, run2.key, i, lesson.scenes.length, sc, run2.prev, (st, n) => { st.xp += n; xp2 += n; });
  }
  assert.equal(xp2, 0, 'повторный проход не даёт XP');
});

test('app.js: LessonRunnerUI.showScene перемешивает варианты вопроса и проверяет по sh.ok', () => {
  const app = readFileSync(path.join(ROOT, 'src/ui/app.js'), 'utf8');
  const a = app.indexOf('showScene() {');
  const b = app.indexOf('  advance() {', a);
  const seg = app.slice(a, b);
  assert.ok(seg.includes('const sh = shuffleAnswers(sc.a, sc.ok)'), 'shuffle при показе вопроса');
  assert.ok(seg.includes('sh.a.forEach((opt, i) =>'), 'рендер из перемешанного массива');
  assert.ok(!seg.includes('sc.a.forEach'), 'старого порядка рендера нет');
  for (const pat of ["if (j === sh.ok) c.classList.add('correct');", "i === sh.ok ? 'ok' : 'bad'", 'i === sh.ok ? t("j.app.verno-2")', 'if (i === sh.ok) sfx.correct();']) {
    assert.ok(seg.includes(pat), 'проверка по sh.ok: ' + pat);
  }
  assert.ok(!/=== sc\.ok|\(sc\.ok/.test(seg.replace('shuffleAnswers(sc.a, sc.ok)', '')), 'sc.ok вне аргумента shuffle не используется');
});

test('app.js: игровые события перемешиваются через shuffleOrder, dataset.orig сохраняет исходный индекс', () => {
  const app = readFileSync(path.join(ROOT, 'src/ui/app.js'), 'utf8');
  const a = app.indexOf('function showCurrentEvent()');
  const b = app.indexOf('function startGameTimer()', a);
  const seg = app.slice(a, b);
  assert.ok(seg.includes('const order = shuffleOrder('), 'порядок вариантов из core');
  assert.ok(seg.includes('b.dataset.orig = origIdx'), 'исходный индекс в dataset.orig');
  assert.ok(seg.includes('currentEvent.a[origIdx]'), 'текст варианта по исходному индексу');
  assert.ok(seg.includes('b.onclick = () => answerGame(origIdx)'), 'клик отдаёт исходный индекс');
  // проверка ответа в answerGame по-прежнему по исходному ok
  const ag = app.slice(app.indexOf('function answerGame('), app.indexOf('function answerGame(', 0) + 1); // заглушка
  const agSeg = app.slice(app.indexOf('function answerGame('));
  assert.ok(agSeg.includes('const orig = Number(b.dataset.orig);'), 'чтение orig');
  assert.ok(agSeg.includes('if (orig === currentEvent.ok) b.classList.add(\'correct\')'), 'подсветка правильного по исходному ok');
  assert.ok(app.includes('answerEvent(S, currentEvent, idx)'), 'логика answerEvent не тронута');
});

test('app.js: spot-сцены и pre/post-квиз варианты НЕ перемешиваются', () => {
  const app = readFileSync(path.join(ROOT, 'src/ui/app.js'), 'utf8');
  const spot = app.slice(app.indexOf('function renderSpotScene('), app.indexOf('function renderQuiz('));
  assert.ok(!spot.includes('shuffle'), 'spot: клик по областям, порядок не трогаем');
  const quiz = app.slice(app.indexOf('function renderQuiz('), app.indexOf('function ', app.indexOf('function renderQuiz(') + 10));
  assert.ok(!quiz.includes('shuffle'), 'квиз «Проверь себя»: порядок пунктов не меняем (сопоставимость pre/post)');
  // квиз вообще не имеет массива вариантов a — только 2 фиксированные кнопки
  assert.ok(quiz.includes('poryadok') || quiz.includes('podozritelno') || app.includes('h.poryadok'), 'две фиксированные кнопки квиза на месте');
});
