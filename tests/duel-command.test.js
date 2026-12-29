import { test } from 'node:test';
import assert from 'node:assert';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import {
  DUEL_MAX_PER_SECTOR,
  createMatch, playCard, answerPending, endTurn, duelCommand, replayMatch, serializeMatch
} from '../src/core/duel.js?v=70';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const duelJs = readFileSync(path.join(ROOT, 'content/duel.js'), 'utf8');
const win = {};
new Function('window', duelJs)(win);
const REAL = win.__DUEL__;

/* скрипт «играем все доступные карты с верными ответами, затем endTurn, пока матч не кончится»;
   useCmd=false — прямые вызовы движка, true — только duelCommand; возвращает список команд */
function runScript(m, useCmd) {
  const cmds = [];
  let guard = 0;
  while (!m.over && guard++ < 60) {
    for (;;) {
      const i = m.player.hand.findIndex((cid) => {
        const c = m.cardMap[cid];
        return c.cost <= m.energy.player && m.sectors[c.sector].player.length < DUEL_MAX_PER_SECTOR;
      });
      if (i < 0) break;
      const r = useCmd ? duelCommand(m, { type: 'play', side: 'player', handIdx: i }) : playCard(m, 'player', i);
      if (!r.ok) break;
      cmds.push({ t: 'play', side: 'player', handIdx: i });
      const q = m.pending.question;
      if (useCmd) duelCommand(m, { type: 'answer', idx: q.ok }); else answerPending(m, q.ok);
      cmds.push({ t: 'answer', idx: q.ok });
    }
    const e = useCmd ? duelCommand(m, { type: 'endTurn' }) : endTurn(m);
    if (!e.ok) break;
    cmds.push({ t: 'endTurn' });
  }
  return cmds;
}

/* ===== 1) duelCommand — тонкая обёртка: тот же матч при том же seed, что и прямые вызовы ===== */
test('command: duelCommand делегирует play/answer/endTurn — идентичные лог/результат/rngState при том же seed', () => {
  const SEED = 777;
  const mA = createMatch(REAL, 'bot_bank', 'hard', { seed: SEED });
  const cmdsA = runScript(mA, false); // эталон: прямые вызовы
  const mB = createMatch(REAL, 'bot_bank', 'hard', { seed: SEED });
  const cmdsB = runScript(mB, true); // через duelCommand
  assert.deepEqual(cmdsB, cmdsA, 'скрипты команд совпадают');
  assert.ok(mA.over && mB.over, 'оба матча завершены');
  assert.deepEqual(mB.log, mA.log, 'лог идентичен (ходы игрока и бота)');
  assert.deepEqual(mB.result, mA.result, 'результат идентичен');
  assert.deepEqual(mB.rngState, mA.rngState, 'rngState идентичен');
  assert.deepEqual(serializeMatch(mB), serializeMatch(mA), 'сериализованные матчи идентичны');
  // replayMatch теперь тоже идёт через duelCommand и сходится с эталоном
  const mC = replayMatch(REAL, 'bot_bank', 'hard', SEED, cmdsA);
  assert.deepEqual(mC.log, mA.log, 'replay: тот же трейс');
  assert.deepEqual(mC.result, mA.result, 'replay: тот же результат');
  assert.deepEqual(mC.rngState, mA.rngState);
});

