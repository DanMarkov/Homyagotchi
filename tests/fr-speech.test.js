import { test } from 'node:test';
import assert from 'node:assert';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import {
  normalizeFrText, levenshtein, speechGrade, compareSpeech,
  speechRecord, speechMastered, speechStreak, speechQueue, speechProgress,
  frState, SPEECH_MASTERY_STREAK, SPEECH_GREAT_PCT, SPEECH_CLOSE_PCT
} from '../src/core/fr.js?v=64';
import { freshState, SAVE_VERSION } from '../src/core/store.js';
import { t } from '../src/i18n.js?v=64';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const WORDS = JSON.parse(readFileSync(path.join(ROOT, 'content/fr/words.json'), 'utf8'));
const UNITS = JSON.parse(readFileSync(path.join(ROOT, 'content/fr/units.json'), 'utf8'));

/* ================= (а) нормализация + Левенштейн + сравнение фраз ================= */

test('speech: normalizeFrText — lowercase, без диакритики, без пунктуации, схлопнутые пробелы', () => {
  assert.equal(normalizeFrText('Bonjour, Merci !'), 'bonjour merci');
  assert.equal(normalizeFrText('Écoute, s\'il te plaît !'), 'ecoute s il te plait');
  assert.equal(normalizeFrText("Je m'appelle Anna."), 'je m appelle anna');
  assert.equal(normalizeFrText('Déjà  vu, ÇA va ?'), 'deja vu ca va');
  assert.equal(normalizeFrText('  Un,   deux,  trois ! '), 'un deux trois');
  assert.equal(normalizeFrText(''), '');
  assert.equal(normalizeFrText(null), '');
  assert.equal(normalizeFrText('Мир'), 'мир'); // кириллица — тоже буквы, не режем
});

test('speech: levenshtein на парах строк', () => {
  assert.equal(levenshtein('kitten', 'sitting'), 3);
  assert.equal(levenshtein('flaw', 'lawn'), 2);
  assert.equal(levenshtein('abc', 'abc'), 0);
  assert.equal(levenshtein('', 'abc'), 3);
  assert.equal(levenshtein('abc', ''), 3);
  assert.equal(levenshtein('', ''), 0);
  assert.equal(levenshtein('bonjour', 'bonjour'), 0);
});

test('speech: compareSpeech — пары фраз (идентичная / с акцентами и регистром / частичная / мусор / пустая)', () => {
  const same = compareSpeech('Bonjour, merci !', 'Bonjour, merci !');
  assert.equal(same.pct, 100);
  assert.equal(same.grade, 'great');
  assert.equal(same.matched, 2);
  assert.equal(same.total, 2);
  assert.equal(same.distance, 0);

  const accents = compareSpeech('Je m\'appelle Anna.', 'JE M APPELLE ANNA');
  assert.equal(accents.pct, 100);
  assert.equal(accents.grade, 'great');

  const punct = compareSpeech('Un, deux, trois !', 'un deux trois');
  assert.equal(punct.pct, 100);
  assert.equal(punct.grade, 'great');

  const partial = compareSpeech('Bonjour, merci beaucoup !', 'bonjour');
  assert.equal(partial.matched, 1);
  assert.equal(partial.total, 3);
  assert.equal(partial.pct, 33);
  assert.equal(partial.grade, 'again');
  assert.deepEqual(partial.unmatchedTarget, ['merci', 'beaucoup']);
  assert.ok(partial.distance > 0);

  const half = compareSpeech('Un, deux, trois !', 'un deux');
  assert.equal(half.pct, 67);
  assert.equal(half.grade, 'close');

  const garbage = compareSpeech('Salut ! Au revoir !', 'qwerty asdf');
  assert.equal(garbage.pct, 0);
  assert.equal(garbage.grade, 'again');

  const empty = compareSpeech('Bonjour !', '');
  assert.equal(empty.pct, 0);
  assert.equal(empty.grade, 'again');
  assert.deepEqual(empty.heardWords, []);

  // лишние слова в распознавании не штрафуются по word-pct, но видны в distance/sim
  const extra = compareSpeech('Bonjour !', 'bonjour monsieur');
  assert.equal(extra.pct, 100);
  assert.equal(extra.grade, 'great');
  assert.ok(extra.distance > 0 && extra.sim < 100);
});

/* ================= (б) пороги ✅/🟡/❌ ================= */

