/* ===== Модуль «Французский»: SRS (Leitner) + прогресс уроков + валидация контента.
   Чистое ядро без DOM — покрывается tests/fr.test.js.
   Контент: content/fr/words.json + content/fr/units.json (id стабильные, языконезависимые).
   Прогресс хранится в state.fr = { boxes: { wordId: { box: 1..5, nextReview: ms } }, lessons: { lessonId: { done, mistakes, at } } } */
import { addCoins, gainXP, applyFood } from './game.js?v=61';

export const DAY_MS = 24 * 3600 * 1000;
export const BOX_INTERVALS_DAYS = [1, 3, 7, 14, 30]; // box 1..5: правильный ответ → box+1, интервал по box
export const REVIEW_LIMIT = 10; // карточек за сессию повторения
export const LESSON_HEARTS = 3; // 3 ошибки = урок сначала

export function frState(state) {
  if (!state.fr || typeof state.fr !== 'object') state.fr = { boxes: {}, lessons: {}, articles: {} };
  if (!state.fr.boxes) state.fr.boxes = {};
  if (!state.fr.lessons) state.fr.lessons = {};
  if (!state.fr.articles) state.fr.articles = {}; // аудиотексты (ленивая инициализация, без миграции SAVE_VERSION)
  if (!state.fr.delf || typeof state.fr.delf !== 'object') state.fr.delf = { sets: {} }; // DELF-тренажёр (миграция v9→v10, тут — перестраховка)
  if (!state.fr.delf.sets) state.fr.delf.sets = {};
  if (!state.fr.speech || typeof state.fr.speech !== 'object') state.fr.speech = {}; // произношение «Répète» (ленивая инициализация, без миграции SAVE_VERSION)
  return state.fr;
}

export function boxOf(state, wordId) {
  const b = frState(state).boxes[wordId];
  return b && b.box ? b.box : 0;
}

export function nextReviewOf(state, wordId) {
  const b = frState(state).boxes[wordId];
  return b && b.nextReview ? b.nextReview : 0;
}

/* Результат по слову: верно → box+1 (макс 5), интервал 1/3/7/14/30 дней; неверно → box=1, завтра. */
export function recordResult(state, wordId, correct, now = Date.now()) {
  const fr = frState(state);
  const prev = fr.boxes[wordId] || { box: 0, nextReview: 0 };
  const box = correct ? Math.min(5, (prev.box || 0) + 1) : 1;
  const days = correct ? BOX_INTERVALS_DAYS[box - 1] : 1;
  fr.boxes[wordId] = { box, nextReview: now + days * DAY_MS };
  return fr.boxes[wordId];
}

/* Слова с истёкшим nextReview, по давности, не более limit (по умолчанию 10 за сессию). */
export function dueWords(state, wordIds, now = Date.now(), limit = REVIEW_LIMIT) {
  return wordIds
    .map((id) => ({ id, nextReview: nextReviewOf(state, id) }))
    .filter((w) => w.nextReview > 0 && w.nextReview <= now)
    .sort((a, b) => a.nextReview - b.nextReview)
    .slice(0, limit)
    .map((w) => w.id);
}

export function lessonDone(state, lessonId) {
  const l = frState(state).lessons[lessonId];
  return !!(l && l.done);
}

export function markLessonDone(state, lessonId, mistakes, now = Date.now()) {
  frState(state).lessons[lessonId] = { done: true, mistakes, at: now };
}

/* Урок открыт, если открыт предыдущий в том же юните (первый всегда открыт).
   Принимает и массив юнитов, и обёртку { units: [...] } из units.json. */
export function lessonUnlocked(units, unitIdx, lessonIdx, state) {
  const list = Array.isArray(units) ? units : (units.units || []);
  if (lessonIdx <= 0) return true;
  const prev = list[unitIdx] && list[unitIdx].lessons[lessonIdx - 1];
  return prev ? lessonDone(state, prev.id) : true;
}

