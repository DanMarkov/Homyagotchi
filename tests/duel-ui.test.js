/* ===== UI «Кибердуэли» (src/render/duelUI.js): DOM-стаб + реальный контент + полный матч ===== */
import { test } from 'node:test';
import assert from 'node:assert';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { freshState } from '../src/core/store.js?v=71';
import { validateDuelContent, DUEL_ROUNDS } from '../src/core/duel.js?v=71';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');

/* ----- реальный контент content/duel.js (window.__DUEL__) ----- */
const duelJs = readFileSync(path.join(ROOT, 'content/duel.js'), 'utf8');
const win = {};
new Function('window', duelJs)(win);
const DUEL = win.__DUEL__;
const contentJs = readFileSync(path.join(ROOT, 'content/content.json'), 'utf8');
// как в tools/build-duel.mjs: в банк вопросов идут только Q&A-события (есть a[] и целый ok), spot-сцены — нет
const eventIds = new Set(JSON.parse(contentJs).events.filter((e) => Array.isArray(e.a) && Number.isInteger(e.ok)).map((e) => e.id));
assert.deepEqual(validateDuelContent(DUEL, eventIds), [], 'duel content валиден');

/* ----- DOM-стаб (паттерн из tests/fr-delf.test.js): простые селекторы только ----- */
function makeEl(tag) {
  const el = {
    tagName: String(tag || 'div').toUpperCase(),
    children: [], parentNode: null, dataset: {}, attributes: {},
    style: { setProperty(k, v) { this[k] = v; } },
    disabled: false, value: '',
    onclick: null, onchange: null, oninput: null,
    _text: '', _html: '', _classes: new Set()
  };
  el.classList = {
    add: (...cs) => cs.forEach((c) => el._classes.add(c)),
    remove: (...cs) => cs.forEach((c) => el._classes.delete(c)),
    toggle: (c, force) => { const on = force === undefined ? !el._classes.has(c) : !!force; if (on) el._classes.add(c); else el._classes.delete(c); return on; },
    contains: (c) => el._classes.has(c)
  };
  Object.defineProperty(el, 'className', { get: () => [...el._classes].join(' '), set: (v) => { el._classes = new Set(String(v).split(/\s+/).filter(Boolean)); } });
  Object.defineProperty(el, 'textContent', {
    get: () => el._text + el.children.map((c) => c.textContent || '').join(''),
    set: (v) => { el._text = String(v); el.children = []; }
  });
  Object.defineProperty(el, 'innerHTML', { get: () => el._html, set: (v) => { el._html = String(v); if (v === '') { el.children = []; el._text = ''; } } });
  el.appendChild = (c) => { c.parentNode = el; el.children.push(c); return c; };
  el.remove = () => { if (el.parentNode) el.parentNode.children = el.parentNode.children.filter((c) => c !== el); };
  el.setAttribute = (k, v) => { el.attributes[k] = String(v); };
  el.getAttribute = (k) => el.attributes[k];
  el.click = () => { if (el.onclick) el.onclick({ target: el }); };
  const match = (n, sel) => {
    if (sel.startsWith('.')) return n._classes && n._classes.has(sel.slice(1));
    if (sel.startsWith('#')) return n.id === sel.slice(1);
    return n.tagName === sel.toUpperCase();
  };
  el.querySelectorAll = (sel) => {
    const out = [];
    const rec = (n) => { for (const c of n.children) { if (c.tagName && match(c, sel)) out.push(c); rec(c); } };
    rec(el);
    return out;
  };
  el.querySelector = (sel) => el.querySelectorAll(sel)[0] || null;
  return el;
}

const byId = {};
const docStub = {
  createElement: (tag) => makeEl(tag),
  createTextNode: (t) => ({ textContent: String(t), children: [] }),
  getElementById: (id) => byId[id] || null,
  querySelector: () => null,
  querySelectorAll: () => [],
  addEventListener: () => {},
  hidden: false,
  body: makeEl('body')
};
const DUEL_IDS = [
  'screen-duel', 'duelBrowse', 'duelMatch', 'duelStatsLine', 'duelResumeWrap', 'duelDiffList',
  'duelRound', 'duelEnergy', 'duelVsText', 'duelBotEmoji', 'duelStatus',
  'duelField', 'duelHand', 'duelLog', 'duelPlayerPet', 'duelResultPet',
  'btnDuelBack', 'btnDuelEndTurn', 'btnDuelNewMatch', 'btnDuelToMenu',
  'duelQPop', 'duelQCard', 'duelQText', 'duelQAnswers', 'duelQFeedback',
  'duelResultPop', 'duelResultTitle', 'duelResultSectors', 'duelResultReward'
];
for (const id of DUEL_IDS) {
  byId[id] = makeEl('div');
  byId[id].id = id;
  docStub.body.appendChild(byId[id]);
}
byId['duelMatch'].classList.add('hidden');
byId['duelQPop'].classList.add('hidden');
byId['duelResultPop'].classList.add('hidden');
byId['duelQFeedback'].classList.add('hidden');

