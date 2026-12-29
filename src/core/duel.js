/* ===== «Кибердуэль» — чистый движок дуэльной карточной игры против бота-мошенника.
   Без DOM, без i18n, без глобального стейта: весь ввод-вывод — через match-объект.
   Контент (карты/боты/сложности/вопросы) — данные из window.__DUEL__ (content/duel.js, сборка tools/build-duel.mjs).

   Механика (по референсу «Кванта», только геймдизайн):
   - 3 сектора-зоны риска (social/money/device), матч = 6 раундов, до 4 карт с каждой стороны в секторе.
   - Энергия раунда растёт с 2 до 4: 2,2,3,3,4,4.
   - Сыгранная карта = «гипотеза» (способность ВЫКЛ, базовая сила). Сразу открывается вопрос из банка:
     верный ответ → «теория» (способность ВКЛ, +1 сила), неверный → остаётся гипотезой, показываем tip.
   - Бот отвечает с вероятностью по сложности вопроса: easy 55%, medium 70%, hard 85% (× botSkill сложности).
   - Победа: после 6-го раунда тот, кто контролирует больше секторов (сумма эффективной силы карт в секторе).
   - Способности — теги в данных карты (ability.kind), эффекты реализованы здесь маленькими чистыми функциями. */

export const DUEL_SECTORS = ['social', 'money', 'device'];
export const DUEL_ROUNDS = 6;
export const DUEL_MAX_PER_SECTOR = 4; // карт с каждой стороны в одном секторе
export const DUEL_HAND_SIZE = 5;
export const DUEL_MAX_ENERGY = 4;

/* Вероятность ВЕРНОГО ответа бота по сложности вопроса (спецификация). */
export const BOT_ANSWER_P = { easy: 0.55, medium: 0.70, hard: 0.85 };

/* ===== Детерминированный seeded RNG (mulberry32-вариант) =====
   Состояние rng — сериализуемый объект { seed, calls }; каждый шаг — чистая функция от него.
   Поэтому матч = сериализуемое состояние, и его можно воспроизвести из seed (replay). */
export function duelRngStep(st) {
  st.calls = (st.calls + 1) >>> 0;
  let a = (st.seed + Math.imul(st.calls, 0x6D2B79F5)) >>> 0;
  let t = Math.imul(a ^ (a >>> 15), 1 | a);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
/* новый seed для матча (UI) */
export function newDuelSeed() { return (Math.random() * 0x100000000) >>> 0; }

export const ABILITY_KINDS = [
  'none',               // нет способности
  'blockFirstEnemy',    // первая карта врага в секторе не активирует способность (остаётся гипотезой)
  'buffAlliesSector',   // +amount силы всем своим картам в секторе (пока карта — теория)
  'weakenStrongestEnemy', // при активации: -amount самой сильной карте врага в секторе
  'nextEnemyMinus1',    // следующая карта врага в секторе входит с -amount силы
  'reviveLastDestroyed', // при активации: вернуть последнюю уничтоженную свою карту с +amount силы
  'rampPerRound',       // +1 сила за каждый раунд на поле; уничтожается, если владелец ошибся в этом секторе
  'drainStrongestEnemy' // -amount самой сильной карте врага в секторе (пока теория)
];
export const BOT_RULES = ['buffAttacks', 'spamCheap', 'stealStrongest'];
export const DIFFS = ['easy', 'medium', 'hard'];

/* Энергия по раундам — из ДАННЫХ (difficulty.energyCurve в content/duel-cards.json), здесь не хардкодится.
   Если в данных нет кривой — страховочный максимум (валидный контент всегда задаёт кривую, см. validateDuelContent). */
export function energyForRound(match, round) {
  const curve = match && match.difficulty && match.difficulty.energyCurve;
  if (Array.isArray(curve) && curve.length) {
    const i = Math.min(Math.max(round, 1), curve.length) - 1;
    return curve[i];
  }
  return DUEL_MAX_ENERGY;
}

function shuffle(arr, rand) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    const t = a[i]; a[i] = a[j]; a[j] = t;
  }
  return a;
}