/* Награда за урок: без ошибок +15 монет и +1 KP, с ошибками +8 монет. Хомяк: +10 сытости, +5 радости, анимация еды. */
export function lessonReward(mistakes) {
  return { coins: mistakes > 0 ? 8 : 15, kp: mistakes > 0 ? 0 : 1 };
}

export function applyLessonReward(state, mistakes) {
  const r = lessonReward(mistakes);
  addCoins(state, r.coins);
  if (r.kp > 0) gainXP(state, r.kp);
  applyFood(state, { satiety: 10, mood: 5 }); // _eating=8 → анимация «хомяк ест» на главном экране
  return r;
}

/* ===== Контент: словарь и валидация (стабильные id, ссылки резолвятся, không кириллицы в fr-полях) ===== */

export function wordMap(words) {
  const m = {};
  (words.words || []).forEach((w) => { m[w.id] = w; });
  return m;
}

const CYR = /[А-Яа-яЁё]/;

/* Все id слов, которые участвуют в упражнениях (для SRS-очереди повторения). */
export function exerciseWordIds(units) {
  const set = new Set();
  (units.units || []).forEach((u) => (u.lessons || []).forEach((l) => (l.exercises || []).forEach((ex) => {
    if (ex.prompt) set.add(ex.prompt);
    (ex.options || []).forEach((o) => set.add(o));
    (ex.ids || []).forEach((o) => set.add(o));
    (ex.chips || []).forEach((o) => set.add(o));
  })));
  return [...set];
}

/* Полная валидация content/fr: ссылки на слова, состав фраз, fr-поля без кириллицы, 6–8 упражнений на урок. Возвращает массив ошибок (пустой = ок). */
export function validateFrContent(words, units) {
  const errs = [];
  const map = wordMap(words);
  const ids = Object.keys(map);
  if (new Set(ids).size !== ids.length) errs.push('words.json: дублирующиеся id');
  (words.words || []).forEach((w) => {
    if (!w.id || !w.fr || !w.ru) errs.push('words.json: у записи нет id/fr/ru: ' + JSON.stringify(w.id));
    if (w.fr && CYR.test(w.fr)) errs.push('words.json: кириллица во fr-поле у ' + w.id);
    if (w.kind === 'phrase') {
      if (!Array.isArray(w.words) || !w.words.length) errs.push('phrase без words: ' + w.id);
      (w.words || []).forEach((wid) => { if (!map[wid]) errs.push('phrase ' + w.id + ' ссылается на несуществующее слово ' + wid); });
    }
  });
  (units.units || []).forEach((u, ui) => {
    (u.lessons || []).forEach((l, li) => {
      const exs = l.exercises || [];
      if (exs.length < 6 || exs.length > 8) errs.push(`unit ${u.id} lesson ${l.id}: упражнений ${exs.length} (нужно 6–8)`);
      exs.forEach((ex, ei) => {
        const at = `unit ${u.id}/${l.id} ex#${ei} (${ex.type})`;
        if (ex.type === 'match') {
          if (ex.ids.length !== 5) errs.push(at + ': match ждёт ровно 5 слов');
          ex.ids.forEach((o) => { if (!map[o]) errs.push(at + ': нет слова ' + o); });
          return;
        }
        if (!map[ex.prompt]) { errs.push(at + ': нет prompt-слова ' + ex.prompt); return; }
        if (ex.type === 'choice') {
          if (ex.options.length !== 4 || !ex.options.includes(ex.prompt)) errs.push(at + ': options должны содержать 4 id включая prompt');
          ex.options.forEach((o) => { if (!map[o]) errs.push(at + ': нет слова-опции ' + o); });
          if (ex.dir !== 'fr2ru' && ex.dir !== 'ru2fr') errs.push(at + ': dir должен быть fr2ru|ru2fr');
        } else if (ex.type === 'listen') {
          if (ex.options.length !== 3 || !ex.options.includes(ex.prompt)) errs.push(at + ': options должны содержать 3 id включая prompt');
          ex.options.forEach((o) => { if (!map[o]) errs.push(at + ': нет слова-опции ' + o); });
        } else if (ex.type === 'build') {
          const ph = map[ex.prompt];
          if (!ph || ph.kind !== 'phrase') { errs.push(at + ': prompt должен быть phrase'); return; }
          ex.chips.forEach((c) => { if (!map[c]) errs.push(at + ': нет chip-слова ' + c); });
          ph.words.forEach((w) => { if (!ex.chips.includes(w)) errs.push(at + ': все слова фразы должны быть среди chips (' + w + ')'); });
        } else {
          errs.push(at + ': неизвестный type ' + ex.type);
        }
      });
    });
  });
  return errs;
}