function fakeStorage() {
  const m = {};
  return { getItem: (k) => (k in m ? m[k] : null), setItem: (k, v) => { m[k] = String(v); }, removeItem: (k) => { delete m[k]; }, _m: m };
}
globalThis.localStorage = fakeStorage();
globalThis.window = { document: docStub };
globalThis.document = docStub;

const { DuelUI } = await import('../src/render/duelUI.js?v=71');

function newUI(state) {
  const toasts = [];
  let persists = 0;
  const ctx = {
    toast: (m) => toasts.push(m),
    persist: () => { persists++; },
    mountSprite: (id) => { const el = byId[id]; if (el) { el.innerHTML = ''; el.appendChild(docStub.createElement('canvas')); } },
    hat: () => null
  };
  const ui = new DuelUI(DUEL, state, ctx);
  ui.rand = () => 0.5; // детерминированный rng по умолчанию
  return { ui, ctx, toasts, persists: () => persists };
}

/* помогалкиUI */
function handButtons() { return byId['duelHand'].querySelectorAll('.duel-hand-card'); }
function affordableIdx(m) {
  return m.player.hand.findIndex((cid) => {
    const c = m.cardMap[cid];
    return c.cost <= m.energy.player && m.sectors[c.sector].player.length < 4;
  });
}
function answerCurrent(ui, correct) {
  const m = ui.match;
  const q = m.pending.question;
  const orig = correct ? q.ok : (q.ok + 1) % q.a.length;
  const disp = ui.lastOrder.indexOf(orig);
  byId['duelQAnswers'].querySelectorAll('.duel-q-ans')[disp].click();
  // «Дальше» в фидбеке
  byId['duelQFeedback'].querySelectorAll('button')[0].click();
}
function playOneCorrect(ui) {
  const m = ui.match;
  const i = affordableIdx(m);
  if (i < 0) return false;
  handButtons()[i].click();
  if (!m.pending) return false;
  answerCurrent(ui, true);
  return true;
}

/* ================= тесты ================= */

test('duelUI: browse — 3 уровня сложности, уровни 2-3 закрыты до первой победы, stats-строка', () => {
  const state = freshState();
  const { ui } = newUI(state);
  ui.render();
  assert.ok(!byId['duelBrowse']._classes.has('hidden'), 'browse виден');
  assert.ok(byId['duelMatch']._classes.has('hidden'), 'матч скрыт');
  const cards = byId['duelDiffList'].querySelectorAll('.duel-diff-card');
  assert.equal(cards.length, 3);
  assert.equal(cards.filter((c) => c.classList.contains('locked')).length, 2, 'уровни 2 и 3 закрыты');
  assert.ok(byId['duelStatsLine'].textContent.includes('0'), 'stats-line с нулями');
  // клик по закрытому уровню не запускает матч
  cards[2].click();
  assert.equal(ui.match, null);
});

test('duelUI: startMatch — поле из 3 секторов, рука из 5 карт, HUD, аватар Хори', () => {
  const state = freshState();
  const { ui } = newUI(state);
  ui.render();
  byId['duelDiffList'].querySelectorAll('.duel-diff-card')[0].click(); // easy
  const m = ui.match;
  assert.ok(m, 'матч создан');
  assert.equal(m.bot.id, 'bot_visher');
  assert.ok(!byId['duelMatch']._classes.has('hidden'));
  assert.ok(byId['duelBrowse']._classes.has('hidden'));
  assert.equal(byId['duelField'].querySelectorAll('.duel-sector').length, 3);
  assert.equal(handButtons().length, 5);
  assert.ok(byId['duelRound'].textContent.includes('1'));
  assert.ok(byId['duelEnergy'].textContent.includes('2'), 'энергия 1-го раунда = 2');
  assert.ok(byId['duelVsText'].textContent.includes('Доверчивый голос'), 'имя бота в шапке');
  assert.equal(byId['duelPlayerPet'].querySelectorAll('canvas').length, 1, 'пиксель-арт Хори примонтирован');
  assert.ok(byId['duelLog'].querySelectorAll('.dl-line').length >= 1, 'журнал заполнен (start)');
});

