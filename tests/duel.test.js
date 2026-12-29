import { test } from 'node:test';
import assert from 'node:assert';
import {
  DUEL_SECTORS, DUEL_ROUNDS, DUEL_MAX_PER_SECTOR, DUEL_MAX_ENERGY, DUEL_HAND_SIZE, BOT_ANSWER_P,
  energyForRound, validateDuelContent, createMatch, playCard, answerPending,
  effectivePower, sectorPower, resolveField, botPickPlays, botAnswerChance,
  botTakeTurn, endTurn, matchResult, duelProgress, recordMatchResult
} from '../src/core/duel.js?v=71';

/* ===== Фикстурный контент ===== */
function fixture() {
  const cards = [
    { id: 'c_base1', sector: 'social', name: 'База1', emoji: '🙂', cost: 1, power: 2, type: 'defense', ability: { kind: 'none' } },
    { id: 'c_low', sector: 'social', name: 'Слабая', emoji: '😐', cost: 1, power: 1, type: 'defense', ability: { kind: 'none' } },
    { id: 'c_lowm', sector: 'money', name: 'Слабая $', emoji: '🪙', cost: 1, power: 1, type: 'defense', ability: { kind: 'none' } },
    { id: 'c_vish', sector: 'social', name: 'Вишинг', emoji: '📞', cost: 1, power: 2, type: 'attack', ability: { kind: 'nextEnemyMinus1', amount: 1 } },
    { id: 'c_2fa', sector: 'money', name: '2FA', emoji: '🔐', cost: 2, power: 2, type: 'defense', ability: { kind: 'blockFirstEnemy' } },
    { id: 'c_pm', sector: 'money', name: 'Менеджер паролей', emoji: '🗝', cost: 2, power: 2, type: 'defense', ability: { kind: 'buffAlliesSector', amount: 1 } },
    { id: 'c_phish', sector: 'money', name: 'Фишинг', emoji: '🎣', cost: 2, power: 3, type: 'attack', ability: { kind: 'weakenStrongestEnemy', amount: 2 } },
    { id: 'c_atk', sector: 'money', name: 'Атака', emoji: '⚔️', cost: 2, power: 3, type: 'attack', ability: { kind: 'none' } },
    { id: 'c_backup', sector: 'device', name: 'Бэкап', emoji: '💾', cost: 3, power: 2, type: 'defense', ability: { kind: 'reviveLastDestroyed', amount: 1 } },
    { id: 'c_wifi', sector: 'device', name: 'Wi-Fi', emoji: '📶', cost: 3, power: 3, type: 'defense', ability: { kind: 'rampPerRound' } },
    { id: 'c_drain', sector: 'device', name: 'Дрейн', emoji: '🧲', cost: 2, power: 2, type: 'attack', ability: { kind: 'drainStrongestEnemy', amount: 1 } }
  ];
  const mkQ = (id, sector, diff, ok = 0) => ({ id, sector, diff, level: { easy: 1, medium: 2, hard: 3 }[diff], q: 'Вопрос ' + id + '?', a: ['да', 'нет', 'может', 'точно нет'], ok, tip: 'Потому что ' + id, xp: 5, source: 'ev_' + id });
  const questions = [
    mkQ('q_s1', 'social', 'easy'), mkQ('q_s2', 'social', 'medium'),
    mkQ('q_m1', 'money', 'easy'), mkQ('q_m2', 'money', 'hard'),
    mkQ('q_d1', 'device', 'medium'), mkQ('q_d2', 'device', 'hard')
  ];
  const bots = [
    { id: 'botA', name: 'А', emoji: '🐟', rule: 'spamCheap', deck: ['c_atk', 'c_low', 'c_vish', 'c_atk', 'c_low', 'c_phish'] },
    { id: 'botB', name: 'Б', emoji: '🦊', rule: 'buffAttacks', deck: ['c_atk', 'c_low', 'c_vish', 'c_atk', 'c_low', 'c_phish'] },
    { id: 'botC', name: 'В', emoji: '🏦', rule: 'stealStrongest', deck: ['c_drain', 'c_low', 'c_vish', 'c_atk', 'c_low', 'c_phish'] }
  ];
  const difficulties = [
    { id: 'easy', level: 1, name: 'Новичок', botId: 'botA', botSkill: 1.0, questionMix: { easy: 0.6, medium: 0.3, hard: 0.1 }, energyCurve: [2, 3, 4, 4, 4, 4], reward: { xp: 15, coins: 10 } },
    { id: 'medium', level: 2, name: 'Охотник', botId: 'botB', botSkill: 1.0, questionMix: { easy: 0.3, medium: 0.5, hard: 0.2 }, energyCurve: [2, 3, 4, 4, 4, 4], reward: { xp: 25, coins: 18 } },
    { id: 'hard', level: 3, name: 'Мастер', botId: 'botC', botSkill: 1.1, questionMix: { easy: 0.1, medium: 0.4, hard: 0.5 }, energyCurve: [2, 3, 4, 4, 4, 4], reward: { xp: 40, coins: 30 } }
  ];
  const sectors = DUEL_SECTORS.map((id) => ({ id, emoji: '❓' }));
  return { sectors, cards, bots, difficulties, questions };
}