/* ===== АУДИОТЕКСТЫ (content/fr/articles.json): прогресс + валидация схемы ===== */

export function articleDone(state, articleId) {
  const a = frState(state).articles[articleId];
  return !!(a && a.done);
}

export function markArticleDone(state, articleId, correct, total, now = Date.now()) {
  frState(state).articles[articleId] = { done: true, correct, total, at: now };
}

/* Валидация схемы articles: id уникальны, level A2|B1, title_fr/paragraphs/options без кириллицы,
   вопросы choice (options 2..5, ok в пределах) / truefalse (ok: true|false), tip обязателен,
   все words-ссылки резолвятся в words.json. Возвращает массив ошибок (пустой = ок). */
export function validateArticles(articles, words) {
  const errs = [];
  const map = wordMap(words);
  const list = (articles && articles.articles) || [];
  if (!list.length) errs.push('articles.json: пустой список articles');
  const seen = new Set();
  list.forEach((a, i) => {
    const at = 'article #' + i + (a && a.id ? ' (' + a.id + ')' : '');
    if (!a.id) errs.push(at + ': нет id');
    else if (seen.has(a.id)) errs.push(at + ': дублирующийся id');
    if (a.id) seen.add(a.id);
    if (!['A2', 'B1'].includes(a.level)) errs.push(at + ': level должен быть A2|B1, получен ' + JSON.stringify(a.level));
    if (!a.title_ru) errs.push(at + ': нет title_ru');
    if (!a.title_fr) errs.push(at + ': нет title_fr');
    else if (CYR.test(a.title_fr)) errs.push(at + ': кириллица в title_fr');
    const ps = a.paragraphs || [];
    if (ps.length < 2) errs.push(at + ': paragraphs меньше 2');
    ps.forEach((p, pi) => {
      if (!p || typeof p !== 'string') errs.push(at + ': paragraph #' + pi + ' пустой');
      else if (CYR.test(p)) errs.push(at + ': кириллица в paragraph #' + pi);
    });
    const qs = a.questions || [];
    if (!qs.length) errs.push(at + ': нет questions');
    qs.forEach((q, qi) => {
      const qa = at + ' q#' + qi;
      if (q.type !== 'choice' && q.type !== 'truefalse') { errs.push(qa + ': type должен быть choice|truefalse, получен ' + JSON.stringify(q.type)); return; }
      if (!q.q) errs.push(qa + ': нет текста вопроса q');
      if (!q.tip) errs.push(qa + ': нет разбора tip');
      if (q.type === 'choice') {
        if (!Array.isArray(q.options) || q.options.length < 2 || q.options.length > 5) errs.push(qa + ': options должны быть массивом 2..5');
        else {
          if (!Number.isInteger(q.ok) || q.ok < 0 || q.ok >= q.options.length) errs.push(qa + ': ok вне диапазона options');
          q.options.forEach((o, oi) => { if (CYR.test(String(o))) errs.push(qa + ': кириллица в option #' + oi); });
        }
      } else if (typeof q.ok !== 'boolean') {
        errs.push(qa + ': truefalse требует ok: true|false');
      }
    });
    (a.words || []).forEach((wid) => { if (!map[wid]) errs.push(at + ': words ссылается на несуществующее слово ' + wid); });
  });
  return errs;
}

