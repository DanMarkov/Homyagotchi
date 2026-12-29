/* ===== P0 «quantum-align»: сериализуемый матч, seeded RNG, replay, tie-break ===== */
import { test } from 'node:test';
import assert from 'node:assert';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import {
  DUEL_SECTORS, DUEL_MAX_PER_SECTOR,
  duelRngStep, newDuelSeed, createMatch, playCard, answerPending, endTurn,
  matchResult, serializeMatch, hydrateMatch, replayMatch
} from '../src/core/duel.js?v=71';
import { migrate, freshState, save, load, SAVE_VERSION } from '../src/core/store.js?v=71';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const duelJs = readFileSync(path.join(ROOT, 'content/duel.js'), 'utf8');
const win = {};
new Function('window', duelJs)(win);
const REAL = win.__DUEL__;

/* ----- минимальный фиксстурный контент для tie-break ----- */
function miniContent() {
  const cards = [
    { id: 'a3', sector: 'social', name: 'A3', emoji: '🅰️', cost: 1, power: 3, type: 'defense', ability: { kind: 'none' } },
    { id: 'b1', sector: 'social', name: 'B1', emoji: '🅱️', cost: 1, power: 1, type: 'defense', ability: { kind: 'none' } },
    { id: 'm5', sector: 'money', name: 'M5', emoji: '💵', cost: 1, power: 5, type: 'attack', ability: { kind: 'none' } },
    { id: 'm2', sector: 'money', name: 'M2', emoji: '💸', cost: 1, power: 2, type: 'attack', ability: { kind: 'none' } },
    { id: 'd1', sector: 'device', name: 'D1', emoji: '📱', cost: 1, power: 1, type: 'defense', ability: { kind: 'none' } },
    { id: 'd4', sector: 'device', name: 'D4', emoji: '💻', cost: 1, power: 4, type: 'defense', ability: { kind: 'none' } }
  ];
  const q = (id, sector) => ({ id, sector, diff: 'easy', q: 'Q' + id, a: ['да', 'нет'], ok: 0, tip: 'T' + id, source: 'ev_x' });
  return {
    sectors: DUEL_SECTORS.map((id) => ({ id, emoji: '❓' })),
    cards,
    bots: [{ id: 'botX', name: 'X', emoji: '🤖', rule: 'spamCheap', blurb: '', deck: cards.map((c) => c.id) }],
    difficulties: [{ id: 'easy', level: 1, name: 'E', botId: 'botX', botSkill: 1, questionMix: { easy: 1, medium: 0, hard: 0 }, energyCurve: [2, 3, 4, 4, 4, 4], reward: { xp: 10, coins: 5 } }],
    questions: [q('q1', 'social'), q('q2', 'money'), q('q3', 'device'), q('q4', 'social')]
  };
}
const inst = (uid, cardId, side, sector, status = 'hypothesis') =>
  ({ uid, cardId, side, sector, status, enteredRound: 1, bonus: 0, minusOnEnter: 0, abilityUsed: false });

/* ===== 1) seeded RNG: детерминизм и сериализуемость состояния ===== */
test('serialize: duelRngStep — детерминированный по {seed,calls}, переживает JSON-roundtrip', () => {
  const a = { seed: 42, calls: 0 };
  const b = { seed: 42, calls: 0 };
  const seqA = [], seqB = [];
  for (let i = 0; i < 20; i++) { seqA.push(duelRngStep(a)); seqB.push(duelRngStep(b)); }
  assert.deepEqual(seqA, seqB, 'один seed → одна последовательность');
  assert.ok(seqA.every((v) => v >= 0 && v < 1));
  // roundtrip состояния mid-sequence: следующие значения те же
  const a2 = { seed: 42, calls: 0 };
  for (let i = 0; i < 20; i++) duelRngStep(a2);
  const viaJson = duelRngStep(JSON.parse(JSON.stringify(a2)));
  const direct = duelRngStep(a2);
  assert.equal(viaJson, direct, 'roundtrip не ломает последовательность');
  assert.notEqual(duelRngStep({ seed: 43, calls: 0 }), duelRngStep({ seed: 42, calls: 0 }), 'другой seed → другая последовательность');
  const s = newDuelSeed();
  assert.ok(Number.isInteger(s) && s >= 0 && s < 0x100000000);
});

