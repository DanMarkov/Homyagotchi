/* ===== Модуль «Французский» (Duolingo-style MVP поверх механик игры) =====
   Контент — только статические файлы: content/fr/words.json + content/fr/units.json
   (сборка в content/fr/*.js через tools/build-fr.mjs, грузится <script> как window.__FR_WORDS__/__FR_UNITS__).
   id слов/уроков стабильные и языконезависимые; fr/ru-пары слов НЕ переводятся через словари интерфейса.
   SRS и награды — в src/core/fr.js. UI-строки — через t() с ключами h.fr.* и j.fr.* из locales.
   Ядро игры (сценарии, магазин, помощь, статистика) не тронуто — модуль аддитивный. */
import { t, getLang } from '../i18n.js?v=61';
import { createSprite } from '../render/pixel-sprites.js?v=61';
import { sfx } from './audio.js?v=61';
import { gainXP } from '../core/game.js?v=61';
import {
  recordResult, dueWords, lessonDone, markLessonDone, lessonUnlocked,
  applyLessonReward, wordMap, exerciseWordIds, REVIEW_LIMIT, LESSON_HEARTS,
  frState, articleDone, markArticleDone, loadUserDict, addCustomWord, userWordMap, findWord, normalizeToken,
  delfSetDone, markDelfSetDone, delfProgress, gradeDelfAnswers, timerText, countWords, DELF_READING_MINUTES,
  compareSpeech, speechRecord, speechMastered, speechStreak, speechQueue, speechProgress
} from '../core/fr.js?v=61';

const els = (id) => document.getElementById(id);

function shuffle(arr) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    const tmp = a[i]; a[i] = a[j]; a[j] = tmp;
  }
  return a;
}

/* ===== озвучка: sayFr(text) — speechSynthesis, lang fr-FR, pitch 1, rate 0.9; голос кэшируется, voiceschanged обрабатывается ===== */
let frVoice = null;
const voiceListeners = [];

export function frSpeechSupported() {
  return typeof window !== 'undefined' && 'speechSynthesis' in window;
}

function pickFrVoice() {
  if (!frSpeechSupported()) return;
  const vs = window.speechSynthesis.getVoices() || [];
  const found = vs.find((v) => /^fr/i.test(v.lang || '')) || null;
  if (found && found !== frVoice) {
    frVoice = found;
    voiceListeners.forEach((f) => { try { f(); } catch (e) { console.error(e); } });
  } else if (found) {
    frVoice = found;
  }
}

export function initFrSpeech() {
  if (!frSpeechSupported()) return;
  pickFrVoice();
  window.speechSynthesis.onvoiceschanged = pickFrVoice;
}

export function onFrVoiceReady(fn) { voiceListeners.push(fn); }

export function frVoiceReady() {
  if (!frSpeechSupported()) return false;
  if (!frVoice) pickFrVoice();
  return !!frVoice;
}

/* true, если удалось произнести; если fr-голоса нет — false, кнопку 🔊 мы прячем (без ошибок пользователю) */
/* Utterance с fr-FR голосом и заданной скоростью; null если голоса/синтеза нет. */
export function frUtterance(text, rate = 0.9) {
  if (!frSpeechSupported() || !frVoiceReady()) return null;
  const u = new SpeechSynthesisUtterance(text);
  u.lang = 'fr-FR';
  u.voice = frVoice;
  u.pitch = 1;
  u.rate = rate;
  return u;
}

export function sayFr(text, rate = 0.9) {
  const u = frUtterance(text, rate);
  if (!u) return false;
  window.speechSynthesis.cancel();
  window.speechSynthesis.speak(u);
  return true;
}

/* ===== Распознавание речи (SpeechRecognition) для тренажёра «Répète» ===== */
export function speechRecognitionSupported() {
  return typeof window !== 'undefined' && !!(window.SpeechRecognition || window.webkitSpeechRecognition);
}

/* Распознаватель fr-FR (interimResults=false) или null, если API нет (Firefox/Safari/офлайн) — тогда UI переходит в «режим эха». */
export function createSpeechRecognition(onResult, onError) {
  if (!speechRecognitionSupported()) return null;
  const Ctor = window.SpeechRecognition || window.webkitSpeechRecognition;
  let rec = null;
  try { rec = new Ctor(); } catch (e) { return null; }
  rec.lang = 'fr-FR';
  rec.interimResults = false;
  rec.maxAlternatives = 1;
  rec.onresult = (ev) => {
    const tr = ev && ev.results && ev.results[0] && ev.results[0][0];
    if (tr && tr.transcript) onResult(tr.transcript);
  };
  rec.onerror = (ev) => { if (onError) onError(ev && ev.error ? ev.error : 'error'); };
  return rec;
}

/* ===== UI модуля ===== */
export class FrenchUI {
  constructor(words, units, articles, delf, state, ctx) {
    this.words = words || { words: [] };
    this.units = units || { units: [] };
    this.articles = articles || { articles: [] };
    this.delf = delf || { sets: [] };
    this.state = state;
    this.ctx = ctx || {}; // { toast, persist, storage? }
    this.storage = ctx && ctx.storage; // для тестов; по умолчанию localStorage (см. loadUserDict)
    this.reloadUserDict();
    this.active = null;
    this.rec = null; // активный SpeechRecognition тренажёра «Répète»
    const pop = els('frWordPop');
    if (pop) pop.onclick = (e) => { if (e.target === pop) this.closeWordPop(); };
    const popClose = els('frWordPopClose');
    if (popClose) popClose.onclick = () => this.closeWordPop();
    onFrVoiceReady(() => {
      // голоса подгрузились асинхронно — перерисовать listen-упражнение, если оно сейчас активно
      const a = this.active;
      if (a && a.queue[a.idx] && a.queue[a.idx].type === 'listen' && !a.checked) this.renderExercise();
    });
  }

  toast(msg) { if (this.ctx.toast) this.ctx.toast(msg); }
  save() { if (this.ctx.persist) this.ctx.persist(); }

  /* Пользовательский словарь (localStorage) + общая карта слов: content + custom → SRS-очередь видит и их. */
  reloadUserDict() {
    this.userDict = loadUserDict(this.storage);
    this.map = Object.assign(wordMap(this.words), userWordMap(this.userDict));
    this.allIds = exerciseWordIds(this.units).concat(this.userDict.map((w) => w.id));
  }

  titleOf(o) { const l = getLang(); return o['title_' + l] || o.title_ru || ''; }
  dueCount(now = Date.now()) { return dueWords(this.state, this.allIds, now, 9999).length; }

  /* ===== карта модуля (список юнитов и уроков-узлов) ===== */
  renderBrowse() {
    if (this.active && this.active.mode === 'article') { this.renderArticle(); return; } // смена языка внутри статьи
    if (this.active && this.active.mode === 'delf') { this.renderDelfTask(); return; } // смена языка внутри DELF-сета
    if (this.active && this.active.mode === 'speech') { this.renderSpeech(); return; } // смена языка внутри «Répète»
    this.active = null;
    const runner = els('frenchRunner');
    const browse = els('frenchBrowse');
    if (runner) runner.classList.add('hidden');
    if (browse) browse.classList.remove('hidden');
    const rb = els('btnFrReview');
    if (rb) {
      const n = this.dueCount();
      const badge = rb.querySelector('.mc-badge');
      if (badge) badge.textContent = String(n);
      rb.classList.toggle('has-due', n > 0);
      rb.title = t('h.fr.slov-k-povtoreniyu', { n });
      rb.onclick = () => this.startReview();
    }
    const map = els('frenchMap');
    if (!map) return;
    map.innerHTML = '';
    let allDone = true;
    this.units.units.forEach((u, ui) => {
      const unitEl = document.createElement('div');
      unitEl.className = 'fr-unit card';
      const doneCount = u.lessons.filter((l) => lessonDone(this.state, l.id)).length;
      if (doneCount < u.lessons.length) allDone = false;
      const head = document.createElement('div');
      head.className = 'fr-unit-head';
      head.innerHTML = '<span class="fr-unit-emoji">' + (u.emoji || '🇫🇷') + '</span>' +
        '<span class="fr-unit-title"></span>' +
        '<span class="fr-unit-prog">' + doneCount + '/' + u.lessons.length + '</span>';
      head.querySelector('.fr-unit-title').textContent = this.titleOf(u);
      unitEl.appendChild(head);
      const path = document.createElement('div');
      path.className = 'fr-path';
      u.lessons.forEach((l, li) => {
        if (li > 0) {
          const line = document.createElement('div');
          line.className = 'fr-node-line';
          path.appendChild(line);
        }
        const unlocked = lessonUnlocked(this.units, ui, li, this.state);
        const done = lessonDone(this.state, l.id);
        const node = document.createElement('button');
        node.className = 'fr-node' + (done ? ' done' : unlocked ? ' open' : ' locked');
        if (u.color) node.style.setProperty('--node-color', u.color);
        node.innerHTML = '<span class="fr-node-label">' + (done ? '✓' : unlocked ? String(li + 1) : '🔒') + '</span>' +
          '<span class="fr-node-title"></span>';
        node.querySelector('.fr-node-title').textContent = this.titleOf(l);
        node.title = unlocked ? this.titleOf(l) : t('h.fr.zakryt');
        if (unlocked) {
          node.onclick = () => { sfx.click(); this.startLesson(u, l); };
        } else {
          node.disabled = true;
        }
        path.appendChild(node);
      });
      unitEl.appendChild(path);
      map.appendChild(unitEl);
    });
    this.renderArticlesList();
    this.renderDelfList();
    this.renderSpeechList();
    const artsDone = this.articles.articles.every((a) => articleDone(this.state, a.id));
    if (allDone && artsDone && (this.units.units.length || this.articles.articles.length)) {
      const p = document.createElement('p');
      p.className = 'fr-all-done';
      p.textContent = t('h.fr.vse-proydeno');
      map.appendChild(p);
    }
  }