/* ===== Валидация контент-файла (вызывается из тестов и build-скрипта) ===== */
export function validateDuelContent(d, eventIds) {
  const errs = [];
  const cardIds = new Set();
  const sectorIds = new Set((d.sectors || []).map((s) => s.id));
  if (!d.sectors || DUEL_SECTORS.some((s) => !sectorIds.has(s))) errs.push('sectors должны содержать social/money/device');
  (d.cards || []).forEach((c, i) => {
    const at = 'card[' + i + '] ' + (c.id || '?');
    if (!c.id || cardIds.has(c.id)) errs.push(at + ': нет/дубль id');
    cardIds.add(c.id);
    if (!DUEL_SECTORS.includes(c.sector)) errs.push(at + ': sector неизвестен: ' + c.sector);
    if (!c.name || !c.emoji) errs.push(at + ': нет name/emoji');
    if (!Number.isInteger(c.cost) || c.cost < 1 || c.cost > 4) errs.push(at + ': cost целое 1..4');
    if (!Number.isInteger(c.power) || c.power < 1 || c.power > 5) errs.push(at + ': power целое 1..5');
    if (!['defense', 'attack'].includes(c.type)) errs.push(at + ': type defense|attack');
    const ab = c.ability || { kind: 'none' };
    if (!ABILITY_KINDS.includes(ab.kind)) errs.push(at + ': ability.kind неизвестен: ' + ab.kind);
    if (ab.kind !== 'none' && ab.amount !== undefined && !Number.isInteger(ab.amount)) errs.push(at + ': ability.amount целое');
  });
  if ((d.cards || []).length < 10) errs.push('карт слишком мало: ' + (d.cards || []).length);
  (d.bots || []).forEach((b, i) => {
    const at = 'bot[' + i + '] ' + (b.id || '?');
    if (!b.id) errs.push(at + ': нет id');
    if (!BOT_RULES.includes(b.rule)) errs.push(at + ': rule неизвестен: ' + b.rule);
    if (!Array.isArray(b.deck) || b.deck.length < 6 || b.deck.length > 16) errs.push(at + ': deck 6..16 карт');
    (b.deck || []).forEach((cid) => { if (!cardIds.has(cid)) errs.push(at + ': в deck неизвестная карта ' + cid); });
  });
  if ((d.bots || []).length !== 3) errs.push('ботов должно быть 3, найдено: ' + (d.bots || []).length);
  const botIds = new Set((d.bots || []).map((b) => b.id));
  (d.difficulties || []).forEach((df, i) => {
    const at = 'difficulty[' + i + '] ' + (df.id || '?');
    if (!DIFFS.includes(df.id)) errs.push(at + ': id ∈ easy|medium|hard');
    if (df.level !== i + 1) errs.push(at + ': level последовательно с 1');
    if (!botIds.has(df.botId)) errs.push(at + ': botId неизвестен');
    if (!df.reward || !(df.reward.xp > 0) || !(df.reward.coins > 0)) errs.push(at + ': reward {xp,coins} > 0');
    if (typeof df.botSkill !== 'number' || df.botSkill <= 0 || df.botSkill > 2) errs.push(at + ': botSkill 0..2');
    const mix = df.questionMix || {};
    if (!DIFFS.every((k) => typeof mix[k] === 'number')) errs.push(at + ': questionMix easy/medium/hard');
    const ec = df.energyCurve;
    if (!Array.isArray(ec) || ec.length !== DUEL_ROUNDS || ec.some((v) => !Number.isInteger(v) || v < 1 || v > DUEL_MAX_ENERGY)) errs.push(at + ': energyCurve — массив из ' + DUEL_ROUNDS + ' целых 1..' + DUEL_MAX_ENERGY + ' (кривая энергии по раундам)');
  });
  if ((d.difficulties || []).length !== 3) errs.push('difficulties должно быть 3');
  const qIds = new Set();
  (d.questions || []).forEach((q, i) => {
    const at = 'question[' + i + '] ' + (q.id || '?');
    if (!q.id || qIds.has(q.id)) errs.push(at + ': нет/дубль id');
    qIds.add(q.id);
    if (!DUEL_SECTORS.includes(q.sector)) errs.push(at + ': sector неизвестен');
    if (!DIFFS.includes(q.diff)) errs.push(at + ': diff ∈ easy|medium|hard');
    if (!Number.isInteger(q.level) || q.level < 1 || q.level > 3) errs.push(at + ': level 1..3');
    if (!q.q || !Array.isArray(q.a) || q.a.length !== 4) errs.push(at + ': a — ровно 4 варианта ответа');
    if (!Number.isInteger(q.ok) || q.ok < 0 || q.ok >= (q.a || []).length) errs.push(at + ': ok вне вариантов');
    if (!q.tip) errs.push(at + ': нет tip');
    if (eventIds && q.source && !eventIds.has(q.source)) errs.push(at + ': source неизвестное событие ' + q.source);
  });
  if (eventIds && (d.questions || []).length < eventIds.size) errs.push('вопросов меньше, чем событий: ' + (d.questions || []).length + ' < ' + eventIds.size);
  return errs;
}