const ALL = ['c_base1', 'c_low', 'c_lowm', 'c_vish', 'c_2fa', 'c_pm', 'c_phish', 'c_atk', 'c_backup', 'c_wifi', 'c_drain'];
const constRng = (v) => () => v;
// в руке лежат id-строки; giveHand подменяет руку для детерминизма
const giveHand = (m, side, ids) => { (side === 'player' ? m.player : m.botPile).hand = ids.slice(); };
const idxOf = (m, side, cardId) => (side === 'player' ? m.player : m.botPile).hand.indexOf(cardId);
const newMatch = (rng = 0.5, bot = 'botA', diff = 'easy') => {
  const m = createMatch(fixture(), bot, diff, { rng: constRng(rng) });
  giveHand(m, 'player', ALL);
  giveHand(m, 'bot', ALL);
  return m;
};
// розыгрыш + ответ; correct=true → отвечаем верно
const playAndAnswer = (m, side, cardId, correct) => {
  const r = playCard(m, side, idxOf(m, side, cardId));
  assert.ok(r.ok, 'playCard ' + cardId + ' side=' + side + ' error=' + (r.error || ''));
  const ans = answerPending(m, correct ? m.pending.question.ok : (m.pending.question.ok + 1) % m.pending.question.a.length);
  assert.equal(ans.correct, correct);
  return { r, ans };
};

/* ===== Базовые константы и энергия ===== */

test('duel: энергия раундов из данных difficulty.energyCurve (2,3,4,4,4,4); константы матча', () => {
  const mE = newMatch(0.5);
  assert.deepEqual([1, 2, 3, 4, 5, 6].map((r) => energyForRound(mE, r)), [2, 3, 4, 4, 4, 4], 'кривая из данных difficulty.energyCurve');
  assert.equal(energyForRound(mE, 99), 4, 'за пределами кривой — последнее значение');
  assert.equal(energyForRound({ difficulty: {} }, 3), DUEL_MAX_ENERGY, 'fallback без данных — максимум');
  assert.equal(DUEL_ROUNDS, 6);
  assert.equal(DUEL_MAX_PER_SECTOR, 4);
  assert.deepEqual(BOT_ANSWER_P, { easy: 0.55, medium: 0.70, hard: 0.85 });
});

