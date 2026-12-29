import { initI18n, t, tr, getLang, setLang, onLangChange, applyStatic, LANG_NAMES } from '../i18n.js?v=62';
import { load, save, wipe } from '../core/store.js?v=62';
import { tick, petState } from '../core/pet.js?v=62';
import { gainXP, dayCheck, owns, buy, habitDone, toggleHabit, logMood, answerEvent, moodAvg, eventsForAudience, securityRank, petAlert, useItem, isWifiEvent, itemCount, wifiBuffActive, coldBuffLeft, activeBuffs, satietyTick, applyFood, isSecurityEvent, securityEvents, recordSeenEvent, seenSecurityCount, quizPct, quizModeFor, quizItemType, quizSpotEvent, quizAnswerOk, quizBreakdown, quizTypePct, buildExportText, ROUND_HP, heartStates, roundOver, newRoundStats, introForEvent, isSpotEvent, spotAreas, spotKind, spotAnswer, resultInfo, shuffleOrder, shuffleAnswers } from '../core/game.js?v=62';
import { pushScreen, replaceScreen, resolvePopState } from '../core/history.js?v=62';
import { sfx } from './audio.js?v=62';
import { renderMoodChart, ChatUI, setLastMoodEmoji } from './support.js?v=62';
import { createSprite } from '../render/pixel-sprites.js?v=62';
import { FrenchUI, initFrSpeech } from './french.js?v=62';
import { beginLessonRun, advanceLessonRun, lessonKey, totalProgress, theoryMenuModel } from '../core/lessons.js?v=62';
import { DuelUI } from '../render/duelUI.js?v=62';

initI18n();
let CONTENT = tr(window.__CONTENT__, 'c.content');
let LESSONS = tr(window.__LESSONS__, 'c.lessons');
let SHOP = tr(window.__SHOP__, 'c.shop');
/* модуль «Французский»: контент bilingual (fr/ru) и НЕ ходит через tr() — только UI-строки в locales */
const FRW = window.__FR_WORDS__ || { words: [] };
const FRU = window.__FR_UNITS__ || { units: [] };
const FRA = window.__FR_ARTICLES__ || { articles: [] }; // аудиотексты (content/fr/articles.js)
const FRD = window.__FR_DELF__ || { sets: [] }; // DELF-тренажёр (content/fr/delf.js)

const S = load();
const dailyGoal = CONTENT.dailyGoalXp || 10;
if (!S.habits || !S.habits.length) S.habits = CONTENT.habits.slice();

const els = (id) => document.getElementById(id);
const $ = (sel) => document.querySelector(sel);
const $$ = (sel) => document.querySelectorAll(sel);

/* ===== модуль «Французский» (additive: ядро игры не тронуто) ===== */
const frenchUI = new FrenchUI(FRW, FRU, FRA, FRD, S, { toast, persist });
/* ===== модуль «Кибердуэль» (additive: движок src/core/duel.js, UI src/render/duelUI.js, контент window.__DUEL__) ===== */
const DUEL = window.__DUEL__ || { sectors: [], cards: [], bots: [], difficulties: [], questions: [] };
const duelUI = new DuelUI(DUEL, S, { toast, persist, mountSprite, hatNow });
function updateFrBadge() {
  const b = els('frNote');
  if (!b) return;
  const n = frenchUI.dueCount();
  b.classList.toggle('hidden', n === 0);
  b.textContent = t('j.fr.homyak-hochet-povtority') + ' (' + n + ')';
}
function updateFrCard() {
  const badge = els('frDueBadge');
  if (!badge) return;
  const n = frenchUI.dueCount();
  badge.textContent = String(n);
  badge.classList.toggle('hidden', n === 0);
}

let toastTimer = null;
function toast(msg) {
  const old = document.querySelector('.toast');
  if (old) old.remove();
  const t = document.createElement('div');
  t.className = 'toast';
  t.textContent = msg;
  document.body.appendChild(t);
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.remove(), 3000);
}

function persist() { save(S); renderTopbar(); }

/* ============ PIXEL SPRITE HELPERS ============ */
function mountSprite(containerId, spriteName, ...args) {
  const container = els(containerId);
  if (!container) return;
  container.querySelectorAll('canvas').forEach(c => { if (c._stopAnimation) c._stopAnimation(); });
  container.innerHTML = '';
  const sprite = createSprite(spriteName, ...args);
  if (sprite) container.appendChild(sprite);
}

function mountDecorSprites() {
  // Слева: растение в горшке
  const left = els('roomDecorLeft');
  if (left) {
    left.innerHTML = '';
    ['plant'].forEach((name) => {
      const wrap = document.createElement('div');
      wrap.className = 'decor-item';
      const sprite = createSprite(name);
      if (sprite) wrap.appendChild(sprite);
      left.appendChild(wrap);
    });
  }
  // Справа в глубине: тумбочка с жёлтой лампой + кровать
  const right = els('roomDecorRight');
  if (right) {
    right.innerHTML = '';
    ['lamp', 'bed'].forEach((name) => {
      const wrap = document.createElement('div');
      wrap.className = 'decor-item';
      const sprite = createSprite(name);
      if (sprite) wrap.appendChild(sprite);
      right.appendChild(wrap);
    });
  }
}

/* Текущая шляпа Хори (null = без шапки) — единый источник для всех экранов */
function hatNow() {
  const h = S.equipped && S.equipped.hat;
  return (h && h !== 'hat_none') ? h : null;
}

/* Единая отрисовка Хори СО шляпой на ВСЕХ экранах: фабрики спрайтов принимают hat и вклеивают его в верхний слой */
function renderAllPets() {
  mountSprite('petSpriteWrap', 'hori_desk', 4, hatNow());
  mountSprite('gamePet', 'hori_desk', 3, hatNow());
  mountSprite('todoPet', 'hori_body', 3, hatNow());
  mountSprite('statsPet', 'hori_body', 3, hatNow());
  mountSprite('theoryPet', 'hori_body', 3, hatNow());
  mountSprite('namePlatePet', 'hori_head', 2, hatNow());
}

/* Обои — класс на body; стены комнаты перекрашивает CSS (один источник), мебель и пол не трогаем */
function applyWallpaper() {
  const w = (S.equipped && S.equipped.wall) || 'wall_sky';
  ['wall_sky', 'wall_rose', 'wall_mint', 'wall_star'].forEach((id) => document.body.classList.toggle(id, id === w));
}

/* Контейнер Хори, видимый на текущем экране (для анимаций «летит к HOMyakу» из магазина) */
function visiblePetEl() {
  const id = ['petSpriteWrap', 'gamePet', 'todoPet', 'statsPet', 'theoryPet', 'shopPetWrap']
    .find((i) => { const el = els(i); return el && el.offsetParent !== null && el.querySelector('canvas'); });
  return els(id || 'shopPetWrap');
}

/* Полётный чип «предмет летит к HOMyakу» (глобальный, fixed поверх всех экранов) */
function flyTo(targetEl, text, fromEl) {
  if (!targetEl) return;
  const tr = targetEl.getBoundingClientRect();
  const fr = fromEl ? fromEl.getBoundingClientRect() : tr;
  const chip = document.createElement('span');
  chip.className = 'fly-chip fly-global';
  chip.textContent = text;
  chip.style.left = (fr.left + fr.width / 2 - 20) + 'px';
  chip.style.top = (fr.top + fr.height / 2 - 10) + 'px';
  document.body.appendChild(chip);
  requestAnimationFrame(() => requestAnimationFrame(() => {
    chip.style.transform = 'translate(' + (tr.left + tr.width / 2 - (fr.left + fr.width / 2)) + 'px,' + (tr.top + tr.height / 2 - (fr.top + fr.height / 2)) + 'px) scale(.6)';
    chip.style.opacity = '.2';
  }));
  setTimeout(() => chip.remove(), 750);
}

/* Анимация еды: еда появляется у Хори → прыжок → «кусается» к пасти по шагам → «+N» летит к сытости в HUD */
function playEat(item, res) {
  const petEl = visiblePetEl();
  if (!petEl) return;
  const pr = petEl.getBoundingClientRect();
  const food = createSprite(item.sprite, 3);
  if (!food) return;
  const wrap = document.createElement('span');
  wrap.className = 'eat-food';
  wrap.appendChild(food);
  const fx = pr.left + pr.width * 0.66, fy = pr.top + pr.height * 0.12;
  wrap.style.left = fx + 'px';
  wrap.style.top = fy + 'px';
  document.body.appendChild(wrap);
  const top = petEl.querySelector('.sprite-hori-top') || petEl.querySelector('canvas');
  if (top) { top.classList.remove('pet-jump'); void top.offsetWidth; top.classList.add('pet-jump'); }
  const mx = pr.left + pr.width * 0.40, my = pr.top + pr.height * 0.30;
  requestAnimationFrame(() => requestAnimationFrame(() => {
    wrap.style.transform = 'translate(' + (mx - fx) + 'px,' + (my - fy) + 'px) scale(.85)';
  }));
  setTimeout(() => { wrap.style.transform = 'translate(' + (mx - fx) + 'px,' + (my - fy) + 'px) scale(.55)'; }, 260);
  setTimeout(() => { wrap.style.transform = 'translate(' + (mx - fx) + 'px,' + (my - fy) + 'px) scale(.25)'; wrap.style.opacity = '.35'; }, 520);
  setTimeout(() => {
    wrap.remove();
    flyTo(els('topSatietyIcon'), '+' + res.ds, petEl);
  }, 800);
}

function renderPetSprite() {
  // Главный экран: пиксель-арт «Хори за столом с ноутбуком» (синяя бабочка), как на эталоне
  mountSprite('petSpriteWrap', 'hori_desk', 4, hatNow());
}

/* Короткое подпрыгивание персонажа при клике по любой кнопке навигации */
function petJump() {
  const wrap = els('petSpriteWrap');
  // Jump/breathe only the hamster layer (.sprite-hori-top); the desk base layer stays perfectly still.
  const child = wrap ? (wrap.querySelector('.sprite-hori-top') || wrap.firstElementChild) : null;
  if (!child) return;
  child.classList.remove('pet-jump');
  void child.offsetWidth;
  child.classList.add('pet-jump');
}

function renderRoomIcons() {
  mountSprite('roomPlayIcon', 'play_icon', 3);
  mountSprite('roomStatsIcon', 'trophy_icon', 3);
  mountSprite('roomHabitsIcon', 'check_badge_icon', 3);
  mountSprite('roomShopIcon', 'shop_icon', 3);
  mountSprite('roomSupportIcon', 'lifebuoy_icon', 3);
  mountSprite('roomTheoryIcon', 'book_icon', 2);
  mountSprite('roomRug', 'rug', 4);
}