/* ===== Создание матча ===== */
/* Несериализуемые ссылки движка (content/cardMap/bot/difficulty/rng) — non-enumerable,
   чтобы JSON.stringify(match) давал чистое сериализуемое состояние матча. */
function attachMatchRefs(match, refs) {
  for (const k of ['content', 'cardMap', 'bot', 'difficulty', 'rng']) {
    Object.defineProperty(match, k, { value: refs[k], writable: true, configurable: true, enumerable: false });
  }
}

export function createMatch(content, botId, difficultyId, opts = {}) {
  const bot = (content.bots || []).find((b) => b.id === botId);
  const difficulty = (content.difficulties || []).find((d) => d.id === difficultyId);
  if (!bot) throw new Error('unknown bot: ' + botId);
  if (!difficulty) throw new Error('unknown difficulty: ' + difficultyId);
  const cardMap = {};
  (content.cards || []).forEach((c) => { cardMap[c.id] = c; });
  // seeded RNG: сериализуемое состояние {seed, calls}; без seed — opts.rng/Math.random (legacy, не сериализуется)
  let rngState = null;
  let rng;
  if (opts.seed !== undefined && opts.seed !== null) {
    rngState = { seed: opts.seed >>> 0, calls: 0 };
    rng = () => duelRngStep(rngState);
  } else {
    rng = opts.rng || Math.random;
  }
  const playerDeckIds = content.playerDeck && content.playerDeck.length ? content.playerDeck : (content.cards || []).map((c) => c.id);
  const mk = (side, deckIds) => {
    const deck = shuffle(deckIds, rng);
    return { deck, hand: deck.splice(0, DUEL_HAND_SIZE) };
  };
  const sectors = {};
  DUEL_SECTORS.forEach((s) => { sectors[s] = { player: [], bot: [] }; });
  const match = {
    round: 1,
    energy: { player: 0, bot: 0 }, // ниже — из difficulty.energyCurve
    phase: 'play', // play | question | end
    sectors,
    player: mk('player', playerDeckIds),
    botPile: mk('bot', bot.deck),
    destroyed: { player: [], bot: [] },
    usedQuestions: [],
    pending: null,
    log: [],
    over: false,
    result: null,
    stats: { player: { c: 0, t: 0 }, bot: { c: 0, t: 0 } },
    uid: 0,
    botId: bot.id,
    difficultyId: difficulty.id,
    rngState // {seed, calls} | null
  };
  attachMatchRefs(match, { content, cardMap, bot, difficulty, rng });
  match.energy.player = energyForRound(match, 1);
  match.energy.bot = energyForRound(match, 1);
  pushLog(match, { t: 'start', bot: bot.id, difficulty: difficulty.id });
  return match;
}