test('duel: validateDuelContent — валидный фикстур ок, битый ловит ошибки', () => {
  const evIds = new Set(['ev_q_s1', 'ev_q_s2', 'ev_q_m1', 'ev_q_m2', 'ev_q_d1', 'ev_q_d2']);
  assert.deepEqual(validateDuelContent(fixture(), evIds), []);
  const bad = fixture();
  bad.cards[0].sector = 'xxx';
  bad.cards.push({ ...bad.cards[0] }); // дубль id
  bad.bots[0].rule = 'hack';
  bad.difficulties[1].level = 5;
  bad.questions[0].ok = 99;
  bad.difficulties[0].energyCurve = [2, 2];
  bad.questions[1].a = ['да', 'нет', 'может'];
  bad.questions[2].level = 9;
  const errs = validateDuelContent(bad);
  assert.ok(errs.some((e) => e.includes('sector')), 'sector: ' + errs);
  assert.ok(errs.some((e) => e.includes('дубль')), 'dup id');
  assert.ok(errs.some((e) => e.includes('rule')), 'rule');
  assert.ok(errs.some((e) => e.includes('level')), 'level');
  assert.ok(errs.some((e) => e.includes('ok')), 'ok');
  assert.ok(errs.some((e) => e.includes('energyCurve')), 'energyCurve: ' + errs);
  assert.ok(errs.some((e) => e.includes('4 варианта')), 'a — ровно 4: ' + errs);
});

/* ===== Создание матча и розыгрыш ===== */

test('duel: createMatch — 3 сектора, рука 5 карт, энергия 2, лог start', () => {
  const m = createMatch(fixture(), 'botA', 'easy', { rng: constRng(0.5) });
  assert.deepEqual(Object.keys(m.sectors), DUEL_SECTORS);
  assert.equal(m.player.hand.length, DUEL_HAND_SIZE);
  assert.equal(m.botPile.hand.length, DUEL_HAND_SIZE);
  assert.equal(m.energy.player, 2);
  assert.equal(m.phase, 'play');
  assert.equal(m.log[0].t, 'start');
  assert.equal(m.bot.id, 'botA');
});

test('duel: playCard — карта становится гипотезой, открывается вопрос, тратится энергия', () => {
  const m = newMatch();
  const i = idxOf(m, 'player', 'c_base1');
  const cost = m.cardMap.c_base1.cost;
  const r = playCard(m, 'player', i);
  assert.ok(r.ok);
  assert.equal(m.phase, 'question');
  assert.equal(m.energy.player, 2 - cost);
  assert.equal(m.sectors.social.player.length, 1);
  assert.equal(m.sectors.social.player[0].status, 'hypothesis');
  assert.ok(m.pending && m.pending.question && m.pending.question.q.includes('Вопрос'));
  assert.equal(playCard(m, 'player', 0).ok, false, 'пока вопрос открыт — второй розыгрыш запрещён');
});

test('duel: playCard — отказы: нет энергии / сектор полон', () => {
  const m = newMatch();
  m.energy.player = 1;
  assert.equal(playCard(m, 'player', idxOf(m, 'player', 'c_2fa')).error, 'energy'); // cost 2
  m.energy.player = 4;
  for (let k = 0; k < DUEL_MAX_PER_SECTOR; k++) {
    m.sectors.social.player.push({ uid: 100 + k, cardId: 'c_base1', side: 'player', sector: 'social', status: 'hypothesis', enteredRound: 1, bonus: 0, minusOnEnter: 0, abilityUsed: false });
  }
  assert.equal(playCard(m, 'player', idxOf(m, 'player', 'c_base1')).error, 'sector-full');
});

test('duel: answerPending — верно → теория +1 силы; неверно → гипотеза + tip; stats матча', () => {
  const m = newMatch();
  playCard(m, 'player', idxOf(m, 'player', 'c_base1'));
  const before = sectorPower(m, 'player', 'social'); // гипотеза: 2
  assert.equal(before, 2);
  const okAns = answerPending(m, m.pending.question.ok);
  assert.equal(okAns.correct, true);
  assert.ok(okAns.tip.length > 0);
  assert.equal(sectorPower(m, 'player', 'social'), 3, 'теория даёт +1: 2 → 3');
  assert.equal(m.stats.player.c, 1);
  assert.equal(m.stats.player.t, 1);

  playCard(m, 'player', idxOf(m, 'player', 'c_low'));
  const badAns = answerPending(m, (m.pending.question.ok + 1) % 3);
  assert.equal(badAns.correct, false);
  assert.equal(m.sectors.social.player[1].status, 'hypothesis', 'ошибка — остаётся гипотезой');
  assert.equal(sectorPower(m, 'player', 'social'), 3 + 1, 'гипотеза — базовая сила 1');
  assert.equal(m.stats.player.t, 2);
  assert.equal(m.stats.player.c, 1);
});