test('duelUI: розыгрыш карты → вопрос (перемешанные ответы) → верный ответ → ТЕОРИЯ (+1), stats+1', () => {
  const state = freshState();
  const { ui } = newUI(state);
  ui.render();
  ui.startMatch('easy');
  const m = ui.match;
  const i = affordableIdx(m);
  const playedCard = m.cardMap[m.player.hand[i]];
  handButtons()[i].click();
  assert.equal(m.phase, 'question');
  assert.ok(!byId['duelQPop']._classes.has('hidden'), 'модалка вопроса открыта');
  const q = m.pending.question;
  assert.equal(byId['duelQText'].textContent, q.q);
  const ans = byId['duelQAnswers'].querySelectorAll('.duel-q-ans');
  assert.equal(ans.length, q.a.length);
  // порядок перемешан, но покрывает все варианты
  assert.deepEqual(ans.map((b) => b.textContent).sort(), q.a.slice().sort());
  assert.ok(byId['duelQCard'].textContent.includes(playedCard.name));
  // верный ответ (через маппинг display→original)
  const disp = ui.lastOrder.indexOf(q.ok);
  ans[disp].click();
  assert.equal(m.phase, 'play');
  assert.equal(state.stats.total, 1);
  assert.equal(state.stats.correct, 1);
  const onField = m.sectors[q.sector].player[m.sectors[q.sector].player.length - 1];
  assert.equal(onField.status, 'theory', 'верный ответ → теория');
  assert.ok(byId['duelQFeedback'].textContent.includes(q.tip), 'tip показан как микро-урок');
  assert.ok(byId['duelQFeedback'].textContent.length > 0);
  // «Дальше» закрывает модалку
  byId['duelQFeedback'].querySelectorAll('button')[0].click();
  assert.ok(byId['duelQPop']._classes.has('hidden'));
  // на поле карта с бейджем ТЕОРИЯ
  assert.ok(byId['duelField'].querySelectorAll('.theory').length >= 1);
});

test('duelUI: неверный ответ → остаётся ГИПОТЕЗОЙ, tip, stats correct не растёт', () => {
  const state = freshState();
  const { ui } = newUI(state);
  ui.render();
  ui.startMatch('easy');
  const m = ui.match;
  const i = affordableIdx(m);
  handButtons()[i].click();
  const q = m.pending.question;
  answerCurrent(ui, false);
  assert.equal(state.stats.total, 1);
  assert.equal(state.stats.correct, 0);
  const onField = m.sectors[q.sector].player[m.sectors[q.sector].player.length - 1];
  assert.equal(onField.status, 'hypothesis', 'неверный ответ → гипотеза');
  assert.ok(byId['duelField'].querySelectorAll('.hypothesis').length >= 1);
});

test('duelUI: полный матч до конца 6 раундов — бот ходит, результат в модалке, save/стата/XP записаны', () => {
  const state = freshState();
  const { ui, persists } = newUI(state);
  ui.render();
  ui.startMatch('easy');
  let guard = 0;
  while (!ui.match.over && guard++ < 60) {
    while (playOneCorrect(ui)) { /* играем все доступные карты с верными ответами */ }
    byId['btnDuelEndTurn'].click();
  }
  const m = ui.match;
  assert.ok(m.over, 'матч завершён');
  assert.equal(m.round, DUEL_ROUNDS + 1);
  assert.ok(m.result, 'есть результат');
  assert.ok(['player', 'bot', 'draw'].includes(m.result.winner));
  assert.ok(!byId['duelResultPop']._classes.has('hidden'), 'модалка результата открыта');
  assert.ok(byId['duelResultTitle'].textContent.length > 0);
  assert.ok(byId['duelResultSectors'].textContent.length > 0, 'сектора you—bot');
  assert.ok(byId['duelResultReward'].textContent.length > 0, 'награда показана');
  assert.ok(byId['duelResultPet'].querySelectorAll('canvas').length === 1, 'Хори в модалке результата');
  // интеграция: stats, duel-прогресс, persist
  assert.ok(state.stats.total >= 6, 'в stats записаны вопросы игрока: ' + state.stats.total);
  assert.ok(state.duel && state.duel.lastMatch, 'результат матча сохранён в state.duel');
  assert.equal(state.duel.activeMatch, null, 'после финиша activeMatch очищен');
  assert.equal(state.duel.lastMatch.botId, 'bot_visher');
  assert.ok(persists() > 0, 'persist вызван');
  const wins = state.duel.wins, losses = state.duel.losses, draws = state.duel.draws;
  assert.equal(wins + losses + draws, 1);
  // журнал содержит записи о ходах бота и раундах
  const logLines = byId['duelLog'].querySelectorAll('.dl-line').map((l) => l.textContent).join('\n');
  assert.ok(logLines.includes('Доверчивый голос'), 'log-start содержит имя бота (контент)');
  // «Новая дуэль» начинает матч заново, «К выбору соперника» — обратно в browse
  byId['btnDuelNewMatch'].click();
  assert.ok(ui.match && !ui.match.over && ui.match.round === 1, 'новый матч');
  byId['btnDuelToMenu'].click();
  assert.equal(ui.match, null);
  assert.ok(!byId['duelBrowse']._classes.has('hidden'), 'назад к выбору соперника');
});