  /* ===== секция «Аудиотексты» в browse-экране (после юнитов) ===== */
  renderArticlesList() {
    const box = els('frenchArticles');
    if (!box) return;
    box.innerHTML = '';
    this.articles.articles.forEach((a) => {
      const done = articleDone(this.state, a.id);
      const rec = frState(this.state).articles[a.id];
      const card = document.createElement('button');
      card.className = 'fr-article-card' + (done ? ' done' : '');
      card.dataset.aid = a.id;
      if (a.color) card.style.setProperty('--art-color', a.color);
      const em = document.createElement('span');
      em.className = 'fr-art-emoji';
      em.textContent = a.emoji || '🎧';
      card.appendChild(em);
      const body = document.createElement('span');
      body.className = 'fr-art-body';
      const title = document.createElement('span');
      title.className = 'fr-art-title';
      title.textContent = this.titleOf(a);
      body.appendChild(title);
      const lv = document.createElement('span');
      lv.className = 'fr-art-level';
      lv.textContent = a.level;
      body.appendChild(lv);
      const score = document.createElement('span');
      score.className = 'fr-art-score';
      score.textContent = done ? '✓ ' + rec.correct + '/' + rec.total : t("j.fr.audio-uroven", { level: a.level });
      body.appendChild(score);
      card.appendChild(body);
      card.onclick = () => { sfx.click(); this.startArticle(a); };
      box.appendChild(card);
    });
  }

  /* ===== сессия повторения (SRS): до 10 слов с истёкшим nextReview ===== */
  startReview(now = Date.now()) {
    const ids = dueWords(this.state, this.allIds, now, REVIEW_LIMIT);
    if (!ids.length) { this.toast(t('h.fr.net-slov')); return; }
    const queue = ids.map((id) => ({ type: 'choice', prompt: id, dir: 'fr2ru', options: this.pickOptions(id, 4) }));
    this.active = { mode: 'review', queue, idx: 0, ok: 0, sel: null, checked: false };
    this.showRunner();
    this.renderExercise();
  }

  /* 1 правильный + n-1 дистракторов из слов того же level (потом из остальных); возвращает id строками */
  pickOptions(promptId, n) {
    const w = this.map[promptId];
    const pool = this.words.words.filter((x) => x.kind !== 'phrase' && x.id !== promptId).map((x) => x.id);
    const sameLevel = pool.filter((id) => this.map[id].level === w.level);
    const rest = pool.filter((id) => this.map[id].level !== w.level);
    const picked = shuffle(sameLevel).slice(0, n - 1);
    while (picked.length < n - 1 && rest.length) picked.push(rest.shift());
    return shuffle([promptId, ...picked]);
  }

  /* ===== урок ===== */
  startLesson(unit, lesson) {
    this.active = {
      mode: 'lesson', unit, lesson,
      queue: lesson.exercises.slice(), // порядок как в контенте
      idx: 0, hearts: LESSON_HEARTS, mistakes: 0,
      repeat: [], repeatsDone: false,
      sel: null, built: [], matched: {}, firstTap: null, curWrong: false, checked: false
    };
    this.showRunner();
    this.renderExercise();
  }

  showRunner() {
    els('frenchRunner').classList.remove('hidden');
    els('frenchBrowse').classList.add('hidden');
  }

  backToMap() {
    this.stopSpeaking();
    this.clearDelfTimer();
    this.closeWordPop();
    this.stopRecognition();
    this.active = null;
    this.renderBrowse();
  }

  renderExercise() {
    const a = this.active;
    const box = els('frLesson');
    if (!a) return;
    if (a.idx >= a.queue.length) { this.finishSession(); return; }
    const ex = a.queue[a.idx];
    a.sel = null; a.built = []; a.matched = {}; a.firstTap = null; a.curWrong = false; a.checked = false;
    box.innerHTML = '';

    /* шапка: назад + сердечки (только урок) + прогресс */
    const head = document.createElement('div');
    head.className = 'fr-lesson-head';
    const back = document.createElement('button');
    back.className = 'btn btn-ghost fr-back';
    back.textContent = t('j.fr.k-urokam');
    back.onclick = () => { sfx.click(); this.backToMap(); };
    head.appendChild(back);
    if (a.mode === 'lesson') {
      const hearts = document.createElement('span');
      hearts.className = 'fr-hearts';
      hearts.id = 'frHearts';
      for (let i = 0; i < LESSON_HEARTS; i++) {
        const h = createSprite('heart', 3);
        if (h) { if (i >= a.hearts) h.classList.add('lost'); hearts.appendChild(h); }
      }
      head.appendChild(hearts);
    } else {
      const lbl = document.createElement('span');
      lbl.className = 'fr-review-label';
      lbl.textContent = t('j.fr.slovo-iz', { i: a.idx + 1, n: a.queue.length });
      head.appendChild(lbl);
    }
    const progWrap = document.createElement('div');
    progWrap.className = 'fr-prog';
    progWrap.innerHTML = '<div class="progress-bar"><div class="progress-fill" style="width:' + Math.round(a.idx / a.queue.length * 100) + '%"></div></div>';
    head.appendChild(progWrap);
    box.appendChild(head);

    /* тело упражнения */
    const body = document.createElement('div');
    body.className = 'fr-exercise';
    box.appendChild(body);
    if (ex.type === 'choice') this.renderChoice(body, ex);
    else if (ex.type === 'listen') this.renderListen(body, ex);
    else if (ex.type === 'build') this.renderBuild(body, ex);
    else if (ex.type === 'match') this.renderMatch(body, ex);

    /* подвал: фидбек + ПРОВЕРИТЬ/ДАЛЕЕ */
    const fb = document.createElement('div');
    fb.className = 'fr-feedback';
    fb.id = 'frFeedback';
    box.appendChild(fb);
    const check = document.createElement('button');
    check.className = 'btn btn-green btn-block';
    check.id = 'frCheck';
    check.textContent = t('j.fr.proverit');
    check.disabled = !this.ready(ex);
    check.onclick = () => this.checkExercise(ex);
    box.appendChild(check);
    a.checkBtn = check;
  }

  ready(ex) {
    const a = this.active;
    if (ex.type === 'choice' || ex.type === 'listen') return a.sel !== null;
    if (ex.type === 'build') return a.built.length === this.map[ex.prompt].words.length;
    if (ex.type === 'match') return Object.keys(a.matched).length === ex.ids.length;
    return false;
  }

  renderHearts() {
    const a = this.active;
    const hearts = els('frHearts');
    if (!hearts || !a || a.mode !== 'lesson') return;
    hearts.innerHTML = '';
    for (let i = 0; i < LESSON_HEARTS; i++) {
      const h = createSprite('heart', 3);
      if (h) { if (i >= a.hearts) h.classList.add('lost'); hearts.appendChild(h); }
    }
  }

  /* --- а) выбор перевода --- */
  renderChoice(body, ex) {
    const a = this.active;
    const w = this.map[ex.prompt];
    const label = document.createElement('p');
    label.className = 'fr-prompt-label';
    label.textContent = t('j.fr.vyberi-perevod');
    body.appendChild(label);
    const prompt = document.createElement('div');
    prompt.className = 'fr-prompt';
    const big = document.createElement('div');
    big.className = 'fr-prompt-word';
    big.textContent = ex.dir === 'fr2ru' ? w.fr : w.ru;
    prompt.appendChild(big);
    if (ex.dir === 'fr2ru' && w.emoji) {
      const em = document.createElement('div');
      em.className = 'fr-prompt-emoji';
      em.textContent = w.emoji;
      prompt.appendChild(em);
    }
    body.appendChild(prompt);
    const opts = document.createElement('div');
    opts.className = 'lesson-answers fr-options';
    const keys = ['A', 'B', 'C', 'D'];
    shuffle(ex.options).forEach((id, i) => {
      const w2 = this.map[id];
      const b = document.createElement('button');
      b.className = 'lesson-answer fr-option';
      b.dataset.wid = id;
      b.innerHTML = '<span class="la-key">' + keys[i % 4] + '</span><span></span>';
      b.querySelector('span:last-child').textContent = ex.dir === 'fr2ru' ? w2.ru : w2.fr;
      b.onclick = () => {
        if (a.checked) return;
        a.sel = id;
        opts.querySelectorAll('.fr-option').forEach((o) => o.classList.toggle('selected', o.dataset.wid === id));
        if (a.checkBtn) a.checkBtn.disabled = false;
        sfx.click();
      };
      opts.appendChild(b);
    });
    body.appendChild(opts);
  }