/* ===== ПОЛЬЗОВАТЕЛЬСКИЙ СЛОВАРЬ (тап по незнакомому слову в аудиотексте).
   Хранится отдельным ключом localStorage: [{ id, fr, ru: "", custom: true }].
   Слово сразу попадает и в SRS-очередь (box 1, повтор завтра) через recordResult. ===== */

export const USER_DICT_KEY = 'khomyagochi_fr_userwords';

function defaultStorage() {
  try { return (typeof localStorage !== 'undefined') ? localStorage : null; } catch { return null; }
}

export function loadUserDict(storage) {
  const st = storage || defaultStorage();
  if (!st) return [];
  try {
    const raw = st.getItem(USER_DICT_KEY);
    const arr = raw ? JSON.parse(raw) : [];
    return Array.isArray(arr) ? arr.filter((w) => w && w.id && w.fr) : [];
  } catch { return []; }
}

export function saveUserDict(list, storage) {
  const st = storage || defaultStorage();
  if (!st) return;
  try { st.setItem(USER_DICT_KEY, JSON.stringify(list)); } catch { /* приватный режим */ }
}

/* Нормализация токена для матчинга слов: нижний регистр, обрезка пунктуации по краям (юникод-буквы сохраняются). */
export function normalizeToken(s) {
  return String(s == null ? '' : s).toLowerCase().replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '');
}

/* Стабильный id для пользовательского слова: 'uw_' + hash(fr). */
export function customWordId(fr) {
  const s = normalizeToken(fr);
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = (((h << 5) + h) + s.charCodeAt(i)) >>> 0;
  return 'uw_' + h.toString(36);
}

/* Добавить слово в словарь пользователя + SRS-очередь. Дедуп по нормализованному fr.
   Возвращает { entry, added } — entry: { id, fr, ru: "", custom: true }. */
export function addCustomWord(state, fr, now = Date.now(), storage) {
  const text = String(fr || '').trim();
  if (!text) return { entry: null, added: false };
  const list = loadUserDict(storage);
  const norm = normalizeToken(text);
  const existing = list.find((w) => normalizeToken(w.fr) === norm);
  if (existing) return { entry: existing, added: false };
  const entry = { id: customWordId(text), fr: text, ru: '', custom: true };
  list.push(entry);
  saveUserDict(list, storage);
  recordResult(state, entry.id, false, now); // box=1, nextReview = now + 1 день → слово в SRS-очереди
  return { entry, added: true };
}

/* Пользовательский словарь как wordMap-совместимый объект (для review и tap-to-translate). */
export function userWordMap(list) {
  const m = {};
  (list || []).forEach((w) => {
    m[w.id] = { id: w.id, kind: 'word', fr: w.fr, ru: w.ru || '', emoji: '📝', level: 1, custom: true };
  });
  return m;
}

/* Поиск перевода по токену: сначала основ словарь (только kind=word), потом пользовательский. */
export function findWord(words, userDict, token) {
  const norm = normalizeToken(token);
  if (!norm) return null;
  const content = (words && words.words ? words.words : []).find((w) => w.kind !== 'phrase' && normalizeToken(w.fr) === norm);
  if (content) return { word: content, custom: false };
  const uw = (userDict || []).find((w) => normalizeToken(w.fr) === norm);
  if (uw) return { word: { id: uw.id, kind: 'word', fr: uw.fr, ru: uw.ru || '', emoji: '📝', custom: true }, custom: true };
  return null;
}

/* ===== DELF-ТРЕНАЖЁР (content/fr/delf.json) ===== */

export const DELF_READING_MINUTES = 12; // как на экзамене: 12 минут на текст compréhension écrite
export const DELF_LEVELS = ['B1', 'B2'];
export const DELF_TASK_TYPES = ['listening', 'reading', 'writing'];
export const DELF_Q_TYPES = ['choice', 'truefalse', 'tf3']; // tf3 = DELF «Vrai / Faux / Non dit» (3 исхода)