/* ===== Способности ===== */

test('duel: buffAlliesSector — менеджер паролей даёт +1 всем своим картам сектора (теория)', () => {
  const m = newMatch();
  m.energy.player = 4;
  m.sectors.money.player.push({ uid: 999, cardId: 'c_2fa', side: 'player', sector: 'money', status: 'hypothesis', enteredRound: 1, bonus: 0, minusOnEnter: 0, abilityUsed: false });
  assert.equal(effectivePower(m, m.sectors.money.player[0]), 2);
  playAndAnswer(m, 'player', 'c_pm', true); // pm → теория
  assert.equal(effectivePower(m, m.sectors.money.player[0]), 3, 'своя карта в money получила +1');
  assert.equal(effectivePower(m, m.sectors.money.player[1]), 3, 'сама pm: 2 база +1 теория (аура себя не баффит) = 3');
});

test('duel: weakenStrongestEnemy — фишинг ослабляет сильнейшую карту врага на 2; power≤0 → уничтожение', () => {
  const m = newMatch();
  m.energy.bot = 4;
  playAndAnswer(m, 'bot', 'c_lowm', true); // bot: money, power 1 → теория = 2
  const botCard = m.sectors.money.bot[0];
  assert.equal(effectivePower(m, botCard), 2);
  m.energy.player = 4;
  const { ans } = playAndAnswer(m, 'player', 'c_phish', true); // фишинг → теория, weaken -2
  assert.equal(botCard.bonus, -2, 'сильнейшая карта врага ослаблена на 2');
  assert.equal(effectivePower(m, botCard), 1 + (-2) + 1, '1 база -2 ослабление +1 теория = 0');
  assert.ok(m.destroyed.bot.some((c) => c.uid === botCard.uid), 'карта с силой 0 уничтожена (resolveField внутри answerPending)');
  assert.ok(ans.events.some((e) => e.t === 'weaken'));
});

test('duel: blockFirstEnemy — 2FA блокирует первую способность врага в секторе', () => {
  const m = newMatch();
  m.energy.player = 4;
  playAndAnswer(m, 'player', 'c_2fa', true); // 2FA → теория в money
  m.energy.bot = 4;
  const a1 = playAndAnswer(m, 'bot', 'c_atk', true); // первая карта врага в money
  assert.ok(a1.ans.events.some((e) => e.t === 'blocked'), 'заблокировано: ' + JSON.stringify(a1.ans.events));
  assert.equal(m.sectors.money.bot[0].status, 'hypothesis', 'враг остался гипотезой');
  m.energy.bot = 4;
  playAndAnswer(m, 'bot', 'c_phish', true); // вторая карта врага в money
  assert.equal(m.sectors.money.bot[1].status, 'theory', 'вторая карта стала теорией (блок одноразовый)');
});

test('duel: nextEnemyMinus1 — следующая карта врага в секторе входит с -1', () => {
  const m = newMatch();
  m.energy.player = 4;
  playAndAnswer(m, 'player', 'c_vish', true); // vish → теория в social
  m.energy.bot = 4;
  const r = playCard(m, 'bot', idxOf(m, 'bot', 'c_low')); // c_low — social
  assert.ok(r.ok);
  assert.equal(r.inst.sector, 'social');
  assert.equal(r.inst.minusOnEnter, -1, 'следующая карта врага получила -1 при входе');
  answerPending(m, m.pending.question.ok); // бот верно → теория: 1 -1 +1 = 1
  assert.equal(effectivePower(m, r.inst), 1);
});