  /* --- г) аудирование --- */
  renderListen(body, ex) {
    const a = this.active;
    const w = this.map[ex.prompt];
    const label = document.createElement('p');
    label.className = 'fr-prompt-label';
    label.textContent = t('j.fr.slushay');
    body.appendChild(label);
    const prompt = document.createElement('div');
    prompt.className = 'fr-prompt';
    const btn = document.createElement('button');
    btn.className = 'fr-listen-btn';
    btn.id = 'frListenBtn';
    btn.textContent = '🔊';
    btn.setAttribute('aria-label', 'Écouter');
    if (frVoiceReady()) {
      btn.onclick = () => { sayFr(w.fr); };
    } else {
      btn.classList.add('hidden'); // fr-голоса нет — кнопку прячем, без ошибок
    }
    prompt.appendChild(btn);
    const hint = document.createElement('div');
    hint.className = 'fr-prompt-word fr-listen-hint';
    hint.textContent = '🔊 ?';
    prompt.appendChild(hint);
    body.appendChild(prompt);
    const opts = document.createElement('div');
    opts.className = 'lesson-answers fr-options';
    const keys = ['A', 'B', 'C'];
    shuffle(ex.options).forEach((id, i) => {
      const w2 = this.map[id];
      const b = document.createElement('button');
      b.className = 'lesson-answer fr-option';
      b.dataset.wid = id;
      b.innerHTML = '<span class="la-key">' + keys[i % 3] + '</span><span></span>';
      b.querySelector('span:last-child').textContent = w2.ru;
      b.onclick = () => {
        if (a.checked) return;
        a.sel = id;
        opts.querySelectorAll('.fr-option').forEach((o) => o.classList.toggle('selected', o.dataset.wid === id));
        if (a.checkBtn) a.checkBtn.disabled = false;
        sfx.click();
      };
      opts.appendChild(b);
    });
    body.appendChild(opts);
  }

  /* --- б) сборка фразы --- */
  renderBuild(body, ex) {
    const a = this.active;
    const ph = this.map[ex.prompt];
    const label = document.createElement('p');
    label.className = 'fr-prompt-label';
    label.textContent = t('j.fr.soberi-frazu');
    body.appendChild(label);
    const prompt = document.createElement('div');
    prompt.className = 'fr-prompt';
    const big = document.createElement('div');
    big.className = 'fr-prompt-word';
    big.textContent = ph.ru;
    prompt.appendChild(big);
    body.appendChild(prompt);
    const hint = document.createElement('p');
    hint.className = 'fr-build-hint';
    hint.textContent = t('j.fr.nazhmi-chto-ubrat');
    body.appendChild(hint);
    const answer = document.createElement('div');
    answer.className = 'fr-build-answer';
    answer.id = 'frBuildAnswer';
    body.appendChild(answer);
    const pool = document.createElement('div');
    pool.className = 'fr-chips';
    pool.id = 'frBuildPool';
    body.appendChild(pool);
    this.renderBuildZones();
  }

  renderBuildZones() {
    const a = this.active;
    const ex = a.queue[a.idx];
    const answer = els('frBuildAnswer');
    const pool = els('frBuildPool');
    if (!answer || !pool) return;
    answer.innerHTML = '';
    pool.innerHTML = '';
    a.built.forEach((id) => {
      const c = document.createElement('button');
      c.className = 'fr-chip in-answer';
      c.textContent = this.map[id].fr;
      c.onclick = () => {
        if (a.checked) return;
        a.built = a.built.filter((x) => x !== id); // тап по слову в ответе убирает его (порядок меняется свободно)
        this.renderBuildZones();
        if (a.checkBtn) a.checkBtn.disabled = !this.ready(ex);
        sfx.click();
      };
      answer.appendChild(c);
    });
    shuffle(ex.chips.filter((id) => a.built.indexOf(id) === -1)).forEach((id) => {
      const c = document.createElement('button');
      c.className = 'fr-chip';
      c.textContent = this.map[id].fr;
      c.onclick = () => {
        if (a.checked || a.built.indexOf(id) !== -1) return; // двойной тап/повтор не задваивает плашку
        a.built.push(id); // узел перерисовывается синхронно
        this.renderBuildZones();
        if (a.checkBtn) a.checkBtn.disabled = !this.ready(ex);
        sfx.click();
      };
      pool.appendChild(c);
    });
  }

  /* --- в) найди пару --- */
  renderMatch(body, ex) {
    const a = this.active;
    const label = document.createElement('p');
    label.className = 'fr-prompt-label';
    label.textContent = t('j.fr.naydi-paru');
    body.appendChild(label);
    const grid = document.createElement('div');
    grid.className = 'fr-match-grid';
    const left = document.createElement('div');
    left.className = 'fr-match-col';
    const right = document.createElement('div');
    right.className = 'fr-match-col';
    shuffle(ex.ids).forEach((id) => {
      const c = document.createElement('button');
      c.className = 'fr-match-card fr-word';
      c.dataset.wid = id;
      c.textContent = this.map[id].fr;
      c.onclick = () => this.tapMatch(c, 'fr');
      left.appendChild(c);
    });
    shuffle(ex.ids).forEach((id) => {
      const c = document.createElement('button');
      c.className = 'fr-match-card fr-emoji';
      c.dataset.wid = id;
      c.textContent = this.map[id].emoji || '❓';
      c.onclick = () => this.tapMatch(c, 'emoji');
      right.appendChild(c);
    });
    grid.appendChild(left);
    grid.appendChild(right);
    body.appendChild(grid);
  }

  tapMatch(card, side) {
    const a = this.active;
    if (!a || a.checked || card.classList.contains('done')) return;
    sfx.click();
    if (!a.firstTap) {
      if (side !== 'fr') return; // сначала слово, потом эмодзи
      a.firstTap = { id: card.dataset.wid, el: card };
      card.classList.add('sel');
      return;
    }
    if (side !== 'emoji') { // тап по другому слову — перевыбор
      a.firstTap.el.classList.remove('sel');
      a.firstTap = { id: card.dataset.wid, el: card };
      card.classList.add('sel');
      return;
    }
    const first = a.firstTap;
    a.firstTap = null;
    first.el.classList.remove('sel');
    if (first.id === card.dataset.wid) {
      first.el.classList.add('done');
      card.classList.add('done');
      a.matched[first.id] = true;
      recordResult(this.state, first.id, true);
      sfx.correct();
    } else {
      a.curWrong = true;
      recordResult(this.state, first.id, false);
      first.el.classList.add('shake');
      card.classList.add('shake');
      setTimeout(() => { first.el.classList.remove('shake'); card.classList.remove('shake'); }, 400);
      sfx.wrong();
    }
    if (a.checkBtn) a.checkBtn.disabled = !this.ready(a.queue[a.idx]);
  }

