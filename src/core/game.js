import { t, tr } from '../i18n.js?v=57';
export function todayStr() { return new Date().toDateString(); }

export function gainXP(state, n) {
  state.xp += n;
  const today = todayStr();
  if (state.dailyXpDay !== today) { state.dailyXp = 0; state.dailyXpDay = today; }
  state.dailyXp = (state.dailyXp || 0) + n;
  const ups = [];
  while (state.xp >= 10) {
    state.xp -= 10; state.lvl++; state.coins += 20;
    ups.push(state.lvl);
  }
  return ups;
}

export function dayCheck(state, log) {
  const today = todayStr();
  if (state.lastDay !== today) {
    state.streak = state.lastDay ? state.streak + 1 : 1;
    state.lastDay = today;
    state.dailyXp = 0; state.dailyXpDay = today;
    if (log) log(t("j.game.streak-log", { n: state.streak }));
  }
  return state;
}

export function addCoins(state, n) { state.coins = Math.max(0, state.coins + n); }

export function owns(state, id) { return state.owned.indexOf(id) !== -1; }

export function buy(state, item, type) {
  if (type === 'item') {
    if (state.coins < item.price) return { ok: false, reason: 'poor' };
    state.coins -= item.price;
    if (!state.items) state.items = { wifi: 0, cold: 0, key: 0, hint: 0 };
    state.items[item.key] = (state.items[item.key] || 0) + 1;
    return { ok: true, action: 'item', item };
  }
  if (type === 'food') {
    if (state.coins < item.price) return { ok: false, reason: 'poor' };
    state.coins -= item.price;
    return { ok: true, action: 'consume', item };
  }
  if (owns(state, item.id)) {
    state.equipped[type] = item.id;
    return { ok: true, action: 'equip' };
  }
  if (state.coins < item.price) return { ok: false, reason: 'poor' };
  state.coins -= item.price;
  state.owned.push(item.id);
  state.equipped[type] = item.id;
  return { ok: true, action: 'buy' };
}

export function habitDone(state, id) {
  const st = state.habitState[id];
  return !!(st && st.lastDay === todayStr());
}

export function toggleHabit(state, id, checked) {
  if (!state.habitState[id]) state.habitState[id] = { streak: 0, lastDay: '' };
  const st = state.habitState[id];
  const res = { xp: 0, coins: 0 };
  if (checked) {
    st.lastDay = todayStr(); st.streak++;
    res.xp = 2; res.coins = 3;
    state.mood = Math.min(100, state.mood + 4);
    gainXP(state, res.xp); addCoins(state, res.coins);
  } else {
    st.lastDay = ''; st.streak = Math.max(0, st.streak - 1);
  }
  return res;
}

export function logMood(state, m) {
  state.moodLog.push({ d: todayStr(), m });
  if (state.moodLog.length > 60) state.moodLog.shift();
}

/* ============ RATING (рейтинг кибербезопасности, см. статью: компоненты «очки, уровни, аватары, рейтинги») ============ */

export function recordAnswer(state, correct) {
  if (!state.stats) state.stats = { correct: 0, total: 0 };
  state.stats.total++;
  if (correct) state.stats.correct++;
  return state.stats;
}

export const RANKS = [
  { min: 0, get title() { return t("j.game.novichok-2"); }, icon: '🌱' },
  { min: 60, get title() { return t("j.game.lyubitel-2"); }, icon: '🔍' },
  { min: 75, get title() { return t("j.game.znatok-2"); }, icon: '🛡️' },
  { min: 90, get title() { return t("j.game.ekspert-2"); }, icon: '🏅' },
  { min: 95, get title() { return t("j.game.master-kiberzaschity-2"); }, icon: '👑' }
];

export function accuracy(state) {
  const st = state.stats || { correct: 0, total: 0 };
  if (!st.total) return null;
  return Math.round((st.correct / st.total) * 100);
}

export function securityRank(state) {
  const pct = accuracy(state);
  if (pct === null) {
    return { pct: null, title: RANKS[0].title, icon: RANKS[0].icon, next: RANKS[1].min, nextTitle: RANKS[1].title, progress: 0 };
  }
  let cur = RANKS[0];
  let next = null;
  for (let i = 0; i < RANKS.length; i++) {
    if (pct >= RANKS[i].min) cur = RANKS[i];
    else { next = RANKS[i]; break; }
  }
  const progress = next ? Math.min(100, Math.round(((pct - cur.min) / (next.min - cur.min)) * 100)) : 100;
  return { pct, title: cur.title, icon: cur.icon, next: next ? next.min : null, nextTitle: next ? next.title : null, progress };
}