export function delfSetDone(state, setId) {
  const r = frState(state).delf.sets[setId];
  return !!(r && r.done);
}

/* extra: например { writing: { checked, unsure, words } } для expression écrite */
export function markDelfSetDone(state, setId, score, total, extra, now = Date.now()) {
  frState(state).delf.sets[setId] = Object.assign({ done: true, score, total, at: now }, extra || {});
}

export function delfProgress(state, delf) {
  const sets = (delf && delf.sets) || [];
  let done = 0;
  sets.forEach((st) => { if (delfSetDone(state, st.id)) done++; });
  return { done, total: sets.length, pct: sets.length ? Math.round(done / sets.length * 100) : 0 };
}

/* ok — семантически верный ответ: индекс option (choice), boolean (truefalse), 0|1|2 (tf3: Vrai/Faux/Non dit).
   picks[qi] — выбранный семантический ответ; undefined (не отвечено, напр. время вышло) = неверно. */
export function gradeDelfAnswers(questions, picks) {
  const qs = questions || [];
  let correct = 0;
  qs.forEach((q, i) => {
    const p = picks ? picks[i] : undefined;
    if (p !== undefined && p === q.ok) correct++;
  });
  return { correct, total: qs.length };
}

/* mm:ss для таймера обратного отсчёта */
export function timerText(secLeft) {
  const s = Math.max(0, Math.floor(secLeft));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return String(m).padStart(2, '0') + ':' + String(r).padStart(2, '0');
}

/* счётчик слов для expression écrite */
export function countWords(text) {
  const s = String(text || '').trim();
  if (!s) return 0;
  return s.split(/\s+/).length;
}