test('speech: speechGrade пороги — >=90 great, 50..89 close, <50 again', () => {
  assert.equal(SPEECH_GREAT_PCT, 90);
  assert.equal(SPEECH_CLOSE_PCT, 50);
  assert.equal(speechGrade(100), 'great');
  assert.equal(speechGrade(90), 'great');
  assert.equal(speechGrade(89), 'close');
  assert.equal(speechGrade(50), 'close');
  assert.equal(speechGrade(49), 'again');
  assert.equal(speechGrade(0), 'again');
});

/* ================= (г) SRS-очередь повтора ================= */

test('speech: SRS — 3 успешных подряд → mastered 🗣, ошибка сбрасывает streak, очередь повтора', () => {
  const s = freshState();
  assert.deepEqual(frState(s).speech, {}); // ленивая инициализация
  assert.equal(SPEECH_MASTERY_STREAK, 3);
  assert.equal(SAVE_VERSION, 11, 'speech ленивый, как articles — без отдельной миграции (есть только миграция 10→11 под duel)');

  assert.equal(speechMastered(s, 'ph_x'), false);
  let r = speechRecord(s, 'ph_x', 'great', 1);
  assert.deepEqual([r.streak, r.mastered], [1, false]);
  r = speechRecord(s, 'ph_x', 'great', 2);
  assert.deepEqual([r.streak, r.mastered], [2, false]);
  r = speechRecord(s, 'ph_x', 'great', 3);
  assert.deepEqual([r.streak, r.mastered], [3, true], '3 чистых повтора → усвоена');
  assert.equal(speechMastered(s, 'ph_x'), true);
  assert.equal(speechStreak(s, 'ph_x'), 3);

  r = speechRecord(s, 'ph_x', 'again', 4); // ошибка: streak=0, mastered «липкий»
  assert.deepEqual([r.streak, r.mastered], [0, true]);

  speechRecord(s, 'ph_b', 'again', 5);
  // очередь: не-усвоенные, сначала давно не пробовали (по at)
  assert.deepEqual(speechQueue(s, ['ph_x', 'ph_b', 'ph_c']), ['ph_c', 'ph_b']);
  const pr = speechProgress(s, ['ph_x', 'ph_b', 'ph_c']);
  assert.deepEqual(pr, { done: 1, total: 3, pct: 33 });
});

test('speech: контент — в words.json есть kind=phrase, listen-промпты юнитов валидны', () => {
  const phrases = WORDS.words.filter((w) => w.kind === 'phrase');
  assert.ok(phrases.length >= 4, 'фраз для «Répète» >= 4');
  phrases.forEach((p) => { assert.ok(p.fr && p.ru && Array.isArray(p.words)); });
  const ids = new Set(WORDS.words.map((w) => w.id));
  UNITS.units.forEach((u) => u.lessons.forEach((l) => l.exercises.forEach((ex) => {
    if (ex.type === 'listen') assert.ok(ids.has(ex.prompt), 'listen prompt существует: ' + ex.prompt);
  })));
});

/* ================= (в) DOM-стаб: echo-fallback + распознавание + рендер ================= */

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
  const fakeCtx = new Proxy({}, { get: () => (() => fakeCtx), set: () => true });
  el.getContext = () => fakeCtx; // для createSprite (пиксель-арт Хори)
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
for (const id of ['frenchRunner', 'frenchBrowse', 'frLesson', 'frenchMap', 'frenchArticles', 'frenchDelf', 'frenchSpeech', 'btnFrReview', 'frWordPop', 'frWordPopBody', 'frWordPopClose']) {
  byId[id] = makeEl('div');
  byId[id].id = id;
  docStub.body.appendChild(byId[id]);
}
const frBadge = makeEl('b');
frBadge.classList.add('mc-badge');
byId['btnFrReview'].appendChild(frBadge);
byId['frenchRunner'].classList.add('hidden');
byId['frWordPop'].classList.add('hidden');

function fakeStorage() {
  const m = {};
  return { getItem: (k) => (k in m ? m[k] : null), setItem: (k, v) => { m[k] = String(v); }, removeItem: (k) => { delete m[k]; }, _m: m };
}
globalThis.localStorage = fakeStorage();
globalThis.window = { document: docStub };
globalThis.document = docStub;

const { FrenchUI, speechRecognitionSupported } = await import('../src/ui/french.js?v=64');

function newUI() {
  const state = freshState();
  const toasts = [];
  const ui = new FrenchUI(WORDS, UNITS, { articles: [] }, { sets: [] }, state, {
    toast: (m) => toasts.push(m),
    persist: () => {},
    storage: fakeStorage()
  });
  return { ui, state, toasts };
}