/* ============ AUDIENCE PERSONALIZATION (статья: сценарии персонализируются под школьников, студентов и старшее поколение) ============ */

export function eventsForAudience(events, audience) {
  const all = events || [];
  const pool = all.filter((e) => !e.aud || !e.aud.length || e.aud.indexOf(audience) !== -1);
  return pool.length ? pool : all;
}

/* ============ PUSH-АЛЕРТЫ О СОСТОЯНИИ ПИТОМЦА (статья: push-уведомления о состоянии питомца) ============ */

export function petAlert(state, ps) {
  if (ps === 'sick' || (state.health || 0) < 30) {
    return { get title() { return t("j.game.hori-ploho-sebya-chuvstvuet-2"); }, body: t("j.game.zdorove-na-ishode-poigray-2") };
  }
  if ((state.sec || 0) < 30) {
    return { get title() { return t("j.game.hori-v-opasnosti-2"); }, body: t("j.game.nizkiy-uroven-bezopasnosti-proydi-2") };
  }
  if ((state.mood || 0) < 30) {
    return { get title() { return t("j.game.hori-skuchaet-2"); }, body: t("j.game.otmet-privychki-i-zaglyani-2") };
  }
  return null;
}

/* ============ ITEMS / БУФФЫ (айтемы магазина, применяются в игре) ============ */

export const WIFI_RE = /wi-?fi|публичн|общедоступн|open\s*wi-?fi/i;

export function isWifiEvent(ev) {
  const text = ((ev.id || '') + ' ' + (ev.cat || '') + ' ' + (ev.q || ''));
  return WIFI_RE.test(text);
}

export function itemCount(state, key) {
  return (state.items && state.items[key]) || 0;
}

/* Использовать 1 шт. aitема из инвентаря; now — ms. Возвращает { ok, key } */
export function useItem(state, key, now = Date.now()) {
  if (!state.items || !state.items[key]) return { ok: false, reason: 'none' };
  state.items[key]--;
  if (!state.buffs) state.buffs = { wifiUntil: 0, coldLeft: 0 };
  if (key === 'wifi') state.buffs.wifiUntil = now + 24 * 3600 * 1000; // 24 ч
  if (key === 'cold') state.buffs.coldLeft = 3; // 3 следующих сценария
  return { ok: true, key };
}

export function wifiBuffActive(state, now = Date.now()) {
  return !!(state.buffs && state.buffs.wifiUntil && state.buffs.wifiUntil > now);
}

export function coldBuffLeft(state) {
  return (state.buffs && state.buffs.coldLeft) || 0;
}

/* Активные эффекты для HUD: [{ key, sprite, label }] */
export function activeBuffs(state, now = Date.now()) {
  const out = [];
  if (wifiBuffActive(state, now)) {
    const ms = state.buffs.wifiUntil - now;
    const h = Math.floor(ms / 3600000);
    const m = Math.ceil((ms % 3600000) / 60000);
    out.push({ key: 'wifi', sprite: 'wifi_icon', label: (h > 0 ? h + t("j.game.ch-2") : '') + (m > 0 ? (h > 0 ? ' ' : '') + m + t("j.game.m-2") : '') || t("j.game.24ch-2") });
  }
  const cold = coldBuffLeft(state);
  if (cold > 0) out.push({ key: 'cold', sprite: 'cold_icon', label: '×' + cold });
  const keys = itemCount(state, 'key');
  if (keys > 0) out.push({ key: 'key', sprite: 'key_icon', label: '×' + keys });
  return out;
}

/* ============ SATCITY / ЕДА / EQUIP (магазин реально применяется) ============ */

/* Сытость падает −5 за час; голодный (<30) хомяк грустит (−2 mood за час) */
export function satietyTick(state, now = Date.now()) {
  if (state.satiety === undefined || state.satiety === null) { state.satiety = 80; state.satietyAt = now; return state; }
  const HOUR = 3600000;
  const elapsed = now - (state.satietyAt || now);
  if (elapsed >= HOUR) {
    const steps = Math.floor(elapsed / HOUR);
    state.satiety = Math.max(0, state.satiety - 5 * steps);
    state.satietyAt = (state.satietyAt || now) + steps * HOUR;
    if (state.satiety < 30) state.mood = Math.max(0, state.mood - 2 * steps);
  }
  return state;
}