test('duel: reviveLastDestroyed — бэкап возвращает последнюю уничтоженную карту с +1', () => {
  const m = newMatch();
  m.round = 3; m.energy.player = 4;
  m.destroyed.player.push({ uid: 50, cardId: 'c_base1', side: 'player', sector: 'social', status: 'theory', enteredRound: 1, bonus: 0, minusOnEnter: 0, abilityUsed: false });
  playAndAnswer(m, 'player', 'c_backup', true);
  const revived = m.sectors.social.player.find((c) => c.cardId === 'c_base1');
  assert.ok(revived, 'карта возвращена на поле');
  assert.equal(revived.bonus, 1, '+1 сила');
  assert.equal(m.destroyed.player.length, 0);
});

test('duel: rampPerRound — Wi-Fi растёт +1 за раунд на поле и гибнет при ошибке владельца в секторе', () => {
  const m = newMatch();
  m.round = 3; m.energy.player = 4;
  playAndAnswer(m, 'player', 'c_wifi', true); // теория на раунде 3
  const wifi = m.sectors.device.player[0];
  assert.equal(effectivePower(m, wifi), 3 + 1, '3 база +1 теория = 4');
  m.round = 5;
  assert.equal(effectivePower(m, wifi), 3 + 1 + 2, '+2 за два пройденных раунда = 6');
  m.energy.player = 4;
  playAndAnswer(m, 'player', 'c_backup', false); // ошибка в секторе device
  assert.ok(!m.sectors.device.player.some((c) => c.cardId === 'c_wifi'), 'wifi уничтожен после ошибки в секторе');
  assert.ok(m.destroyed.player.some((c) => c.cardId === 'c_wifi'));
});

test('duel: drainStrongestEnemy — дрейн крадёт 1 у сильнейшей карты врага в секторе', () => {
  const m = newMatch(0.5, 'botC', 'hard');
  m.sectors.device.player.push({ uid: 900, cardId: 'c_base1', side: 'player', sector: 'device', status: 'theory', enteredRound: 1, bonus: 1, minusOnEnter: 0, abilityUsed: false }); // 2+1+1=4
  m.sectors.device.player.push({ uid: 901, cardId: 'c_low', side: 'player', sector: 'device', status: 'hypothesis', enteredRound: 1, bonus: 0, minusOnEnter: 0, abilityUsed: false }); // 1
  m.energy.bot = 4;
  playAndAnswer(m, 'bot', 'c_drain', true); // дрейн → теория
  assert.equal(effectivePower(m, m.sectors.device.player[0]), 3, 'у сильнейшей (4) украдено 1 → 3');
  assert.equal(effectivePower(m, m.sectors.device.player[1]), 1, 'слабая не тронута');
});

/* ===== Бот: вероятность и ход ===== */

test('duel: botAnswerChance — easy 0.55 / medium 0.70 / hard 0.85 × botSkill, клиппинг 0.05..0.95', () => {
  const m = newMatch(0.5, 'botC', 'hard');
  assert.equal(botAnswerChance(m, { diff: 'easy' }), 0.55 * 1.1);
  assert.equal(botAnswerChance(m, { diff: 'medium' }), 0.70 * 1.1);
  assert.equal(botAnswerChance(m, { diff: 'hard' }), Math.min(0.95, 0.85 * 1.1));
  const mEasy = newMatch(0.5, 'botA', 'easy');
  assert.equal(botAnswerChance(mEasy, { diff: 'easy' }), 0.55);
});

test('duel: botTakeTurn — при roll 0.01 бот отвечает верно (0.01 < 0.55), при 0.99 — неверно', () => {
  const m1 = newMatch(0.01);
  const r1 = botTakeTurn(m1);
  assert.ok(r1.ok);
  assert.ok(r1.events.length >= 1, 'бот сыграл хоть одну карту');
  assert.ok(r1.events.every((e) => e.correct), 'все ответы верные: ' + JSON.stringify(r1.events.map((e) => e.correct)));
  assert.ok(m1.stats.bot.c >= 1);

  const m2 = newMatch(0.99);
  const r2 = botTakeTurn(m2);
  assert.ok(r2.events.every((e) => !e.correct), 'все ответы неверные при roll 0.99');
  assert.equal(m2.stats.bot.c, 0);
});