/* ===== 2) возвращает ТОЛЬКО новые события из match.log ===== */
test('command: результат содержит log = только новые записи match.log за эту команду', () => {
  const m = createMatch(REAL, 'bot_visher', 'easy', { seed: 42 });
  const L0 = m.log.length;
  const i = m.player.hand.findIndex((cid) => m.cardMap[cid].cost <= m.energy.player);
  assert.ok(i >= 0, 'есть доступная карта');
  const r1 = duelCommand(m, { type: 'play', side: 'player', handIdx: i });
  assert.ok(r1.ok);
  assert.ok(r1.inst && r1.question, 'проброс inst/question как у playCard');
  assert.deepEqual(r1.log, m.log.slice(L0), 'log после play = хвост match.log');
  assert.ok(r1.log.some((e) => e.t === 'play' && e.side === 'player'));
  const L1 = m.log.length;
  assert.ok(L1 > L0);
  const r2 = duelCommand(m, { type: 'answer', idx: m.pending.question.ok });
  assert.ok(r2.ok && r2.correct);
  assert.deepEqual(r2.log, m.log.slice(L1), 'log после answer = новый хвост');
  assert.ok(r2.log.some((e) => e.t === 'answer'));
  assert.ok(r2.log.every((e) => !r1.log.includes(e)), 'в answer-команде нет старых событий play');
  assert.ok(Array.isArray(r2.events) && r2.events.some((e) => e.t === 'theory'), 'events способности на месте');
  assert.equal(typeof r2.tip, 'string');
});

/* ===== 3) невалидные команды не трогают матч ===== */
test('command: unknown/невалидная команда — ok:false, log:[], match.log не растёт', () => {
  const m = createMatch(REAL, 'bot_visher', 'easy', { seed: 9 });
  const L = m.log.length;
  const bad1 = duelCommand(m, { type: 'surrender' }); // пока не поддерживается
  assert.equal(bad1.ok, false);
  assert.equal(bad1.error, 'unknown-command');
  assert.deepEqual(bad1.log, []);
  assert.equal(duelCommand(m, null).ok, false);
  assert.equal(duelCommand(m, null).error, 'no-command');
  assert.equal(duelCommand(m, {}).error, 'unknown-command');
  assert.equal(m.log.length, L, 'лог не изменился');
  // play в фазе question отклоняется движком без новых записей
  const i = m.player.hand.findIndex((cid) => m.cardMap[cid].cost <= m.energy.player);
  const r0 = duelCommand(m, { type: 'play', side: 'player', handIdx: i });
  assert.ok(r0.ok);
  const L2 = m.log.length;
  const r = duelCommand(m, { type: 'play', side: 'player', handIdx: 0 });
  assert.equal(r.ok, false);
  assert.equal(r.error, 'phase');
  assert.deepEqual(r.log, []);
  assert.equal(m.log.length, L2, 'неудачная команда не пишет в лог');
});

/* ===== 4) бот ходит ТОЛЬКО через duelCommand ===== */
test('command: botTakeTurn и replayMatch без прямых вызовов; бот-события попадают в log команды endTurn', () => {
  const src = readFileSync(path.join(ROOT, 'src/core/duel.js'), 'utf8');
  const botBody = src.slice(src.indexOf('export function botTakeTurn'), src.indexOf('export function endTurn'));
  assert.ok(botBody.includes('duelCommand('), 'botTakeTurn вызывает duelCommand');
  assert.ok(!/\bplayCard\s*\(/.test(botBody) && !/\banswerPending\s*\(/.test(botBody), 'в botTakeTurn нет прямых вызовов движка');
  const rpBody = src.slice(src.indexOf('export function replayMatch'), src.indexOf('export function cardOf'));
  assert.ok(rpBody.includes('duelCommand(') && !/\bplayCard\s*\(/.test(rpBody) && !/\banswerPending\s*\(/.test(rpBody) && !/\bendTurn\s*\(/.test(rpBody), 'replayMatch — только через duelCommand');
  // поведение: endTurn-команда возвращает bot-результат и пишет ходы бота в log
  const m = createMatch(REAL, 'bot_fisher', 'easy', { seed: 5 });
  runScript(m, true); // полный матч только командами
  assert.ok(m.over);
  assert.ok(m.log.some((e) => e.t === 'play' && e.side === 'bot'), 'в трейсе есть ходы бота');
  assert.ok(m.log.some((e) => e.t === 'answer' && e.side === 'bot'), 'в трейсе есть ответы бота');
  assert.ok(m.log.some((e) => e.t === 'round') && m.log.some((e) => e.t === 'result'), 'раунды и финал в трейсе');
});