/* Еда из магазина: +сытость/+счастье по карточке; возвращает реальную прибавку */
export function applyFood(state, food) {
  if (state.satiety === undefined || state.satiety === null) state.satiety = 80;
  const ds = Math.max(0, Math.min(100 - state.satiety, food.satiety || 0));
  state.satiety = Math.min(100, state.satiety + (food.satiety || 0));
  const dm = food.mood || 0;
  state.mood = Math.min(100, state.mood + dm);
  state._eating = 8;
  return { ds, dm };
}

export function equipItem(state, type, id) {
  if (!state.equipped) state.equipped = {};
  const noneId = type === 'hat' ? 'hat_none' : 'wall_sky';
  if (id === noneId) { state.equipped[type] = noneId; return { ok: true, equipped: false }; }
  if (!owns(state, id)) return { ok: false, reason: 'not-owned' };
  state.equipped[type] = id;
  return { ok: true, equipped: true };
}

export function unequipItem(state, type) {
  if (!state.equipped) state.equipped = {};
  state.equipped[type] = type === 'hat' ? 'hat_none' : 'wall_sky';
  return { ok: true, equipped: false };
}

export function answerEvent(state, ev, idx) {
  const correct = idx === ev.ok;
  recordAnswer(state, correct);
  if (correct) {
    state.sec = Math.min(100, state.sec + 10);
    state.mood = Math.min(100, state.mood + 5);
    addCoins(state, 10);
    gainXP(state, ev.xp || 5);
  } else {
    state.sec = Math.max(0, state.sec - 12);
    state.health = Math.max(0, state.health - 5);
  }
  return correct;
}

export function moodAvg(log, n = 7) {
  const days = {};
  log.slice(-60).forEach((e) => {
    if (!days[e.d]) days[e.d] = [];
    days[e.d].push(e.m);
  });
  const dayMeans = Object.values(days)
    .map((vals) => vals.reduce((a, b) => a + b, 0) / vals.length)
    .slice(-n);
  if (!dayMeans.length) return null;
  return dayMeans.reduce((a, b) => a + b, 0) / dayMeans.length;
}

export function dailyGoalProgress(state, goalXp) {
  if (state.dailyXpDay !== todayStr()) return 0;
  return Math.min(100, Math.round((state.dailyXp || 0) / goalXp * 100));
}

/* ============ PILOT: счётчик уникальных встреченных security-сценариев («Сценарии: X из 15») ============ */

export function isSecurityEvent(ev) {
  return /SECURITY/i.test((ev && ev.cat) || '');
}

export function securityEvents(events) {
  return (events || []).filter(isSecurityEvent);
}

/* Запоминает id события, если оно security и ещё не встречалось. Возвращает true, если добавлено новое. */
export function recordSeenEvent(state, ev) {
  if (!ev || !isSecurityEvent(ev)) return false;
  if (!Array.isArray(state.seenEvents)) state.seenEvents = [];
  if (state.seenEvents.indexOf(ev.id) !== -1) return false;
  state.seenEvents.push(ev.id);
  return true;
}

/* Число уникальных security-событий из контента, которые игрок уже встречал. */
export function seenSecurityCount(state, events) {
  const secIds = new Set(securityEvents(events).map((e) => e.id));
  return (state.seenEvents || []).filter((id) => secIds.has(id)).length;
}

/* ============ PILOT: pre/post-тест «Проверь себя» ============ */

/* Процент верных: ответ верен, если игрок назвал «подозрительно» ровно мошенническое сообщение. */
export function quizItemType(q) { return q && q.type === 'spot' ? 'spot' : 'text'; }

/* spot-вопрос квиза ссылается на событие сцены по полю ref */
export function quizSpotEvent(q, events) {
  if (!q || q.type !== 'spot') return null;
  return (events || []).find((e) => e.id === q.ref) || null;
}