/* Плашка «новый раздел теории» — пока есть непройденные уроки */
function updateRoomNote() {
  const el = els('roomNote');
  if (!el) return;
  let total = 0, seen = 0;
  (LESSONS.courses || []).forEach((c) => (c.lessons || []).forEach((l) => {
    total++;
    if ((S.lessons[lessonKey(c.id, l.id)] || 0) > 0) seen++;
  }));
  el.classList.toggle('hidden', total === 0 || seen >= total);
}

const TOOL_BG = { wifi: 'var(--blue-soft)', cold: '#d4f0fa', key: 'var(--yellow)', hint: 'var(--purple)' };
const TOOL_LABEL = {
  get wifi() { return t("j.app.tool-wifi"); },
  get cold() { return t("j.app.tool-cold"); },
  get key() { return t("j.app.tool-key"); },
  get hint() { return t("j.app.podskazka-2"); }
};

function syncNetTag() {
  const t = els('gameNetTag');
  if (t) t.classList.toggle('hidden', !netSuspect);
}

/* Подсказка: убрать один неверный вариант, не более 1 раза за вопрос */
function applyHint() {
  if (!currentEvent || hintUsed) return;
  const wrong = $$('.game-answer').filter((b) => Number(b.dataset.orig) !== currentEvent.ok && !b.classList.contains('hint-removed'));
  if (!wrong.length) return;
  const b = wrong[Math.floor(Math.random() * wrong.length)];
  b.classList.add('hint-removed');
  b.disabled = true;
  hintUsed = true;
  toast(t("j.app.podskazka-odin-nevernyy-variant-2"));
}

function useTool(key) {
  const r = useItem(S, key);
  if (!r.ok) { toast(t("j.app.net-v-inventare-kupi-2")); return; }
  sfx.click();
  if (key === 'wifi') {
    toast(t("j.app.zaschita-wi-fi-aktivna-2"));
    netSuspect = wifiBuffActive(S) && !!currentEvent && isWifiEvent(currentEvent);
    syncNetTag();
  }
  if (key === 'cold') {
    toast(t("j.app.holodnyy-razum-10-sek-2"));
    if (currentEvent) { gameTimeLeft += 10; els('gameTimer').textContent = gameTimeLeft; coldApplied = true; }
  }
  if (key === 'key') toast(t("j.app.zaschitnyy-klyuch-v-karmane-2"));
  if (key === 'hint') applyHint();
  persist();
  renderGameTools();
  renderBuffs();
}

function renderGameTools() {
  const tools = els('gameTools');
  if (!tools) return;
  tools.innerHTML = '';
  const defs = (SHOP.items || []).map((it) => ({ key: it.key, sprite: it.sprite }));
  defs.forEach((d) => {
    const btn = document.createElement('button');
    btn.className = 'game-tool';
    btn.dataset.tool = d.key;
    const cnt0 = itemCount(S, d.key);
    btn.disabled = cnt0 === 0;
    const iconWrap = document.createElement('span');
    iconWrap.className = 'gt-icon';
    iconWrap.style.background = TOOL_BG[d.key] || '#fff';
    const sprite = createSprite(d.sprite, 3);
    if (sprite) iconWrap.appendChild(sprite);
    const cnt = document.createElement('span');
    cnt.className = 'gt-count';
    cnt.textContent = '×' + cnt0;
    btn.appendChild(cnt);
    const label = document.createElement('span');
    label.className = 'gt-label';
    label.innerHTML = TOOL_LABEL[d.key] || '';
    btn.appendChild(iconWrap);
    btn.appendChild(label);
    btn.addEventListener('click', () => useTool(d.key));
    tools.appendChild(btn);
  });
}

function renderTopbarSprites() {
  const heartsContainer = els('topHearts');
  if (heartsContainer) {
    heartsContainer.innerHTML = '';
    const count = Math.max(1, Math.ceil(S.health / 34));
    for (let i = 0; i < Math.min(count, 5); i++) {
      const h = createSprite('heart', 2);
      if (h) heartsContainer.appendChild(h);
    }
  }
  mountSprite('topSatietyIcon', 'sat_icon', 2);
  mountSprite('topCoinsIcon', 'coin', 2);
  mountSprite('topKpIcon', 'trophy_icon', 2);
  mountSprite('topLvlIcon', 'star', 2);
  mountSprite('gameKpIcon', 'trophy_icon', 2);
  mountSprite('gameClockIcon', 'clock_icon', 2);
  mountSprite('gameCoinsIcon', 'coin', 2);
  renderGameHearts();
}

/* ============ NAVIGATION ============ */
const SCREENS = ['audience', 'home', 'stats', 'habits', 'french', 'quiz', 'theory', 'game', 'duel', 'shop', 'support', 'settings'];
const NAV_MAP = { home: 'home', habits: 'habits', theory: 'theory', game: 'game', shop: 'shop', support: 'support', stats: 'stats', settings: 'settings' };
let currentScreen = null;

function gotoScreen(name, opts = {}) {
  if (!opts.fromHistory) pushScreen(window.history, { screen: name }); // экран = шаг истории браузера; повтор того же экрана не дублируем (внутри pushScreen)
  currentScreen = name;
  applyWallpaper();
  if (name === 'audience') return showAudience();
  document.body.classList.toggle('on-home', name === 'home');
  document.body.classList.toggle('on-game', name === 'game');
  updateRoomNote();
  SCREENS.forEach((s) => {
    const el = els('screen-' + s);
    if (el) el.classList.toggle('active', s === name);
  });
  $$('.bottom-nav .nav-item').forEach((b) => {
    b.classList.toggle('active', b.dataset.goto === name);
  });
  if (name === 'stats') renderStats();
  if (name === 'habits') renderHabits();
  if (name === 'theory') renderTheory();
  if (name === 'game') startGame();
  if (name === 'duel') duelUI.render();
  if (name === 'shop') renderShop();
  if (name === 'french') frenchUI.renderBrowse();
  if (name === 'quiz') startQuiz();
  if (name === 'support') {
    renderMoodChart(S, els('moodChart'));
    if (!chatUI) initChat();
  }
  if (name === 'home') { renderPetBubble(); renderPetSprite(); mountDecorSprites(); updateFrBadge(); updateScenarioCounter(); }
}

$$('[data-goto]').forEach((btn) => {
  btn.addEventListener('click', () => {
    sfx.click();
    petJump();
    gotoScreen(btn.dataset.goto);
  });
});

/* Кнопка «Играть» на главном экране открывает подменю режима: обычный / кибердуэль */
const btnPlay = els('btnPlay');
if (btnPlay) btnPlay.addEventListener('click', () => {
  sfx.click();
  petJump();
  const pm = els('playModePop');
  if (pm) pm.classList.remove('hidden');
});
const btnModeNormal = els('btnModeNormal');
if (btnModeNormal) btnModeNormal.addEventListener('click', () => {
  sfx.click();
  const pm = els('playModePop'); if (pm) pm.classList.add('hidden');
  gotoScreen('game');
});
const btnModeDuel = els('btnModeDuel');
if (btnModeDuel) btnModeDuel.addEventListener('click', () => {
  sfx.click();
  const pm = els('playModePop'); if (pm) pm.classList.add('hidden');
  gotoScreen('duel');
});
const btnModeCancel = els('btnModeCancel');
if (btnModeCancel) btnModeCancel.addEventListener('click', () => {
  sfx.click();
  const pm = els('playModePop'); if (pm) pm.classList.add('hidden');
});

/* History API: жест «назад» в браузере ходит по экранам игры.
   На корневом entry (state нет) — ничего не делаем, браузер выходит с сайта стандартно. */
window.addEventListener('popstate', (e) => {
  const r = resolvePopState(e);
  if (r.action === 'none') return;
  closeHistoryOverlays();
  gotoScreen(r.screen, { fromHistory: true }); // без нового pushState — история не растёт
});

/* Закрыть открытые оверлеи при навигации назад (урок/результат/spot-сцена). */
function closeHistoryOverlays() {
  if (typeof lessonUI !== 'undefined' && lessonUI.active) {
    lessonUI.active = null;
    const tr = els('theoryRunner'); if (tr) tr.classList.add('hidden');
    const tb = els('theoryBrowse'); if (tb) tb.classList.remove('hidden');
  }
  if (typeof hideResult === 'function') hideResult();
  if (currentEvent) { currentEvent = null; clearInterval(gameTimer); gameTimer = null; persist(); }
  const pm = els('playModePop'); if (pm) pm.classList.add('hidden');
}

/* ============ TOP BAR ============ */
/* Активные баффы aitемов у HUD: значок + остаток (часы/счётчик) */
function renderBuffs() {
  const list = activeBuffs(S);
  ['buffsRow', 'gameBuffs'].forEach((id) => {
    const el = els(id);
    if (!el) return;
    el.innerHTML = '';
    list.forEach((b) => {
      const chip = document.createElement('span');
      chip.className = 'buff-chip';
      const sp = createSprite(b.sprite, 2);
      if (sp) chip.appendChild(sp);
      const t = document.createElement('b');
      t.textContent = b.label;
      chip.appendChild(t);
      el.appendChild(chip);
    });
    el.classList.toggle('buffs-empty', !list.length);
  });
}

function updateScenarioCounter() {
  const el = els('roomScenarios');
  if (!el) return;
  const n = securityEvents(CONTENT.events).length;
  const x = seenSecurityCount(S, CONTENT.events);
  el.textContent = t('h.scenarii-iz', { x, n });
}

function renderTopbar() {
  satietyTick(S);
  updateScenarioCounter();
  els('topSatiety').textContent = Math.round(S.satiety);
  els('topCoins').textContent = S.coins;
  els('topKp').textContent = S.lvl * 10 + S.xp;
  els('topLvl').textContent = S.lvl;
  els('gameKp').textContent = S.lvl * 10 + S.xp;
  const gc = els('gameCoins'); if (gc) gc.textContent = S.coins;
  renderTopbarSprites();
  renderBuffs();
}

/* ============ AUDIENCE ============ */
function showAudience() {
  document.body.classList.remove('on-home');
  SCREENS.forEach((s) => {
    const el = els('screen-' + s);
    if (el) el.classList.toggle('active', s === 'audience');
  });
  $$('.bottom-nav .nav-item').forEach((b) => b.classList.remove('active'));
}

$$('.audience-card').forEach((card) => {
  card.addEventListener('click', () => {
    $$('.audience-card').forEach((c) => c.classList.remove('selected'));
    card.classList.add('selected');
    S.audience = card.dataset.audience;
    sfx.click();
  });
});

els('btnStartGame').addEventListener('click', () => {
  const sel = $('.audience-card.selected');
  S.audience = sel ? sel.dataset.audience : 'student';
  S.onboarded = true;
  sfx.correct();
  persist();
  toast(t("j.app.dobro-pozhalovat-homya-2"));
  gotoScreen('home');
  if (!S.quiz.pre) setTimeout(() => offerQuiz('pre'), 600); // пилот: pre-тест сразу после онбординга
});

