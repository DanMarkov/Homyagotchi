import { test, after } from 'node:test';
import assert from 'node:assert';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import {
  validateDelf, gradeDelfAnswers, timerText, countWords,
  delfSetDone, markDelfSetDone, delfProgress, frState, DELF_READING_MINUTES
} from '../src/core/fr.js?v=71';
import { freshState, migrate, SAVE_VERSION } from '../src/core/store.js';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const DELF = JSON.parse(readFileSync(path.join(ROOT, 'content/fr/delf.json'), 'utf8'));

/* ================= (а) схема delf.js валидна + сборка синхронна ================= */

test('delf: схема валидна — сеты B1/B2, задачи listening/reading/writing, вопросы 3..5 (choice/truefalse/tf3)', () => {
  assert.deepEqual(validateDelf(DELF), []);
  assert.ok(DELF.sets.length >= 1);
  const set = DELF.sets[0];
  assert.equal(set.level, 'B1');
  assert.deepEqual(set.tasks.map((t) => t.type).sort(), ['listening', 'reading', 'writing']);
  set.tasks.forEach((t) => {
    if (t.type === 'writing') {
      assert.ok(t.prompt_fr && t.prompt_ru && t.model_fr.length >= 1);
      assert.ok(t.minWords < t.maxWords);
    } else {
      assert.ok(t.questions.length >= 3 && t.questions.length <= 5, t.id + ': 3..5 вопросов');
      if (t.type === 'reading') assert.equal(t.minutes, DELF_READING_MINUTES);
    }
  });
  // tf3 присутствует и покрывает все три исхода где-то в контенте
  const tf3oks = [];
  DELF.sets.forEach((s) => s.tasks.forEach((t) => (t.questions || []).forEach((q) => { if (q.type === 'tf3') tf3oks.push(q.ok); })));
  assert.ok(tf3oks.includes(0) && tf3oks.includes(1) && tf3oks.includes(2), 'tf3 ok ∈ {0,1,2} в контенте: ' + tf3oks.join(','));
});

test('delf: validateDelf ловит битый контент', () => {
  const bad = {
    sets: [
      { id: 'x', level: 'C1', title_ru: 'T', tasks: [
        { type: 'listening', id: 'a', audio: ['Bonjour'], questions: [
          { type: 'tf3', q: 'q', ok: 5, tip: 't' },
          { type: 'choice', q: 'q', options: ['a', 'b'], ok: 0, tip: 't' },
          { type: 'truefalse', q: 'q', ok: true, tip: 't' }
        ] },
        { type: 'reading', id: 'b', minutes: 99, text: ['Текст на русском'], questions: [
          { type: 'choice', q: 'q', options: ['a'], ok: 0, tip: 't' },
          { type: 'choice', q: 'q', options: ['a', 'b'], ok: 0, tip: 't' },
          { type: 'truefalse', q: 'q', ok: 1, tip: 't' }
        ] },
        { type: 'writing', id: 'c', prompt_ru: 'p', prompt_fr: 'письмо', minWords: 200, maxWords: 100, model_fr: [''] },
        { type: 'quiz', id: 'd' }
      ] },
      { id: 'x', level: 'B1', title_ru: 'T2', tasks: [] }
    ]
  };
  const errs = validateDelf(bad);
  const has = (s) => errs.some((e) => e.includes(s));
  assert.ok(has('level должен быть B1|B2'), 'level');
  assert.ok(has('дублирующийся id'), 'dup set id');
  assert.ok(has('нет tasks'), 'пустые tasks');
  assert.ok(has('tf3 требует ok'), 'tf3 ok вне 0..2');
  assert.ok(has('кириллица/пусто в text'), 'кириллица в text');
  assert.ok(has('minutes должен быть 5..30'), 'minutes');
  assert.ok(has('options — массив 2..5'), 'options 2..5');
  assert.ok(has('truefalse требует ok: true|false'), 'truefalse ok');
  assert.ok(has('prompt_fr обязателен'), 'prompt_fr кириллица');
  assert.ok(has('minWords/maxWords'), 'min/maxWords');
  assert.ok(has('model_fr пустой') || has('кириллица/пусто в model_fr'), 'model_fr');
  assert.ok(has('type должен быть listening|reading|writing'), 'task type');
});

test('delf: content/fr/delf.js (window.__FR_DELF__) синхронен с delf.json; build-fr.mjs знает пару', () => {
  const js = readFileSync(path.join(ROOT, 'content/fr/delf.js'), 'utf8');
  const win = {};
  new Function('window', js)(win);
  assert.deepEqual(win.__FR_DELF__, DELF);
  const build = readFileSync(path.join(ROOT, 'tools/build-fr.mjs'), 'utf8');
  assert.ok(build.includes('content/fr/delf.json') && build.includes('__FR_DELF__'));
});