/* ===== Сериализация матча: mid-game save / resume / replay =====
   serializeMatch → чистый JSON-объект (ссылки non-enumerable отваливаются сами).
   hydrateMatch — восстановить ссылки из контента по botId/difficultyId. */
export function serializeMatch(match) {
  return JSON.parse(JSON.stringify(match));
}

export function hydrateMatch(data, content) {
  if (!data || typeof data !== 'object') throw new Error('hydrateMatch: bad data');
  const bot = (content.bots || []).find((b) => b.id === data.botId);
  const difficulty = (content.difficulties || []).find((d) => d.id === data.difficultyId);
  if (!bot) throw new Error('hydrateMatch: unknown bot ' + data.botId);
  if (!difficulty) throw new Error('hydrateMatch: unknown difficulty ' + data.difficultyId);
  const cardMap = {};
  (content.cards || []).forEach((c) => { cardMap[c.id] = c; });
  if (!data.rngState || typeof data.rngState !== 'object' || !Number.isFinite(data.rngState.seed)) data.rngState = { seed: 1, calls: 0 };
  data.rngState.calls = data.rngState.calls >>> 0;
  attachMatchRefs(data, { content, cardMap, bot, difficulty, rng: () => duelRngStep(data.rngState) });
  return data;
}

/* replay: чистое воспроизведение матча из seed + списка команд [{t:'play',side,handIdx},{t:'answer',idx},{t:'endTurn'}] */
export function replayMatch(content, botId, difficultyId, seed, commands) {
  const m = createMatch(content, botId, difficultyId, { seed });
  for (const c of commands || []) {
    if (c.t === 'play') duelCommand(m, { type: 'play', side: c.side || 'player', handIdx: c.handIdx });
    else if (c.t === 'answer') duelCommand(m, { type: 'answer', idx: c.idx });
    else if (c.t === 'endTurn') duelCommand(m, { type: 'endTurn' });
  }
  return m;
}

export function cardOf(match, cardId) { return match.cardMap[cardId]; }

export function pushLog(match, entry) {
  entry.round = match.round;
  match.log.push(entry);
  return entry;
}

function instOf(match, uid) {
  for (const s of DUEL_SECTORS) {
    for (const side of ['player', 'bot']) {
      const f = match.sectors[s][side].find((c) => c.uid === uid);
      if (f) return f;
    }
  }
  return null;
}

/* ===== Выбор вопроса: сначала из своего сектора, по весам сложности текущего уровня ===== */
export function pickQuestion(match, sector) {
  const qs = match.content.questions || [];
  const mix = match.difficulty.questionMix || { easy: 1 / 3, medium: 1 / 3, hard: 1 / 3 };
  const pool = qs.filter((q) => !match.usedQuestions.includes(q.id) && q.sector === sector);
  const anyPool = qs.filter((q) => !match.usedQuestions.includes(q.id));
  let candidates = pool.length ? pool : anyPool;
  if (!candidates.length) { match.usedQuestions = []; candidates = qs.slice(); }
  // взвешенный выбор по diff
  const weights = candidates.map((q) => (mix[q.diff] || 0.33) + 0.01);
  let sum = weights.reduce((a, b) => a + b, 0);
  let r = match.rng() * sum;
  let idx = 0;
  for (let i = 0; i < candidates.length; i++) { r -= weights[i]; if (r <= 0) { idx = i; break; } }
  const q = candidates[idx];
  match.usedQuestions.push(q.id);
  return q;
}