const phraseOf = (ui, id) => ui.speechPhrases().find((p) => p.id === id);

test('speech UI: без webkitSpeechRecognition включается «режим эха» (fallback), self-check пишет результат', () => {
  assert.equal(speechRecognitionSupported(), false, 'в стабе window нет SpeechRecognition');
  const { ui, state } = newUI();
  const ph = phraseOf(ui, 'ph_bonjour_merci');
  assert.ok(ph, 'фраза ph_bonjour_merci в списке');
  ui.startSpeech(ph);
  const lesson = byId['frLesson'];
  assert.ok(lesson.querySelector('#frSpeechListen'), 'кнопка «Слушать»');
  assert.equal(lesson.querySelector('#frSpeechRec'), null, 'кнопки записи нет без API');
  const note = lesson.querySelector('#frSpeechEchoNote');
  assert.ok(note, 'пояснение про режим эха');
  assert.equal(note.textContent, t('j.fr.speech-net-mikro'));
  assert.ok(lesson.querySelector('#frSpeechEchoOk') && lesson.querySelector('#frSpeechEchoNo'), 'кнопки «получилось/не получилось»');

  lesson.querySelector('#frSpeechEchoOk').click(); // честный shadowing: «получилось»
  const rec = frState(state).speech['ph_bonjour_merci'];
  assert.equal(rec.lastGrade, 'great');
  assert.equal(rec.streak, 1);
  assert.ok(lesson.querySelector('#frSpeechResult'), 'экран результата');
  assert.equal(lesson.querySelector('.fr-speech-grade').textContent, t('j.fr.speech-otlichno', { pct: 100 }));
  assert.ok(lesson.querySelector('#frSpeechPet').classList.contains('happy'), 'Хори радуется (happy)');

  lesson.querySelector('#frSpeechRetry').click(); // «Повторить»
  assert.equal(lesson.querySelector('#frSpeechResult'), null, 'результат скрыт, ждём новую попытку');
  lesson.querySelector('#frSpeechEchoNo').click(); // «не получилось»
  const rec2 = frState(state).speech['ph_bonjour_merci'];
  assert.equal(rec2.lastGrade, 'again');
  assert.equal(rec2.streak, 0, 'ошибка сбрасывает streak');
  assert.ok(lesson.querySelector('#frSpeechPet').classList.contains('sad'), 'Хори грустит (sad)');
});

test('speech UI: с webkitSpeechRecognition — запись → распознавание → сравнение → SRS', () => {
  class FakeRec {
    constructor() { FakeRec.last = this; this.lang = ''; this.interimResults = true; }
    start() { this.started = true; }
    stop() { this.stopped = true; }
  }
  globalThis.window.webkitSpeechRecognition = FakeRec;
  try {
    assert.equal(speechRecognitionSupported(), true);
    const { ui, state } = newUI();
    const ph = phraseOf(ui, 'ph_un_deux_trois');
    ui.startSpeech(ph);
    const lesson = byId['frLesson'];
    assert.ok(lesson.querySelector('#frSpeechRec'), 'кнопка записи есть');
    assert.equal(lesson.querySelector('#frSpeechEchoNote'), null, 'режима эха нет');

    lesson.querySelector('#frSpeechRec').click();
    assert.ok(FakeRec.last && FakeRec.last.started, 'recognition.start() вызван');
    assert.equal(FakeRec.last.lang, 'fr-FR');
    assert.equal(FakeRec.last.interimResults, false);
    assert.ok(lesson.querySelector('#frSpeechRec').classList.contains('recording'), 'кнопка в состоянии записи');

    // распозналось с акцентом/регистром, но верно
    FakeRec.last.onresult({ results: [[{ transcript: 'UN, DEUX, TROIS!' }]] });
    let rec = frState(state).speech['ph_un_deux_trois'];
    assert.equal(rec.lastGrade, 'great');
    assert.equal(rec.streak, 1);
    assert.ok(lesson.querySelector('#frSpeechResult'), 'результат показан');
    const gradeEl = lesson.querySelector('.fr-speech-grade');
    assert.equal(gradeEl.textContent, t('j.fr.speech-otlichno', { pct: 100 }));
    assert.ok(gradeEl.classList.contains('great'));

    // вторая попытка — частично распознано → 🟡 close, слова подсвечены
    lesson.querySelector('#frSpeechRetry').click();
    lesson.querySelector('#frSpeechRec').click();
    FakeRec.last.onresult({ results: [[{ transcript: 'un deux' }]] });
    rec = frState(state).speech['ph_un_deux_trois'];
    assert.equal(rec.lastGrade, 'close');
    assert.equal(rec.streak, 0, 'close — не успех, streak сбрасывается');
    assert.equal(lesson.querySelector('.fr-speech-grade').textContent, t('j.fr.speech-pochti', { pct: 67 }));
    const bad = lesson.querySelectorAll('.fr-w-bad');
    assert.equal(bad.length, 1, ' одно слово цели не совпало → подсвечено');
    assert.equal(bad[0].textContent.trim(), 'trois');
    const heard = lesson.querySelectorAll('.fr-w-heard');
    assert.equal(heard.length, 2, 'показана распознанная фраза');
  } finally {
    delete globalThis.window.webkitSpeechRecognition;
  }
  assert.equal(speechRecognitionSupported(), false, 'после удаления API снова echo-fallback');
});