/* ================= (б) tf3: три исхода + (в) автопроверка по таймеру ================= */

test('tf3 (Vrai/Faux/Non dit): все три исхода работают в gradeDelfAnswers', () => {
  const questions = [
    { type: 'tf3', q: 'q1', ok: 0, tip: '' },
    { type: 'tf3', q: 'q2', ok: 1, tip: '' },
    { type: 'tf3', q: 'q3', ok: 2, tip: '' }
  ];
  assert.deepEqual(gradeDelfAnswers(questions, [0, 1, 2]), { correct: 3, total: 3 });
  assert.deepEqual(gradeDelfAnswers(questions, [0, 0, 0]), { correct: 1, total: 3 }, 'только Vrai верно');
  assert.deepEqual(gradeDelfAnswers(questions, [2, 2, 2]), { correct: 1, total: 3 }, 'только Non dit верно');
  // mixed types: choice (ok — индекс), truefalse (ok — boolean)
  const qs2 = [
    { type: 'choice', options: ['a', 'b', 'c'], ok: 2 },
    { type: 'truefalse', ok: false }
  ];
  assert.deepEqual(gradeDelfAnswers(qs2, [2, false]), { correct: 2, total: 2 });
  assert.deepEqual(gradeDelfAnswers(qs2, [0, true]), { correct: 0, total: 2 });
});

test('таймер: timerText mm:ss; по истечении неотвеченные считаются неверными (автопроверка)', () => {
  assert.equal(DELF_READING_MINUTES, 12);
  assert.equal(timerText(720), '12:00');
  assert.equal(timerText(719), '11:59');
  assert.equal(timerText(0), '00:00');
  assert.equal(timerText(-5), '00:00');
  const qs = [{ type: 'choice', options: ['a', 'b'], ok: 1 }, { type: 'tf3', ok: 2 }, { type: 'truefalse', ok: true }];
  // время вышло, игрок ответил только на первый вопрос неверно → 0 верных
  assert.deepEqual(gradeDelfAnswers(qs, [0, undefined, undefined]), { correct: 0, total: 3 });
  // ответил на все верно → 3
  assert.deepEqual(gradeDelfAnswers(qs, [1, 2, true]), { correct: 3, total: 3 });
  // вообще без ответов (picks = []) → 0
  assert.deepEqual(gradeDelfAnswers(qs, []), { correct: 0, total: 3 });
});

/* ================= (г) счётчик слов ================= */

test('countWords: пробелы, пусто, пунктуация', () => {
  assert.equal(countWords(''), 0);
  assert.equal(countWords('   '), 0);
  assert.equal(countWords('un deux trois'), 3);
  assert.equal(countWords("Bonjour, comment ça va ?"), 5);
  assert.equal(countWords(' 多行\n texte  ici '), 3);
});

/* ================= миграция v9→v10 и прогресс сетов ================= */

test('migrate: v9→v12 (через v10, v11) добавляет fr.delf.sets, старые данные fr не теряются', () => {
  assert.equal(SAVE_VERSION, 12);
  const v9 = { version: 9, coins: 5, fr: { boxes: { w_bonjour: { box: 3, nextReview: 999 } }, lessons: { l1: { done: true } } } };
  const s = migrate(v9);
  assert.equal(s.version, SAVE_VERSION);
  assert.deepEqual(s.fr.delf, { sets: {} });
  assert.equal(s.fr.boxes.w_bonjour.box, 3);
  assert.equal(s.fr.lessons.l1.done, true);
  assert.equal(s.coins, 5);
});

test('delf progress: markDelfSetDone/delfSetDone/delfProgress считают пройденные сеты', () => {
  const s = freshState();
  assert.deepEqual(delfProgress(s, DELF), { done: 0, total: DELF.sets.length, pct: 0 });
  assert.equal(delfSetDone(s, 'delf_b1_set1'), false);
  markDelfSetDone(s, 'delf_b1_set1', 7, 9, { writing: { checked: true, unsure: false, words: 140 } }, 123);
  assert.equal(delfSetDone(s, 'delf_b1_set1'), true);
  assert.deepEqual(delfProgress(s, DELF), { done: 1, total: 1, pct: 100 });
  const rec = frState(s).delf.sets.delf_b1_set1;
  assert.deepEqual(rec, { done: true, score: 7, total: 9, at: 123, writing: { checked: true, unsure: false, words: 140 } });
});