/* ===== 2) матч сериализуется в чистый JSON (без content/cardMap/bot/rng) ===== */
test('serialize: JSON.stringify(match) — чистое состояние, без ссылок движка', () => {
  const m = createMatch(REAL, 'bot_visher', 'easy', { seed: 1234 });
  assert.equal(m.rngState.seed, 1234);
  assert.ok(Number.isInteger(m.rngState.calls) && m.rngState.calls > 0, 'rng потрачен на перемешивание колод при старте');
  const snap = serializeMatch(m);
  const json = JSON.stringify(snap);
  assert.ok(!json.includes('"cardMap"') && !json.includes('"content"'), 'нет дублей контента');
  assert.equal(typeof snap.rng, 'undefined', 'функция rng не сериализуется');
  assert.deepEqual(snap.botId, 'bot_visher');
  assert.deepEqual(snap.rngState, m.rngState);
  // hydrate восстанавливает ссылки и продолжает тот же rng
  const m2 = hydrateMatch(JSON.parse(JSON.stringify(snap)), REAL);
  assert.equal(m2.cardMap['soc_private'].name, REAL.cards.find((c) => c.id === 'soc_private').name);
  assert.equal(m2.bot.id, 'bot_visher');
  assert.equal(m2.difficulty.id, 'easy');
  assert.equal(typeof m2.rng, 'function');
  const expectNext = duelRngStep({ seed: 1234, calls: snap.rngState.calls });
  assert.equal(m2.rng(), expectNext, 'rng после hydrate продолжает с того же места');
});

/* ===== 3) JSON-roundtrip матча mid-game + replay из seed = тот же результат ===== */
test('serialize: roundtrip mid-game и replayMatch(seed, commands) дают идентичный матч', () => {
  const SEED = 20260101;
  // скрипт команд: играем все доступные карты, отвечаем верно, завершаем ход — до конца матча
  const genCommands = (m) => {
    const cmds = [];
    while (!m.over) {
      for (;;) {
        const i = m.player.hand.findIndex((cid) => {
          const c = m.cardMap[cid];
          return c.cost <= m.energy.player && m.sectors[c.sector].player.length < DUEL_MAX_PER_SECTOR;
        });
        if (i < 0) break;
        const r = playCard(m, 'player', i);
        if (!r.ok) break;
        cmds.push({ t: 'play', side: 'player', handIdx: i });
        const q = m.pending.question;
        answerPending(m, q.ok);
        cmds.push({ t: 'answer', idx: q.ok });
      }
      if (!endTurn(m).ok) break;
      cmds.push({ t: 'endTurn' });
    }
    return cmds;
  };
  // A: эталон — один прогон с seed
  const mA = createMatch(REAL, 'bot_fisher', 'medium', { seed: SEED });
  const cmds = genCommands(mA);
  assert.ok(mA.over && mA.result);
  // B: roundtrip на середине — применяем половину команд, сериализуем, гидратируем, доигрываем
  const mB = createMatch(REAL, 'bot_fisher', 'medium', { seed: SEED });
  const half = Math.floor(cmds.length / 2);
  const apply = (m, list) => {
    for (const c of list) {
      if (c.t === 'play') playCard(m, c.side || 'player', c.handIdx);
      else if (c.t === 'answer') answerPending(m, c.idx);
      else if (c.t === 'endTurn') endTurn(m);
    }
  };
  apply(mB, cmds.slice(0, half));
  const snap = serializeMatch(mB);
  const mB2 = hydrateMatch(JSON.parse(JSON.stringify(snap)), REAL);
  apply(mB2, cmds.slice(half));
  // C: replay из seed + полного списка команд
  const mC = replayMatch(REAL, 'bot_fisher', 'medium', SEED, cmds);
  assert.equal(mB2.result.winner, mA.result.winner, 'roundtrip: тот же победитель');
  assert.equal(mB2.log.length, mA.log.length, 'roundtrip: тот же трейс');
  assert.equal(mB2.rngState.calls, mA.rngState.calls, 'roundtrip: rng на том же месте');
  assert.equal(mC.result.winner, mA.result.winner, 'replay: тот же победитель');
  assert.equal(mC.log.length, mA.log.length, 'replay: тот же трейс');
  assert.deepEqual(mC.result.detail, mA.result.detail, 'replay: те же силы секторов');
});

/* ===== 4) roundtrip прямо в состоянии «вопрос открыт» (pending) ===== */
test('serialize: hydrate с открытым вопросом — можно ответить и продолжить', () => {
  const m = createMatch(REAL, 'bot_visher', 'easy', { seed: 555 });
  const i = m.player.hand.findIndex((cid) => m.cardMap[cid].cost <= m.energy.player);
  const r = playCard(m, 'player', i);
  assert.equal(m.phase, 'question');
  const qid = m.pending.question.id;
  const uid = m.pending.uid;
  const m2 = hydrateMatch(serializeMatch(m), REAL);
  assert.equal(m2.phase, 'question');
  assert.equal(m2.pending.question.id, qid);
  const res = answerPending(m2, m2.pending.question.ok);
  assert.ok(res.ok && res.correct);
  assert.equal(m2.phase, 'play');
  let found = null;
  for (const s of DUEL_SECTORS) for (const c of m2.sectors[s].player) if (c.uid === uid) found = c;
  assert.ok(found && found.status === 'theory', 'после hydrate верный ответ даёт теорию');
});

