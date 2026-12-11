import { test } from 'node:test';
import assert from 'node:assert';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import {
  validateArticles, articleDone, markArticleDone, frState,
  USER_DICT_KEY, loadUserDict, addCustomWord, customWordId, normalizeToken, userWordMap, findWord,
  dueWords, DAY_MS
} from '../src/core/fr.js?v=60';
import { freshState } from '../src/core/store.js';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const WORDS = JSON.parse(readFileSync(path.join(ROOT, 'content/fr/words.json'), 'utf8'));
const ARTICLES = JSON.parse(readFileSync(path.join(ROOT, 'content/fr/articles.json'), 'utf8'));

/* ================= (а) валидация схемы articles + синхронизация сборки ================= */

test('articles: схема валидна — id уникальны, level A2|B1, вопросы валидны, words резолвятся в words.json', () => {
  assert.deepEqual(validateArticles(ARTICLES, WORDS), []);
  assert.ok(ARTICLES.articles.length >= 2, 'минимум 2 статьи (A2 + B1)');
  const levels = new Set();
  ARTICLES.articles.forEach((a) => {
    assert.ok(['A2', 'B1'].includes(a.level), a.id + ': level');
    levels.add(a.level);
    assert.ok(a.paragraphs.length >= 2, a.id + ': paragraphs >= 2');
    assert.ok(a.questions.length >= 1, a.id + ': questions');
    assert.ok(a.questions.some((q) => q.type === 'choice'), a.id + ': есть choice');
    assert.ok(a.questions.some((q) => q.type === 'truefalse'), a.id + ': есть truefalse');
    a.questions.forEach((q) => {
      assert.ok(q.q && q.tip, a.id + ': q и tip непустые');
      if (q.type === 'choice') assert.ok(Number.isInteger(q.ok) && q.ok >= 0 && q.ok < q.options.length, a.id + ': ok в options');
      else assert.equal(typeof q.ok, 'boolean', a.id + ': truefalse ok — boolean');
    });
    a.words.forEach((wid) => assert.ok(WORDS.words.some((w) => w.id === wid), a.id + ': слово ' + wid));
  });
  assert.ok(levels.has('A2') && levels.has('B1'), 'есть оба уровня A2 и B1');
  // 3 статьи из фрагмента (контент-пак): на месте, тексты как в фрагменте
  const ids = ARTICLES.articles.map((a) => a.id);
  ['art_bonjour_ca_va', 'art_lyon_ville', 'art_universite_fr'].forEach((id) => assert.ok(ids.includes(id), 'нет статьи ' + id));
  const a1 = ARTICLES.articles.find((a) => a.id === 'art_bonjour_ca_va');
  assert.equal(a1.level, 'A2');
  assert.ok(a1.paragraphs[0].startsWith('En France, se plaindre'), 'текст как есть');
  assert.equal(a1.questions.length, 3);
});

test('articles: validateArticles ловит битый контент (dup id, level, ok вне options, кириллица, битые ссылки)', () => {
  const bad = {
    articles: [
      { id: 'x', level: 'C1', title_ru: 'Т', title_fr: 'T', paragraphs: ['Un seul'], questions: [{ type: 'choice', q: 'q', options: ['a', 'b'], ok: 5, tip: 't' }], words: ['w_nope'] },
      { id: 'x', level: 'A2', title_ru: 'Т', title_fr: 'Тест', paragraphs: ['Un deux', 'Trois'], questions: [{ type: 'truefalse', q: 'q', ok: 1, tip: '' }], words: [] }
    ]
  };
  const errs = validateArticles(bad, WORDS);
  assert.ok(errs.some((e) => e.includes('level')), 'level: ' + errs.join(' | '));
  assert.ok(errs.some((e) => e.includes('дублирующийся id')), 'dup id');
  assert.ok(errs.some((e) => e.includes('paragraphs меньше 2')), 'paragraphs < 2');
  assert.ok(errs.some((e) => e.includes('ok вне диапазона')), 'ok вне options');
  assert.ok(errs.some((e) => e.includes('несуществующее слово')), 'words-ссылка');
  assert.ok(errs.some((e) => e.includes('кириллица в title_fr')), 'кириллица в title_fr');
  assert.ok(errs.some((e) => e.includes('true|false')), 'truefalse ok не boolean');
  assert.ok(errs.some((e) => e.includes('нет разбора tip')), 'пустой tip');
});