els('btnChangeAudience').addEventListener('click', () => {
  showAudience();
});

els('btnQuiz').addEventListener('click', () => {
  sfx.click();
  gotoScreen('quiz');
});

/* пилот: «Код пилота» в настройках (сохраняется сразу, верхний регистр) */
const pilotCodeInput = els('pilotCodeInput');
if (pilotCodeInput) {
  pilotCodeInput.value = S.pilotCode || '';
  pilotCodeInput.addEventListener('change', () => {
    S.pilotCode = (pilotCodeInput.value || '').trim().toUpperCase();
    pilotCodeInput.value = S.pilotCode;
    sfx.click();
    persist();
  });
}

/* буфер обмена: clipboard API + fallback (textarea + execCommand) для http/старых браузеров */
async function copyText(txt) {
  try {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      await navigator.clipboard.writeText(txt);
      return true;
    }
  } catch (e) { /* fallback ниже */ }
  try {
    const ta = document.createElement('textarea');
    ta.value = txt;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.top = '0';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.focus();
    ta.select();
    const ok = document.execCommand('copy');
    ta.remove();
    return ok;
  } catch (e) {
    return false;
  }
}

/* пилот: «Скопировать мои результаты» — текстовая сводка в буфер обмена */
els('btnCopyResults').addEventListener('click', async () => {
  sfx.click();
  const txt = buildExportText(S, CONTENT.events);
  const ok = await copyText(txt);
  toast(t(ok ? 'j.export.skopirovano' : 'j.export.oshibka'));
});

/* ============ PET BUBBLE ============ */
function petBubbleText() {
  const ps = petState(S);
  const msgs = {
    idle: [t("j.app.privet-davay-uchitsya-2"), t("j.app.gotov-k-novym-urokam-2"), t("j.app.ne-zabud-pro-privychki-2")],
    eating: [t("j.app.nyam-nyam-vkusno-2"), t("j.app.spasibo-za-zabotu-2")],
    jumping: [t("j.app.ura-veselo-2"), t("j.app.esche-esche-2")],
    sleeping: [t("j.app.sladkih-snov-2"), t("j.app.hrrr-ne-budi-2")],
    sick: [t("j.app.mne-ploho-2"), t("j.app.pokormi-menya-pozhaluysta-2")],
    happy: [t("j.app.ya-schastliv-2"), t("j.app.luchshiy-den-2")]
  };
  const arr = msgs[ps] || msgs.idle;
  return arr[Math.floor(Math.random() * arr.length)];
}

function renderPetBubble() {
  const el = els('petBubble');
  if (el) el.textContent = petBubbleText();
}

/* ============ STATS ============ */
const ACHIEVEMENTS = [
  { id: 'first_lesson', icon: '🎓', get name() { return t("j.app.pervyy-urok-2"); }, check: (s) => Object.keys(s.lessons || {}).length > 0 },
  { id: 'streak3', icon: '🔥', get name() { return t("j.app.3-dnya-podryad-2"); }, check: (s) => s.streak >= 3 },
  { id: 'lvl5', icon: '⭐', get name() { return t("j.app.5-uroven-2"); }, check: (s) => s.lvl >= 5 },
  { id: 'habits10', icon: '✅', get name() { return t("j.app.10-privychek-vypolneno-2"); }, check: (s) => Object.values(s.habitState || {}).reduce((a, h) => a + (h.streak || 0), 0) >= 10 },
  { id: 'coins100', icon: '🪙', get name() { return t("j.app.100-monet-2"); }, check: (s) => s.coins >= 100 },
  { id: 'mood5', icon: '💜', get name() { return t("j.app.5-zapisey-nastroeniya-2"); }, check: (s) => (s.moodLog || []).length >= 5 },
  { id: 'wifi', icon: '🛡️', get name() { return t("j.app.zaschiti-wi-fi-2"); }, check: (s) => s.sec >= 80 },
  { id: 'master', icon: '👑', get name() { return t("j.app.master-bezopasnosti-2"); }, check: (s) => s.sec >= 100 && s.lvl >= 3 }
];

function renderStats() {
  const list = els('achievementList');
  list.innerHTML = '';
  ACHIEVEMENTS.forEach((a) => {
    const done = a.check(S);
    const div = document.createElement('div');
    div.className = 'achievement';
    div.innerHTML =
      '<span class="ach-icon ' + (done ? 'done' : 'locked') + '">' + (done ? '✓' : a.icon) + '</span>' +
      '<span class="ach-text">' + a.name + '</span>' +
      '<span class="ach-kp">+' + (done ? '10' : '??') + ' KP</span>';
    list.appendChild(div);
  });
  const items = els('itemsRow');
  items.innerHTML = '';
  (S.owned || []).forEach((id) => {
    const chip = document.createElement('div');
    chip.className = 'item-chip';
    const found = [...(SHOP.hats || []), ...(SHOP.walls || []), ...(SHOP.food || [])].find((i) => i.id === id);
    chip.textContent = found ? found.icon : '🎁';
    items.appendChild(chip);
  });
  (SHOP.items || []).forEach((it) => {
    const n = itemCount(S, it.key);
    if (!n) return;
    const chip = document.createElement('div');
    chip.className = 'item-chip item-sprite';
    chip.title = it.name + ' ×' + n;
    const sp = createSprite(it.sprite, 2);
    if (sp) chip.appendChild(sp);
    const c = document.createElement('i');
    c.className = 'chip-count';
    c.textContent = '×' + n;
    chip.appendChild(c);
    items.appendChild(chip);
  });
  const totalKp = S.lvl * 10 + S.xp;
  const pct = Math.min(100, totalKp);
  els('statsProgress').style.width = pct + '%';
  els('statsProgressText').textContent = totalKp + '/100 KP';
  els('statsStreak').textContent = t("j.app.streak-days", { n: S.streak || 0 });
  const r = securityRank(S);
  const rb = els('ratingBlock');
  if (rb) {
    const nextTxt = r.pct === null
      ? t("j.app.otvet-na-zadaniya-v-2")
      : (r.next === null ? t("j.app.maksimalnoe-zvanie-2") : t("j.app.do-zvaniya", { title: r.nextTitle, next: r.next, left: r.next - r.pct }));
    rb.innerHTML =
      '<div class="rank-head"><span class="rank-icon">' + r.icon + '</span>' +
      '<span class="rank-title">' + r.title + '</span>' +
      '<span class="rank-pct">' + (r.pct === null ? '—' : r.pct + '%') + '</span></div>' +
      '<div class="progress-bar"><div class="progress-fill" style="width:' + (r.pct === null ? 0 : r.progress) + '%"></div></div>' +
      '<div class="rank-next">' + nextTxt + '</div>';
    // иконка ранга 🏆 — единый пиксельный кубок (тот же trophy_icon, что в HUD и на кнопке Статистика)
    const rankIcon = rb.querySelector('.rank-icon');
    if (rankIcon && r.icon === '🏆') {
      rankIcon.textContent = '';
      const t = createSprite('trophy_icon', 2);
      if (t) rankIcon.appendChild(t);
    }
  }
  const rl = els('recogLine'); // пилот: строка «Распознавание: pre% → post% (+N) »
  if (rl) {
    const q = S.quiz || {};
    if (q.pre && q.post) {
      const d = q.post.pct - q.pre.pct;
      rl.textContent = t('j.stats.recog-pp', { pre: q.pre.pct, post: q.post.pct, delta: (d >= 0 ? '+' : '') + d });
    } else if (q.pre) {
      rl.textContent = t('j.stats.recog-pre', { pre: q.pre.pct });
    } else {
      rl.textContent = t('j.stats.recog-net');
    }
  }
  const rt = els('recogTypes'); // разбивка распознавания по типам вопросов квиза: «в тексте» vs «в сцене»
  if (rt) {
    const q2 = S.quiz || {};
    const fmtP = (pp) => (pp === null || pp === undefined ? '—' : pp + '%');
    const typeLabel = (ty) => t(ty === 'spot' ? 'j.stats.type-spot' : 'j.stats.type-text');
    const lines = [];
    if (q2.pre && q2.post) {
      for (const ty of ['text', 'spot']) {
        const a = quizTypePct(q2.pre, ty), b = quizTypePct(q2.post, ty);
        if (a !== null || b !== null) lines.push(t('j.stats.recog-type-pp', { label: typeLabel(ty), pre: fmtP(a), post: fmtP(b) }));
      }
    } else if (q2.pre) {
      for (const ty of ['text', 'spot']) {
        const pp = quizTypePct(q2.pre, ty);
        if (pp !== null) lines.push(t('j.stats.recog-type', { label: typeLabel(ty), pct: fmtP(pp) }));
      }
    }
    rt.innerHTML = lines.map((l) => '<div>' + l + '</div>').join('');
  }
  mountSprite('statsPet', 'hori_body', 3, hatNow());
}

/* ============ HABITS / TODO ============ */
function renderHabits() {
  const list = els('todoList');
  list.innerHTML = '';
  S.habits.forEach((h) => {
    const done = habitDone(S, h.id);
    const div = document.createElement('div');
    div.className = 'todo-item' + (done ? ' done' : '');
    const cb = document.createElement('div');
    cb.className = 'todo-checkbox' + (done ? ' checked' : '');
    cb.textContent = done ? '✓' : '';
    cb.addEventListener('click', () => {
      toggleHabit(S, h.id, !done);
      if (!done) { sfx.correct(); toast(t("j.app.2-xp-3-monety-2")); }
      renderHabits();
      persist();
    });
    const text = document.createElement('span');
    text.className = 'todo-text';
    text.textContent = h.emoji + ' ' + h.text;
    const reward = document.createElement('span');
    reward.className = 'todo-reward';
    reward.textContent = '+10 KP';
    div.appendChild(cb);
    div.appendChild(text);
    div.appendChild(reward);
    list.appendChild(div);
  });
  mountSprite('todoPet', 'hori_body', 3, hatNow());
  updateFrCard(); // бейдж «слов к повторению» на карточке модуля FRENCH
}

els('btnAddHabit').addEventListener('click', () => {
  const inp = els('newHabitInput');
  const txt = inp.value.trim();
  if (!txt) return;
  S.habits.push({ id: 'h_' + Date.now(), emoji: '⭐', text: txt });
  inp.value = '';
  renderHabits();
  save(S);
});

/* ============ THEORY ============ */
/* Меню «РАЗДЕЛЫ» строится динамически из LESSONS.courses (content/lessons.js) —
   все курсы и уроки видны в UI. Intro-тексты прежних 5 тем сохранены в LESSON_INTRO. */