/* ================= render-тест (DOM-стаб) ================= */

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
for (const id of ['frenchRunner', 'frenchBrowse', 'frLesson', 'frenchMap', 'frenchArticles', 'frenchDelf', 'btnFrReview', 'frWordPop', 'frWordPopBody', 'frWordPopClose']) {
  byId[id] = makeEl('div');
  byId[id].id = id;
  docStub.body.appendChild(byId[id]);
}
byId['frenchRunner'].classList.add('hidden');
byId['frWordPop'].classList.add('hidden');

function fakeStorage() {
  const m = {};
  return { getItem: (k) => (k in m ? m[k] : null), setItem: (k, v) => { m[k] = String(v); }, removeItem: (k) => { delete m[k]; }, _m: m };
}
globalThis.localStorage = fakeStorage();
globalThis.window = { document: docStub };
globalThis.document = docStub;

const { FrenchUI } = await import('../src/ui/french.js?v=71');

let uiRef = null;
after(() => { try { if (uiRef) uiRef.clearDelfTimer(); } catch (e) {} });

function newUI() {
  const state = freshState();
  const toasts = [];
  const ui = new FrenchUI({ words: [] }, { units: [] }, { articles: [] }, DELF, state, {
    toast: (m) => toasts.push(m),
    persist: () => {},
    storage: fakeStorage()
  });
  uiRef = ui;
  return { ui, state, toasts };
}

const answerAllCorrect = (box) => {
  box.querySelectorAll('.fr-q-card').forEach((card) => {
    card.querySelectorAll('.fr-q-opt').find((b) => b.dataset.correct === '1').click();
  });
};

test('render: browse — карточка DELF-сета (уровень B1, «{n} заданий», после прохождения ✓ score)', () => {
  const { ui, state } = newUI();
  ui.renderDelfList();
  const cards = byId['frenchDelf'].querySelectorAll('.fr-delf-card');
  assert.equal(cards.length, DELF.sets.length);
  assert.equal(cards[0].querySelector('.fr-delf-level').textContent, 'B1');
  assert.ok(cards[0].querySelector('.fr-delf-score').textContent.includes('3'), '3 задания в сете');
  markDelfSetDone(state, DELF.sets[0].id, 7, 9, null, 1);
  ui.renderDelfList();
  const c2 = byId['frenchDelf'].querySelectorAll('.fr-delf-card')[0];
  assert.ok(c2.classList.contains('done'));
  assert.ok(c2.querySelector('.fr-delf-score').textContent.includes('7/9'));
});