test('speech UI: browse-список «Répète» — все фразы + listen-промпты, 🗣 после 3 успехов', () => {
  const { ui, state } = newUI();
  const phrases = ui.speechPhrases();
  assert.ok(phrases.length >= 7, '4 фразы + 3 listen-промпта юнитов, got ' + phrases.length);
  ui.renderSpeechList(); // renderBrowse() зовёт renderSpeechList — проверяется в wiring-тесте
  const box = byId['frenchSpeech'];
  assert.equal(box.children.length, phrases.length, 'карточек = фраз');
  assert.ok(box.children[0].dataset.pid, 'у карточки dataset.pid');

  // осваиваем ph_salut_revoir (3 успеха) → в списке 🗣 и карточка done
  speechRecord(state, 'ph_salut_revoir', 'great', 1);
  speechRecord(state, 'ph_salut_revoir', 'great', 2);
  speechRecord(state, 'ph_salut_revoir', 'great', 3);
  ui.renderSpeechList();
  const doneCard = byId['frenchSpeech'].children.find((c) => c.dataset.pid === 'ph_salut_revoir');
  assert.ok(doneCard.classList.contains('done'));
  assert.ok(doneCard.textContent.includes('🗣'), 'статус 🗣');
  // очередь повтора идёт первой: освоенная фраза — в конце списка
  assert.notEqual(byId['frenchSpeech'].children[0].dataset.pid, 'ph_salut_revoir');

  // все освоены → сообщение «все усвоены»
  phrases.forEach((p) => { speechRecord(state, p.id, 'great', 10); speechRecord(state, p.id, 'great', 11); speechRecord(state, p.id, 'great', 12); });
  ui.renderSpeechList();
  const allDone = byId['frenchSpeech'].children.find((c) => c.className.includes('fr-all-done'));
  assert.ok(allDone && allDone.textContent === t('j.fr.speech-vse-usvoeny'));
});

test('speech wiring: index.html секция #frenchSpeech + data-i18n, french.js — webkitSpeechRecognition, кэш ?v=64', () => {
  const html = readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  assert.ok(html.includes('id="frenchSpeech"'), '#frenchSpeech в index.html');
  assert.ok(html.includes('data-i18n="h.fr.repete"'), 'заголовок секции');
  assert.ok(html.includes('data-i18n="h.fr.repete-desc"'), 'описание секции');
  const vs = html.match(/\?v=\d+/g) || [];
  assert.ok(vs.length > 0 && new Set(vs).size === 1, 'все ?v=N в index.html одинаковые: ' + [...new Set(vs)].join(','));
  assert.ok(/content\/fr\/words\.js\?v=\d+/.test(html), 'скрипт words.js с кэшем');
  const src = readFileSync(path.join(ROOT, 'src/ui/french.js'), 'utf8');
  assert.ok(src.includes('this.renderSpeechList();'), 'renderBrowse рендерит секцию Répète');
  assert.ok(src.includes("mode === 'speech'"), 'renderBrowse guard для активной speech-сессии');
  assert.ok(src.includes('webkitSpeechRecognition'), 'ветка webkitSpeechRecognition');
  assert.ok(src.includes('fr-FR'), 'lang fr-FR');
  for (const k of ['j.fr.speech-slushat', 'j.fr.speech-zapis', 'j.fr.speech-net-mikro', 'j.fr.speech-otlichno', 'j.fr.speech-pochti', 'j.fr.speech-eshche-raz', 'j.fr.speech-usvoena']) {
    assert.ok(readFileSync(path.join(ROOT, 'locales/ru.json'), 'utf8').includes('"' + k + '"'), k + ' в ru.json');
  }
});