/* ===== Розыгрыш карты: карта идёт в свой сектор «гипотезой», открывается вопрос ===== */
export function playCard(match, side, handIdx) {
  if (match.over) return { ok: false, error: 'over' };
  if (match.phase !== 'play') return { ok: false, error: 'phase' };
  const pile = side === 'player' ? match.player : match.botPile;
  const cardId = pile.hand[handIdx]; // в руке лежат id карт (строки)
  if (!cardId) return { ok: false, error: 'no-card' };
  const data = match.cardMap[cardId];
  if (!data) return { ok: false, error: 'unknown-card' };
  if (match.energy[side] < data.cost) return { ok: false, error: 'energy' };
  const sector = data.sector;
  if (match.sectors[sector][side].length >= DUEL_MAX_PER_SECTOR) return { ok: false, error: 'sector-full' };
  match.energy[side] -= data.cost;
  pile.hand.splice(handIdx, 1);
  const inst = {
    uid: ++match.uid, cardId, side, sector,
    status: 'hypothesis', enteredRound: match.round,
    bonus: 0, minusOnEnter: 0, abilityUsed: false
  };
  // «следующая карта врага входит с -1»: пассивная способность вражеской теории в этом секторе
  const enemy = side === 'player' ? 'bot' : 'player';
  for (const c of match.sectors[sector][enemy]) {
    if (c.status === 'theory' && c.abilityUsed === false && (match.cardMap[c.cardId].ability || {}).kind === 'nextEnemyMinus1') {
      inst.minusOnEnter = -(match.cardMap[c.cardId].ability.amount || 1);
      c.abilityUsed = true;
      pushLog(match, { t: 'minus-enter', uid: inst.uid, by: c.uid, amount: -inst.minusOnEnter });
      break;
    }
  }
  // архетип «Ловкий фишер»: его атакующие карты входят с +1
  if (side === 'bot' && match.bot.rule === 'buffAttacks' && data.type === 'attack') {
    inst.bonus += 1;
    pushLog(match, { t: 'buff-attack', uid: inst.uid });
  }
  match.sectors[sector][side].push(inst);
  const question = pickQuestion(match, sector);
  match.pending = { side, uid: inst.uid, sector, question };
  match.phase = 'question';
  pushLog(match, { t: 'play', side, uid: inst.uid, card: data.id, sector });
  return { ok: true, inst, question };
}

/* ===== Ответ на вопрос pending-карты. answerIdx — индекс в ИСХОДНОМ порядке вариантов вопроса. ===== */
export function answerPending(match, answerIdx) {
  const p = match.pending;
  if (!p || match.phase !== 'question') return { ok: false, error: 'no-pending' };
  const inst = instOf(match, p.uid);
  const q = p.question;
  const correct = answerIdx === q.ok;
  const st = match.stats[p.side];
  st.t++;
  if (correct) st.c++;
  match.pending = null;
  match.phase = 'play';
  pushLog(match, { t: 'answer', side: p.side, uid: inst.uid, correct, q: q.id });
  const events = [];
  if (correct) {
    // блок «Двухфакторки»: первая карта врага в секторе не становится теорией
    const enemy = p.side === 'player' ? 'bot' : 'player';
    let blocked = false;
    if (p.side === 'bot') {
      for (const c of match.sectors[p.sector][enemy]) {
        const ab = match.cardMap[c.cardId].ability || {};
        if (c.status === 'theory' && !c.abilityUsed && ab.kind === 'blockFirstEnemy') {
          c.abilityUsed = true;
          blocked = true;
          pushLog(match, { t: 'blocked', uid: inst.uid, by: c.uid });
          events.push({ t: 'blocked', uid: inst.uid });
          break;
        }
      }
    }
    if (!blocked) {
      inst.status = 'theory'; // «теория»: +1 сила даёт сам статус в effectivePower
      events.push({ t: 'theory', uid: inst.uid });
      activateAbility(match, inst, events);
    } else {
      events.push({ t: 'stays-hypothesis', uid: inst.uid });
    }
  } else {
    events.push({ t: 'hypothesis', uid: inst.uid });
    // «Публичный Wi-Fi»: уничтожается, если владелец ошибся в этом секторе
    if (p.side === 'player') {
      for (const c of match.sectors[p.sector].player.slice()) {
        const ab = match.cardMap[c.cardId].ability || {};
        if (c.status === 'theory' && ab.kind === 'rampPerRound') {
          destroyCard(match, c);
          events.push({ t: 'wifi-destroyed', uid: c.uid });
        }
      }
    }
  }
  resolveField(match);
  return { ok: true, correct, tip: q.tip, xp: q.xp || 0, events };
}