  /* ===== проверка ответа ===== */
  checkExercise(ex) {
    const a = this.active;
    if (!a || a.checked || !this.ready(ex)) return;
    a.checked = true;
    const w = this.map[ex.prompt] || this.map[ex.ids && ex.ids[0]] || { fr: '', ru: '' }; // у match нет prompt — берём первое слово для примера
    let ok = false;
    if (ex.type === 'choice' || ex.type === 'listen') {
      ok = a.sel === ex.prompt;
      recordResult(this.state, ex.prompt, ok);
    } else if (ex.type === 'build') {
      const ph = this.map[ex.prompt];
      ok = a.built.length === ph.words.length && a.built.every((id, i) => id === ph.words[i]);
      ph.words.forEach((wid, i) => recordResult(this.state, wid, a.built[i] === wid));
    } else if (ex.type === 'match') {
      ok = !a.curWrong;
    }
    if (a.mode === 'lesson') {
      if (!ok) {
        a.mistakes++;
        a.hearts = Math.max(0, a.hearts - 1);
        if (!a.repeatsDone) a.repeat.push(ex); // ошибка повторится в конце урока один раз
      }
    } else if (ok) {
      a.ok++;
    }
    this.save();

    /* пометки на кнопках */
    const box = els('frLesson');
    box.querySelectorAll('.fr-option').forEach((b) => {
      b.disabled = true;
      if (b.dataset.wid === ex.prompt) b.classList.add('correct');
      else if (b.dataset.wid === a.sel) b.classList.add('wrong');
      else b.classList.remove('selected');
    });
    if (ex.type === 'build') {
      const ph = this.map[ex.prompt];
      els('frBuildAnswer').querySelectorAll('.fr-chip').forEach((c, i) => {
        c.disabled = true;
        const want = ph.words[i];
        if (a.built[i] === want) c.classList.add('correct');
        else c.classList.add('wrong');
      });
    }
    this.renderHearts();

    /* фидбек */
    const fb = els('frFeedback');
    let html = '';
    if (ok) {
      html = '<div class="lesson-feedback ok">' + t('j.fr.verno') + '</div>';
      sfx.correct();
    } else {
      html = '<div class="lesson-feedback bad">' + t('j.fr.neverno') + '</div>' +
        '<div class="fr-correct-line">' + t('j.fr.pravilnyy', { fr: w.fr, ru: w.ru }) + '</div>';
      if (w.example_fr) html += '<div class="fr-example-line">' + t('j.fr.primer', { ex_fr: w.example_fr, ex_ru: w.example_ru }) + '</div>';
      if (a.mode === 'lesson') html += '<div class="fr-repeat-note">' + t('j.fr.oshibka-povtoritsya') + '</div>';
      sfx.wrong();
    }
    fb.innerHTML = html;

    const check = els('frCheck');
    if (a.mode === 'lesson' && a.hearts <= 0) {
      // 3 ошибки = урок сначала (по правилам игры)
      check.classList.add('hidden');
      fb.innerHTML += '<div class="lesson-feedback bad">' + t('j.fr.serdechki-konchilis') + '</div>';
      const again = document.createElement('button');
      again.className = 'btn btn-blue btn-block';
      again.id = 'frAgain';
      again.style.marginTop = '12px';
      again.textContent = t('j.fr.s-nachala');
      again.onclick = () => this.startLesson(a.unit, a.lesson);
      fb.appendChild(again);
      return;
    }
    check.textContent = t('j.fr.dalee');
    check.disabled = false;
    check.classList.remove('btn-green');
    check.classList.add('btn-blue');
    check.onclick = () => this.nextExercise();
  }

  nextExercise() {
    const a = this.active;
    if (!a) return;
    a.idx++;
    if (a.mode === 'lesson' && a.idx >= a.queue.length && a.repeat.length && !a.repeatsDone) {
      // повтор ошибочных упражнений в конце урока (один раз)
      a.queue = a.repeat;
      a.repeat = [];
      a.repeatsDone = true;
      a.idx = 0;
    }
    this.renderExercise();
  }

  /* ===== завершение урока / повторения ===== */
  finishSession() {
    const a = this.active;
    if (!a) return;
    if (a.mode === 'review') {
      this.toast(t('j.fr.povtorenie-zaversheno', { ok: a.ok, n: a.queue.length }));
      this.save();
      this.active = null;
      this.renderBrowse();
      return;
    }
    const lessonId = a.lesson.id;
    const already = lessonDone(this.state, lessonId);
    if (!already) {
      markLessonDone(this.state, lessonId, a.mistakes);
      const r = applyLessonReward(this.state, a.mistakes); // +монеты, +KP если без ошибок; хомяк +10 сытости/+5 радости и ест
      this.save();
      this.toast(a.mistakes === 0
        ? t('j.fr.urok-proyden-bez-oshibok', { coins: r.coins })
        : t('j.fr.urok-proyden', { coins: r.coins }));
      sfx.correct();
    } else {
      this.toast(t('j.fr.urok-uzhe-proyden')); // награда назначается один раз
    }
    this.active = null;
    this.renderBrowse();
  }

  /* ===== АУДИОТЕКСТЫ (content/fr/articles.js) ===== */

  startArticle(article) {
    this.active = {
      mode: 'article', article,
      showTranscript: true,
      rate: 1.0,
      listened: false,
      para: -1,
      answered: {},      // qi -> { val, correct }
      picks: {},         // qi -> семантический ответ (для gradeDelfAnswers)
      questions: article.questions,
      speakText: article.paragraphs,
      correct: 0,
      xp: 0,
      xpAllowed: !articleDone(this.state, article.id), // повтор статьи не начисляет XP повторно
      paraEls: [],
      slider: null, rateLabel: null,
      onAllAnswered: null
    };
    this.active.onAllAnswered = () => {
      markArticleDone(this.state, article.id, this.active.correct, article.questions.length);
      this.save();
      this.toast(t("j.fr.statya-zavershena", { ok: this.active.correct, n: article.questions.length, xp: this.active.xp }));
      this.renderArticlesList();
    };
    this.showRunner();
    this.renderArticle();
  }

  renderArticle() {
    const a = this.active;
    const box = els('frLesson');
    if (!a || a.mode !== 'article' || !box) return;
    this.stopSpeaking();
    box.innerHTML = '';

    /* шапка: назад + заголовок + уровень */
    const head = document.createElement('div');
    head.className = 'fr-art-head';
    const back = document.createElement('button');
    back.className = 'btn btn-ghost fr-back';
    back.textContent = t("j.fr.k-modulyu");
    back.onclick = () => { sfx.click(); this.backToMap(); };
    head.appendChild(back);
    const title = document.createElement('span');
    title.className = 'fr-art-title';
    title.textContent = (a.article.emoji ? a.article.emoji + ' ' : '') + this.titleOf(a.article);
    head.appendChild(title);
    const lv = document.createElement('span');
    lv.className = 'fr-art-level';
    lv.textContent = a.article.level;
    if (a.article.color) lv.style.setProperty('--art-color', a.article.color);
    head.appendChild(lv);
    box.appendChild(head);

    /* контролы прослушивания */
    const controls = document.createElement('div');
    controls.className = 'fr-art-controls';
    box.appendChild(controls);
    const voiceOk = frVoiceReady();
    if (!voiceOk) {
      const hint = document.createElement('div');
      hint.className = 'fr-voice-hint';
      hint.id = 'frVoiceHint';
      hint.textContent = t("j.fr.net-golosa"); // остальной UI не ломаем — просто подсказка
      controls.appendChild(hint);
    }
    const playBtns = document.createElement('div');
    playBtns.className = 'fr-play-btns';
    const bPlay = document.createElement('button');
    bPlay.className = 'btn btn-blue';
    bPlay.id = 'frPlayNormal';
    bPlay.textContent = t("j.fr.slushat");
    bPlay.disabled = !voiceOk;
    bPlay.onclick = () => { this.setRate(1.0); this.speakAll(1.0); };
    const bSlow = document.createElement('button');
    bSlow.className = 'btn btn-blue';
    bSlow.id = 'frPlaySlow';
    bSlow.textContent = t("j.fr.slushat-medlenno");
    bSlow.disabled = !voiceOk;
    bSlow.onclick = () => { this.setRate(0.65); this.speakAll(0.65); };
    playBtns.appendChild(bPlay);
    playBtns.appendChild(bSlow);
    controls.appendChild(playBtns);

    /* слайдер скорости 0.6–1.1, шаг 0.05 */
    const rateRow = document.createElement('div');
    rateRow.className = 'fr-rate-row';
    const rateLabel = document.createElement('label');
    rateLabel.id = 'frRateLabel';
    rateLabel.textContent = t("j.fr.skorost", { rate: a.rate.toFixed(2) });
    const slider = document.createElement('input');
    slider.type = 'range';
    slider.id = 'frRate';
    slider.min = '0.6';
    slider.max = '1.1';
    slider.step = '0.05';
    slider.value = String(a.rate);
    slider.disabled = !voiceOk;
    slider.oninput = () => { a.rate = parseFloat(slider.value); rateLabel.textContent = t("j.fr.skorost", { rate: a.rate.toFixed(2) }); };
    slider.onchange = () => { this.setRate(parseFloat(slider.value)); };
    rateRow.appendChild(rateLabel);
    rateRow.appendChild(slider);
    controls.appendChild(rateRow);
    a.slider = slider;
    a.rateLabel = rateLabel;

    /* показать/скрыть расшифровку */
    const tog = document.createElement('button');
    tog.className = 'btn btn-ghost fr-transcript-toggle';
    tog.id = 'frTranscriptToggle';
    tog.textContent = a.showTranscript ? t("j.fr.transkript-skryt") : t("j.fr.transkript-pokazat");
    tog.onclick = () => { a.showTranscript = !a.showTranscript; sfx.click(); this.renderArticle(); };
    controls.appendChild(tog);

    /* расшифровка по абзацам: каждое слово — кнопка (тап → попап перевода) */
    if (a.showTranscript) {
      const tr = document.createElement('div');
      tr.className = 'fr-transcript';
      tr.id = 'frTranscript';
      a.paraEls = [];
      a.speakText.forEach((p, pi) => {
        const para = document.createElement('p');
        para.className = 'fr-para';
        para.dataset.pi = String(pi);
        this.renderParaWords(para, p);
        const replay = document.createElement('button');
        replay.className = 'fr-para-replay';
        replay.textContent = '🔁';
        replay.title = t("j.fr.eshche-raz");
        replay.disabled = !voiceOk;
        replay.onclick = () => this.speakPara(pi, a.rate);
        para.appendChild(replay);
        tr.appendChild(para);
        a.paraEls.push(para);
      });
      box.appendChild(tr);
    }

    /* вопросы на понимание */
    this.renderQuestions(box, a);
  }