/* верен ли ответ на вопрос: текстовый — (a==='scam')===q.scam; spot — a==='danger' (клик по опасной области) */
export function quizAnswerOk(q, a) {
  if (quizItemType(q) === 'spot') return a === 'danger';
  return (a === 'scam') === !!q.scam;
}

export function quizPct(answers, items) {
  if (!items || !items.length) return 0;
  let ok = 0;
  items.forEach((q, i) => {
    if (quizAnswerOk(q, answers[i])) ok++;
  });
  return Math.round(ok / items.length * 100);
}

/* разбивка результатов квиза по типам вопросов: текст vs сцена (spot) */
export function quizBreakdown(answers, items) {
  const by = { text: { c: 0, t: 0, pct: null }, spot: { c: 0, t: 0, pct: null } };
  (items || []).forEach((q, i) => {
    const ty = quizItemType(q);
    by[ty].t++;
    if (quizAnswerOk(q, answers ? answers[i] : undefined)) by[ty].c++;
  });
  for (const k of ['text', 'spot']) by[k].pct = by[k].t ? Math.round(by[k].c / by[k].t * 100) : null;
  by.all = { c: by.text.c + by.spot.c, t: by.text.t + by.spot.t, pct: quizPct(answers, items) };
  return by;
}

/* процент по сохранённому результату квиза: result.byType[type] = { c, t } */
export function quizTypePct(result, type) {
  const e = result && result.byType && result.byType[type];
  return e && e.t ? Math.round(e.c / e.t * 100) : null;
}

/* Какой тест проходить: pre, пока он не пройден; post — пока он не пройден; иначе null (оба пройдены). */
export function quizModeFor(state) {
  const q = (state && state.quiz) || {};
  if (!q.pre) return 'pre';
  if (!q.post) return 'post';
  return null;
}

/* ============ PILOT: выгрузка результатов (модуль 4) ============ */
/* Текстовая сводка для буфера обмена: код пилота (если есть), дата, сценарии X/N,
   строка распознавания (та же логика, что в статистике), рейтинг из stats.correct/total, streak, уровень. */
export function buildExportText(state, events, now = Date.now()) {
  const lines = [t('j.export.title')];
  if (state.pilotCode) lines.push(t('j.export.pilot', { code: state.pilotCode }));
  const d = new Date(now);
  const dd = String(d.getDate()).padStart(2, '0');
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  lines.push(t('j.export.date', { d: dd + '.' + mm + '.' + d.getFullYear() }));
  lines.push(t('j.export.scenarii', { x: seenSecurityCount(state, events), n: securityEvents(events).length }));
  const q = state.quiz || {};
  const fmtPct = (p) => (p === null || p === undefined ? '—' : p + '%');
  if (q.pre && q.post) {
    const dl = q.post.pct - q.pre.pct;
    lines.push(t('j.stats.recog-pp', { pre: q.pre.pct, post: q.post.pct, delta: (dl >= 0 ? '+' : '') + dl }));
    for (const ty of ['text', 'spot']) { // разбивка: узнавание в тексте vs поиск в сцене
      const a = quizTypePct(q.pre, ty), b = quizTypePct(q.post, ty);
      if (a !== null || b !== null) {
        lines.push(t('j.stats.recog-type-pp', { label: t(ty === 'spot' ? 'j.stats.type-spot' : 'j.stats.type-text'), pre: fmtPct(a), post: fmtPct(b) }));
      }
    }
  } else if (q.pre) {
    lines.push(t('j.stats.recog-pre', { pre: q.pre.pct }));
    for (const ty of ['text', 'spot']) {
      const p = quizTypePct(q.pre, ty);
      if (p !== null) lines.push(t('j.stats.recog-type', { label: t(ty === 'spot' ? 'j.stats.type-spot' : 'j.stats.type-text'), pct: fmtPct(p) }));
    }
  } else {
    lines.push(t('j.stats.recog-net'));
  }
  const pct = accuracy(state); // рейтинг кибербезопасности из stats.correct/total
  lines.push(pct === null ? t('j.export.rating-net') : t('j.export.rating', { pct }));
  lines.push(t('j.export.streak-lvl', { streak: state.streak || 0, lvl: state.lvl || 1 }));
  return lines.join('\n');
}

/* ============ ЖИЗНИ РАУНДА (серия событий на игровом экране) ============
   gameHp живёт в памяти раунда и НЕ привязан к state.health (здоровье питомца —
   отдельная механика, верхняя панель topHearts её не трогает). */
