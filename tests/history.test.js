import { test } from 'node:test';
import assert from 'node:assert';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { pushScreen, replaceScreen, resolvePopState, readScreenState } from '../src/core/history.js';

/* ===== browser back navigation: внутренняя история экранов через History API ===== */

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function fakeHistory() {
  return {
    state: null,
    stack: [null], // entry0 = загрузка страницы (state null)
    pushState(st) { this.state = st; this.stack.push(st); },
    replaceState(st) { this.state = st; this.stack[this.stack.length - 1] = st; },
  };
}

test('(а) pushScreen: каждый экран — один шаг истории, повтор того же экрана не дублируется', () => {
  const h = fakeHistory();
  assert.equal(replaceScreen(h, { screen: 'home' }, 1000), true);
  assert.equal(h.stack.length, 1, 'стартовый экран — replaceState, история не растёт');
  assert.equal(h.state.screen, 'home');
  assert.ok(h.state.ts === 1000);

  assert.equal(pushScreen(h, { screen: 'game' }, 2000), true);
  assert.equal(pushScreen(h, { screen: 'theory' }, 3000), true);
  assert.equal(h.stack.length, 3, 'home, game, theory — по одному шагу на экран');
  assert.equal(pushScreen(h, { screen: 'theory' }, 4000), false, 'повторный переход в theory — без дубля');
  assert.equal(h.stack.length, 3);
  assert.equal(pushScreen(h, { screen: 'theory', overlay: 'lesson' }, 5000), true, 'оверлей урока — отдельный шаг');
  assert.equal(pushScreen(h, { screen: 'theory', overlay: 'lesson' }, 6000), false, 'тот же оверлей повторно — без дубля');
  assert.equal(h.stack.length, 4);
  assert.deepEqual(h.stack.map((s) => s && s.screen + (s.overlay ? ':' + s.overlay : '')), ['home', 'game', 'theory', 'theory:lesson']);
});

test('resolvePopState: state со screen → навигация; overlay → overlay; null/чужой state → none', () => {
  assert.deepEqual(resolvePopState(null), { action: 'none' });
  assert.deepEqual(resolvePopState({}), { action: 'none' });
  assert.deepEqual(resolvePopState({ state: null }), { action: 'none' });
  assert.deepEqual(resolvePopState({ state: 42 }), { action: 'none' });
  assert.deepEqual(resolvePopState({ state: { screen: 'game', ts: 1 } }), { action: 'screen', screen: 'game' });
  assert.deepEqual(resolvePopState({ state: { screen: 'home', ts: 1 } }), { action: 'screen', screen: 'home' });
  assert.deepEqual(resolvePopState({ state: { screen: 'theory', overlay: 'lesson', ts: 1 } }), { action: 'overlay', screen: 'theory', overlay: 'lesson' });
  assert.deepEqual(resolvePopState({ state: { screen: 'game', overlay: 'spot', ts: 1 } }), { action: 'overlay', screen: 'game', overlay: 'spot' });
});

test('(б) симуляция popstate: gotoScreen из обработчика НЕ делает новый pushState (история не растёт)', () => {
  const h = fakeHistory();
  // мини-реплика app.js: go() = gotoScreen, pop() = popstate-обработчик
  const go = (name, opts = {}) => { if (!opts.fromHistory) pushScreen(h, { screen: name }); };
  const pop = (ev) => { const r = resolvePopState(ev); h.state = ev.state; if (r.action === 'none') return r; go(r.screen, { fromHistory: true }); return r; };

  replaceScreen(h, { screen: 'home' });
  go('game'); go('theory'); pushScreen(h, { screen: 'theory', overlay: 'lesson' });
  assert.equal(h.stack.length, 4);
  // «назад» из урока: land на {screen:'theory'} → pop → go('theory', {fromHistory:true})
  pop({ state: h.stack[h.stack.length - 2] });
  assert.equal(h.stack.length, 4, 'popstate не добавил шаг в историю');
  // «назад» из theory: land на {screen:'game'}
  pop({ state: h.stack[h.stack.length - 3] });
  assert.equal(h.stack.length, 4);
  assert.equal(h.state.screen, 'game');
});