/* Активационные эффекты при превращении в теорию. */
function activateAbility(match, inst, events) {
  const ab = match.cardMap[inst.cardId].ability || { kind: 'none' };
  const enemy = inst.side === 'player' ? 'bot' : 'player';
  const sectorCards = match.sectors[inst.sector];
  if (ab.kind === 'weakenStrongestEnemy') {
    const targets = sectorCards[enemy];
    if (targets.length) {
      let strongest = targets[0];
      for (const c of targets) { if (effectivePower(match, c) > effectivePower(match, strongest)) strongest = c; }
      strongest.bonus -= (ab.amount || 2);
      pushLog(match, { t: 'weaken', uid: strongest.uid, by: inst.uid, amount: ab.amount || 2 });
      events.push({ t: 'weaken', uid: strongest.uid, amount: ab.amount || 2 });
    }
  } else if (ab.kind === 'reviveLastDestroyed') {
    const last = match.destroyed[inst.side].pop();
    if (last) {
      const revived = {
        uid: ++match.uid, cardId: last.cardId, side: inst.side, sector: last.sector,
        status: 'hypothesis', enteredRound: match.round, bonus: last.bonus + (ab.amount || 1),
        minusOnEnter: 0, abilityUsed: false
      };
      match.sectors[revived.sector][inst.side].push(revived);
      pushLog(match, { t: 'revive', uid: revived.uid, card: last.cardId, amount: ab.amount || 1 });
      events.push({ t: 'revive', uid: revived.uid, card: last.cardId, amount: ab.amount || 1 });
    }
  } else if (ab.kind === 'drainStrongestEnemy' || ab.kind === 'stealStrongest') {
    const targets = sectorCards[enemy];
    if (targets.length) {
      let strongest = targets[0];
      for (const c of targets) { if (effectivePower(match, c) > effectivePower(match, strongest)) strongest = c; }
      strongest.bonus -= (ab.amount || 1);
      pushLog(match, { t: 'drain', uid: strongest.uid, by: inst.uid, amount: ab.amount || 1 });
      events.push({ t: 'drain', uid: strongest.uid, amount: ab.amount || 1 });
    }
  }
}

/* ===== Эффективная сила карты (чистый расчёт, ничего не мутирует) ===== */
export function effectivePower(match, inst) {
  const data = match.cardMap[inst.cardId];
  const ab = data.ability || { kind: 'none' };
  let p = data.power + inst.bonus + inst.minusOnEnter + (inst.status === 'theory' ? 1 : 0);
  const sectorCards = match.sectors[inst.sector];
  // пассивные ауры теорий в этом же секторе
  for (const side of ['player', 'bot']) {
    for (const c of sectorCards[side]) {
      if (c.uid === inst.uid || c.status !== 'theory') continue;
      const a = match.cardMap[c.cardId].ability || {};
      if (a.kind === 'buffAlliesSector' && c.side === inst.side) p += (a.amount || 1);
      // drainStrongestEnemy — только активационный эффект (в activateAbility), тут не дублируем
    }
  }
  if (ab.kind === 'rampPerRound' && inst.status === 'theory') {
    p += Math.max(0, match.round - inst.enteredRound); // +1 за каждый пройденный раунд на поле
  }
  return p;
}

/* без рекурсии по drain (базовый расчёт для поиска самой сильной) */
function effectivePowerShallow(match, inst) {
  const data = match.cardMap[inst.cardId];
  const ab = data.ability || { kind: 'none' };
  let p = data.power + inst.bonus + inst.minusOnEnter + (inst.status === 'theory' ? 1 : 0);
  const sectorCards = match.sectors[inst.sector];
  for (const side of ['player', 'bot']) {
    for (const c of sectorCards[side]) {
      if (c.uid === inst.uid || c.status !== 'theory') continue;
      const a = match.cardMap[c.cardId].ability || {};
      if (a.kind === 'buffAlliesSector' && c.side === inst.side) p += (a.amount || 1);
    }
  }
  if (ab.kind === 'rampPerRound' && inst.status === 'theory') p += Math.max(0, match.round - inst.enteredRound);
  return p;
}