  /* Paragraph → sequence of .fr-word buttons + text nodes (пробелы сохраняем как текст). */
  renderParaWords(para, text) {
    String(text).split(/(\s+)/).forEach((part) => {
      if (!part) return;
      if (!normalizeToken(part)) { para.appendChild(document.createTextNode(part)); return; }
      const b = document.createElement('button');
      b.className = 'fr-word';
      b.textContent = part;
      b.dataset.token = part;
      b.onclick = () => { sfx.click(); this.openWordPop(part); };
      para.appendChild(b);
    });
  }

  setRate(r) {
    const a = this.active;
    if (!a || a.mode !== 'article') return;
    a.rate = r;
    if (a.slider) a.slider.value = String(r);
    if (a.rateLabel) a.rateLabel.textContent = t("j.fr.skorost", { rate: r.toFixed(2) });
  }

  /* ===== TTS: последовательное чтение абзацами, текущий подсвечивается ===== */
  speakAll(rate) {
    const a = this.active;
    if (!a || !a.speakText || !frVoiceReady()) return false;
    a.listened = true;
    this.stopSpeaking();
    this.speakParaChain(0, rate);
    return true;
  }

  speakParaChain(i, rate) {
    const a = this.active;
    if (!a || !a.speakText) return;
    if (i >= a.speakText.length) { a.para = -1; this.highlightPara(-1); return; }
    a.para = i;
    this.highlightPara(i);
    const u = frUtterance(a.speakText[i], rate);
    if (!u) { a.para = -1; this.highlightPara(-1); return; }
    u.onend = () => this.speakParaChain(i + 1, rate);
    u.onerror = () => this.speakParaChain(i + 1, rate); // не падаем на ошибке синтеза
    window.speechSynthesis.speak(u);
  }

  /* «Слушать абзац ещё раз» */
  speakPara(i, rate) {
    const a = this.active;
    if (!a || !a.speakText || !frVoiceReady()) return false;
    this.stopSpeaking();
    a.para = i;
    this.highlightPara(i);
    const u = frUtterance(a.speakText[i], rate);
    if (!u) return false;
    u.onend = () => { a.para = -1; this.highlightPara(-1); };
    u.onerror = u.onend;
    window.speechSynthesis.speak(u);
    return true;
  }

  stopSpeaking() {
    if (frSpeechSupported()) { try { window.speechSynthesis.cancel(); } catch (e) { /* ignore */ } }
    const a = this.active;
    if (a && a.speakText) { a.para = -1; this.highlightPara(-1); }
  }

  highlightPara(i) {
    const a = this.active;
    if (!a || !a.paraEls) return;
    a.paraEls.forEach((el, pi) => el.classList.toggle('speaking', pi === i));
  }

  /* ===== вопросы на понимание: choice (варианты перемешаны) / truefalse, +1 KP за верный (один раз) ===== */
  renderQuestions(box, a) {
    const title = document.createElement('h3');
    title.className = 'fr-questions-title';
    title.textContent = t("j.fr.voprosy");
    box.appendChild(title);
    a.questions.forEach((q, qi) => {
      const card = document.createElement('div');
      card.className = 'fr-q-card';
      card.dataset.qi = String(qi);
      const label = document.createElement('div');
      label.className = 'fr-q-label';
      label.textContent = t("j.fr.vopros-iz", { i: qi + 1, n: a.questions.length });
      card.appendChild(label);
      const qtext = document.createElement('div');
      qtext.className = 'fr-q-text';
      qtext.textContent = q.q;
      card.appendChild(qtext);
      const opts = document.createElement('div');
      opts.className = 'fr-q-options';
      let pairs;
      if (q.type === 'truefalse') {
        pairs = [
          { label: t("j.fr.tf-da"), val: true, correct: q.ok === true },
          { label: t("j.fr.tf-net"), val: false, correct: q.ok === false }
        ];
      } else if (q.type === 'tf3') {
        // DELF: Vrai / Faux / Non dit — порядок фиксированный (как на экзамене), ok ∈ {0,1,2}
        pairs = [
          { label: t("j.fr.delf-vrai"), val: 0, correct: q.ok === 0 },
          { label: t("j.fr.delf-faux"), val: 1, correct: q.ok === 1 },
          { label: t("j.fr.delf-nondit"), val: 2, correct: q.ok === 2 }
        ];
      } else {
        pairs = q.options.map((label, oi) => ({ label, val: oi, correct: oi === q.ok }));
        for (let i = pairs.length - 1; i > 0; i--) { // Fisher-Yates, правильный помечен флагом
          const j = Math.floor(Math.random() * (i + 1));
          const tmp = pairs[i]; pairs[i] = pairs[j]; pairs[j] = tmp;
        }
      }
      const prev = a.answered[qi];
      pairs.forEach((p) => {
        const b = document.createElement('button');
        b.className = 'fr-q-opt';
        b.textContent = p.label;
        b.dataset.correct = p.correct ? '1' : '0';
        if (prev) {
          b.disabled = true;
          if (p.correct) b.classList.add('correct');
          else if (!prev.correct && p.val === prev.val) b.classList.add('wrong');
        }
        b.onclick = () => this.answerQuestion(qi, p.val, b, card);
        opts.appendChild(b);
      });
      card.appendChild(opts);
      const tip = document.createElement('div');
      tip.className = 'fr-q-tip' + (prev ? (prev.correct ? '' : ' bad') : ' hidden');
      if (prev) tip.textContent = (prev.correct ? '✅ ' : '❌ ') + q.tip;
      card.appendChild(tip);
      box.appendChild(card);
    });
  }

  answerQuestion(qi, val, btn, card) {
    const a = this.active;
    if (!a || !a.questions || a.answered[qi]) return;
    const q = a.questions[qi];
    const correct = val === q.ok;
    a.answered[qi] = { val, correct };
    if (a.picks) a.picks[qi] = val; // семантический ответ для gradeDelfAnswers (DELF)
    a.correctLast = correct;
    card.querySelectorAll('.fr-q-opt').forEach((b) => {
      b.disabled = true;
      if (b.dataset.correct === '1') b.classList.add('correct');
      else if (b === btn) b.classList.add('wrong');
    });
    const tip = card.querySelector('.fr-q-tip');
    if (tip) {
      tip.classList.remove('hidden');
      tip.classList.toggle('bad', !correct);
      tip.textContent = (correct ? '✅ ' : '❌ ') + q.tip;
    }
    if (correct) {
      a.correct++;
      if (a.xpAllowed) { a.xp++; gainXP(this.state, 1); } // +1 KP за верный, только при первом прохождении (статьи)
      sfx.correct();
    } else {
      sfx.wrong();
    }
    this.save();
    if (a.onAllAnswered && Object.keys(a.answered).length === a.questions.length) a.onAllAnswered();
  }

  /* ===== попап слова: перевод из словаря или «добавить в словарь» (+ SRS) ===== */
  openWordPop(token) {
    const body = els('frWordPopBody');
    const pop = els('frWordPop');
    if (!body || !pop) return;
    const found = findWord(this.words, this.userDict, token);
    const norm = normalizeToken(token);
    body.innerHTML = '';
    const w = document.createElement('div');
    w.className = 'fr-wp-word';
    w.textContent = token;
    body.appendChild(w);
    if (found && found.word.emoji) {
      const em = document.createElement('div');
      em.className = 'fr-wp-emoji';
      em.textContent = found.word.emoji;
      body.appendChild(em);
    }
    const ru = document.createElement('div');
    if (found && (found.word.ru || !found.custom)) {
      ru.className = 'fr-wp-ru';
      ru.textContent = t("j.fr.perevod", { ru: found.word.ru || '—' });
    } else {
      ru.className = 'fr-wp-none';
      ru.textContent = t("j.fr.net-perevoda");
    }
    body.appendChild(ru);
    const btns = document.createElement('div');
    btns.className = 'fr-wp-btns';
    const say = document.createElement('button');
    say.className = 'btn btn-blue';
    say.id = 'frWpSay';
    say.textContent = '🔊 ' + t("j.fr.slushat-slovo");
    say.disabled = !frVoiceReady();
    say.onclick = () => sayFr(found ? found.word.fr : token, 0.9);
    btns.appendChild(say);
    const inDict = !!found || this.userDict.some((x) => normalizeToken(x.fr) === norm); // слово уже известно (content или свой словарь)
    const add = document.createElement('button');
    add.className = 'btn ' + (inDict ? 'btn-ghost' : 'btn-green');
    add.id = 'frWpAdd';
    add.textContent = inDict ? t("j.fr.slovo-v-slovarye") : t("j.fr.slovo-v-slovar");
    add.disabled = inDict;
    add.onclick = () => {
      const r = addCustomWord(this.state, token, Date.now(), this.storage);
      if (r.added) {
        this.reloadUserDict();
        this.toast(t("j.fr.slovo-dobavleno", { fr: r.entry.fr }));
        this.save();
        sfx.correct();
      }
      this.openWordPop(token); // перерисовать попап: кнопка станет «уже в словаре»
    };
    btns.appendChild(add);
    body.appendChild(btns);
    const close = els('frWordPopClose');
    if (close) close.textContent = t("j.fr.zakryt");
    pop.classList.remove('hidden');
  }