test('(в) на home повторный «назад» не зацикливает: fromHistory не пушит, null-state → none', () => {
  const h = fakeHistory();
  const go = (name, opts = {}) => { if (!opts.fromHistory) pushScreen(h, { screen: name }); };
  const pop = (ev) => { const r = resolvePopState(ev); h.state = ev.state; if (r.action === 'none') return r; go(r.screen, { fromHistory: true }); return r; };

  replaceScreen(h, { screen: 'home' });
  go('game');
  assert.equal(h.stack.length, 2);
  // back: land на {screen:'home'} → go('home', fromHistory) → без push
  const r1 = pop({ state: h.stack[0] });
  assert.deepEqual(r1, { action: 'screen', screen: 'home' });
  assert.equal(h.stack.length, 2, 'история не выросла');
  // повторный «назад» на корневом entry: state null → none, ничего не происходит
  for (let i = 0; i < 5; i++) assert.deepEqual(pop({ state: null }), { action: 'none' }, 'null state → none, без навигации и push');
  assert.equal(h.stack.length, 2, 'нет зацикливания и роста истории');
});

test('крайний случай: History API недоступен (iframe/PWA) — try/catch, функции возвращают false, не падают', () => {
  const throwing = {
    get state() { throw new Error('denied'); },
    pushState() { throw new Error('denied'); },
    replaceState() { throw new Error('denied'); },
  };
  assert.equal(readScreenState(throwing), null);
  assert.equal(pushScreen(throwing, { screen: 'game' }), false);
  assert.equal(replaceScreen(throwing, { screen: 'home' }), false);
  assert.equal(pushScreen(null, { screen: 'game' }), false);
  assert.equal(pushScreen({}, { screen: 'game' }), false);
  assert.equal(replaceScreen(undefined, { screen: 'home' }), false);
  assert.deepEqual(resolvePopState({ state: undefined }), { action: 'none' });
});

test('app.js: gotoScreen пушит шаг (кроме fromHistory), popstate ведёт на экран без push, оверлеи пушатся', () => {
  const app = readFileSync(path.join(ROOT, 'src/ui/app.js'), 'utf8');
  // gotoScreen с opts и push
  const g = app.slice(app.indexOf('function gotoScreen('), app.indexOf('$$(\'[data-goto]\')'));
  assert.ok(g.includes('function gotoScreen(name, opts = {})'), 'сигнатура с opts');
  assert.ok(g.includes('if (!opts.fromHistory) pushScreen(window.history, { screen: name })'), 'pushState на каждый переход, кроме fromHistory');
  // popstate-обработчик
  const pop = app.slice(app.indexOf("window.addEventListener('popstate'"), app.indexOf('function closeHistoryOverlays'));
  assert.ok(pop.includes('resolvePopState(e)'), 'state читается через resolvePopState');
  assert.ok(pop.includes("if (r.action === 'none') return"), 'null state — стандартное поведение браузера');
  assert.ok(pop.includes('gotoScreen(r.screen, { fromHistory: true })'), 'переход без нового pushState');
  assert.ok(pop.includes('closeHistoryOverlays()'), 'назад закрывает открытые оверлеи');
  // оверлеи в истории
  const sl = app.slice(app.indexOf('function startLesson('), app.indexOf('/* ============ LESSON RUNNER'));
  assert.ok(sl.includes("pushScreen(window.history, { screen: 'theory', overlay: 'lesson' })"), 'урок-оверлей пушится');
  const sr = app.slice(app.indexOf('function showResult('), app.indexOf('function hideResult('));
  assert.ok(sr.includes("pushScreen(window.history, { screen: 'game', overlay: 'result' })"), 'result-оверлей пушится');
  const sc = app.slice(app.indexOf('function showCurrentEvent()'), app.indexOf('function startGameTimer()'));
  assert.ok(sc.includes("pushScreen(window.history, { screen: 'game', overlay: 'spot' })"), 'spot-сцена пушится');
  // bootstrap: replaceState + fromHistory (без лишнего push)
  assert.ok(app.includes("replaceScreen(window.history, { screen: 'home' })"), 'стартовый экран — replaceState');
  assert.ok(app.includes("gotoScreen('home', { fromHistory: true })"), 'рендер старта без push');
  // импорт модуля истории
  assert.ok(app.includes("from '../core/history.js"), 'core/history.js импортирован');
});