test('articles: content/fr/articles.js (window.__FR_ARTICLES__) синхронен с articles.json, build-fr.mjs знает о паре', () => {
  const js = readFileSync(path.join(ROOT, 'content/fr/articles.js'), 'utf8');
  const win = {};
  new Function('window', js)(win);
  assert.deepEqual(win.__FR_ARTICLES__, ARTICLES);
  const build = readFileSync(path.join(ROOT, 'tools/build-fr.mjs'), 'utf8');
  assert.ok(build.includes("content/fr/articles.json") && build.includes('__FR_ARTICLES__'), 'build-fr.mjs собирает articles');
});

/* ================= (в) пользовательский словарь + SRS-очередь ================= */

function fakeStorage() {
  const m = {};
  return {
    getItem: (k) => (k in m ? m[k] : null),
    setItem: (k, v) => { m[k] = String(v); },
    removeItem: (k) => { delete m[k]; },
    _m: m
  };
}

test('user dict: addCustomWord пишет { fr, ru: "", custom: true } в localStorage и кладёт слово в SRS-очередь (box 1, завтра)', () => {
  const s = freshState();
  const st = fakeStorage();
  const now = 1_700_000_000_000;
  const r = addCustomWord(s, 'croissant', now, st);
  assert.equal(r.added, true);
  assert.deepEqual(r.entry, { id: customWordId('croissant'), fr: 'croissant', ru: '', custom: true });
  // 1) в localStorage-словаре пользователя
  const list = loadUserDict(st);
  assert.equal(list.length, 1);
  assert.deepEqual(list[0], r.entry);
  assert.ok(USER_DICT_KEY in st._m, 'записано под ключом ' + USER_DICT_KEY);
  // 2) в SRS-очереди: box=1, nextReview = now + 1 день
  assert.equal(s.fr.boxes[r.entry.id].box, 1);
  assert.equal(s.fr.boxes[r.entry.id].nextReview, now + DAY_MS);
  assert.deepEqual(dueWords(s, [r.entry.id], now), [], 'сейчас ещё не due');
  assert.deepEqual(dueWords(s, [r.entry.id], now + 2 * DAY_MS), [r.entry.id], 'через 2 дня — в очереди повторения');
  // дедуп по нормализованному виду (регистр/пунктуация)
  const r2 = addCustomWord(s, 'Croissant!', now + 1000, st);
  assert.equal(r2.added, false);
  assert.equal(r2.entry.id, r.entry.id);
  assert.equal(loadUserDict(st).length, 1);
  // пустое слово — не добавляется
  assert.equal(addCustomWord(s, '  ', now, st).added, false);
  // userWordMap/findWord: custom-слово ищется, content-слово тоже
  const m = userWordMap(loadUserDict(st));
  assert.equal(m[r.entry.id].fr, 'croissant');
  assert.equal(m[r.entry.id].custom, true);
  assert.equal(findWord(WORDS, loadUserDict(st), 'Croissant,').word.fr, 'croissant');
  assert.equal(findWord(WORDS, [], 'Bonjour').word.ru, 'Здравствуйте');
  assert.equal(findWord(WORDS, [], 'zzzqqq'), null);
  assert.equal(normalizeToken("s'il te plaît."), "s'il te plaît");
});

test('articles progress: markArticleDone/articleDone живут в state.fr.articles (ленивая инициализация, без миграции)', () => {
  const s = freshState();
  assert.equal(s.fr.articles, undefined, 'в дефолтном состоянии fr.articles пока нет (лениво)');
  assert.equal(articleDone(s, 'art_cafe'), false);
  markArticleDone(s, 'art_cafe', 2, 3, 123);
  assert.equal(articleDone(s, 'art_cafe'), true);
  assert.deepEqual(frState(s).articles.art_cafe, { done: true, correct: 2, total: 3, at: 123 });
});