/* ===== Пересчёт поля: уничтожение карт с силой ≤ 0 ===== */
export function resolveField(match) {
  const destroyedNow = [];
  for (const s of DUEL_SECTORS) {
    for (const side of ['player', 'bot']) {
      const arr = match.sectors[s][side];
      for (let i = arr.length - 1; i >= 0; i--) {
        const c = arr[i];
        if (effectivePower(match, c) <= 0) {
          arr.splice(i, 1);
          match.destroyed[side].push(c);
          pushLog(match, { t: 'destroy', uid: c.uid, card: c.cardId, side });
          destroyedNow.push(c);
        }
      }
    }
  }
  return destroyedNow;
}

function destroyCard(match, inst) {
  const arr = match.sectors[inst.sector][inst.side];
  const i = arr.findIndex((c) => c.uid === inst.uid);
  if (i >= 0) {
    arr.splice(i, 1);
    match.destroyed[inst.side].push(inst);
    pushLog(match, { t: 'destroy', uid: inst.uid, card: inst.cardId, side: inst.side });
  }
}

/* ===== Сила стороны в секторе (сумма эффективных сил карт на поле) ===== */
export function sectorPower(match, side, sector) {
  return match.sectors[sector][side].reduce((a, c) => a + effectivePower(match, c), 0);
}

/* ===== ИИ бота: какие карты играть в этом ходу (по правилу архетипа) ===== */
export function botPickPlays(match) {
  const pile = match.botPile;
  const plays = [];
  let energy = match.energy.bot;
  let hand = pile.hand.slice();
  if (match.bot.rule === 'spamCheap') {
    hand.sort((a, b) => (match.cardMap[a] || { cost: 99 }).cost - (match.cardMap[b] || { cost: 99 }).cost); // дешёвые первыми
  }
  for (let i = 0; i < hand.length; i++) {
    const data = match.cardMap[hand[i]];
    if (!data) continue;
    const sectorFull = match.sectors[data.sector].bot.length >= DUEL_MAX_PER_SECTOR;
    if (energy >= data.cost && !sectorFull) {
      plays.push({ handIdx: pile.hand.indexOf(hand[i]), cardId: data.id, sector: data.sector });
      energy -= data.cost;
    }
  }
  return plays;
}

/* Вероятность верного ответа бота на вопрос данной сложности с учётом навыка уровня. */
export function botAnswerChance(match, q) {
  const base = BOT_ANSWER_P[q.diff] || 0.7;
  return Math.min(0.95, Math.max(0.05, base * (match.difficulty.botSkill || 1)));
}

/* ===== Ход бота: играет подобранные карты, отвечает на вопросы с вероятностью ===== */
export function botTakeTurn(match) {
  if (match.over || match.phase !== 'play') return { ok: false };
  const events = [];
  for (const play of botPickPlays(match)) {
    const r = duelCommand(match, { type: 'play', side: 'bot', handIdx: play.handIdx });
    if (!r.ok) continue;
    const chance = botAnswerChance(match, r.question);
    const roll = match.rng();
    const botCorrect = roll < chance;
    // выбираем «правильный» или случайный «неправильный» индекс в исходном порядке
    let idx;
    if (botCorrect) idx = r.question.ok;
    else {
      const wrongs = r.question.a.map((_, i) => i).filter((i) => i !== r.question.ok);
      idx = wrongs[Math.floor(match.rng() * wrongs.length)];
    }
    const ans = duelCommand(match, { type: 'answer', idx });
    events.push({ play: r.inst, correct: ans.correct, tip: ans.tip, events: ans.events });
  }
  return { ok: true, events };
}