  closeWordPop() {
    const pop = els('frWordPop');
    if (pop) pop.classList.add('hidden');
  }

  /* ===== DELF-ТРЕНАЖЁР (content/fr/delf.js) ===== */

  renderDelfList() {
    const box = els('frenchDelf');
    if (!box) return;
    box.innerHTML = '';
    this.delf.sets.forEach((st) => {
      const done = delfSetDone(this.state, st.id);
      const rec = frState(this.state).delf.sets[st.id];
      const card = document.createElement('button');
      card.className = 'fr-delf-card' + (done ? ' done' : '');
      card.dataset.sid = st.id;
      if (st.color) card.style.setProperty('--delf-color', st.color);
      const em = document.createElement('span');
      em.className = 'fr-delf-emoji';
      em.textContent = st.emoji || '📝';
      card.appendChild(em);
      const body = document.createElement('span');
      body.className = 'fr-delf-body';
      const title = document.createElement('span');
      title.className = 'fr-delf-title';
      title.textContent = this.titleOf(st);
      body.appendChild(title);
      const lv = document.createElement('span');
      lv.className = 'fr-delf-level';
      lv.textContent = st.level;
      body.appendChild(lv);
      const score = document.createElement('span');
      score.className = 'fr-delf-score';
      score.textContent = done ? '✓ ' + rec.score + '/' + rec.total : t("j.fr.delf-zadach", { n: st.tasks.length });
      body.appendChild(score);
      card.appendChild(body);
      card.onclick = () => { sfx.click(); this.startDelfSet(st); };
      box.appendChild(card);
    });
  }

  startDelfSet(st) {
    this.clearDelfTimer();
    this.active = { mode: 'delf', set: st, idx: 0, results: [], timerId: null, secLeft: 0, timerLabel: null };
    this.beginDelfTask();
    this.showRunner();
  }

  /* подготовка состояния под текущую задачу (вызывается при старте сета и при переходе далее) */
  beginDelfTask() {
    const a = this.active;
    const task = a.set.tasks[a.idx];
    this.clearDelfTimer(); // таймер reading-задачи не должен тянуться в следующую
    a.questions = task.questions || [];
    a.picks = {};
    a.answered = {};
    a.correct = 0;
    a.completed = false;
    a.speakText = task.type === 'listening' ? (task.audio || []) : null;
    a.paraEls = [];
    a.writing = null;
    a.writingSubmitted = false;
    a.showModel = false;
    a.onAllAnswered = task.type === 'writing' ? null : () => this.completeDelfTask(false);
    if (task.type === 'reading') {
      a.secLeft = (task.minutes || DELF_READING_MINUTES) * 60;
      a.timerId = setInterval(() => this.delfTick(), 1000);
    }
    this.renderDelfTask();
  }

  renderDelfTask() {
    const a = this.active;
    const box = els('frLesson');
    if (!a || a.mode !== 'delf' || !box) return;
    this.stopSpeaking();
    box.innerHTML = '';
    const task = a.set.tasks[a.idx];

    /* шапка: назад + сет/уровень + прогресс по задачам */
    const head = document.createElement('div');
    head.className = 'fr-delf-head';
    const back = document.createElement('button');
    back.className = 'btn btn-ghost fr-back';
    back.textContent = t("j.fr.k-modulyu");
    back.onclick = () => { sfx.click(); this.backToMap(); };
    head.appendChild(back);
    const title = document.createElement('span');
    title.className = 'fr-delf-title2';
    title.textContent = (a.set.emoji ? a.set.emoji + ' ' : '') + this.titleOf(a.set);
    head.appendChild(title);
    const lv = document.createElement('span');
    lv.className = 'fr-delf-level';
    lv.textContent = a.set.level;
    if (a.set.color) lv.style.setProperty('--delf-color', a.set.color);
    head.appendChild(lv);
    const progWrap = document.createElement('div');
    progWrap.className = 'fr-prog';
    progWrap.innerHTML = '<div class="progress-bar"><div class="progress-fill" style="width:' + Math.round(a.idx / a.set.tasks.length * 100) + '%"></div></div>';
    head.appendChild(progWrap);
    box.appendChild(head);

    const label = document.createElement('div');
    label.className = 'fr-delf-task-label';
    const typeLabel = task.type === 'listening' ? t("j.fr.delf-slushanie") : task.type === 'reading' ? t("j.fr.delf-chtenie") : t("j.fr.delf-pismo");
    label.textContent = t("j.fr.delf-zadanie-iz", { i: a.idx + 1, n: a.set.tasks.length }) + ' · ' + typeLabel;
    box.appendChild(label);

    const body = document.createElement('div');
    body.className = 'fr-delf-body-wrap';
    box.appendChild(body);
    if (task.type === 'listening') this.renderDelfListening(body, task, a);
    else if (task.type === 'reading') this.renderDelfReading(body, task, a);
    else this.renderDelfWriting(body, task, a);
  }

  renderDelfListening(body, task, a) {
    const voiceOk = frVoiceReady();
    const play = document.createElement('button');
    play.className = 'btn btn-blue fr-delf-play';
    play.id = 'frDelfPlay';
    play.textContent = '▶ ' + t("j.fr.delf-ecouter");
    play.disabled = !voiceOk;
    play.onclick = () => this.speakAll(1.0);
    body.appendChild(play);
    if (!voiceOk) {
      const hint = document.createElement('div');
      hint.className = 'fr-voice-hint';
      hint.textContent = t("j.fr.net-golosa");
      body.appendChild(hint);
    }
    const wrap = document.createElement('div');
    wrap.className = 'fr-delf-text';
    wrap.id = 'frDelfAudio';
    (task.audio || []).forEach((p, pi) => {
      const para = document.createElement('p');
      para.className = 'fr-delf-para';
      para.dataset.pi = String(pi);
      para.textContent = p;
      wrap.appendChild(para);
      a.paraEls.push(para);
    });
    body.appendChild(wrap);
    this.renderQuestions(body, a);
  }

  renderDelfReading(body, task, a) {
    /* таймер обратного отсчёта (12 минут как на экзамене) */
    const timer = document.createElement('span');
    timer.className = 'fr-delf-timer' + (a.secLeft <= 60 ? ' low' : '');
    timer.id = 'frDelfTimer';
    timer.textContent = '⏱ ' + timerText(a.secLeft);
    body.appendChild(timer);
    a.timerLabel = timer;
    const wrap = document.createElement('div');
    wrap.className = 'fr-delf-text';
    wrap.id = 'frDelfText';
    (task.text || []).forEach((p) => {
      const para = document.createElement('p');
      para.className = 'fr-delf-para';
      para.textContent = p;
      wrap.appendChild(para);
    });
    body.appendChild(wrap);
    this.renderQuestions(body, a);
  }

  renderDelfWriting(body, task, a) {
    if (a.writingSubmitted) { this.renderDelfWritingReview(body, task, a); return; }
    const prompt = document.createElement('div');
    prompt.className = 'fr-delf-write-prompt';
    const pr = document.createElement('span');
    pr.textContent = task.prompt_ru;
    prompt.appendChild(pr);
    const pf = document.createElement('span');
    pf.className = 'fr-prompt-fr';
    pf.textContent = task.prompt_fr;
    prompt.appendChild(pf);
    body.appendChild(prompt);

    const lab = document.createElement('p');
    lab.className = 'fr-delf-task-label';
    lab.textContent = t("j.fr.delf-napishi", { min: task.minWords, max: task.maxWords });
    body.appendChild(lab);

    const ta = document.createElement('textarea');
    ta.className = 'fr-delf-ta';
    ta.id = 'frDelfTa';
    body.appendChild(ta);

    const count = document.createElement('div');
    count.className = 'fr-delf-count';
    count.id = 'frDelfCount';
    body.appendChild(count);
    const upd = () => {
      const n = countWords(ta.value);
      count.textContent = t("j.fr.delf-slov", { n, min: task.minWords, max: task.maxWords });
      count.classList.toggle('ok', n >= task.minWords && n <= task.maxWords);
      count.classList.toggle('bad', n > task.maxWords);
    };
    ta.oninput = upd;
    upd();

    const send = document.createElement('button');
    send.className = 'btn btn-green btn-block';
    send.id = 'frDelfSubmit';
    send.textContent = t("j.fr.delf-otpravit");
    send.onclick = () => {
      a.writing = { words: countWords(ta.value), checked: false, unsure: false };
      a.writingSubmitted = true;
      sfx.click();
      this.renderDelfTask();
    };
    body.appendChild(send);
  }

