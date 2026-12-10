import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { resultInfo, isSpotEvent } from '../src/core/game.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

test('victory: resultInfo — чистые данные экрана win/lose', () => {
  const ev = { id: 'ev_x', xp: 5, ok: 1, a: ['a', 'b', 'c'] };
  const win = resultInfo({ streak: 4 }, ev, 'win');
  assert.equal(win.win, true);
  assert.equal(win.titleKey, 'j.result.win-title');
  assert.deepEqual(win.rewards, { xp: 5, coins: 10 });
  assert.equal(win.streak, 4);
  const winNoXp = resultInfo({ streak: 0 }, { id: 'e2', ok: 0, a: ['x'] }, 'win');
  assert.equal(winNoXp.rewards.xp, 5); // дефолт xp
  const lose = resultInfo({ streak: 2 }, ev, 'lose');
  assert.equal(lose.win, false);
  assert.equal(lose.titleKey, 'j.game.hori-v-opasnosti-2');
  assert.equal(lose.rewards, null); // поражение — без наград (и без штрафа XP)
  assert.equal(lose.streak, 2);
});

test('victory: result-оверлей есть в index.html (id + CSS классы)', () => {
  const html = readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  for (const id of ['resultOverlay', 'resultPet', 'resultTitle', 'resultWhat', 'resultRewards', 'resultStreak', 'resultBtns']) {
    assert.ok(html.includes('id="' + id + '"'), 'index.html: #' + id);
  }
  for (const c of ['result-overlay', 'result-inner', 'result-pet', 'result-title', 'result-what', 'result-rewards', 'result-chip', 'result-streak', 'result-btns', 'chipPop', 'result-pet.happy', 'result-pet.sad']) {
    assert.ok(html.includes(c), 'index.html CSS: ' + c);
  }
});

test('victory: app.js — showResult захукан и в answerGame, и в spotClick (классика + spot)', () => {
  const app = readFileSync(path.join(ROOT, 'src/ui/app.js'), 'utf8');
  assert.ok(app.includes('function showResult'), 'showResult объявлен');
  assert.ok(app.includes('function resultRetry'), 'retry-кнопка «Попробовать ещё»');
  assert.ok(app.includes("t('h.poprobovat-esche')"), 'кнопка «Попробовать ещё» через i18n');
  assert.ok(app.includes('resultInfo'), 'используется resultInfo из game.js');
  const answerPart = app.slice(app.indexOf('function answerGame'));
  assert.ok(answerPart.includes("showResult(ok ? 'win' : 'lose'"), 'answerGame → showResult(win/lose)');
  const spotPart = app.slice(app.indexOf('function spotClick'), app.indexOf('function showResult'));
  assert.ok(spotPart.includes("showResult('win', { area })"), 'spotClick → showResult(win) для spot-сцен');
  assert.ok(app.includes('resultKind, resultOpts'), 'onLangChange перелокализует result-экран');
});

test('victory: spot-события тоже попадают под result-экран (isSpotEvent в showResult)', () => {
  const app = readFileSync(path.join(ROOT, 'src/ui/app.js'), 'utf8');
  const sr = app.slice(app.indexOf('function showResult'), app.indexOf('function hideResult'));
  assert.ok(sr.includes('isSpotEvent(currentEvent)'), 'ветка spot внутри showResult');
  assert.ok(sr.includes("t('j.spot.found'"), 'текст «опасность найдена» для spot');
  assert.ok(sr.includes("t('j.result.you-did'"), 'текст «ты выбрал верно» для классики');
  assert.ok(sr.includes("t('j.result.how-avoid'"), '«как избежать» для поражения');
});

test('victory: локали j.result.* / h.poprobovat-esche есть во всех языках, плейсхолдеры совпадают', () => {
  const keys = ['j.result.win-title', 'j.result.you-did', 'j.result.how-avoid', 'j.result.reward-xp', 'j.result.reward-coins', 'j.result.series', 'h.poprobovat-esche'];
  const ph = (s) => (String(s).match(/\{[a-zA-Z0-9_]+\}/g) || []).sort().join(',');
  const ru = JSON.parse(readFileSync(path.join(ROOT, 'locales/ru.json'), 'utf8'));
  for (const k of keys) assert.ok(k in ru, 'ru.json: ' + k);
  assert.equal(ru['j.result.win-title'], '🛡️ ХОРИ В БЕЗОПАСНОСТИ!');
  for (const l of ['en', 'fr']) {
    const d = JSON.parse(readFileSync(path.join(ROOT, 'locales', l + '.json'), 'utf8'));
    for (const k of keys) {
      assert.ok(k in d, l + '.json: ' + k);
      assert.equal(ph(d[k]), ph(ru[k]), k + ' плейсхолдеры (' + l + ')');
      assert.ok(String(d[k]).trim().length > 0, k + ' не пустой (' + l + ')');
    }
  }
});

test('victory: resultInfo покрывает spot-события из content (type spot)', () => {
  const windowStub = {};
  new Function('window', readFileSync(path.join(ROOT, 'content/content.js'), 'utf8'))(windowStub);
  const spots = (windowStub.__CONTENT__.events || []).filter(isSpotEvent);
  assert.ok(spots.length >= 3, 'есть минимум 3 spot-сцены');
  for (const ev of spots) {
    const info = resultInfo({ streak: 1 }, ev, 'win');
    assert.equal(info.win, true);
    assert.ok(info.rewards && info.rewards.xp > 0, ev.id + ': награда за spot-победу');
  }
});