test('duel: botPickPlays — spamCheap выбирает дешёвые карты, пока хватает энергии', () => {
  const m = newMatch(0.5, 'botA', 'easy');
  m.energy.bot = 3;
  const plays = botPickPlays(m);
  const costs = plays.map((p) => m.cardMap[p.cardId].cost);
  assert.ok(plays.length >= 1);
  assert.ok(costs.reduce((a, b) => a + b, 0) <= 3, 'сумма ≤ энергии: ' + costs.join('+'));
  assert.ok(costs.every((c) => c <= 2), 'только дешёвые (cost 1): ' + costs);
});

/* ===== Конец матча и результат ===== */

test('duel: endTurn — 6 раундов → over + result со сравнением секторов; ничья при равенстве', () => {
  const m = newMatch(0.5);
  m.sectors.social.player.push({ uid: 1, cardId: 'c_base1', side: 'player', sector: 'social', status: 'theory', enteredRound: 1, bonus: 0, minusOnEnter: 0, abilityUsed: false }); // 2+1=3
  m.sectors.social.bot.push({ uid: 2, cardId: 'c_low', side: 'bot', sector: 'social', status: 'hypothesis', enteredRound: 1, bonus: 0, minusOnEnter: 0, abilityUsed: false }); // 1
  m.sectors.money.bot.push({ uid: 3, cardId: 'c_atk', side: 'bot', sector: 'money', status: 'theory', enteredRound: 1, bonus: 0, minusOnEnter: 0, abilityUsed: false }); // 3+1=4
  let last;
  for (let i = 0; i < DUEL_ROUNDS; i++) {
    m.energy.player = energyForRound(m, m.round);
    m.energy.bot = energyForRound(m, m.round);
    last = endTurn(m);
    if (last.finished) break;
  }
  assert.ok(last.finished, 'матч завершился после 6 раундов');
  assert.equal(m.over, true);
  assert.equal(m.round, DUEL_ROUNDS + 1);
  const res = m.result;
  assert.ok(['player', 'bot', 'draw'].includes(res.winner));
  // внутренняя согласованность: sectorsWon посчитан из detail, winner — из sectorsWon
  const expP = DUEL_SECTORS.filter((sec) => res.detail[sec].player > res.detail[sec].bot).length;
  const expB = DUEL_SECTORS.filter((sec) => res.detail[sec].bot > res.detail[sec].player).length;
  assert.equal(res.sectorsWon.player, expP);
  assert.equal(res.sectorsWon.bot, expB);
  // tie-break по суммарной силе при равенстве секторов (правило Кванты)
  const totP = DUEL_SECTORS.reduce((a, s) => a + res.detail[s].player, 0);
  const totB = DUEL_SECTORS.reduce((a, s) => a + res.detail[s].bot, 0);
  assert.deepEqual(res.total, { player: totP, bot: totB });
  const expWinner = expP > expB ? 'player' : expB > expP ? 'bot' : (totP > totB ? 'player' : totB > totP ? 'bot' : 'draw');
  assert.equal(res.winner, expWinner);
  assert.ok(m.log.some((l) => l.t === 'result'));

  const m2 = newMatch(0.5);
  m2.sectors.social.player.push({ uid: 1, cardId: 'c_low', side: 'player', sector: 'social', status: 'hypothesis', enteredRound: 1, bonus: 0, minusOnEnter: 0, abilityUsed: false });
  m2.sectors.social.bot.push({ uid: 2, cardId: 'c_low', side: 'bot', sector: 'social', status: 'hypothesis', enteredRound: 1, bonus: 0, minusOnEnter: 0, abilityUsed: false });
  const r2 = matchResult(m2);
  assert.equal(r2.winner, 'draw');
  assert.equal(r2.sectorsWon.player, 0);
  assert.equal(r2.sectorsWon.bot, 0);
});