const LESSON_INTRO = {
  fingerprint: { get name() { return t("j.app.tsifrovoy-otpechatok-2"); }, get text() { return t("j.app.sayty-sobirayut-unikalnye-dannye-2"); } },
  phishing: { get name() { return t("j.app.fishing-i-moshennichestvo-2"); }, get text() { return t("j.app.fishing-kogda-moshenniki-pritvoryayutsya-2"); } },
  malware: { get name() { return t("j.app.vredonosnye-skripty-2"); }, get text() { return t("j.app.vredonosnye-skripty-mogut-krast-2"); } },
  exploits: { get name() { return t("j.app.eksployty-2"); }, get text() { return t("j.app.eksployty-eto-ispolzovanie-uyazvimostey-2"); } },
  dns_webrtc: { get name() { return t("j.app.dns-i-webrtc-2"); }, get text() { return t("j.app.dns-zaprosy-i-webrtc-2"); } }
};

let theorySel = null; // { courseId, lessonId } — выбранные курс/урок в меню теории

function renderTheory() {
  // шапка экрана: общий прогресс по всем курсам (totalProgress)
  const tp = totalProgress(S, LESSONS.courses);
  const progEl = els('theoryProgress');
  if (progEl) progEl.textContent = t('j.app.teoriya-progress', { done: tp.done, total: tp.total, pct: tp.pct });
  // меню: строка = курс (иконка, название, прогресс done/total), внутри — список уроков
  const model = theoryMenuModel(S, LESSONS.courses);
  const box = els('theoryTopics');
  box.innerHTML = '';
  let firstLesson = null;
  model.forEach((cm) => {
    const course = (LESSONS.courses || []).find((c) => c.id === cm.id);
    if (!course) return;
    const head = document.createElement('div');
    head.className = 'theory-course' + (theorySel && theorySel.courseId === cm.id && !theorySel.lessonId ? ' active' : '');
    head.innerHTML =
      '<span class="tt-icon">' + (cm.emoji || '\u{1F4D6}') + '</span>' +
      '<span class="tc-name">' + cm.title + '</span>' +
      '<span class="tc-prog">' + cm.progress.done + '/' + cm.progress.total + '</span>';
    head.addEventListener('click', () => {
      const first = cm.lessons.find((l) => !l.done) || cm.lessons[0];
      theorySel = first ? { courseId: cm.id, lessonId: first.id } : { courseId: cm.id, lessonId: null };
      renderTheory();
    });
    box.appendChild(head);
    const list = document.createElement('div');
    list.className = 'theory-lessons';
    cm.lessons.forEach((lm) => {
      const lesson = (course.lessons || []).find((l) => l.id === lm.id);
      if (!lesson) return;
      if (!firstLesson) firstLesson = { course, lesson };
      const row = document.createElement('div');
      row.className = 'theory-lesson' + (lm.done ? ' done' : lm.started ? ' started' : '') +
        (theorySel && theorySel.courseId === cm.id && theorySel.lessonId === lm.id ? ' active' : '');
      row.innerHTML = '<span class="tl-check">' + (lm.done ? '\u2713' : (lm.idx + 1) + '.') + '</span><span class="tl-name">' + lm.title + '</span>';
      row.addEventListener('click', () => { theorySel = { courseId: cm.id, lessonId: lm.id }; renderTheory(); });
      list.appendChild(row);
    });
    box.appendChild(list);
  });
  if (!theorySel && firstLesson) theorySel = { courseId: firstLesson.course.id, lessonId: firstLesson.lesson.id };
  renderTheoryContent();
  mountSprite('theoryPet', 'hori_body', 3, hatNow());
}

function renderTheoryContent() {
  const content = els('theoryContent');
  if (!content) return;
  const course = theorySel && (LESSONS.courses || []).find((c) => c.id === theorySel.courseId);
  const lesson = course && theorySel.lessonId ? (course.lessons || []).find((l) => l.id === theorySel.lessonId) : null;
  if (!course) { content.innerHTML = '<p>' + t('h.vyberi-razdel-sleva-chtoby') + '</p>'; return; }
  if (!lesson) { // выбран курс целиком: описание курса + кнопка на первый непройденный урок
    const cm = theoryMenuModel(S, [course])[0];
    const first = cm.lessons.find((l) => !l.done) || cm.lessons[0];
    content.innerHTML = '<h3>' + (course.emoji || '') + ' ' + course.title + '</h3>' +
      '<p>' + t('j.app.teoriya-kurs-opisanie', { title: course.title, done: cm.progress.done, total: cm.progress.total }) + '</p>';
    if (first) {
      const btn = document.createElement('button');
      btn.className = 'btn btn-blue';
      btn.style.marginTop = '8px';
      btn.textContent = t('h.proyti-urok-2');
      btn.addEventListener('click', () => startLesson(course, course.lessons.find((l) => l.id === first.id)));
      content.appendChild(btn);
    }
    return;
  }
  const intro = LESSON_INTRO[lesson.id]; // intro-описание рядом с кнопкой (бывшие тексты тем)
  content.innerHTML = '<h3>' + (course.emoji || '') + ' ' + lesson.title + '</h3>' +
    (intro ? '<p>' + intro.text + '</p>' : '') +
    '<button class="btn btn-blue" style="margin-top:8px" data-start-lesson>' + t('h.proyti-urok-2') + '</button>';
  content.querySelector('[data-start-lesson]').addEventListener('click', () => startLesson(course, lesson));
}

function startLesson(course, lesson) {
  els('theoryBrowse').classList.add('hidden');
  els('theoryRunner').classList.remove('hidden');
  pushScreen(window.history, { screen: 'theory', overlay: 'lesson' }); // урок-оверлей = шаг истории
  lessonUI.start(course, lesson, els('lessonRunner'));
}

/* ============ LESSON RUNNER ============ */
class LessonRunnerUI {
  constructor(lessons, state, { onSave, onToast }) {
    this.courses = lessons.courses;
    this.state = state;
    this.onSave = onSave;
    this.onToast = onToast;
    this.active = null;
  }

  start(course, lesson, container) {
    const run = beginLessonRun(this.state, course.id, lesson.id); // всегда стартуем с idx: 0, prev — прогресс до запуска
    this.active = { course, lesson, idx: run.idx, key: run.key, prev: run.prev, gained: 0, container };
    this.showScene();
  }

  showScene() {
    const { course, lesson, idx, container } = this.active;
    if (idx >= lesson.scenes.length) { this.finish(); return; }
    const sc = lesson.scenes[idx];
    container.innerHTML = '';
    const head = document.createElement('h4');
    head.textContent = course.emoji + ' ' + lesson.title + t("j.app.stsena", { i: idx + 1, n: lesson.scenes.length });
    container.appendChild(head);
    if (sc.text) {
      const p = document.createElement('p');
      p.className = 'l-text';
      p.textContent = sc.text;
      container.appendChild(p);
      const next = document.createElement('button');
      next.className = 'btn btn-blue btn-block';
      next.textContent = t("j.app.dalee-4");
      next.onclick = () => this.advance();
      container.appendChild(next);
    } else if (sc.q) {
      const q = document.createElement('p');
      q.className = 'l-q';
      q.textContent = sc.q;
      container.appendChild(q);
      const answers = document.createElement('div');
      answers.className = 'lesson-answers';
      const keys = ['A', 'B', 'C', 'D'];
      const sh = shuffleAnswers(sc.a, sc.ok); // варианты перемешаны, каждый показ — новый порядок; sh.ok — новая позиция правильного
      sh.a.forEach((opt, i) => {
        const b = document.createElement('button');
        b.className = 'lesson-answer';
        b.innerHTML = '<span class="la-key">' + keys[i] + '</span><span>' + opt + '</span>';
        b.onclick = () => {
          $$('.lesson-answer').forEach((c, j) => {
            c.disabled = true;
            if (j === sh.ok) c.classList.add('correct');
            else if (j === i) c.classList.add('wrong');
          });
          const fb = document.createElement('div');
          fb.className = 'lesson-feedback ' + (i === sh.ok ? 'ok' : 'bad');
          fb.textContent = (i === sh.ok ? t("j.app.verno-2") : t("j.app.oy-2")) + (sc.tip || '');
          container.appendChild(fb);
          if (i === sh.ok) sfx.correct();
          else sfx.wrong();
          const next = document.createElement('button');
          next.className = 'btn btn-green btn-block';
          next.textContent = t("j.app.dalee-2");
          next.onclick = () => this.advance();
          container.appendChild(next);
        };
        answers.appendChild(b);
      });
      container.appendChild(answers);
    }
  }

  advance() {
    const { lesson, idx, key, prev } = this.active;
    const sc = lesson.scenes[idx];
    const r = advanceLessonRun(this.state, key, idx, lesson.scenes.length, sc, prev, gainXP); // XP за сцену — только если она новая (idx >= prev)
    this.active.gained += r.awarded;
    this.onSave();
    this.active.idx++;
    this.showScene();
  }

  finish() {
    const { lesson, prev, gained } = this.active;
    if (prev < lesson.scenes.length) this.onToast(t('j.app.urok-proyden-xp', { xp: gained })); // первое завершение — реально начисленный XP
    else this.onToast(t('j.app.urok-povtoren')); // повторный проход — без XP
    els('theoryRunner').classList.add('hidden');
    els('theoryBrowse').classList.remove('hidden');
    renderTheory();
    this.active = null;
  }
}

const lessonUI = new LessonRunnerUI(LESSONS, S, { onSave: persist, onToast: toast });

/* ============ GAME / EVENT ============ */
let gameTimer = null;
let gameTimeLeft = 25;
/* ============ PILOT: QUIZ «ПРОВЕРЬ СЕБЯ» (pre/post-тест) ============ */
let quizRun = null; // { mode: 'pre'|'post', idx, answers: [] }

function quizItems() { return (CONTENT.quiz || []); }

function startQuiz() {
  const mode = quizModeFor(S); // pre, пока не пройден; post — пока не пройден; иначе null
  quizRun = mode ? { mode, idx: 0, answers: [] } : null;
  renderQuiz();
}