/* ===== 5) tie-break: равенство секторов → суммарная сила; ничья при равных суммах ===== */
test('tie-break: равные сектора → победитель по total, иначе draw; большее число секторов важнее total', () => {
  const C = miniContent();
  // кейс 1: 1-1 сектор, total 3 vs 6 → bot
  let m = createMatch(C, 'botX', 'easy', { seed: 1 });
  m.sectors.social.player.push(inst(1, 'a3', 'player', 'social'));
  m.sectors.social.bot.push(inst(2, 'b1', 'bot', 'social'));
  m.sectors.money.bot.push(inst(3, 'm5', 'bot', 'money'));
  let r = matchResult(m);
  assert.equal(r.sectorsWon.player, 1);
  assert.equal(r.sectorsWon.bot, 1);
  assert.deepEqual(r.total, { player: 3, bot: 6 });
  assert.equal(r.winner, 'bot', 'при равных секторах побеждает большая суммарная сила');
  // кейс 2: 1-1 сектор, total 3 vs 3 → draw
  m = createMatch(C, 'botX', 'easy', { seed: 1 });
  m.sectors.social.player.push(inst(1, 'a3', 'player', 'social'));
  m.sectors.social.bot.push(inst(2, 'b1', 'bot', 'social'));
  m.sectors.money.bot.push(inst(3, 'm2', 'bot', 'money'));
  m.sectors.money.player.push(inst(4, 'd1', 'player', 'money')); // power 1 → money: 1 vs 2, bot; social player; total 4 vs 3? нет: player 3+1=4, bot 1+2=3
  r = matchResult(m);
  assert.equal(r.winner, 'player', 'total 4 > 3 при 1-1 секторов');
  // кейс 3: полная ничья
  m = createMatch(C, 'botX', 'easy', { seed: 1 });
  m.sectors.social.player.push(inst(1, 'b1', 'player', 'social'));
  m.sectors.social.bot.push(inst(2, 'b1', 'bot', 'social'));
  r = matchResult(m);
  assert.equal(r.winner, 'draw');
  // кейс 4: 2-0 секторов побеждает, даже если total меньше
  m = createMatch(C, 'botX', 'easy', { seed: 1 });
  m.sectors.social.player.push(inst(1, 'b1', 'player', 'social'));
  m.sectors.money.player.push(inst(2, 'b1', 'player', 'money'));
  m.sectors.device.bot.push(inst(3, 'd4', 'bot', 'device'));
  r = matchResult(m);
  assert.equal(r.sectorsWon.player, 2);
  assert.equal(r.total.player, 2);
  assert.equal(r.total.bot, 4);
  assert.equal(r.winner, 'player', 'секторы важнее суммарной силы');
});

/* ===== 6) save/load: activeMatch переживает запись в localStorage и миграции ===== */
test('save/load: activeMatch в localStorage roundtrip + миграция старых версий не теряет данные', () => {
  assert.equal(SAVE_VERSION, 12);
  const m = {};
  globalThis.localStorage = {
    _m: {},
    getItem(k) { return k in this._m ? this._m[k] : null; },
    setItem(k, v) { this._m[k] = String(v); },
    removeItem(k) { delete this._m[k]; }
  };
  const s = freshState();
  s.duel.activeMatch = { round: 2, phase: 'question', botId: 'bot_bank', difficultyId: 'hard', rngState: { seed: 999, calls: 7 }, pending: { question: { id: 'dq_x', a: ['a', 'b'], ok: 1 } }, sectors: {}, log: [] };
  save(s);
  const loaded = load();
  assert.equal(loaded.version, 12);
  assert.deepEqual(loaded.duel.activeMatch, s.duel.activeMatch, 'activeMatch пережил save/load');
  // старый save v11 с прогрессом дуэлей мигрирует до v12 без потерь
  const old = { version: 11, coins: 77, stats: { correct: 3, total: 5 }, duel: { unlocked: 3, wins: 4, losses: 1, draws: 2, lastMatch: { winner: 'player' } } };
  const mig = migrate(JSON.parse(JSON.stringify(old)));
  assert.equal(mig.version, 12);
  assert.equal(mig.coins, 77);
  assert.deepEqual(mig.stats, { correct: 3, total: 5 });
  assert.equal(mig.duel.wins, 4);
  assert.equal(mig.duel.unlocked, 3);
  assert.deepEqual(mig.duel.lastMatch, { winner: 'player' });
  assert.equal(mig.duel.activeMatch, null);
});
