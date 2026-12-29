import { test } from 'node:test';
import assert from 'node:assert';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { validateDuelContent } from '../src/core/duel.js?v=70';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const CARDS_JSON = JSON.parse(readFileSync(path.join(ROOT, 'content/duel-cards.json'), 'utf8'));
const CONTENT = JSON.parse(readFileSync(path.join(ROOT, 'content/content.json'), 'utf8'));
// В банк вопросов дуэли идут только Q&A-события (с a/ok); spot-сцены — другой формат
const QA_EVENTS = CONTENT.events.filter((e) => Array.isArray(e.a) && Number.isInteger(e.ok));

test('duel content: реальный duel-cards.json валиден, 24 карты / 3 бота / 3 уровня, все Q&A-события в вопросах', () => {
  const eventIds = new Set(QA_EVENTS.map((e) => e.id));
  assert.deepEqual(Object.keys(CARDS_JSON.eventMap).sort(), QA_EVENTS.map((e) => e.id).sort(), 'eventMap покрывает ровно все Q&A-события');
  const LEVEL_DIFF = { 1: 'easy', 2: 'medium', 3: 'hard' }; // маппинг level 1-3 → diff, как в build-duel.mjs
  const questions = QA_EVENTS.map((ev) => {
    const m = CARDS_JSON.eventMap[ev.id];
    return { id: 'dq_' + ev.id, source: ev.id, sector: m.sector, level: m.level, diff: LEVEL_DIFF[m.level], q: ev.q, a: ev.a.concat([m.extra]), ok: ev.ok, tip: ev.tip, xp: ev.xp || 5 };
  });
  const duel = { sectors: CARDS_JSON.sectors, cards: CARDS_JSON.cards, bots: CARDS_JSON.bots, difficulties: CARDS_JSON.difficulties, questions };
  assert.deepEqual(validateDuelContent(duel, eventIds), []);
  duel.difficulties.forEach((df) => assert.deepEqual(df.energyCurve, [2, 3, 4, 4, 4, 4], 'energyCurve 2,3,4,4,4,4: ' + df.id));
  questions.forEach((q) => {
    assert.equal(q.a.length, 4, 'ровно 4 варианта: ' + q.id);
    assert.ok(q.ok >= 0 && q.ok < 4, 'ok в пределах 4 вариантов: ' + q.id);
    assert.equal(q.diff, LEVEL_DIFF[q.level], 'level→diff маппинг: ' + q.id);
  });
  Object.values(CARDS_JSON.eventMap).forEach((m) => {
    assert.ok(Number.isInteger(m.level) && m.level >= 1 && m.level <= 3, 'eventMap level 1..3');
    assert.ok(typeof m.extra === 'string' && m.extra.trim().length > 0, 'eventMap extra (4-й вариант)');
  });
  assert.equal(duel.cards.length, 24);
  assert.equal(duel.bots.length, 3);
  assert.equal(duel.difficulties.length, 3);
  assert.equal(questions.length, QA_EVENTS.length, 'все Q&A-события сконвертированы в вопросы');
  for (const s of ['social', 'money', 'device']) assert.equal(duel.cards.filter((c) => c.sector === s).length, 8, 'сектор ' + s + ': 8 карт');
  const kinds = new Set(duel.cards.map((c) => (c.ability || {}).kind));
  for (const k of kinds) {
    assert.ok(['none', 'blockFirstEnemy', 'buffAlliesSector', 'weakenStrongestEnemy', 'nextEnemyMinus1', 'reviveLastDestroyed', 'rampPerRound', 'drainStrongestEnemy'].includes(k), k);
  }
  const ids = new Set(duel.cards.map((c) => c.id));
  duel.bots.forEach((b) => b.deck.forEach((cid) => assert.ok(ids.has(cid), b.id + ': ' + cid)));
  duel.difficulties.forEach((d, i) => {
    assert.equal(d.level, i + 1);
    assert.ok(duel.bots.some((b) => b.id === d.botId));
  });
});

test('duel content: content/duel.js синхронен сборке (window.__DUEL__), как в браузере', () => {
  const js = readFileSync(path.join(ROOT, 'content/duel.js'), 'utf8');
  const win = {};
  new Function('window', js)(win);
  assert.ok(win.__DUEL__ && Array.isArray(win.__DUEL__.cards), '__DUEL__ загружен');
  assert.equal(win.__DUEL__.cards.length, CARDS_JSON.cards.length);
  assert.equal(win.__DUEL__.questions.length, QA_EVENTS.length);
  assert.equal(win.__DUEL__.questions[0].source, QA_EVENTS[0].id);
  assert.equal(win.__DUEL__.questions[0].a.length, 4, '4 варианта ответа в собранном duel.js');
  assert.deepEqual(win.__DUEL__.questions[0].a.slice(0, 3), QA_EVENTS[0].a, 'первые 3 варианта — как в событии');
  assert.equal(win.__DUEL__.questions[0].a[3], CARDS_JSON.eventMap[QA_EVENTS[0].id].extra, '4-й вариант — extra из eventMap');
  win.__DUEL__.questions.forEach((q) => {
    assert.equal(q.a.length, 4, 'в duel.js 4 варианта: ' + q.id);
    assert.equal(q.diff, { 1: 'easy', 2: 'medium', 3: 'hard' }[q.level], 'level→diff в duel.js: ' + q.id);
  });
  win.__DUEL__.difficulties.forEach((df) => assert.deepEqual(df.energyCurve, [2, 3, 4, 4, 4, 4], 'energyCurve в duel.js: ' + df.id));
  assert.equal(win.__DUEL__.questions[0].ok, QA_EVENTS[0].ok, 'ok как в событии');
  const build = readFileSync(path.join(ROOT, 'tools/build-duel.mjs'), 'utf8');
  assert.ok(build.includes('content/duel-cards.json') && build.includes('__DUEL__'), 'build-duel.mjs знает пару');
});