function renderQuiz() {
  const box = els('quizBox');
  if (!box) return;
  const items = quizItems();
  if (!quizRun || !items.length) {
    box.innerHTML = '<div class="lesson-feedback ok" style="margin-bottom:14px">' + t('j.quiz.obo-uzhe') + '</div>' +
      '<button class="btn btn-blue btn-block" id="quizBack">' + t('h.statistika-2') + '</button>';
    const bb = els('quizBack');
    if (bb) bb.onclick = () => { sfx.click(); gotoScreen('stats'); };
    return;
  }
  if (quizRun.idx >= items.length) { finishQuiz(); return; }
  const q = items[quizRun.idx];
  const donePct = Math.round(quizRun.idx / items.length * 100);
  if (quizItemType(q) === 'spot') { // spot-сцена внутри квиза: клик по опасной области = верный ответ ('danger')
    const ev = quizSpotEvent(q, CONTENT.events);
    if (!ev) { quizAnswer('safe'); return; } // нет сцены — пропускаем вопрос
    box.innerHTML =
      '<div class="quiz-progress">' + t('j.quiz.vopros', { i: quizRun.idx + 1, n: items.length }) + '</div>' +
      '<div class="progress-bar" style="margin-bottom:16px"><div class="progress-fill" style="width:' + donePct + '%"></div></div>' +
      '<div class="quiz-msg">' + t('j.quiz.spot-hint') + '</div>';
    const scene = document.createElement('div');
    scene.className = 'spot-scene kind-' + spotKind(ev);
    const device = document.createElement('div');
    device.className = 'spot-device';
    spotAreas(ev).forEach((a, i) => {
      const b = document.createElement('button');
      b.className = 'spot-area';
      b.dataset.idx = i;
      const lab = document.createElement('span');
      lab.className = 'sa-label';
      lab.textContent = a.label;
      b.appendChild(lab);
      if (a.sub) {
        const sub = document.createElement('span');
        sub.className = 'sa-sub';
        sub.textContent = a.sub;
        b.appendChild(sub);
      }
      b.onclick = () => quizSpotClick(ev, i);
      device.appendChild(b);
    });
    scene.appendChild(device);
    box.appendChild(scene);
    return;
  }
  box.innerHTML =
    '<div class="quiz-progress">' + t('j.quiz.vopros', { i: quizRun.idx + 1, n: items.length }) + '</div>' +
    '<div class="progress-bar" style="margin-bottom:16px"><div class="progress-fill" style="width:' + donePct + '%"></div></div>' +
    '<div class="quiz-msg">«' + q.text + '»</div>' +
    '<div class="quiz-answers">' +
    '<button class="btn btn-green btn-block" id="quizBtnOk">' + t('h.poryadok') + '</button>' +
    '<button class="btn btn-orange btn-block" id="quizBtnScam">' + t('h.podozritelno') + '</button>' +
    '</div>';
  els('quizBtnOk').onclick = () => quizAnswer('ok');
  els('quizBtnScam').onclick = () => quizAnswer('scam');
}

function quizAnswer(val) {
  if (!quizRun) return;
  quizRun.answers[quizRun.idx] = val; // 'ok' | 'scam'
  quizRun.idx++;
  sfx.click();
  renderQuiz();
}

/* клик по области spot-сцены внутри квиза: danger = верно, safe = неверно (в квизе без штрафов) */
function quizSpotClick(ev, i) {
  if (!quizRun) return;
  const areas = spotAreas(ev);
  const btns = $$('#quizBox .spot-area');
  btns.forEach((b, j) => {
    b.disabled = true;
    if (j === i) b.classList.add(areas[j] && areas[j].danger ? 'danger-found' : 'safe-marked');
  });
  sfx.click();
  setTimeout(() => quizAnswer(areas[i] && areas[i].danger ? 'danger' : 'safe'), 450); // пауза, чтобы увидеть отметку
}

function finishQuiz() {
  const items = quizItems();
  const mode = quizRun.mode;
  const pct = quizPct(quizRun.answers, items);
  const br = quizBreakdown(quizRun.answers, items); // разбивка по типам: текст vs сцена
  quizRun = null;
  S.quiz[mode] = { pct, at: Date.now(), byType: { text: { c: br.text.c, t: br.text.t }, spot: { c: br.spot.c, t: br.spot.t } } };
  persist();
  const box = els('quizBox');
  if (!box) return;
  const ts = quizTypePct(S.quiz[mode], 'text');
  const sp = quizTypePct(S.quiz[mode], 'spot');
  const typesLine = (ts !== null || sp !== null)
    ? '<div class="recog-types" style="text-align:center;margin-bottom:14px">' + t('j.quiz.result-types', { text: ts === null ? '—' : ts, spot: sp === null ? '—' : sp }) + '</div>'
    : '';
  box.innerHTML =
    '<div class="lesson-feedback ok" style="margin-bottom:14px;text-align:center">' + t('j.quiz.result', { pct }) + '</div>' + typesLine +
    '<button class="btn btn-green btn-block" id="quizDone">' + t('j.quiz.ok') + '</button>';
  els('quizDone').onclick = () => { sfx.click(); gotoScreen('stats'); };
  if (mode === 'post') toast(t('j.quiz.result', { pct }));
}

/* Модалка-предложение теста (общий modalBg, свой helper — не трогаем Escape-обработчик) */
function openModal(title, body, buttons) {
  const bg = els('modalBg');
  if (!bg) return;
  els('mTitle').textContent = title;
  els('mQuestion').textContent = body;
  els('mResult').classList.add('hidden');
  const btns = els('mBtns');
  btns.innerHTML = '';
  (buttons || []).forEach((b) => {
    const el = document.createElement('button');
    el.textContent = b.label;
    if (b.cls) el.classList.add(b.cls);
    el.onclick = () => { closeModal(); sfx.click(); if (b.onClick) b.onClick(); };
    btns.appendChild(el);
  });
  bg.classList.remove('hidden');
}

function closeModal() {
  const bg = els('modalBg');
  if (bg) bg.classList.add('hidden');
}

function offerQuiz(mode) {
  openModal(
    t('h.prover-sebya'),
    t(mode === 'pre' ? 'j.quiz.offer-pre' : 'j.quiz.offer-post'),
    [
      { label: t('j.quiz.da'), cls: 'correct', onClick: () => gotoScreen('quiz') },
      { label: t('j.quiz.pozzhe') },
    ]
  );
}

/* post-тест предлагаем один раз, когда встретил 10+ security-событий */
function maybeOfferPostQuiz() {
  if (S.quiz.post || S.quiz.postOffered) return;
  if (seenSecurityCount(S, CONTENT.events) < 10) return;
  S.quiz.postOffered = true;
  persist();
  setTimeout(() => offerQuiz('post'), 800);
}

let currentEvent = null;
let gameHp = ROUND_HP;   // жизни серии событий (в памяти раунда, НЕ S.health — здоровье питомца отдельно)
let gameOver = false;    // серия окончена (gameHp <= 0), показан итог с кнопкой «Начать заново»
let roundStats = newRoundStats(); // итог серии: верных/всего, монеты

function resetGameHp() {
  gameHp = ROUND_HP;
  gameOver = false;
  roundStats = newRoundStats();
}

/* ============ SCENE INTRO: драматическая заставка 1.5–2с перед сценарием-ловушкой ============
   Вся последовательность — один gsap.timeline() (тайминги в одном месте, без CSS-переходов):
   заголовок со scale 0.8 (back.out), шаги «СТОП → СМОТРИ → ПРОВЕРЬ» каскадом (stagger 0.15),
   таймер-полоска scaleX за 1.5s linear. Клик по оверлею — пропустить. */
let introTl = null;
function playIntro(ev, done) {
  const overlay = els('introOverlay');
  if (!overlay) { done(); return; }
  const intro = introForEvent(ev);
  els('introTitle').textContent = intro.title;
  els('introTease').textContent = intro.tease;
  overlay.classList.remove('hidden');
  let finished = false;
  const finish = () => {
    if (finished) return;
    finished = true;
    if (introTl) { introTl.kill(); introTl = null; }
    overlay.classList.add('hidden');
    overlay.onclick = null;
    done();
  };
  const g = window.gsap; // vendored vendor/gsap.min.js (без CDN)
  if (!g) { finish(); return; }
  const steps = $$('#introSteps .intro-step');
  introTl = g.timeline({ onComplete: finish });
  introTl
    .fromTo('#introTitle', { scale: 0.8, opacity: 0 }, { scale: 1, opacity: 1, duration: 0.5, ease: 'back.out(1.7)' })
    .fromTo('#introTease', { opacity: 0, y: 12 }, { opacity: 1, y: 0, duration: 0.4, ease: 'power2.out' }, '-=0.25')
    .fromTo(steps, { scale: 0.5, opacity: 0 }, { scale: 1, opacity: 1, duration: 0.35, ease: 'back.out(1.7)', stagger: 0.15 }, '-=0.15')
    .fromTo('#introBarFill', { scaleX: 0 }, { scaleX: 1, duration: 1.5, ease: 'linear' }, 0);
  overlay.onclick = () => { if (introTl) introTl.progress(1); }; // клик — сразу к вопросу
}
let hintUsed = false;   // подсказка использована в текущем вопросе
let coldApplied = false; // «Холодный разум» дал +10 сек этому вопросу
let netSuspect = false;  // текущий вопрос — «подозрительная сеть» (бафф Wi-Fi)

function startGame() {
  if (currentEvent || gameOver) return;
  if (gameHp <= 0) resetGameHp(); // старт НОВОЙ серии (внутри серии gameHp > 0, тут не сбрасываем)
  const pool = eventsForAudience(CONTENT.events, S.audience);
  currentEvent = pool[Math.floor(Math.random() * pool.length)];
  if (recordSeenEvent(S, currentEvent)) { updateScenarioCounter(); persist(); }
  if (isSecurityEvent(currentEvent)) playIntro(currentEvent, showCurrentEvent); // заставка «СТОП → СМОТРИ → ПРОВЕРЬ» перед сценарием-ловушкой
  else showCurrentEvent();
}