/* Валидация схемы delf.json: сеты (id уникальны, level B1|B2), задачи listening (audio)/reading (text + minutes 5..30)/writing (prompt_fr, model_fr, min/maxWords), вопросы 3..5 на задачу: choice (options 2..5, ok в пределах), truefalse (ok boolean), tf3 (ok ∈ 0..2). Francesco-поля без кириллицы. */
export function validateDelf(delf) {
  const errs = [];
  const list = (delf && delf.sets) || [];
  if (!list.length) errs.push('delf.json: пустой список sets');
  const seen = new Set();
  const checkQuestions = (qs, at) => {
    if (!Array.isArray(qs) || qs.length < 3 || qs.length > 5) { errs.push(at + ': questions должны быть массивом 3..5'); return; }
    qs.forEach((q, qi) => {
      const qa = at + ' q#' + qi;
      if (!DELF_Q_TYPES.includes(q.type)) { errs.push(qa + ': type должен быть choice|truefalse|tf3, получен ' + JSON.stringify(q.type)); return; }
      if (!q.q) errs.push(qa + ': нет текста вопроса q');
      if (!q.tip) errs.push(qa + ': нет разбора tip');
      if (q.type === 'choice') {
        // options могут быть и на русском (вопросы для русскоязычного ученика), главное — непустые строки
        if (!Array.isArray(q.options) || q.options.length < 2 || q.options.length > 5) errs.push(qa + ': options — массив 2..5');
        else {
          if (!Number.isInteger(q.ok) || q.ok < 0 || q.ok >= q.options.length) errs.push(qa + ': ok вне диапазона options');
          q.options.forEach((o, oi) => { if (!String(o).trim()) errs.push(qa + ': пустой option #' + oi); });
        }
      } else if (q.type === 'truefalse') {
        if (typeof q.ok !== 'boolean') errs.push(qa + ': truefalse требует ok: true|false');
      } else if (!Number.isInteger(q.ok) || q.ok < 0 || q.ok > 2) {
        errs.push(qa + ': tf3 требует ok ∈ {0,1,2} (Vrai/Faux/Non dit)');
      }
    });
  };
  const checkFrText = (arr, field, at) => {
    if (!Array.isArray(arr) || !arr.length) { errs.push(at + ': ' + field + ' пустой'); return; }
    arr.forEach((p, pi) => { if (!p || typeof p !== 'string' || CYR.test(p)) errs.push(at + ': кириллица/пусто в ' + field + ' #' + pi); });
  };
  list.forEach((st, si) => {
    const at = 'set #' + si + (st && st.id ? ' (' + st.id + ')' : '');
    if (!st.id) errs.push(at + ': нет id');
    else if (seen.has(st.id)) errs.push(at + ': дублирующийся id');
    if (st.id) seen.add(st.id);
    if (!DELF_LEVELS.includes(st.level)) errs.push(at + ': level должен быть B1|B2, получен ' + JSON.stringify(st.level));
    if (!st.title_ru) errs.push(at + ': нет title_ru');
    const tasks = st.tasks || [];
    if (!tasks.length) errs.push(at + ': нет tasks');
    const tids = new Set();
    tasks.forEach((t, ti) => {
      const ta = at + ' task#' + ti + (t && t.id ? ' (' + t.id + ')' : '');
      if (!t.id) errs.push(ta + ': нет id');
      else if (tids.has(t.id)) errs.push(ta + ': дублирующийся id задачи');
      if (t.id) tids.add(t.id);
      if (!DELF_TASK_TYPES.includes(t.type)) { errs.push(ta + ': type должен быть listening|reading|writing, получен ' + JSON.stringify(t.type)); return; }
      if (t.type === 'listening') {
        checkFrText(t.audio, 'audio', ta);
        checkQuestions(t.questions, ta);
      } else if (t.type === 'reading') {
        checkFrText(t.text, 'text', ta);
        if (t.minutes !== undefined && (!Number.isInteger(t.minutes) || t.minutes < 5 || t.minutes > 30)) errs.push(ta + ': minutes должен быть 5..30');
        checkQuestions(t.questions, ta);
      } else {
        if (!t.prompt_ru) errs.push(ta + ': нет prompt_ru');
        if (!t.prompt_fr || CYR.test(t.prompt_fr)) errs.push(ta + ': prompt_fr обязателен и без кириллицы');
        if (!Number.isInteger(t.minWords) || !Number.isInteger(t.maxWords) || t.minWords < 50 || t.maxWords > 300 || t.minWords >= t.maxWords) errs.push(ta + ': minWords/maxWords — целые 50..300, min < max');
        checkFrText(t.model_fr, 'model_fr', ta);
      }
    });
  });
  return errs;
}

/* ===== Тренажёр произношения «Répète»: нормализация, Левенштейн, сравнение фраз, SRS-счётчик =====
   Чистое ядро без DOM. Прогресс хранится в state.fr.speech = { phraseId: { streak, mastered, lastGrade, at } }.
   Правило: 3 успешных ('great') повтора подряд → mastered 🗣; любая ошибка ('close'/'again') → streak=0, фраза снова в очереди повтора. */
export const SPEECH_MASTERY_STREAK = 3; // сколько чистых повторов подряд = «усвоена»
export const SPEECH_GREAT_PCT = 90;      // ✅ «Отлично» при pct >= 90
export const SPEECH_CLOSE_PCT = 50;      // 🟡 «Почти» при 50..89, ниже — ❌ «Ещё раз»

/* Нормализация для сравнения: lowercase, без диакритики (NFD + combining marks), пунктуация → пробел, схлопнуть пробелы. */
export function normalizeFrText(s) {
  return String(s == null ? '' : s)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
    .replace(/\s+/g, ' ');
}