test('duelUI: повторный вход на экран дуэли во время матча продолжает матч (без потери)', () => {
  const state = freshState();
  const { ui } = newUI(state);
  ui.render();
  ui.startMatch('medium'); // medium закрыт? unlocked=1 → level 2 закрыт, но startMatch вызываем напрямую
  playOneCorrect(ui);
  const roundBefore = ui.match.round;
  ui.render(); // «перезаход» на экран
  assert.ok(ui.match && ui.match.round === roundBefore, 'матч на месте');
  assert.ok(!byId['duelMatch']._classes.has('hidden'), 'виден матч, не browse');
});

test('duelUI: проводка в index.html/app.js — экран, скрипт контента, модалки, кнопка «Играть»', () => {
  const html = readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  assert.ok(html.includes('id="screen-duel"'), 'screen-duel в index.html');
  assert.ok(html.includes('content/duel.js?v='), 'content/duel.js подключён');
  assert.ok(html.includes('id="playModePop"') && html.includes('id="btnModeNormal"') && html.includes('id="btnModeDuel"'), 'подменю режима «Играть»');
  assert.ok(html.includes('id="duelQPop"') && html.includes('id="duelResultPop"'), 'модалки дуэли');
  assert.ok(html.includes('id="btnPlay"'), 'кнопка «Играть» = btnPlay (без data-goto)');
  assert.ok(!html.includes('class="room-action-btn play" data-goto="game"'), 'data-goto="game" убран с room-кнопки');
  const home = html.split('id="screen-home"')[1].split('id="screen-stats"')[0];
  assert.ok(/class="room-action-btn duel" data-goto="duel"/.test(home), 'прямой вход «Кибердуэль» на главном экране (screen-home, data-goto="duel")');
  assert.ok(home.includes('data-i18n="h.duel.title"'), 'лейбл дуэль-кнопки через i18n');
  const app = readFileSync(path.join(ROOT, 'src/ui/app.js'), 'utf8');
  assert.ok(app.includes("'duel'"), 'duel в SCREENS');
  assert.ok(app.includes('duelUI.render()'), 'gotoScreen → duelUI.render()');
  assert.ok(app.includes('playModePop') && app.includes('btnPlay'), 'wiring подменю режима');
  assert.ok(app.includes('window.__DUEL__'), 'контент дуэли из window.__DUEL__');
  const uiSrc = readFileSync(path.join(ROOT, 'src/render/duelUI.js'), 'utf8');
  assert.ok(uiSrc.includes('createMatch') && uiSrc.includes('recordMatchResult'), 'UI гоняет движок');
  // P1 command API: UI ходит ТОЛЬКО через duelCommand, прямых вызовов playCard/answerPending/endTurn(m) нет
  const imp = uiSrc.match(/import\s*\{[^}]*\}\s*from\s*'\.\.\/core\/duel\.js[^']*'/s);
  assert.ok(imp && imp[0].includes('duelCommand'), 'UI импортирует duelCommand');
  assert.ok(imp && !/playCard|answerPending|endTurn/.test(imp[0]), 'UI НЕ импортирует прямые функции движка');
  const noComments = uiSrc.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '');
  assert.ok(!/\bplayCard\s*\(/.test(noComments) && !/\banswerPending\s*\(/.test(noComments), 'в duelUI нет прямых вызовов playCard/answerPending');
  assert.ok(!/\bendTurn\s*\(\s*m\b/.test(noComments), 'в duelUI нет прямого endTurn(m) — только duelCommand');
  assert.ok((noComments.match(/duelCommand\(m, \{ type:/g) || []).length >= 3, 'все три хода UI (play/answer/endTurn) через duelCommand');
  assert.ok(uiSrc.includes('recordAnswer'), 'вопросы идут в stats');
  assert.ok(uiSrc.includes('mountSprite'), 'аватар Хори — пиксель-арт');
});

test('duelUI: duelResumeWrap показывается только при state.duel.activeMatch', () => {
  const state = freshState();
  const { ui } = newUI(state);
  ui.render(); // browse, activeMatch нет
  assert.equal(byId['duelResumeWrap'].querySelectorAll('.duel-resume-btn').length, 0, 'без activeMatch кнопки resume нет');
  ui.startMatch('easy');
  assert.ok(state.duel.activeMatch, 'после старта матч сохранён в save');
  ui.match = null; // «выход» в меню — снова browse
  ui.render();
  assert.equal(byId['duelResumeWrap'].querySelectorAll('.duel-resume-btn').length, 1, 'при activeMatch кнопка resume есть');
  state.duel.activeMatch = null;
  ui.render();
  assert.equal(byId['duelResumeWrap'].querySelectorAll('.duel-resume-btn').length, 0, 'после очистки activeMatch кнопки нет');
});

test('duelUI: mid-game save + resume — activeMatch в state.duel, кнопка resume, вопрос восстанавливается', () => {
  const state = freshState();
  const { ui } = newUI(state);
  ui.render();
  ui.startMatch('easy');
  assert.ok(state.duel.activeMatch, 'после старта матч сохранён в save');
  assert.equal(typeof state.duel.activeMatch.rng, 'undefined', 'снапшот без функций');
  assert.ok(state.duel.activeMatch.rngState && Number.isFinite(state.duel.activeMatch.rngState.seed), 'seed внутри снапшота');
  // сыграли одну карту — вопрос открыт (pending попадёт в снапшот)
  const m = ui.match;
  const i = affordableIdx(m);
  assert.ok(i >= 0, 'есть доступная карта');
  handButtons()[i].click();
  assert.equal(m.phase, 'question');
  assert.ok(state.duel.activeMatch.pending, 'pending вопроса в снапшоте');
  const q = m.pending.question;
  // «перезагрузка»: новый UI поверх того же state
  const ui2 = newUI(state).ui;
  ui2.render();
  const resumeBtns = byId['duelResumeWrap'].querySelectorAll('.duel-resume-btn');
  assert.equal(resumeBtns.length, 1, 'кнопка «Продолжить дуэль» на browse');
  resumeBtns[0].click();
  assert.ok(ui2.match && !ui2.match.over, 'матч восстановлен из save');
  assert.ok(!byId['duelMatch']._classes.has('hidden'), 'виден экран матча');
  assert.ok(!byId['duelQPop']._classes.has('hidden'), 'модалка вопроса открыта снова');
  assert.equal(byId['duelQText'].textContent, q.q, 'тот же вопрос после resume');
  // отвечаем верно на восстановленном матче
  const disp = ui2.lastOrder.indexOf(q.ok);
  byId['duelQAnswers'].querySelectorAll('.duel-q-ans')[disp].click();
  assert.equal(ui2.match.phase, 'play');
  assert.equal(state.stats.total, 1, 'ответ в stats');
  byId['duelQFeedback'].querySelectorAll('button')[0].click();
  // abandon очищает activeMatch
  byId['btnDuelBack'].click();
  assert.equal(ui2.match, null);
  assert.equal(state.duel.activeMatch, null, '«Назад» снимает матч из save');
  assert.ok(!byId['duelBrowse']._classes.has('hidden'), 'назад на browse');
});

/* ===== P1 module 2: cue-анимации по новым событиям команды ===== */
test('duelUI: cues — въезд карты (play), вспышка ТЕОРИЯ (answer correct), shake (weaken), ghost (destroy), reduced-motion, CSS', () => {
  const html = readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  for (const k of ['@keyframes duelCueEnter', '@keyframes duelCueTheoryFlash', '@keyframes duelCueShake', '.duel-card.cue-destroyed', 'prefers-reduced-motion: reduce']) {
    assert.ok(html.includes(k), 'CSS: ' + k);
  }
  const state = freshState();
  const { ui } = newUI(state);
  ui.render();
  ui.startMatch('easy');
  const m = ui.match;
  const i = affordableIdx(m);
  handButtons()[i].click(); // tryPlay → duelCommand play → openQuestion(render) → playCues(r.log)
  const playEv = m.log.filter((e) => e.t === 'play' && e.side === 'player').pop();
  assert.ok(playEv, 'в log есть событие play игрока');
  const card = ui.cardElByUid(playEv.uid);
  assert.ok(card, 'карта на поле найдена по dataset.uid');
  assert.ok(card._classes.has('cue-enter'), 'въезд карты: cue-enter');
  // верный ответ → cue-theory на той же карте (проверяем сразу после клика, до «Дальше»)
  const q = m.pending.question;
  const disp = ui.lastOrder.indexOf(q.ok);
  byId['duelQAnswers'].querySelectorAll('.duel-q-ans')[disp].click();
  const card2 = ui.cardElByUid(playEv.uid);
  assert.ok(card2 && card2._classes.has('cue-theory'), 'верный ответ → вспышка ТЕОРИЯ (cue-theory)');
  // синтетические события: ослабление → shake, уничтожение → ghost со strike-through
  ui.playCues([{ t: 'weaken', uid: playEv.uid, amount: 2 }]);
  assert.ok(ui.cardElByUid(playEv.uid)._classes.has('cue-shake'), 'weaken → cue-shake (встряска)');
  const ghostsBefore = byId['duelField'].querySelectorAll('.cue-destroyed').length;
  const someCardId = m.player.hand[0];
  ui.playCues([{ t: 'destroy', uid: 424242, card: someCardId, side: 'bot' }]);
  const ghosts = byId['duelField'].querySelectorAll('.cue-destroyed');
  assert.equal(ghosts.length, ghostsBefore + 1, 'destroy → ghost-элемент (зачёркивание)');
  const ghost = ghosts[ghosts.length - 1];
  assert.equal(ghost.dataset.uid, 'ghost-424242');
  assert.ok(ghost.textContent.includes(m.cardMap[someCardId].name), 'ghost показывает имя уничтоженной карты');
  // неверный ответ не даёт cue-theory
  const m2state = freshState();
  const ui3 = newUI(m2state).ui;
  ui3.render();
  ui3.startMatch('easy');
  const m3 = ui3.match;
  const j = affordableIdx(m3);
  byId['duelHand'].querySelectorAll('.duel-hand-card')[j].click();
  const q3 = m3.pending.question;
  const wrongDisp = ui3.lastOrder.indexOf((q3.ok + 1) % q3.a.length);
  byId['duelQAnswers'].querySelectorAll('.duel-q-ans')[wrongDisp].click();
  const playEv3 = m3.log.filter((e) => e.t === 'play' && e.side === 'player').pop();
  const card3 = ui3.cardElByUid(playEv3.uid);
  assert.ok(card3 && !card3._classes.has('cue-theory'), 'неверный ответ — без вспышки ТЕОРИЯ');
  // prefers-reduced-motion: классы не добавляются, ошибок нет
  globalThis.matchMedia = () => ({ matches: true });
  assert.equal(ui3.reducedMotion(), true);
  const el3 = ui3.cardElByUid(playEv3.uid);
  el3.classList.remove('cue-enter');
  const ghostsBeforeRM = byId['duelField'].querySelectorAll('.cue-destroyed').length;
  ui3.playCues([{ t: 'play', uid: playEv3.uid }, { t: 'destroy', uid: 777, card: someCardId, side: 'player' }]);
  assert.ok(!ui3.cardElByUid(playEv3.uid)._classes.has('cue-enter'), 'reduced-motion: cue-enter не ставится');
  assert.equal(byId['duelField'].querySelectorAll('.cue-destroyed').length, ghostsBeforeRM, 'reduced-motion: ghost не создаётся');
  delete globalThis.matchMedia;
  assert.equal(ui3.reducedMotion(), false, 'без matchMedia — обычный режим, без ошибок');
  // хуки: playCues вызывается из tryPlay/answer/endTurn
  const uiSrc = readFileSync(path.join(ROOT, 'src/render/duelUI.js'), 'utf8');
  assert.ok((uiSrc.match(/this\.playCues\(/g) || []).length >= 3, 'playCues вызван из всех трёх обработчиков команд');
});