/* ===== Прогресс в сохранении ===== */

test('duel: recordMatchResult/duelProgress — победа открывает следующий уровень (макс 3), счётчики, lastMatch', () => {
  const s = {};
  assert.deepEqual(duelProgress(s), { unlocked: 1, wins: 0, losses: 0, draws: 0, lastMatch: null });
  const res = { winner: 'player', sectorsWon: { player: 2, bot: 1 } };
  let d = recordMatchResult(s, res, { botId: 'botA', difficultyId: 'easy', level: 1 }, 123);
  assert.equal(d.unlocked, 2);
  assert.equal(d.wins, 1);
  assert.deepEqual(d.lastMatch, { botId: 'botA', difficultyId: 'easy', winner: 'player', sectorsWon: { player: 2, bot: 1 }, at: 123 });
  d = recordMatchResult(s, res, { botId: 'botC', difficultyId: 'hard', level: 3 }, 200);
  assert.equal(d.unlocked, 3, 'не выше 3');
  recordMatchResult(s, { winner: 'bot', sectorsWon: { player: 0, bot: 2 } }, { level: 2 }, 300);
  recordMatchResult(s, { winner: 'draw', sectorsWon: { player: 1, bot: 1 } }, { level: 2 }, 400);
  assert.equal(d.losses, 1);
  assert.equal(d.draws, 1);
  assert.equal(d.wins, 2);
});

/* ===== Миграция сохранения: SAVE_VERSION 11, s.duel (модуль 4) ===== */
import { migrate, freshState, SAVE_VERSION } from '../src/core/store.js?v=71';

test('duel save: миграция v10 → v12 добавляет duel-дефолты + activeMatch, идемпотентна, freshState содержит duel', () => {
  assert.equal(SAVE_VERSION, 12);
  const v10 = { version: 10, coins: 5, stats: { correct: 1, total: 2 } };
  const s = migrate(v10);
  assert.equal(s.version, 12);
  assert.deepEqual(s.duel, { unlocked: 1, wins: 0, losses: 0, draws: 0, lastMatch: null, activeMatch: null });
  assert.equal(s.coins, 5, 'прочие поля не тронуты');
  assert.deepEqual(s.stats, { correct: 1, total: 2 });
  const s2 = migrate(s); // повторный прогон идемпотентен
  assert.equal(s2.version, 12);
  assert.deepEqual(s2.duel, s.duel);
  assert.deepEqual(freshState().duel, { unlocked: 1, wins: 0, losses: 0, draws: 0, lastMatch: null, activeMatch: null });
  const s3 = migrate({ version: 1 }); // старый save проходит всю цепочку до 12
  assert.equal(s3.version, 12);
  assert.ok(s3.duel && s3.duel.unlocked === 1 && s3.duel.activeMatch === null);
});

test('duel save: существующий прогресс дуэлей переживает миграцию; recordMatchResult поверх мигрированного state', () => {
  const lastMatch = { botId: 'bot_bank', difficultyId: 'hard', winner: 'player', sectorsWon: { player: 3, bot: 0 }, at: 42 };
  const v10 = { version: 10, duel: { unlocked: 3, wins: 5, losses: 2, draws: 1, lastMatch } };
  const s = migrate(v10);
  assert.deepEqual(s.duel, { ...v10.duel, activeMatch: null }, 'duel сохранён, добавлен только activeMatch');
  const p = duelProgress(s);
  assert.equal(p.unlocked, 3);
  assert.equal(p.wins, 5);
  assert.deepEqual(p.lastMatch, lastMatch);
  const d = recordMatchResult(s, { winner: 'player', sectorsWon: { player: 2, bot: 0 } }, { botId: 'bot_bank', difficultyId: 'hard', level: 3 }, 99);
  assert.equal(d.wins, 6);
  assert.equal(d.unlocked, 3, 'cap 3');
  assert.equal(d.lastMatch.at, 99);
});

