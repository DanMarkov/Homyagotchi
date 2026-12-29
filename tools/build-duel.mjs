#!/usr/bin/env node
/* content/duel.js — сборка данных режима «Кибердуэль» в window.__DUEL__.
   Источники: content/duel-cards.json (секторы/карты/боты/сложности/eventMap) + content/content.json (события → банк вопросов дуэли).
   Формат вопроса дуэли из события: { id: 'dq_'+ev.id, source: ev.id, sector, level, diff: LEVEL_DIFF[level], q: ev.q, a: [...ev.a, extra] (4 варианта), ok: ev.ok, tip: ev.tip, xp: ev.xp||5 }.
   level 1-3 из eventMap маппится на diff easy/medium/hard; 4-й вариант (дистрактор) — поле extra в eventMap.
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
// маппинг level 1-3 → diff (как в «Кванте»: level 1-3, у нас diff easy/medium/hard)
const LEVEL_DIFF = { 1: 'easy', 2: 'medium', 3: 'hard' };
const questions = qaEvents.map((ev) => {
  const m = cardsData.eventMap[ev.id];
  if (!m) throw new Error('eventMap не покрывает Q&A-событие: ' + ev.id);
  if (!Number.isInteger(m.level) || !LEVEL_DIFF[m.level]) throw new Error('eventMap: level 1..3 для ' + ev.id);
  if (typeof m.extra !== 'string' || !m.extra.trim()) throw new Error('eventMap: нет extra (4-й вариант ответа) для ' + ev.id);
  return {
    id: 'dq_' + ev.id,
    source: ev.id,
    sector: m.sector,
    level: m.level,
    diff: LEVEL_DIFF[m.level],
    q: ev.q,
    a: ev.a.concat([m.extra]), // 4 варианта: 3 из события + дистрактор из данных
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
