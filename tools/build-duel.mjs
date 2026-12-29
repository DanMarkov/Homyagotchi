#!/usr/bin/env node
/* content/duel.js — сборка данных режима «Кибердуэль» в window.__DUEL__.
   Источники: content/duel-cards.json (секторы/карты/боты/сложности/eventMap) + content/content.json (события → банк вопросов дуэли).
   Формат вопроса дуэли из события: { id: 'dq_'+ev.id, source: ev.id, sector, diff, q: ev.q, a: ev.a, ok: ev.ok, tip: ev.tip, xp: ev.xp||5 }.
   Валидация — validateDuelContent из src/core/duel.js; при ошибках сборка падает (CI не пропустит битый контент). */
import fs from 'node:fs';
import path from 'node:path';
import { validateDuelContent } from '../src/core/duel.js';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const cardsData = JSON.parse(fs.readFileSync(path.join(ROOT, 'content/duel-cards.json'), 'utf8'));
const content = JSON.parse(fs.readFileSync(path.join(ROOT, 'content/content.json'), 'utf8'));

// В банк вопросов дуэли идут только Q&A-события (с вариантами a/ok); spot-сцены — отдельный формат, их пропускаем.
const qaEvents = content.events.filter((e) => Array.isArray(e.a) && Number.isInteger(e.ok));
const eventIds = new Set(qaEvents.map((e) => e.id));
const questions = qaEvents.map((ev) => {
  const m = cardsData.eventMap[ev.id];
  if (!m) throw new Error('eventMap не покрывает Q&A-событие: ' + ev.id);
  return {
    id: 'dq_' + ev.id,
    source: ev.id,
    sector: m.sector,
    diff: m.diff,
    q: ev.q,
    a: ev.a,
    ok: ev.ok,
    tip: ev.tip,
    xp: ev.xp || 5
  };
});

const duel = {
  sectors: cardsData.sectors,
  cards: cardsData.cards,
  bots: cardsData.bots,
  difficulties: cardsData.difficulties,
  questions
};

const errs = validateDuelContent(duel, eventIds);
if (errs.length) {
  console.error('duel content validation FAILED:');
  errs.forEach((e) => console.error('  - ' + e));
  process.exit(1);
}

const out = 'window.__DUEL__ = ' + JSON.stringify(duel, null, 2) + ';\n';
fs.writeFileSync(path.join(ROOT, 'content/duel.js'), out);
console.log('content/duel-cards.json + content/content.json -> content/duel.js');
console.log('  cards:', duel.cards.length, '| bots:', duel.bots.length, '| difficulties:', duel.difficulties.length, '| questions:', questions.length);