/* Классическое расстояние Левенштейна между строками (две строки DP). */
export function levenshtein(a, b) {
  const s = String(a == null ? '' : a);
  const t = String(b == null ? '' : b);
  if (s === t) return 0;
  if (!s.length) return t.length;
  if (!t.length) return s.length;
  let prev = new Array(t.length + 1);
  for (let j = 0; j <= t.length; j++) prev[j] = j;
  for (let i = 1; i <= s.length; i++) {
    const cur = new Array(t.length + 1);
    cur[0] = i;
    for (let j = 1; j <= t.length; j++) {
      const cost = s[i - 1] === t[j - 1] ? 0 : 1;
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + cost);
    }
    prev = cur;
  }
  return prev[t.length];
}

/* Порог → оценка: 'great' (✅) / 'close' (🟡) / 'again' (❌). */
export function speechGrade(pct) {
  if (pct >= SPEECH_GREAT_PCT) return 'great';
  if (pct >= SPEECH_CLOSE_PCT) return 'close';
  return 'again';
}

/* Сравнение распознанного с целью: совпадение по словам (multiset) + расстояние Левенштейна между нормализованными строками.
   Возвращает { target, heard, targetWords, heardWords, matched, total, pct, distance, sim, grade, unmatchedTarget }. */
export function compareSpeech(target, heard) {
  const tNorm = normalizeFrText(target);
  const hNorm = normalizeFrText(heard);
  const targetWords = tNorm ? tNorm.split(' ') : [];
  const heardWords = hNorm ? hNorm.split(' ') : [];
  const bag = {};
  heardWords.forEach((w) => { bag[w] = (bag[w] || 0) + 1; });
  let matched = 0;
  const unmatchedTarget = [];
  targetWords.forEach((w) => {
    if (bag[w] > 0) { bag[w]--; matched++; } else { unmatchedTarget.push(w); }
  });
  const total = targetWords.length;
  const pct = total ? Math.round((matched / total) * 100) : (tNorm === hNorm ? 100 : 0);
  const distance = levenshtein(tNorm, hNorm);
  const maxLen = Math.max(tNorm.length, hNorm.length);
  const sim = maxLen ? Math.round((1 - distance / maxLen) * 100) : 100;
  return {
    target: tNorm, heard: hNorm, targetWords, heardWords,
    matched, total, pct, distance, sim,
    grade: speechGrade(pct), unmatchedTarget
  };
}

/* Запись результата произношения. 'great' → streak+1 (и mastered при SPEECH_MASTERY_STREAK); иначе streak=0.
   mastered «липкий»: единожды усвоенная фраза остаётся усвоенной (🗣), но при ошибке streak сбрасывается. */
export function speechRecord(state, phraseId, grade, now = Date.now()) {
  const fr = frState(state);
  const prev = fr.speech[phraseId] || { streak: 0, mastered: false, lastGrade: null, at: 0 };
  const ok = grade === 'great';
  const streak = ok ? prev.streak + 1 : 0;
  const rec = {
    streak,
    mastered: !!prev.mastered || (ok && streak >= SPEECH_MASTERY_STREAK),
    lastGrade: grade,
    at: now
  };
  fr.speech[phraseId] = rec;
  return rec;
}

export function speechMastered(state, phraseId) {
  const r = frState(state).speech[phraseId];
  return !!(r && r.mastered);
}

export function speechStreak(state, phraseId) {
  const r = frState(state).speech[phraseId];
  return r && r.streak ? r.streak : 0;
}

/* Очередь повтора: не-усвоенные фразы, сначала те, что дольше всего не пробовали (по at). */
export function speechQueue(state, phraseIds) {
  const sp = frState(state).speech;
  return phraseIds
    .filter((id) => !speechMastered(state, id))
    .sort((a, b) => ((sp[a] && sp[a].at) || 0) - ((sp[b] && sp[b].at) || 0));
}

export function speechProgress(state, phraseIds) {
  const done = phraseIds.filter((id) => speechMastered(state, id)).length;
  return { done, total: phraseIds.length, pct: phraseIds.length ? Math.round((done / phraseIds.length) * 100) : 0 };
}