export const ROUND_HP = 3; // 3 жизни на серию событий

/* Состояния сердец HUD: индекс >= hp → 'lost' (серое), иначе 'ok'. */
export function heartStates(hp, total = ROUND_HP) {
  const out = [];
  for (let i = 0; i < total; i++) out.push(i >= hp ? 'lost' : 'ok');
  return out;
}

/* Серия окончена, когда жизни кончились. */
export function roundOver(hp) { return hp <= 0; }

/* Счётчик итога серии (верных/всего, монеты) — для экрана «Серия окончена». */
export function newRoundStats() { return { correct: 0, total: 0, coins: 0 }; }

/* ============ SCENE INTRO (заставка «СТОП → СМОТРИ → ПРОВЕРЬ» перед сценарием-ловушкой) ============ */
/* Fallback-вид интро по категории: соцсети / деньги / данные (по cat+id+q события). */
export function introKindFor(ev) {
  const s = ((ev && ev.cat) || '') + ' ' + ((ev && ev.id) || '') + ' ' + ((ev && ev.q) || '');
  if (/friend|fake|profile|social|new_number|class|chat|msg|message/i.test(s)) return 'social';
  if (/bank|card|money|prize|iphone|course|delivery|package|payment|coin|₽|password|game/i.test(s)) return 'money';
  return 'data';
}

/* Интро события: явный intro {title, tease} из контента, иначе fallback по категории. */
export function introForEvent(ev) {
  if (ev && ev.intro && ev.intro.title && ev.intro.tease) return { title: ev.intro.title, tease: ev.intro.tease };
  const kind = introKindFor(ev);
  return { title: t('j.intro.fb.' + kind + '.title'), tease: t('j.intro.fb.' + kind + '.tease') };
}

/* ============ SPOT-СЦЕНЫ («найди опасность», type: "spot") ============ */
export function isSpotEvent(ev) {
  return !!(ev && ev.type === 'spot' && ev.spot && Array.isArray(ev.spot.areas) && ev.spot.areas.length > 0);
}
export function spotAreas(ev) {
  return (ev && ev.spot && Array.isArray(ev.spot.areas)) ? ev.spot.areas : [];
}
export function spotKind(ev) {
  return (ev && ev.spot && ev.spot.kind) || 'chat';
}

/* Клик по области сцены. Опасная область = верный ответ (награды как за верный ответ, один раз).
   Безопасная область — только подсказка: попытки НЕ сгорают (stats/gameHp не трогаем). */
export function spotAnswer(state, ev, areaIdx) {
  const area = spotAreas(ev)[areaIdx];
  if (!area) return null;
  if (area.danger) {
    recordAnswer(state, true);
    state.sec = Math.min(100, state.sec + 10);
    state.mood = Math.min(100, state.mood + 5);
    addCoins(state, 10);
    gainXP(state, ev.xp || 5);
    return 'danger';
  }
  return 'safe';
}

/* Экран результата после сценария (victory/defeat overlay): чистые данные для UI.
   kind: 'win' | 'lose'. Награды только за победу; streak — дневная серия из state. */
export function resultInfo(state, ev, kind) {
  const win = kind === 'win';
  return {
    win,
    titleKey: win ? 'j.result.win-title' : 'j.game.hori-v-opasnosti-2',
    rewards: win ? { xp: ev.xp || 5, coins: 10 } : null,
    streak: state.streak || 0,
  };
}

/* ===== SHUFFLE ANSWERS (Fisher-Yates) ===== */
/* Случайная перестановка индексов [0..n-1] — общий Fisher-Yates с инъекцией rand (для тестов). */
export function shuffleOrder(n, rand = Math.random) {
  const order = [];
  for (let i = 0; i < n; i++) order.push(i);
  for (let i = n - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    const t = order[i]; order[i] = order[j]; order[j] = t;
  }
  return order;
}

/* Перемешать варианты ответа a и пересчитать индекс правильного ok под новый порядок.
   Возвращает { a: shuffled, ok: newIdx } — проверка: shuffled[ok] === исходный правильный вариант. */
export function shuffleAnswers(a, ok, rand = Math.random) {
  const order = shuffleOrder(a.length, rand);
  return { a: order.map((i) => a[i]), ok: order.indexOf(ok) };
}