/* Показ вопроса текущего события. Таймер запускается здесь (после интро), а не во время заставки. */
function showCurrentEvent() {
  if (!currentEvent) return; // пилот: счётчик «Сценарии: X из 15»
  gameTimeLeft = 25;
  hintUsed = false;
  coldApplied = coldBuffLeft(S) > 0;
  if (coldApplied) gameTimeLeft += 10; // «Холодный разум»: +10 сек к таймеру этого сценария
  netSuspect = wifiBuffActive(S) && isWifiEvent(currentEvent); // «Защита Wi-Fi»: пометка «подозрительная сеть»
  syncNetTag();
  els('gameTimer').textContent = gameTimeLeft;
  els('gameQuestion').textContent = currentEvent.q;
  // предупреждающий треугольник — только для вопросов про мошенников
  const scam = /security|scam|fraud|\u043c\u043e\u0448\u0435\u043d/i.test((currentEvent.cat || '') + ' ' + (currentEvent.id || ''));
  const wi = els('gameWarnIcon');
  if (wi) { wi.innerHTML = ''; if (scam) mountSprite('gameWarnIcon', 'warn_icon', 3); }
  const answers = els('gameAnswers');
  answers.innerHTML = '';
  els('gameFeedback').innerHTML = '';
  if (isSpotEvent(currentEvent)) { renderSpotScene(currentEvent); pushScreen(window.history, { screen: 'game', overlay: 'spot' }); renderTopbar(); renderGameHearts(); mountSprite('gamePet', 'hori_desk', 3, hatNow()); startGameTimer(); return; }
  const colors = ['orange', 'blue', 'green'];
  const keys = ['A', 'B', 'C'];
  // Случайный порядок вариантов (Fisher-Yates): правильный ответ каждый раз в случайной позиции.
  // dataset.orig хранит исходный индекс варианта, поэтому answerEvent(S, ev, origIdx) не меняется.
  const order = shuffleOrder(Math.min(3, currentEvent.a.length)); // Fisher-Yates из core: правильный ответ каждый раз на случайной позиции
  order.forEach((origIdx, i) => {
    const b = document.createElement('button');
    b.className = 'game-answer ' + colors[i % 3];
    b.dataset.orig = origIdx;
    b.innerHTML = '<span class="ga-key">' + keys[i] + '</span><span>' + currentEvent.a[origIdx] + '</span>';
    b.onclick = () => answerGame(origIdx);
    answers.appendChild(b);
  });
  renderTopbar();
  renderGameHearts();
  mountSprite('gamePet', 'hori_desk', 3, hatNow()); // тот же Хори за ноутбуком, что на главном экране (desk статичен, HOMяк дышит)
  startGameTimer();
}

function startGameTimer() {
  clearInterval(gameTimer);
  gameTimer = setInterval(() => {
    gameTimeLeft--;
    els('gameTimer').textContent = Math.max(0, gameTimeLeft);
    if (gameTimeLeft <= 0) {
      clearInterval(gameTimer);
      gameTimer = null;
      answerGame(-1, true); // время вышло = неверный ответ, минус сердечко
    }
  }, 1000);
}

/* ============ SPOT-СЦЕНА: пиксель-арт фон + области-элементы HTML (текст из content.json, НЕ из спрайта) ============ */
let spotSolved = false;
function renderSpotScene(ev) {
  spotSolved = false;
  const box = els('gameAnswers');
  box.innerHTML = '';
  const scene = document.createElement('div');
  scene.className = 'spot-scene kind-' + spotKind(ev);
  const device = document.createElement('div');
  device.className = 'spot-device';
  spotAreas(ev).forEach((a, i) => {
    const b = document.createElement('button');
    b.className = 'spot-area';
    b.dataset.idx = i;
    const lab = document.createElement('span');
    lab.className = 'sa-label';
    lab.textContent = a.label;
    b.appendChild(lab);
    if (a.sub) {
      const sub = document.createElement('span');
      sub.className = 'sa-sub';
      sub.textContent = a.sub;
      b.appendChild(sub);
    }
    b.onclick = () => spotClick(i);
    device.appendChild(b);
  });
  scene.appendChild(device);
  box.appendChild(scene);
}

function spotClick(i) {
  if (!currentEvent || spotSolved) return;
  const res = spotAnswer(S, currentEvent, i);
  const area = spotAreas(currentEvent)[i];
  if (!area) return;
  const btns = $$('.spot-area');
  const pet = els('gamePet');
  if (res === 'safe') {
    // безопасная область: подсказка «почему тут чисто», попытка НЕ сгорает (ни жизни, ни stats)
    if (btns[i]) { btns[i].classList.add('safe-marked'); btns[i].disabled = true; }
    els('gameFeedback').innerHTML = '<div class="lesson-feedback ok">💡 ' + t('j.spot.safe', { tip: area.tip }) + '</div>';
    if (pet) { pet.classList.add('sad'); setTimeout(() => pet.classList.remove('sad'), 900); } // Хори испугался зря
    sfx.click();
    return;
  }
  if (res === 'danger') {
    spotSolved = true;
    btns.forEach((b, j) => {
      b.disabled = true;
      b.classList.add(j === i ? 'danger-found' : 'safe-marked');
    });
    const top = pet ? pet.querySelector('.sprite-hori-top') : null;
    if (top) { top.classList.remove('pet-jump'); void top.offsetWidth; top.classList.add('pet-jump'); } // Хори радуется
    sfx.correct();
    flyReward('+10', 'gameCoinsIcon');
    flyReward('+' + (currentEvent.xp || 5) + ' KP', 'gameKpIcon');
    toast(t("j.app.10-xp-10-monet-2"));
    els('gameFeedback').innerHTML =
      '<div class="lesson-feedback ok"><b>' + t('j.spot.found', { label: area.label }) + '</b>' + area.tip + '</div>' +
      `<button class="btn btn-green btn-block" id="btnNextEvent" style="margin-top:12px">${t("h.sleduyuschee-zadanie")}</button>`;
    els('btnNextEvent').onclick = () => {
      currentEvent = null;
      persist();
      startGame();
    };
    renderTopbar();
    renderGameHearts();
    renderBuffs();
    renderGameTools();
    persist();
    maybeOfferPostQuiz();
    showResult('win', { area }); // экран победы для spot-сцены
  }
}

/* ============ RESULT OVERLAY: финальный экран победы/поражения после каждого сценария (работает и для spot) ============ */
let resultKind = null;   // 'win' | 'lose'
let resultOpts = null;   // { timeout, area }
function showResult(kind, opts = {}) {
  const ov = els('resultOverlay');
  if (!ov || !currentEvent) return;
  resultKind = kind;
  resultOpts = opts;
  const info = resultInfo(S, currentEvent, kind);
  const win = info.win;
  ov.classList.toggle('win', win);
  ov.classList.toggle('lose', !win);
  ov.classList.remove('hidden');
  pushScreen(window.history, { screen: 'game', overlay: 'result' }); // экран победы/поражения = шаг истории (без дублей)
  els('resultTitle').textContent = t(info.titleKey);
  const petBox = els('resultPet');
  petBox.classList.toggle('happy', win);
  petBox.classList.toggle('sad', !win);
  mountSprite('resultPet', 'hori_desk', 3, hatNow()); // довольный/грустный Хори (пиксель-эмоция CSS-классами happy/sad)
  const what = els('resultWhat');
  if (win) {
    if (isSpotEvent(currentEvent) && opts.area) {
      what.innerHTML = '<b>' + t('j.spot.found', { label: opts.area.label }) + '</b><br>' + opts.area.tip;
    } else {
      what.innerHTML = t('j.result.you-did', { answer: currentEvent.a[currentEvent.ok] }) + '<br>' + currentEvent.tip;
    }
  } else {
    const head = opts.timeout ? t('j.app.vremya-vyshlo-otvet-zaschitan-2') : t('j.app.mimo-minus-serdechko-2');
    what.innerHTML = head + '<br>' + t('j.result.how-avoid', { tip: currentEvent.tip });
  }
  const rw = els('resultRewards');
  rw.innerHTML = '';
  if (win && info.rewards) { // начисление XP/монет с маленькой анимацией (CSS chipPop)
    const mk = (cls, icon, text, delay) => {
      const c = document.createElement('span');
      c.className = 'result-chip ' + cls;
      c.style.animationDelay = delay + 'ms';
      if (icon) { const ic = createSprite(icon, 3); if (ic) c.appendChild(ic); }
      const s = document.createElement('b');
      s.textContent = text;
      c.appendChild(s);
      rw.appendChild(c);
    };
    mk('coin', 'coin', t('j.result.reward-coins', { coins: info.rewards.coins }), 150);
    mk('xp', null, t('j.result.reward-xp', { xp: info.rewards.xp }), 380);
  }
  els('resultStreak').textContent = t('j.game.streak-log', { n: info.streak }) + ' · ' + t('j.result.series', { correct: roundStats.correct, total: roundStats.total });
  const bb = els('resultBtns');
  bb.innerHTML = '';
  const mkBtn = (label, cls, fn) => {
    const b = document.createElement('button');
    b.className = 'btn btn-block ' + cls;
    b.textContent = label;
    b.onclick = fn;
    bb.appendChild(b);
  };
  if (win) mkBtn(t('h.sleduyuschee-zadanie'), 'btn-green', resultNext);
  else if (gameOver) mkBtn(t('h.nachat-zanovo'), 'btn-green', resultRestart); // серия окончена — начать заново
  else mkBtn(t('h.poprobovat-esche'), 'btn-blue', resultRetry);              // мягкое поражение — тот же сценарий ещё раз
}
function hideResult() {
  const ov = els('resultOverlay');
  if (ov) ov.classList.add('hidden');
}
function resultNext() { hideResult(); currentEvent = null; persist(); startGame(); }
function resultRetry() { hideResult(); els('gameFeedback').innerHTML = ''; showCurrentEvent(); } // повтор того же сценария, без нового штрафа
function resultRestart() { hideResult(); currentEvent = null; resetGameHp(); persist(); startGame(); }

function renderGameHearts(animateLost = false) {
  const gh = els('gameHearts');
  if (!gh) return;
  gh.innerHTML = '';
  const states = heartStates(gameHp); // 3 сердца; индекс >= gameHp — 'lost' (серое)
  states.forEach((st, i) => {
    const h = createSprite('heart', 3);
    if (!h) return;
    if (st === 'lost') h.classList.add('lost');
    if (animateLost && i === gameHp) h.classList.add('heart-lost'); // последнее потерянное сердце — анимация разбиения
    gh.appendChild(h);
  });
}

/* летящий чип награды от кнопки ответа к иконке в HUD */
function flyReward(text, targetId) {
  const wrap = document.querySelector('#screen-game .game-wrap');
  const target = els(targetId);
  if (!wrap || !target) return;
  const fromBtn = document.querySelector('.game-answer.correct') || document.querySelector('.game-answer');
  const wr = wrap.getBoundingClientRect();
  const tr = target.getBoundingClientRect();
  const fr = fromBtn ? fromBtn.getBoundingClientRect() : tr;
  const chip = document.createElement('span');
  chip.className = 'fly-chip';
  chip.textContent = text;
  chip.style.left = (fr.left - wr.left + fr.width / 2 - 24) + 'px';
  chip.style.top = (fr.top - wr.top) + 'px';
  wrap.appendChild(chip);
  requestAnimationFrame(() => requestAnimationFrame(() => {
    chip.style.transform = 'translate(' + (tr.left + tr.width / 2 - (fr.left + fr.width / 2)) + 'px,' + (tr.top - fr.top) + 'px) scale(.5)';
    chip.style.opacity = '.15';
  }));
  setTimeout(() => chip.remove(), 800);
}