/* ===== Баланс (модуль 5): симуляция матчей на реальном контенте, сидированный rng ===== */
import { readFileSync } from 'node:fs';
import path from 'node:path';

const ROOT_D = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const duelJsSrc = readFileSync(path.join(ROOT_D, 'content/duel.js'), 'utf8');
const winD = {};
new Function('window', duelJsSrc)(winD);
const REAL = winD.__DUEL__;

function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function simMatch(diffId, skill, rng) {
  const m = createMatch(REAL, REAL.difficulties.find((d) => d.id === diffId).botId, diffId, { rng });
  while (!m.over) {
    for (;;) {
      const i = m.player.hand.findIndex((cid) => {
        const c = m.cardMap[cid];
        return c.cost <= m.energy.player && m.sectors[c.sector].player.length < DUEL_MAX_PER_SECTOR;
      });
      if (i < 0) break;
      const r = playCard(m, 'player', i);
      if (!r.ok) break;
      const q = r.question;
      answerPending(m, rng() < skill ? q.ok : (q.ok + 1) % q.a.length);
    }
    if (!endTurn(m).ok) break;
  }
  return m.result.winner;
}

function winRate(diffId, skill, seed, n = 120) {
  let w = 0;
  for (let i = 0; i < n; i++) if (simMatch(diffId, skill, mulberry32(seed + i * 7919)) === 'player') w++;
  return w / n;
}

test('duel balance: easy легче hard на всех skill, hard проходим даже при рандомных ответах (детерминированные сиды)', () => {
  const perfect = ['easy', 'medium', 'hard'].map((d) => winRate(d, 1, 1));
  assert.ok(perfect[0] >= 0.65, 'easy при идеальной игре: ' + perfect[0]);
  assert.ok(perfect[0] > perfect[2] && perfect[2] < 0.95, 'при идеальной игре easy > hard и hard не тривиален: ' + perfect.join(','));
  const mid = ['easy', 'medium', 'hard'].map((d) => winRate(d, 0.6, 2));
  assert.ok(mid[2] < 0.5, 'hard при skill 0.6 < 50%: ' + mid[2]);
  assert.ok(mid[0] > mid[2], 'при skill 0.6 easy > hard: ' + mid.join(','));
  // бот отвечает с вероятностью по сложности: easy < medium < hard (BOT_ANSWER_P × botSkill)
  // P2: игрок с рандомными ответами (4 варианта → угадывает ~25%): бот НЕ непобедим, винрейт в разумных пределах
  const rand = ['easy', 'medium', 'hard'].map((d) => winRate(d, 0.25, 3));
  assert.ok(rand[2] > 0 && rand[2] < 0.5, 'hard, рандомные ответы: 0 < винрейт < 0.5: ' + rand[2]);
  assert.ok(rand[0] > rand[2], 'при рандоме easy > hard: ' + rand.join(','));
  const m = createMatch(REAL, 'bot_bank', 'hard', { rng: mulberry32(5) });
  const chances = ['easy', 'medium', 'hard'].map((diff) => botAnswerChance(m, { diff }));
  assert.ok(chances[0] < chances[1] && chances[1] < chances[2], 'p ответа бота растёт: ' + chances.join(','));
});

test('duel save: миграция v11→v12 сохраняет activeMatch (mid-game матч не теряется)', () => {
  const active = { round: 3, phase: 'play', botId: 'bot_fisher', difficultyId: 'medium', rngState: { seed: 777, calls: 42 }, sectors: {}, log: [] };
  const v11 = { version: 11, coins: 9, duel: { unlocked: 2, wins: 1, losses: 0, draws: 0, lastMatch: { botId: 'bot_visher' }, activeMatch: active } };
  const s = migrate(v11);
  assert.equal(s.version, 12);
  assert.equal(s.coins, 9);
  assert.equal(s.duel.wins, 1);
  assert.deepEqual(s.duel.activeMatch, active, 'activeMatch пережил миграцию без изменений');
  assert.deepEqual(s.duel.lastMatch, { botId: 'bot_visher' });
});