/* ===== Завершение хода игрока: бот ходит, затем следующий раунд (или конец матча) ===== */
export function endTurn(match) {
  if (match.over) return { ok: false, error: 'over' };
  if (match.phase === 'question') return { ok: false, error: 'answer-first' };
  const botRes = botTakeTurn(match);
  resolveField(match);
  match.round++;
  if (match.round > DUEL_ROUNDS) {
    match.over = true;
    match.phase = 'end';
    match.result = matchResult(match);
    pushLog(match, { t: 'result', winner: match.result.winner });
    return { ok: true, bot: botRes, finished: true, result: match.result };
  }
  match.energy.player = energyForRound(match, match.round);
  match.energy.bot = energyForRound(match, match.round);
  drawUp(match, 'player');
  drawUp(match, 'bot');
  resolveField(match);
  pushLog(match, { t: 'round', n: match.round, energy: match.energy.player });
  return { ok: true, bot: botRes, finished: false };
}

/* ===== Command API (тонкая обёртка, НЕ переписывает движок): единая точка входа для UI и бота.
   cmd: { type:'play', side, handIdx } | { type:'answer', idx } | { type:'endTurn' }  (+ позже 'surrender')
   Возвращает результат делегата + log: только НОВЫЕ записи match.log, появившиеся за эту команду. */
export function duelCommand(match, cmd) {
  if (!cmd || typeof cmd !== 'object') return { ok: false, error: 'no-command', log: [] };
  const before = match.log.length;
  let res;
  if (cmd.type === 'play') res = playCard(match, cmd.side || 'player', cmd.handIdx);
  else if (cmd.type === 'answer') res = answerPending(match, cmd.idx);
  else if (cmd.type === 'endTurn') res = endTurn(match);
  else return { ok: false, error: 'unknown-command', log: [] };
  return Object.assign({}, res, { log: match.log.slice(before) });
}

function drawUp(match, side) {
  const pile = side === 'player' ? match.player : match.botPile;
  while (pile.hand.length < DUEL_HAND_SIZE && pile.deck.length) pile.hand.push(pile.deck.shift());
}

/* ===== Итог матча: кто контролирует больше секторов ===== */
export function matchResult(match) {
  const score = { player: 0, bot: 0 };
  const total = { player: 0, bot: 0 }; // суммарная сила всех карт стороны (для tie-break)
  const sectorsWon = { player: 0, bot: 0 };
  const detail = {};
  for (const s of DUEL_SECTORS) {
    const p = sectorPower(match, 'player', s);
    const b = sectorPower(match, 'bot', s);
    detail[s] = { player: p, bot: b };
    total.player += p;
    total.bot += b;
    if (p > b) { sectorsWon.player++; score.player += p; }
    else if (b > p) { sectorsWon.bot++; score.bot += b; }
  }
  // правило референса: больше секторов побеждает; при равенстве секторов — по суммарной силе
  let winner;
  if (sectorsWon.player !== sectorsWon.bot) winner = sectorsWon.player > sectorsWon.bot ? 'player' : 'bot';
  else winner = total.player > total.bot ? 'player' : total.bot > total.player ? 'bot' : 'draw';
  return { winner, sectorsWon, score, total, detail };
}

/* ===== Прогресс дуэлей в сохранении (модуль 4): разблокировка уровней ===== */
export function duelProgress(state) {
  const d = (state && state.duel) || {};
  return { unlocked: d.unlocked || 1, wins: d.wins || 0, losses: d.losses || 0, draws: d.draws || 0, lastMatch: d.lastMatch || null };
}

/* level — номер пройденного уровня (1..3); победа открывает следующий (макс 3). */
export function recordMatchResult(state, result, meta, now = Date.now()) {
  if (!state.duel || typeof state.duel !== 'object') state.duel = { unlocked: 1, wins: 0, losses: 0, draws: 0, lastMatch: null };
  const d = state.duel;
  const level = (meta && meta.level) || 1;
  if (result.winner === 'player') { d.wins++; d.unlocked = Math.max(d.unlocked || 1, Math.min(3, level + 1)); }
  else if (result.winner === 'bot') d.losses++;
  else d.draws++;
  d.lastMatch = { botId: meta && meta.botId, difficultyId: meta && meta.difficultyId, winner: result.winner, sectorsWon: result.sectorsWon, at: now };
  return d;
}