  /* после отправки: чек-лист критериев DELF + модельный ответ + честная самопроверка */
  renderDelfWritingReview(body, task, a) {
    const w = a.writing || { words: 0 };
    const count = document.createElement('div');
    count.className = 'fr-delf-count' + (w.words >= task.minWords && w.words <= task.maxWords ? ' ok' : '');
    count.textContent = t("j.fr.delf-slov", { n: w.words, min: task.minWords, max: task.maxWords });
    body.appendChild(count);

    const crit = document.createElement('div');
    crit.className = 'fr-delf-criteria';
    const h = document.createElement('h4');
    h.textContent = t("j.fr.delf-kriterii");
    crit.appendChild(h);
    const ul = document.createElement('ul');
    const critKeys = ["j.fr.delf-krit-1", "j.fr.delf-krit-2", "j.fr.delf-krit-3", "j.fr.delf-krit-4"];
    critKeys.forEach((k) => {
      const li = document.createElement('li');
      li.textContent = t(k);
      ul.appendChild(li);
    });
    crit.appendChild(ul);
    body.appendChild(crit);

    const modelBtn = document.createElement('button');
    modelBtn.className = 'btn btn-ghost';
    modelBtn.id = 'frDelfModelBtn';
    modelBtn.textContent = a.showModel ? t("j.fr.delf-model-skryt") : t("j.fr.delf-model");
    modelBtn.onclick = () => { a.showModel = !a.showModel; sfx.click(); this.renderDelfTask(); };
    body.appendChild(modelBtn);
    if (a.showModel) {
      const model = document.createElement('div');
      model.className = 'fr-delf-model';
      model.id = 'frDelfModel';
      (task.model_fr || []).forEach((p) => {
        const pe = document.createElement('p');
        pe.textContent = p;
        model.appendChild(pe);
      });
      body.appendChild(model);
    }

    const btns = document.createElement('div');
    btns.className = 'fr-delf-btns';
    const okBtn = document.createElement('button');
    okBtn.className = 'btn btn-green';
    okBtn.id = 'frDelfProveril';
    okBtn.textContent = t("j.fr.delf-proveril");
    okBtn.onclick = () => this.selfCheck(true);
    const noBtn = document.createElement('button');
    noBtn.className = 'btn btn-ghost';
    noBtn.id = 'frDelfNeUveren';
    noBtn.textContent = t("j.fr.delf-ne-uveren");
    noBtn.onclick = () => this.selfCheck(false);
    btns.appendChild(okBtn);
    btns.appendChild(noBtn);
    body.appendChild(btns);
  }

  selfCheck(checked) {
    const a = this.active;
    if (!a || a.mode !== 'delf' || a.completed) return;
    if (!a.writing) a.writing = { words: 0, checked: false, unsure: false };
    a.writing.checked = !!checked;
    a.writing.unsure = !checked;
    this.toast(t("j.fr.delf-samostoyatelno"));
    this.completeDelfTask(false);
  }

  /* тик таймера; по нулю — остановка и автоматическая проверка (неотвеченные = неверные) */
  delfTick() {
    const a = this.active;
    if (!a || a.mode !== 'delf' || !a.timerId) return;
    a.secLeft = Math.max(0, a.secLeft - 1);
    if (a.timerLabel) {
      a.timerLabel.textContent = '⏱ ' + timerText(a.secLeft);
      a.timerLabel.classList.toggle('low', a.secLeft <= 60);
    }
    if (a.secLeft <= 0) {
      this.clearDelfTimer();
      this.toast(t("j.fr.delf-vremya-vyshlo"));
      this.completeDelfTask(true);
    }
  }

  clearDelfTimer() {
    const a = this.active;
    if (a && a.timerId) { clearInterval(a.timerId); a.timerId = null; }
  }

  /* завершение задачи: скоринг вопросов (или самопроверка письма) + экран результата + «далее» */
  completeDelfTask(auto) {
    const a = this.active;
    if (!a || a.mode !== 'delf' || a.completed) return;
    a.completed = true;
    this.clearDelfTimer();
    const task = a.set.tasks[a.idx];
    let result;
    if (task.type === 'writing') {
      const w = a.writing || { words: 0, checked: false, unsure: false };
      result = { type: 'writing', checked: w.checked, unsure: w.unsure, words: w.words };
    } else {
      const g = gradeDelfAnswers(a.questions, a.picks);
      result = { type: task.type, correct: g.correct, total: g.total, auto: !!auto };
    }
    a.results[a.idx] = result;

    const box = els('frLesson');
    if (!box) return;
    const res = document.createElement('div');
    res.className = 'fr-delf-result';
    res.id = 'frDelfResult';
    if (task.type === 'writing') {
      res.textContent = t("j.fr.delf-pismo-rez", { n: result.words, status: result.checked ? t("j.fr.delf-status-ok") : t("j.fr.delf-status-net") });
    } else {
      res.textContent = t("j.fr.delf-rezultat-zadachi", { ok: result.correct, n: result.total });
    }
    box.appendChild(res);
    const next = document.createElement('button');
    next.className = 'btn btn-blue btn-block';
    next.id = 'frDelfNext';
    next.textContent = a.idx + 1 < a.set.tasks.length ? t("j.fr.delf-dalee") : t("j.fr.delf-zavershit");
    next.onclick = () => { sfx.click(); this.nextDelfTask(); };
    box.appendChild(next);
  }

  nextDelfTask() {
    const a = this.active;
    if (!a || a.mode !== 'delf') return;
    if (a.idx + 1 >= a.set.tasks.length) { this.finishDelfSet(); return; }
    a.idx++;
    this.beginDelfTask();
  }

  finishDelfSet() {
    const a = this.active;
    if (!a || a.mode !== 'delf') return;
    this.clearDelfTimer();
    let score = 0, total = 0;
    a.results.forEach((r) => { if (r && r.type !== 'writing') { score += r.correct; total += r.total; } });
    const wr = a.results.find((r) => r && r.type === 'writing') || null;
    const writing = wr ? { checked: wr.checked, unsure: wr.unsure, words: wr.words } : null;
    markDelfSetDone(this.state, a.set.id, score, total, writing ? { writing } : undefined);
    this.save();
    this.toast(t("j.fr.delf-set-proyden", { ok: score, n: total }));
    sfx.correct();
    this.active = null;
    this.renderBrowse();
  }

  /* ===== Тренажёр произношения «Répète» ===== */

  /* Фразы для тренажёра: kind=phrase из words + listen-промпты юнитов (без дублей). */
  speechPhrases() {
    const ids = [];
    this.words.words.forEach((w) => { if (w.kind === 'phrase' && !ids.includes(w.id)) ids.push(w.id); });
    (this.units.units || []).forEach((u) => (u.lessons || []).forEach((l) => (l.exercises || []).forEach((ex) => {
      if (ex.type === 'listen' && ex.prompt && this.map[ex.prompt] && !ids.includes(ex.prompt)) ids.push(ex.prompt);
    })));
    return ids.map((id) => this.map[id]).filter(Boolean);
  }

  hatNow() {
    const h = this.state && this.state.equipped && this.state.equipped.hat;
    return (h && h !== 'hat_none') ? h : null;
  }

  /* Список фраз в browse: сначала очередь повтора (не-усвоенные, давно не пробовали), затем освоенные 🗣. */
  renderSpeechList() {
    const box = els('frenchSpeech');
    if (!box) return;
    box.innerHTML = '';
    const all = this.speechPhrases();
    const ids = all.map((p) => p.id);
    const queue = speechQueue(this.state, ids);
    const ordered = queue.map((id) => this.map[id]).concat(all.filter((p) => speechMastered(this.state, p.id)));
    ordered.forEach((p) => {
      const mastered = speechMastered(this.state, p.id);
      const streak = speechStreak(this.state, p.id);
      const card = document.createElement('button');
      card.className = 'fr-speech-card' + (mastered ? ' done' : '');
      card.dataset.pid = p.id;
      const em = document.createElement('span');
      em.className = 'fr-art-emoji';
      em.textContent = p.emoji || '🗣';
      card.appendChild(em);
      const body = document.createElement('span');
      body.className = 'fr-art-body';
      const fr = document.createElement('span');
      fr.className = 'fr-art-title';
      fr.textContent = p.fr;
      body.appendChild(fr);
      const ru = document.createElement('span');
      ru.className = 'fr-art-score';
      ru.textContent = p.ru || '';
      body.appendChild(ru);
      card.appendChild(body);
      const st = document.createElement('span');
      st.className = 'fr-art-level fr-speech-status';
      st.textContent = mastered ? '🗣' : (streak > 0 ? t("j.fr.speech-streak", { n: streak }) : '·');
      card.appendChild(st);
      card.onclick = () => { sfx.click(); this.startSpeech(p); };
      box.appendChild(card);
    });
    const prog = speechProgress(this.state, ids);
    if (ids.length && prog.done === prog.total) {
      const p = document.createElement('p');
      p.className = 'fr-all-done';
      p.textContent = t("j.fr.speech-vse-usvoeny");
      box.appendChild(p);
    }
  }