function answerGame(idx, timeout = false) {
  if (!currentEvent) return;
  clearInterval(gameTimer);
  gameTimer = null;
  const ok = answerEvent(S, currentEvent, idx); // idx = -1 (таймаут) засчитывается как неверный ответ
  roundStats.total++;
  if (ok) { roundStats.correct++; roundStats.coins += 10; } // +10 монет за верный ответ (как в answerEvent)
  let keySaved = false;
  if (!ok) {
    if (netSuspect) {
      // «Защита Wi-Fi»: провал в подозрительной сети не снимает сердечко (KP за провал и так не начисляется)
    } else if (gameHp - 1 <= 0 && itemCount(S, 'key') > 0) {
      S.items.key--; // «Защитный ключ»: одноразово восстанавливает 1 сердце при 0
      gameHp = 1;
      keySaved = true;
    } else {
      gameHp = Math.max(0, gameHp - 1); // неверный ответ снимает жизнь СЕРИИ (на след. вопросе не сбрасывается)
    }
  }
  if (roundOver(gameHp)) gameOver = true; // жизни кончились — серия окончена, покажем итог
  const wasCold = coldApplied;
  if (wasCold) { S.buffs.coldLeft = Math.max(0, coldBuffLeft(S) - 1); coldApplied = false; }
  renderGameHearts(!ok);
  $$('.game-answer').forEach((b) => {
    b.disabled = true;
    const orig = Number(b.dataset.orig);
    if (orig === currentEvent.ok) b.classList.add('correct'); // подсветка только после ответа
    else if (orig === idx) b.classList.add('wrong');
  });
  const pet = els('gamePet');
  const top = pet ? pet.querySelector('.sprite-hori-top') : null;
  if (ok) {
    if (top) { top.classList.remove('pet-jump'); void top.offsetWidth; top.classList.add('pet-jump'); }
    flyReward('+10', 'gameCoinsIcon');
    flyReward('+' + (currentEvent.xp || 5) + ' KP', 'gameKpIcon');
    sfx.correct();
    toast(t("j.app.10-xp-10-monet-2"));
  } else {
    if (pet) { pet.classList.add('sad'); setTimeout(() => pet.classList.remove('sad'), 1000); }
    sfx.wrong();
  }
  const fb = els('gameFeedback');
  const head = ok
    ? t("j.app.verno", { xp: currentEvent.xp || 5 })
    : (timeout ? t("j.app.vremya-vyshlo-otvet-zaschitan-2") : t("j.app.mimo-minus-serdechko-2"));
  let extra = '';
  if (wasCold) extra += `<div class="cold-phrase">${t("h.stop-dyshi-prover")}</div>`;
  if (!ok && netSuspect) extra += `<div class="cold-phrase" style="color:var(--red-dark)">${t("h.set-podozritelnaya-serdtse-sohraneno")}</div>`;
  if (keySaved) extra += `<div class="cold-phrase" style="color:var(--green-dark)">${t("h.zaschitnyy-klyuch-vosstanovil-1")}</div>`;
  if (gameOver) {
    // конец серии: итог (верных/всего, монеты) + «Начать заново» (resetGameHp + новая серия)
    fb.innerHTML = '<div class="lesson-feedback ' + (ok ? 'ok' : 'bad') + '">' + head + currentEvent.tip + '</div>' + extra +
      '<div class="lesson-feedback bad" style="margin-top:10px"><b>' + t('j.game.series-over') + '</b><br>' +
      t('j.game.series-result', { correct: roundStats.correct, total: roundStats.total, coins: roundStats.coins }) + '</div>' +
      `<button class="btn btn-green btn-block" id="btnRestartSeries" style="margin-top:12px">${t("h.nachat-zanovo")}</button>`;
    els('btnRestartSeries').onclick = () => {
      currentEvent = null;
      resetGameHp();
      persist();
      startGame();
    };
  } else {
    fb.innerHTML = '<div class="lesson-feedback ' + (ok ? 'ok' : 'bad') + '">' + head + currentEvent.tip + '</div>' + extra +
      `<button class="btn btn-green btn-block" id="btnNextEvent" style="margin-top:12px">${t("h.sleduyuschee-zadanie")}</button>`;
    els('btnNextEvent').onclick = () => {
      currentEvent = null;
      persist();
      startGame(); // следующий вопрос той же серии — gameHp НЕ сбрасывается
    };
  }
  renderBuffs();
  renderGameTools();
  persist();
  maybeOfferPostQuiz(); // пилот: при 10+ встреченных security-событиях — предложить post-тест
  showResult(ok ? 'win' : 'lose', { timeout }); // финальный экран победы/поражения (классический сценарий)
}


/* ============ SHOP ============ */
function renderShop() {
  // Превью Хори в шапке магазина — тот же единый источник спрайтов (hori_head + hat)
  mountSprite('shopPetWrap', 'hori_head', 3, hatNow());

  const cell = (item, type, equipped) => {
    const div = document.createElement('div');
    div.className = 'shop-item';
    // Иконка карточки: шапка → головка Хори в этой шляпе; обои → свотч стены; еда → пиксель-спрайт; прочее → эмодзи
    let icon;
    if (type === 'hat') {
      icon = document.createElement('span');
      icon.className = 's-icon s-sprite';
      const sp = createSprite('hori_head', 3, item.id === 'hat_none' ? null : item.id);
      if (sp) icon.appendChild(sp);
    } else if (type === 'wall') {
      icon = document.createElement('span');
      icon.className = 'wall-swatch ' + item.id;
    } else if (item.sprite) {
      icon = document.createElement('span');
      icon.className = 's-icon s-sprite';
      const sp = createSprite(item.sprite, 3);
      if (sp) icon.appendChild(sp);
    } else {
      icon = document.createElement('span');
      icon.className = 's-icon';
      icon.textContent = item.icon;
    }
    div.appendChild(icon);
    const name = document.createElement('span');
    name.className = 's-name';
    name.textContent = item.name;
    div.appendChild(name);
    if (item.effect) {
      const effect = document.createElement('span');
      effect.className = 's-effect';
      effect.textContent = item.effect;
      div.appendChild(effect);
    }
    const price = document.createElement('span');
    price.className = 's-price';
    const btn = document.createElement('button');
    btn.className = 'btn';
    const full = (S.satiety || 0) >= 100;
    if (type === 'food') {
      if (full) {
        btn.textContent = t("j.app.homyak-syt-4");
        btn.className += ' btn-green';
        btn.disabled = true;
        price.textContent = '—';
      } else {
        btn.textContent = t("j.app.kupit-6");
        btn.className += ' btn-orange';
        price.textContent = t("j.app.price", { n: item.price });
        if (S.coins < item.price) btn.disabled = true;
      }
    } else if (equipped) {
      // Надетый предмет — ВЕЗДЕ зелёная «ВЫБРАНО ✓» (и шапки, и обои); снять можно кнопкой «НАДЕТЬ» на карточке по умолчанию («Без шапки» / «Небесные»)
      btn.textContent = t("j.app.vybrano-2");
      btn.className += ' btn-green';
      btn.disabled = true;
      price.textContent = '—';
    } else if (owns(S, item.id)) {
      btn.textContent = t("j.app.nadet-2");
      btn.className += ' btn-blue';
      price.textContent = t("j.app.kupleno-4");
    } else {
      btn.textContent = t("j.app.kupit-4");
      btn.className += ' btn-orange';
      price.textContent = t("j.app.price", { n: item.price });
      if (S.coins < item.price) btn.disabled = true;
    }
    div.appendChild(price);
    div.appendChild(btn);
    btn.onclick = () => {
      if (type === 'food') {
        if ((S.satiety || 0) >= 100) { toast(t("j.app.homyak-syt-2")); return; }
        const r = buy(S, item, 'food');
        if (!r.ok) { toast(t("j.app.ne-hvataet-monet-6")); return; }
        const res = applyFood(S, item); // реальный эффект: +сытость/+счастье + флаг поедания
        sfx.correct();
        toast(t("j.app.homyak-dovolen", { ds: res.ds }) + (res.dm ? t("j.app.plus-schastye", { dm: res.dm }) : ''));
        playEat(item, res); // анимация: еда у Хори → +N к сытости в HUD
        persist();
        renderShop();
        return;
      }
      if (equipped) return; // зелёная «ВЫБРАНО ✓» не кликабельна; снятие — через «НАДЕТЬ» на карточке по умолчанию
      const r = buy(S, item, type); // buy сам надевает купленное/купленное (action buy/equip)
      if (!r.ok) { toast(t("j.app.ne-hvataet-monet-4")); return; }
      sfx.correct();
      toast((r.action === 'buy' ? t("j.app.kupleno-i-nadeto-2") : t("j.app.nadeto-2")) + item.name + '!');
      flyTo(visiblePetEl(), item.icon || '✓', btn); // предмет «летит» к HOMyakу
      renderAllPets();   // шляпа видна на всех экранах
      applyWallpaper();  // обои применены к комнате
      persist();
      renderShop();
    };
    return div;
  };
  const fill = (id, items, type) => {
    const el = els(id);
    el.innerHTML = '';
    items.forEach((it) => el.appendChild(cell(it, type, type !== 'food' && S.equipped[type] === it.id)));
  };
  fill('shopHats', SHOP.hats, 'hat');
  fill('shopWalls', SHOP.walls, 'wall');
  fill('shopFood', SHOP.food, 'food');
  fillItems();
}

/* Секция «АЙТЕМЫ»: иконка-спрайт + название + строка эффекта + цена + баланс рядом с кнопкой */
function fillItems() {
  const el = els('shopItems');
  if (!el) return;
  el.innerHTML = '';
  (SHOP.items || []).forEach((it) => {
    const div = document.createElement('div');
    div.className = 'shop-item';
    const icon = document.createElement('span');
    icon.className = 's-icon s-sprite';
    const sp = createSprite(it.sprite, 3);
    if (sp) icon.appendChild(sp);
    const name = document.createElement('span');
    name.className = 's-name';
    name.textContent = it.name;
    const effect = document.createElement('span');
    effect.className = 's-effect';
    effect.textContent = it.effect;
    const price = document.createElement('span');
    price.className = 's-price';
    price.textContent = t("j.app.price", { n: it.price });
    const bal = document.createElement('span');
    bal.className = 's-balance';
    bal.textContent = t("j.app.balans", { coins: S.coins, count: itemCount(S, it.key) });
    const btn = document.createElement('button');
    btn.className = 'btn btn-orange';
    btn.textContent = t("j.app.kupit-2");
    if (S.coins < it.price) btn.disabled = true;
    btn.onclick = () => {
      const r = buy(S, it, 'item');
      if (!r.ok) { toast(t("j.app.ne-hvataet-monet-2")); return; }
      toast(t("j.app.kupleno", { name: it.name }));
      sfx.correct();
      persist();
      renderShop();
      renderGameTools();
      renderBuffs();
    };
    div.appendChild(icon);
    div.appendChild(name);
    div.appendChild(effect);
    div.appendChild(price);
    div.appendChild(bal);
    div.appendChild(btn);
    el.appendChild(div);
  });
}