test('render: сет — listening (аудио+кнопка, вопросы incl tf3 с 3 исходами) → reading (таймер 12:00, по нулю автопроверка) → writing (счётчик, критерии, модель, самопроверка) → сет пройден', () => {
  const { ui, state, toasts } = newUI();
  const set = DELF.sets[0];
  ui.startDelfSet(set);
  const box = byId['frLesson'];
  assert.ok(!byId['frenchRunner'].classList.contains('hidden'));

  /* --- задача 1: listening --- */
  assert.equal(ui.active.mode, 'delf');
  assert.equal(ui.active.idx, 0);
  assert.ok(box.querySelector('#frDelfPlay'), 'кнопка прослушивания аудио');
  assert.equal(box.querySelectorAll('.fr-delf-para').length, set.tasks[0].audio.length, 'абзацы аудио');
  const qcards = box.querySelectorAll('.fr-q-card');
  assert.equal(qcards.length, 5);
  const tf3card = qcards.find((c) => c.querySelectorAll('.fr-q-opt').some((b) => b.textContent.includes('Не сказано')));
  assert.ok(tf3card, 'есть tf3-вопрос (с вариантом «Не сказано»)');
  assert.equal(tf3card.querySelectorAll('.fr-q-opt').length, 3, 'у tf3 ровно 3 исхода');
  const tf3labels = tf3card.querySelectorAll('.fr-q-opt').map((b) => b.textContent);
  assert.ok(tf3labels.some((l) => l.includes('Верно')) && tf3labels.some((l) => l.includes('Неверно')) && tf3labels.some((l) => l.includes('Не сказано')), 'Vrai/Faux/Non dit: ' + tf3labels.join('|'));
  answerAllCorrect(box);
  assert.ok(box.querySelector('#frDelfResult'), 'результат задания после всех ответов');
  assert.ok(box.querySelector('#frDelfResult').textContent.includes('5/5'));
  box.querySelector('#frDelfNext').click();

  /* --- задача 2: reading + таймер --- */
  assert.equal(ui.active.idx, 1);
  const timer = box.querySelector('#frDelfTimer');
  assert.ok(timer, 'таймер показан');
  assert.equal(timer.textContent.replace('⏱ ', ''), '12:00');
  assert.ok(ui.active.timerId, 'setInterval запущен');
  assert.equal(box.querySelectorAll('.fr-delf-para').length, set.tasks[1].text.length, 'текст без аудио');
  assert.equal(box.querySelectorAll('.fr-q-card').length, 4);
  ui.delfTick(); ui.delfTick(); ui.delfTick();
  assert.equal(box.querySelector('#frDelfTimer').textContent.replace('⏱ ', ''), '11:57', 'таймер тикает');
  // время вышло: автопроверка, неотвеченные = неверные
  ui.active.secLeft = 1;
  ui.delfTick();
  assert.equal(ui.active.timerId, null, 'таймер остановлен по нулю');
  assert.ok(toasts.some((m) => m.includes('Время вышло')), 'тост «время вышло»');
  assert.equal(ui.active.results[1].auto, true);
  assert.deepEqual([ui.active.results[1].correct, ui.active.results[1].total], [0, 4], 'автопроверка: 0/4 без ответов');
  box.querySelector('#frDelfNext').click();

  /* --- задача 3: writing --- */
  assert.equal(ui.active.idx, 2);
  const ta = box.querySelector('#frDelfTa');
  assert.ok(ta, 'textarea для письма');
  assert.ok(box.querySelector('.fr-delf-write-prompt').textContent.includes('120'), 'промпт с лимитом 120–160');
  const words130 = Array.from({ length: 130 }, (_, i) => 'mot' + i).join(' ');
  ta.value = words130;
  ta.oninput();
  const cnt = box.querySelector('#frDelfCount');
  assert.ok(cnt.textContent.includes('130'), 'счётчик слов: ' + cnt.textContent);
  assert.ok(cnt.classList.contains('ok'), '130 в цели 120–160 → ok');
  box.querySelector('#frDelfSubmit').click();
  // после отправки: чек-лист критериев + модель + самопроверка
  assert.equal(box.querySelector('.fr-delf-criteria').querySelectorAll('li').length, 4, '4 критерия DELF');
  assert.ok(box.querySelector('#frDelfModelBtn'), 'кнопка модельного ответа');
  assert.ok(!box.querySelector('#frDelfModel'), 'модель скрыта до тапа');
  box.querySelector('#frDelfModelBtn').click();
  assert.ok(box.querySelector('#frDelfModel'), 'модель показана');
  assert.ok(box.querySelector('#frDelfModel').textContent.includes('Madame'), 'модельный ответ из model_fr');
  box.querySelector('#frDelfProveril').click();
  assert.ok(box.querySelector('#frDelfResult'), 'результат письма');
  assert.ok(box.querySelector('#frDelfResult').textContent.includes('130'), 'в результате указано слов: 130');
  box.querySelector('#frDelfNext').click(); // последняя задача → finishDelfSet

  /* --- сет завершён --- */
  assert.equal(delfSetDone(state, set.id), true);
  const rec = frState(state).delf.sets[set.id];
  assert.equal(rec.score, 5, '5 верных из listening (reading авто = 0)');
  assert.equal(rec.total, 9);
  assert.deepEqual(rec.writing, { checked: true, unsure: false, words: 130 }, 'самопроверка письма сохранена');
  assert.ok(toasts.some((m) => m.includes('Сет пройден')), 'тост о прохождении сета');
  assert.deepEqual(delfProgress(state, DELF), { done: 1, total: 1, pct: 100 });
  assert.ok(byId['frenchRunner'].classList.contains('hidden'), 'после сета — назад в browse');
  ui.clearDelfTimer();
});

/* ================= wiring ================= */

test('wiring: index.html грузит delf.js + секция DELF; app.js передаёт FRD; в french.js таймер 12 мин и tf3', () => {
  const html = readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  assert.ok(/content\/fr\/delf\.js\?v=\d+/.test(html), 'script content/fr/delf.js?v=N');
  assert.ok(html.includes('id="frenchDelf"'));
  assert.ok(html.includes('data-i18n="h.fr.delf"'));
  const app = readFileSync(path.join(ROOT, 'src/ui/app.js'), 'utf8');
  assert.ok(app.includes('window.__FR_DELF__'));
  assert.ok(app.includes('new FrenchUI(FRW, FRU, FRA, FRD, S,'));
  const fj = readFileSync(path.join(ROOT, 'src/ui/french.js'), 'utf8');
  assert.ok(fj.includes('DELF_READING_MINUTES') && fj.includes('setInterval(() => this.delfTick(), 1000)'));
  assert.ok(fj.includes('j.fr.delf-nondit') && fj.includes('j.fr.delf-vrai') && fj.includes('j.fr.delf-faux'), 'tf3 лейблы');
  assert.ok(fj.includes('gradeDelfAnswers') && fj.includes('countWords') && fj.includes('timerText'));
});