  startSpeech(phrase) {
    this.stopRecognition();
    this.active = { mode: 'speech', phrase, result: null, recording: false };
    this.showRunner();
    this.renderSpeech();
  }

  stopRecognition() {
    if (this.rec) {
      try { this.rec.onresult = null; this.rec.onerror = null; this.rec.stop(); } catch (e) { /* ignore */ }
      this.rec = null;
    }
  }

  renderSpeech() {
    const a = this.active;
    if (!a || a.mode !== 'speech') return;
    const box = els('frLesson');
    if (!box) return;
    box.innerHTML = '';
    const head = document.createElement('div');
    head.className = 'fr-delf-head';
    const back = document.createElement('button');
    back.className = 'btn btn-ghost';
    back.id = 'frSpeechBack';
    back.textContent = t("j.fr.speech-k-spisku");
    back.onclick = () => { sfx.click(); this.stopRecognition(); this.active = null; this.renderBrowse(); };
    head.appendChild(back);
    const phrases = this.speechPhrases();
    const pr = speechProgress(this.state, phrases.map((p) => p.id));
    const prog = document.createElement('span');
    prog.className = 'fr-delf-score';
    prog.textContent = '🗣 ' + pr.done + '/' + pr.total;
    head.appendChild(prog);
    box.appendChild(head);

    // Хори реагирует эмоцией на результат (CSS-классы happy/sad на спрайте, как на result-экране)
    const petWrap = document.createElement('div');
    petWrap.className = 'fr-speech-pet';
    petWrap.id = 'frSpeechPet';
    if (a.result) petWrap.classList.add(a.result.grade === 'again' ? 'sad' : 'happy');
    const sp = createSprite('hori_head', 3, this.hatNow());
    if (sp) petWrap.appendChild(sp);
    box.appendChild(petWrap);

    const card = document.createElement('div');
    card.className = 'card fr-speech-run';
    const fr = document.createElement('p');
    fr.className = 'fr-speech-phrase';
    fr.textContent = a.phrase.fr;
    card.appendChild(fr);
    if (a.phrase.ru) {
      const ru = document.createElement('p');
      ru.className = 'fr-speech-ru';
      ru.textContent = a.phrase.ru;
      card.appendChild(ru);
    }
    const btns = document.createElement('div');
    btns.className = 'fr-speech-btns';
    const listen = document.createElement('button');
    listen.className = 'btn btn-blue';
    listen.id = 'frSpeechListen';
    listen.textContent = t("j.fr.speech-slushat");
    listen.onclick = () => { sayFr(a.phrase.fr, 0.8); };
    btns.appendChild(listen);
    if (speechRecognitionSupported()) {
      const rec = document.createElement('button');
      rec.className = 'btn btn-green' + (a.recording ? ' recording' : '');
      rec.id = 'frSpeechRec';
      rec.textContent = a.recording ? t("j.fr.speech-zapis-idet") : t("j.fr.speech-zapis");
      rec.onclick = () => {
        if (a.recording) { this.stopRecognition(); a.recording = false; this.renderSpeech(); return; }
        this.startRecognition();
      };
      btns.appendChild(rec);
    }
    card.appendChild(btns);
    if (!speechRecognitionSupported()) {
      // graceful fallback: «режим эха» — слушаешь, повторяешь вслух, сам честно отмечаешь
      const note = document.createElement('p');
      note.className = 'fr-speech-echo-note';
      note.id = 'frSpeechEchoNote';
      note.textContent = t("j.fr.speech-net-mikro");
      card.appendChild(note);
      const echo = document.createElement('div');
      echo.className = 'fr-speech-btns';
      const ok = document.createElement('button');
      ok.className = 'btn btn-green';
      ok.id = 'frSpeechEchoOk';
      ok.textContent = t("j.fr.speech-poluchilos");
      ok.onclick = () => this.finishSpeechEcho(true);
      const no = document.createElement('button');
      no.className = 'btn btn-ghost';
      no.id = 'frSpeechEchoNo';
      no.textContent = t("j.fr.speech-ne-poluchilos");
      no.onclick = () => this.finishSpeechEcho(false);
      echo.appendChild(ok);
      echo.appendChild(no);
      card.appendChild(echo);
    }
    box.appendChild(card);

    if (a.result) this.renderSpeechResult(box, a);
  }

  startRecognition() {
    const a = this.active;
    if (!a || a.mode !== 'speech') return;
    this.stopRecognition();
    const rec = createSpeechRecognition(
      (heard) => { if (this.active === a) this.applySpeechResult(compareSpeech(a.phrase.fr, heard)); },
      () => {
        if (this.active !== a) return;
        a.recording = false;
        this.toast(t("j.fr.speech-net-raspoznano"));
        this.renderSpeech();
      }
    );
    if (!rec) { this.toast(t("j.fr.speech-net-mikro")); return; }
    this.rec = rec;
    a.recording = true;
    try { rec.start(); } catch (e) { this.stopRecognition(); a.recording = false; this.renderSpeech(); return; }
    this.renderSpeech();
  }

  /* «Режим эха»: API распознавания нет — честный shadowing, игрок сам отметил результат. */
  finishSpeechEcho(ok) {
    const a = this.active;
    if (!a || a.mode !== 'speech') return;
    this.applySpeechResult(compareSpeech(a.phrase.fr, ok ? a.phrase.fr : ''));
  }

  applySpeechResult(res) {
    const a = this.active;
    if (!a || a.mode !== 'speech') return;
    this.stopRecognition();
    a.recording = false;
    a.result = res;
    const wasMastered = speechMastered(this.state, a.phrase.id);
    const rec = speechRecord(this.state, a.phrase.id, res.grade);
    this.save();
    if (res.grade === 'great' && !wasMastered) gainXP(this.state, 1); // +1 KP только пока фраза не усвоена (анти-фарм)
    const pet = els('frSpeechPet');
    if (pet) {
      pet.classList.toggle('happy', res.grade !== 'again');
      pet.classList.toggle('sad', res.grade === 'again');
    }
    if (res.grade === 'great') sfx.correct(); else sfx.wrong();
    if (rec.mastered && !wasMastered) this.toast(t("j.fr.speech-usvoena", { fr: a.phrase.fr }));
    this.renderSpeech();
  }

  renderSpeechResult(box, a) {
    const res = a.result;
    const resBox = document.createElement('div');
    resBox.className = 'fr-speech-result';
    resBox.id = 'frSpeechResult';
    const gradeKey = res.grade === 'great' ? 'j.fr.speech-otlichno' : res.grade === 'close' ? 'j.fr.speech-pochti' : 'j.fr.speech-eshche-raz';
    const g = document.createElement('p');
    g.className = 'fr-speech-grade ' + res.grade;
    g.textContent = t(gradeKey, { pct: res.pct });
    resBox.appendChild(g);
    if (res.heard) {
      const cap = document.createElement('p');
      cap.className = 'fr-speech-cap';
      cap.textContent = t("j.fr.speech-cel");
      resBox.appendChild(cap);
      const tw = document.createElement('p');
      tw.className = 'fr-speech-words';
      res.targetWords.forEach((w) => {
        const s = document.createElement('span');
        s.className = 'fr-w ' + (res.unmatchedTarget.includes(w) ? 'fr-w-bad' : 'fr-w-ok');
        s.textContent = w + ' ';
        tw.appendChild(s);
      });
      resBox.appendChild(tw);
      const cap2 = document.createElement('p');
      cap2.className = 'fr-speech-cap';
      cap2.textContent = t("j.fr.speech-ty-skazal");
      resBox.appendChild(cap2);
      const hw = document.createElement('p');
      hw.className = 'fr-speech-words';
      res.heardWords.forEach((w) => {
        const s = document.createElement('span');
        s.className = 'fr-w fr-w-heard';
        s.textContent = w + ' ';
        hw.appendChild(s);
      });
      resBox.appendChild(hw);
    }
    const btns = document.createElement('div');
    btns.className = 'fr-speech-btns';
    const retry = document.createElement('button');
    retry.className = 'btn btn-blue';
    retry.id = 'frSpeechRetry';
    retry.textContent = t("j.fr.speech-povtor");
    retry.onclick = () => { sfx.click(); a.result = null; a.recording = false; this.renderSpeech(); };
    btns.appendChild(retry);
    const next = document.createElement('button');
    next.className = 'btn btn-ghost';
    next.id = 'frSpeechNext';
    next.textContent = t("j.fr.speech-dalshe");
    next.onclick = () => {
      sfx.click();
      const all = this.speechPhrases();
      const cur = all.findIndex((p) => p.id === a.phrase.id);
      const nextP = all.slice(cur + 1).find((p) => !speechMastered(this.state, p.id));
      this.stopRecognition();
      if (nextP) this.startSpeech(nextP);
      else { this.active = null; this.renderBrowse(); }
    };
    btns.appendChild(next);
    resBox.appendChild(btns);
    box.appendChild(resBox);
  }
}