/* ============ SUPPORT / CHAT ============ */
let chatUI = null;
function initChat() {
  chatUI = new ChatUI(CONTENT, S, {
    onLog: toast,
    sfx,
    actions: { goTo: (target, label) => { toast('→ ' + label); if (NAV_MAP[target]) gotoScreen(NAV_MAP[target]); } }
  });
  chatUI.mount(els('chatBox'));
  const header = els('chatBox').querySelector('.chat-header');
  if (header) {
    const avatarWrap = header.querySelector('.ch-avatar');
    if (avatarWrap) {
      avatarWrap.className = 'ch-avatar-wrap';
      avatarWrap.innerHTML = '';
      const sprite = createSprite('hori_head', 2, hatNow());
      if (sprite) avatarWrap.appendChild(sprite);
    }
  }
}

$$('#moodScale button').forEach((b) => {
  b.addEventListener('click', () => {
    const m = +b.dataset.mood;
    setLastMoodEmoji(b.textContent.trim());
    logMood(S, m);
    const msg = els('moodMsg');
    msg.textContent = CONTENT.moodMsgs[m];
    msg.classList.remove('hidden');
    if (m >= 4) { S.mood = Math.min(100, S.mood + 6); sfx.heart(); }
    else S.mood = Math.min(100, S.mood + 3);
    gainXP(S, 1);
    toast(t("j.app.chek-in-zapisan-2"));
    persist();
    renderMoodChart(S, els('moodChart'));
  });
});

/* ============ SETTINGS ============ */
els('btnToggleSound').addEventListener('click', () => {
  const on = sfx.toggle();
  els('btnToggleSound').textContent = t("j.app.zvuk", { state: on ? t("j.app.vkl") : t("j.app.vykl") });
  els('btnSound').textContent = on ? '🔊' : '🔇';
});

els('btnSound').addEventListener('click', () => {
  const on = sfx.toggle();
  els('btnSound').textContent = on ? '🔊' : '🔇';
  els('btnToggleSound').textContent = t("j.app.zvuk", { state: on ? t("j.app.vkl") : t("j.app.vykl") });
});

els('btnReset').addEventListener('click', () => {
  if (!confirm(t("j.app.tochno-sbrosit-ves-progress-2"))) return;
  wipe(); // снимает и основной ключ, и бэкап
  location.reload();
});

/* ===== LANGUAGE SWITCHER (RU/EN/FR) ===== */
function renderLangButtons() {
  $$('.lang-btn').forEach((b) => b.classList.toggle('active', b.dataset.lang === getLang()));
}
$$('.lang-btn').forEach((b) => {
  b.addEventListener('click', () => {
    if (b.dataset.lang === getLang()) return;
    sfx.click();
    setLang(b.dataset.lang);
    toast(t('j.app.yazyk-izmenen', { lang: LANG_NAMES[getLang()] }));
  });
});
renderLangButtons();

/* Push-уведомления о состоянии питомца (по статье: pet gets push о состоянии) */
function renderNotifyBtn() {
  const supported = 'Notification' in window;
  const on = !!S.notifications && supported && Notification.permission === 'granted';
  els('btnToggleNotify').textContent = t("j.app.uvedomleniya-o-hori-2") + (on ? t("j.app.vkl-2") : t("j.app.vykl-2")) + (supported ? '' : t("j.app.ne-podderzhivaetsya-brauzerom-2"));
}

els('btnToggleNotify').addEventListener('click', () => {
  if (!('Notification' in window)) { toast(t("j.app.etot-brauzer-ne-podderzhivaet-2")); return; }
  if (S.notifications && Notification.permission === 'granted') {
    S.notifications = false;
    persist();
    renderNotifyBtn();
    toast(t("j.app.uvedomleniya-vyklyucheny-2"));
    return;
  }
  Notification.requestPermission().then((p) => {
    S.notifications = (p === 'granted');
    persist();
    renderNotifyBtn();
    if (p === 'granted') {
      new Notification(t("j.app.hori-zhdet-tebya-2"), { body: t("j.app.zahodi-pitomets-soskuchilsya-po-2") });
      toast(t("j.app.uvedomleniya-vklyucheny-2"));
    } else {
      toast(t("j.app.razreshenie-na-uvedomleniya-ne-2"));
    }
  });
});
renderNotifyBtn();

let lastNotifyAt = 0;
function checkPetNotifications() {
  if (!S.notifications || !('Notification' in window) || Notification.permission !== 'granted') return;
  if (!document.hidden) return;
  const now = Date.now();
  if (now - lastNotifyAt < 5 * 60 * 1000) return;
  const a = petAlert(S, petState(S));
  if (a) {
    lastNotifyAt = now;
    new Notification(a.title, { body: a.body });
  }
}

/* ===== ON LANGUAGE CHANGE: re-translate content + re-render current screen ===== */
onLangChange(() => {
  CONTENT = tr(window.__CONTENT__, 'c.content');
  LESSONS = tr(window.__LESSONS__, 'c.lessons');
  SHOP = tr(window.__SHOP__, 'c.shop');
  if (Array.isArray(S.habits)) {
    S.habits = S.habits.map((h) => {
      const src = (CONTENT.habits || []).find((x) => x.id === h.id);
      return src ? { ...h, text: src.text } : h; // custom habits keep user text
    });
  }
  applyStatic();
  renderLangButtons();
  renderNotifyBtn();
  els('btnToggleSound').textContent = t('j.app.zvuk', { state: sfx.enabled ? t('j.app.vkl') : t('j.app.vykl') });
  renderTopbar();
  renderGameTools();
  lessonUI.courses = LESSONS.courses;
  if (lessonUI.active) {
    const c2 = (LESSONS.courses || []).find((c) => c.id === lessonUI.active.course.id);
    const l2 = c2 && (c2.lessons || []).find((l) => l.id === lessonUI.active.lesson.id);
    if (c2 && l2) { lessonUI.active.course = c2; lessonUI.active.lesson = l2; lessonUI.showScene(); }
  }
  if (chatUI) { chatUI.content = CONTENT; chatUI.relocalize(); }
  if (currentScreen === 'duel') duelUI.render();
  if (currentEvent) { // re-localize current question in place, no state reset
    els('gameQuestion').textContent = currentEvent.q;
    $$('.game-answer').forEach((b) => {
      const span = b.querySelector('span:last-child');
      if (span) span.textContent = currentEvent.a[Number(b.dataset.orig)];
    });
    if (isSpotEvent(currentEvent)) { // spot-сцена: перелокализуем области (label/sub из контента)
      $$('.spot-area').forEach((b, i) => {
        const a = spotAreas(currentEvent)[i];
        if (!a) return;
        const lab = b.querySelector('.sa-label');
        const sub = b.querySelector('.sa-sub');
        if (lab) lab.textContent = a.label;
        if (sub && a.sub) sub.textContent = a.sub;
      });
    }
    syncNetTag();
    renderGameHearts();
    const io = els('introOverlay');
    if (io && !io.classList.contains('hidden')) { // интро виден — перелокализуем заголовок/тизер
      const i2 = introForEvent(currentEvent);
      els('introTitle').textContent = i2.title;
      els('introTease').textContent = i2.tease;
    }
    const ro = els('resultOverlay');
    if (ro && !ro.classList.contains('hidden') && resultKind) showResult(resultKind, resultOpts || {}); // result-экран виден — перелокализуем
  }
  if (currentScreen === 'stats') renderStats();
  else if (currentScreen === 'quiz') renderQuiz();
  else if (currentScreen === 'habits') renderHabits();
  else if (currentScreen === 'french') frenchUI.renderBrowse();
  else if (currentScreen === 'theory' && !lessonUI.active) renderTheory();
  else if (currentScreen === 'shop') renderShop();
  else if (currentScreen === 'home') { renderPetBubble(); updateRoomNote(); }
  else if (currentScreen === 'support') renderMoodChart(S, els('moodChart'));
  updateFrBadge();
  updateFrCard();
  updateScenarioCounter();
  persist();
});

/* ============ INIT ============ */
dayCheck(S, toast);
updateRoomNote();
applyWallpaper();
renderTopbarSprites();
renderGameTools();
renderPetSprite();
renderRoomIcons();
mountDecorSprites();
mountSprite('theoryPet', 'hori_body', 3);
mountSprite('todoPet', 'hori_body', 3);
mountSprite('statsPet', 'hori_body', 3);
mountSprite('namePlatePet', 'hori_head', 2, hatNow());

/* ===== NAV ICONS (единый компонент bottom-nav, пиксельные иконки вместо эмодзи) ===== */
function renderNavIcons() {
  mountSprite('navHomeIcon', 'home_icon', 2);
  mountSprite('navHabitsIcon', 'check_badge_icon', 2);
  mountSprite('navTheoryIcon', 'book_icon', 2);
  mountSprite('navGameIcon', 'play_icon', 2);
  mountSprite('navSupportIcon', 'lifebuoy_icon', 2);
  mountSprite('navSettingsIcon', 'gear_icon', 2); // единственный вход в настройки — панель; тот же gear_icon
}
renderNavIcons();
initFrSpeech(); // fr-голос для модуля «Французский» (голоса грузятся асинхронно — onvoiceschanged)
mountSprite('frCardIcon', 'fr_flag_icon', 2); // единый источник иконки модуля — pixel-sprites.js
mountSprite('frenchTitleIcon', 'fr_flag_icon', 2);
mountSprite('statsTitleIcon', 'trophy_icon', 2);
mountSprite('shopTitleIcon', 'shop_icon', 2);
mountSprite('supportTitleIcon', 'lifebuoy_icon', 2);
mountSprite('habitsTitleIcon', 'check_badge_icon', 2);
renderTopbar();
renderPetBubble();
updateFrBadge();

if (S.onboarded) {
  replaceScreen(window.history, { screen: 'home' });
  gotoScreen('home', { fromHistory: true });
} else {
  replaceScreen(window.history, { screen: 'audience' });
  showAudience();
}

setInterval(() => { tick(S, 1); persist(); }, 4000);
setInterval(() => { satietyTick(S); persist(); }, 60000); // сытость падает −5/час, HOMяк грустит при <30
setInterval(renderBuffs, 30000); // обновление остатка баффов у HUD
setInterval(renderPetBubble, 8000);
setInterval(updateFrBadge, 60000); // плашка «Хомяк хочет повторить слова!» на главном экране
setInterval(checkPetNotifications, 60000);
document.addEventListener('visibilitychange', () => { if (document.hidden) checkPetNotifications(); });

document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    els('modalBg').classList.add('hidden');
    const pm = els('playModePop'); if (pm) pm.classList.add('hidden');
  }
});

window.addEventListener('error', function (e) {
  console.error('App error:', e.message);
});