/* ================= (б) render-экран со всеми кнопками (DOM-стаб) ================= */

function makeEl(tag) {
  const el = {
    tagName: String(tag || 'div').toUpperCase(),
    children: [],
    parentNode: null,
    dataset: {},
    attributes: {},
    style: { setProperty(k, v) { this[k] = v; } },
    disabled: false,
    onclick: null, onchange: null, oninput: null,
    _text: '', _html: '', _classes: new Set()
  };
  el.classList = {
    add: (...cs) => cs.forEach((c) => el._classes.add(c)),
    remove: (...cs) => cs.forEach((c) => el._classes.delete(c)),
    toggle: (c, force) => { const on = force === undefined ? !el._classes.has(c) : !!force; if (on) el._classes.add(c); else el._classes.delete(c); return on; },
    contains: (c) => el._classes.has(c)
  };
  Object.defineProperty(el, 'className', {
    get: () => [...el._classes].join(' '),
    set: (v) => { el._classes = new Set(String(v).split(/\s+/).filter(Boolean)); }
  });
  Object.defineProperty(el, 'textContent', {
    get: () => el._text + el.children.map((c) => c.textContent || '').join(''),
    set: (v) => { el._text = String(v); el.children = []; }
  });
  Object.defineProperty(el, 'innerHTML', {
    get: () => el._html,
    set: (v) => { el._html = String(v); if (v === '') { el.children = []; el._text = ''; } }
  });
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
for (const id of ['frenchRunner', 'frenchBrowse', 'frLesson', 'frenchMap', 'frenchArticles', 'btnFrReview', 'frWordPop', 'frWordPopBody', 'frWordPopClose']) {
  byId[id] = makeEl('div');
  byId[id].id = id;
  docStub.body.appendChild(byId[id]);
}
byId['frenchRunner'].classList.add('hidden');
byId['frWordPop'].classList.add('hidden');

globalThis.localStorage = fakeStorage();
globalThis.window = { document: docStub };
globalThis.document = docStub;

const { FrenchUI, frUtterance, sayFr, frSpeechSupported } = await import('../src/ui/french.js?v=60');

function newUI() {
  const state = freshState();
  const toasts = [];
  let persists = 0;
  const ui = new FrenchUI(WORDS, { units: [] }, ARTICLES, { sets: [] }, state, {
    toast: (m) => toasts.push(m),
    persist: () => { persists++; },
    storage: fakeStorage()
  });
  return { ui, state, toasts, persists: () => persists };
}

test('render: browse — секция «Аудиотексты» рендерит карточку каждой статьи (уровень, done-оценка)', () => {
  const { ui, state } = newUI();
  ui.renderArticlesList();
  const cards = byId['frenchArticles'].querySelectorAll('.fr-article-card');
  assert.equal(cards.length, ARTICLES.articles.length);
  const cardIds = cards.map((c) => c.dataset.aid);
  ['art_bonjour_ca_va', 'art_lyon_ville', 'art_universite_fr'].forEach((id) => assert.ok(cardIds.includes(id), 'карточка ' + id + ' отрендерена'));
  assert.ok(cards[0].querySelector('.fr-art-level').textContent === 'A2');
  assert.ok(cards[0].querySelector('.fr-art-title').textContent.length > 0);
  markArticleDone(state, ARTICLES.articles[0].id, 2, 3, 1);
  ui.renderArticlesList();
  const cards2 = byId['frenchArticles'].querySelectorAll('.fr-article-card');
  assert.ok(cards2[0].classList.contains('done'));
  assert.ok(cards2[0].querySelector('.fr-art-score').textContent.includes('2/3'));
});

test('render: экран статьи — все контролы на месте (скорости 1.0/0.65, слайдер 0.6–1.1 шаг 0.05, транскрипт, 🔁, вопросы, хинт без голоса)', () => {
  const { ui } = newUI();
  const art = ARTICLES.articles[0];
  ui.startArticle(art);
  const box = byId['frLesson'];
  assert.ok(!byId['frenchRunner'].classList.contains('hidden'), 'runner виден');
  assert.ok(byId['frenchBrowse'].classList.contains('hidden'), 'browse скрыт');

  const play = box.querySelector('#frPlayNormal');
  const slow = box.querySelector('#frPlaySlow');
  assert.ok(play && slow, 'кнопки «Обычная скорость» и «Медленно»');
  const slider = box.querySelector('#frRate');
  assert.ok(slider, 'слайдер скорости');
  assert.equal(slider.min, '0.6');
  assert.equal(slider.max, '1.1');
  assert.equal(slider.step, '0.05');
  assert.equal(slider.value, '1');
  assert.ok(box.querySelector('#frTranscriptToggle'), 'кнопка показать/скрыть расшифровку');
  // в Node нет speechSynthesis → хинт и disabled, UI не падает
  assert.equal(frSpeechSupported(), false);
  assert.equal(frUtterance('Bonjour', 1.0), null);
  assert.equal(sayFr('Bonjour'), false);
  assert.ok(box.querySelector('#frVoiceHint'), 'подсказка «установите fr-FR голос»');
  assert.equal(play.disabled, true);
  assert.equal(slider.disabled, true);
  assert.equal(ui.speakAll(1.0), false, 'без голоса speakAll — false, без исключений');

  // расшифровка: по абзацам, у каждого 🔁, слова — кнопки
  const paras = box.querySelectorAll('.fr-para');
  assert.equal(paras.length, art.paragraphs.length);
  paras.forEach((p) => assert.ok(p.querySelector('.fr-para-replay'), 'кнопка «ещё раз» у абзаца'));
  assert.ok(box.querySelectorAll('.fr-word').length > 10, 'слова расшифровки — тапабельные кнопки');

  // вопросы: карточки, у choice столько вариантов сколько options, у truefalse — 2
  const qcards = box.querySelectorAll('.fr-q-card');
  assert.equal(qcards.length, art.questions.length);
  art.questions.forEach((q, qi) => {
    const n = q.type === 'truefalse' ? 2 : q.options.length;
    assert.equal(qcards[qi].querySelectorAll('.fr-q-opt').length, n, 'q' + qi + ' вариантов');
    // правильный вариант ровно один и помечен
    const corr = qcards[qi].querySelectorAll('.fr-q-opt').filter((b) => b.dataset.correct === '1');
    assert.equal(corr.length, 1);
    assert.ok(q.type === 'choice' ? q.options.includes(corr[0].textContent) : ['Верно', 'Неверно'].includes(corr[0].textContent));
  });
});

test('render: ответы на вопросы — фидбек+tip, +1 XP за верный (один раз), по завершении — markArticleDone + тост', () => {
  const { ui, state, toasts, persists } = newUI();
  const art = ARTICLES.articles[0];
  ui.startArticle(art);
  const box = byId['frLesson'];
  const xp0 = state.xp;
  art.questions.forEach((q, qi) => {
    const card = box.querySelectorAll('.fr-q-card')[qi];
    const corr = card.querySelectorAll('.fr-q-opt').find((b) => b.dataset.correct === '1');
    corr.click();
    const tip = card.querySelector('.fr-q-tip');
    assert.ok(!tip.classList.contains('hidden'), 'tip показан');
    assert.ok(tip.textContent.includes(q.tip), 'tip с разбором');
    assert.ok(corr.classList.contains('correct'));
  });
  assert.equal(state.xp, xp0 + art.questions.length, '+1 XP за каждый верный ответ');
  assert.ok(articleDone(state, art.id), 'статья отмечена пройденной');
  assert.deepEqual(frState(state).articles[art.id].correct, art.questions.length);
  assert.ok(toasts.some((m) => m.includes(String(art.questions.length))), 'тост с результатом: ' + toasts.join('|'));
  assert.ok(persists() > 0, 'persist вызывался');

  // повторное прохождение: XP не начисляется (анти-фарм)
  ui.startArticle(art);
  const box2 = byId['frLesson'];
  const xp1 = state.xp;
  const card0 = box2.querySelectorAll('.fr-q-card')[0];
  card0.querySelectorAll('.fr-q-opt').find((b) => b.dataset.correct === '1').click();
  assert.equal(state.xp, xp1, 'повтор статьи не даёт XP');
});

test('render: транскрипт скрывается/показывается, тап по слову открывает попап; незнакомое слово → в словарь + SRS', () => {
  const { ui, state } = newUI();
  const art = ARTICLES.articles[0];
  ui.startArticle(art);
  const box = byId['frLesson'];
  assert.equal(box.querySelectorAll('.fr-para').length, art.paragraphs.length);
  box.querySelector('#frTranscriptToggle').click();
  assert.equal(byId['frLesson'].querySelectorAll('.fr-para').length, 0, 'расшифровка скрыта');
  byId['frLesson'].querySelector('#frTranscriptToggle').click();
  assert.ok(byId['frLesson'].querySelectorAll('.fr-para').length > 0, 'расшифровка снова показана');

  // известное слово → перевод из words.js
  ui.openWordPop('Bonjour');
  assert.ok(!byId['frWordPop'].classList.contains('hidden'), 'попап открыт');
  assert.ok(byId['frWordPopBody'].querySelector('.fr-wp-word').textContent === 'Bonjour');
  assert.ok(byId['frWordPopBody'].querySelector('.fr-wp-ru').textContent.includes('Здравствуйте'));
  assert.equal(byId['frWordPopBody'].querySelector('#frWpAdd').disabled, true, 'известное слово уже «в словаре» (content)');
  ui.closeWordPop();
  assert.ok(byId['frWordPop'].classList.contains('hidden'));

  // незнакомое слово → «перевода нет» + кнопка «в словарь» → localStorage + SRS
  ui.openWordPop('croissant');
  assert.ok(byId['frWordPopBody'].querySelector('.fr-wp-none'), 'подсказка «перевода пока нет»');
  const addBtn = byId['frWordPopBody'].querySelector('#frWpAdd');
  assert.equal(addBtn.disabled, false);
  addBtn.click();
  assert.equal(ui.userDict.length, 1);
  assert.deepEqual(ui.userDict[0], { id: customWordId('croissant'), fr: 'croissant', ru: '', custom: true });
  assert.ok(state.fr.boxes[ui.userDict[0].id], 'слово попало в SRS (fr.boxes)');
  assert.deepEqual(dueWords(state, [ui.userDict[0].id], Date.now() + 2 * DAY_MS), [ui.userDict[0].id], 'и due завтра');
  // попап перерисован: теперь «уже в словаре»
  assert.equal(byId['frWordPopBody'].querySelector('#frWpAdd').disabled, true);
  // custom id попал и в allIds (виден review-счётчику)
  assert.ok(ui.allIds.includes(ui.userDict[0].id));
});

/* ================= wiring (source-level) ================= */

test('wiring: index.html грузит articles.js + секция/попап; app.js передаёт FRA; слайдер и скорости в french.js', () => {
  const html = readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  assert.ok(/content\/fr\/articles\.js\?v=\d+/.test(html), 'script content/fr/articles.js?v=N');
  assert.ok(html.includes('id="frenchArticles"'), 'контейнер списка статей');
  assert.ok(html.includes('id="frWordPop"'), 'попап слова');
  assert.ok(html.includes('data-i18n="h.fr.audioteksty"'), 'заголовок секции «Аудиотексты»');
  const app = readFileSync(path.join(ROOT, 'src/ui/app.js'), 'utf8');
  assert.ok(app.includes('window.__FR_ARTICLES__'), 'FRA глобал');
  assert.ok(app.includes('new FrenchUI(FRW, FRU, FRA, FRD, S,'), 'articles и delf переданы в FrenchUI');
  const fj = readFileSync(path.join(ROOT, 'src/ui/french.js'), 'utf8');
  assert.ok(fj.includes("slider.min = '0.6'") && fj.includes("slider.max = '1.1'") && fj.includes("slider.step = '0.05'"), 'слайдер 0.6–1.1 шаг 0.05');
  assert.ok(fj.includes('this.speakAll(1.0)') && fj.includes('this.speakAll(0.65)'), 'кнопки 1.0 и 0.65');
  assert.ok(fj.includes('frUtterance'), 'utterance-helper с rate');
});
