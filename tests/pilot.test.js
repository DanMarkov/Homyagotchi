import { test } from 'node:test';
import assert from 'node:assert';
import { readFileSync } from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const CONTENT = JSON.parse(readFileSync(path.join(ROOT, 'content/content.json'), 'utf8'));

const isSec = (e) => /SECURITY/i.test(e.cat || '');

test('МОДУЛЬ 1: в категории SECURITY ровно 15 событий, каждое по формату id/q/a[3]/ok/tip/xp/aud', () => {
  const sec = CONTENT.events.filter(isSec);
  assert.equal(sec.filter((e) => e.type !== 'spot').length, 15, 'классических (не spot) security-событий 15');
  assert.equal(sec.filter((e) => e.type === 'spot').length, 3, 'плюс 3 spot-сцены');
  const classic = sec.filter((e) => e.type !== 'spot');
  assert.equal(classic.length + 3, sec.length);
  for (const e of classic) {
    assert.ok(e.id && e.id.startsWith('ev_'), 'id: ' + e.id);
    assert.ok(typeof e.q === 'string' && e.q.length > 10, e.id + ': q');
    assert.ok(Array.isArray(e.a) && e.a.length === 3, e.id + ': a[3]');
    assert.ok(Number.isInteger(e.ok) && e.ok >= 0 && e.ok < 3, e.id + ': ok в [0..2]');
    assert.ok(typeof e.tip === 'string' && e.tip.length > 10, e.id + ': tip');
    assert.equal(e.xp, 5, e.id + ': xp=5');
    assert.ok(Array.isArray(e.aud) && e.aud.includes('student'), e.id + ': aud должен включать student');
  }
});

test('МОДУЛЬ 1: три новых «соцсети»-события на месте; ev_mama_new_number теперь со student', () => {
  for (const id of ['ev_friend_hacked', 'ev_fake_profile', 'ev_new_number_msg']) {
    const e = CONTENT.events.find((x) => x.id === id);
    assert.ok(e, id + ' существует');
    assert.ok(isSec(e), id + ' в SECURITY');
    assert.ok(e.aud.includes('student'), id + ' aud student');
  }
  const mama = CONTENT.events.find((x) => x.id === 'ev_mama_new_number');
  assert.ok(mama.aud.includes('student'), 'ev_mama_new_number.aud включает student');
});

test('МОДУЛЬ 1: собранный content/content.js синхронен с content.json', () => {
  const w = {};
  new Function('window', readFileSync(path.join(ROOT, 'content/content.js'), 'utf8'))(w);
  assert.deepEqual(w.__CONTENT__, CONTENT);
});

/* ===== МОДУЛЬ 2: счётчик «Сценарии: X из 15» ===== */
import { isSecurityEvent, securityEvents, recordSeenEvent, seenSecurityCount } from '../src/core/game.js';
import { migrate, freshState, SAVE_VERSION } from '../src/core/store.js';

test('МОДУЛЬ 2: securityEvents считает 15, isSecurityEvent по cat', () => {
  assert.equal(securityEvents(CONTENT.events).length, 18); // 15 классических + 3 spot
  assert.equal(isSecurityEvent({ cat: 'shield SECURITY' }), true);
  assert.equal(isSecurityEvent({ cat: 'heart PSYCHOLOGY' }), false);
  assert.equal(isSecurityEvent(null), false);
});

test('МОДУЛЬ 2: recordSeenEvent пишет только security, без дублей; seenSecurityCount считает уникальные', () => {
  const s = freshState();
  const sec = securityEvents(CONTENT.events);
  assert.equal(recordSeenEvent(s, sec[0]), true);
  assert.equal(recordSeenEvent(s, sec[0]), false, 'дубль не пишется');
  assert.equal(recordSeenEvent(s, { id: 'ev_procrastination', cat: 'check HABITS' }), false, 'не-security игнорируется');
  assert.equal(recordSeenEvent(s, null), false);
  assert.deepEqual(s.seenEvents, [sec[0].id]);
  recordSeenEvent(s, sec[1]);
  recordSeenEvent(s, sec[2]);
  assert.equal(seenSecurityCount(s, CONTENT.events), 3);
  // чужой id не из контента не считается
  s.seenEvents.push('ev_unknown');
  assert.equal(seenSecurityCount(s, CONTENT.events), 3);
});

test('МОДУЛЬ 2: миграция v4→v5 добавляет seenEvents', () => {
  const s = migrate({ version: 4, coins: 5 });
  assert.equal(s.version, SAVE_VERSION);
  assert.ok(SAVE_VERSION >= 5);
  assert.deepEqual(s.seenEvents, []);
  assert.equal(s.coins, 5);
});

/* ===== МОДУЛЬ 3: pre/post-тест «Проверь себя» ===== */
import { quizPct, quizModeFor } from '../src/core/game.js';

test('МОДУЛЬ 3: в content.json отдельный массив quiz — 10 вопросов, 5 мошеннических, формат id/scam/text', () => {
  assert.ok(Array.isArray(CONTENT.quiz), 'quiz — отдельный массив верхнего уровня');
  assert.equal(CONTENT.quiz.length, 10);
  assert.equal(CONTENT.quiz.filter((q) => q.scam).length, 5, 'ровно 5 scam из 10');
  for (const q of CONTENT.quiz) {
    assert.ok(q.id && q.id.startsWith('qz'), 'id: ' + q.id);
    assert.equal(typeof q.scam, 'boolean', q.id + ': scam boolean');
    assert.ok(typeof q.text === 'string' && q.text.length > 10, q.id + ': text');
  }
});

test('МОДУЛЬ 3: content.js синхронизирован с content.json (включая quiz)', () => {
  const w = {};
  new Function('window', readFileSync(path.join(ROOT, 'content/content.js'), 'utf8'))(w);
  assert.deepEqual(w.__CONTENT__.quiz, CONTENT.quiz);
});

test('МОДУЛЬ 3: quizPct — процент верных (ответ «scam» верен ⇔ q.scam)', () => {
  const items = CONTENT.quiz;
  const allRight = items.map((q) => (q.scam ? 'scam' : 'ok'));
  assert.equal(quizPct(allRight, items), 100);
  const allWrong = items.map((q) => (q.scam ? 'ok' : 'scam'));
  assert.equal(quizPct(allWrong, items), 0);
  const mixed = items.map((q, i) => (i < 6 ? (q.scam ? 'scam' : 'ok') : (q.scam ? 'ok' : 'scam')));
  assert.equal(quizPct(mixed, items), 60, '6 из 10 верно = 60%');
  assert.equal(quizPct([], []), 0, 'пустой тест = 0');
});

test('МОДУЛЬ 3: quizModeFor — pre → post → null', () => {
  assert.equal(quizModeFor({}), 'pre');
  assert.equal(quizModeFor({ quiz: { pre: null, post: null, postOffered: false } }), 'pre');
  assert.equal(quizModeFor({ quiz: { pre: { pct: 40, at: 1 }, post: null } }), 'post');
  assert.equal(quizModeFor({ quiz: { pre: { pct: 40 }, post: { pct: 60 } } }), null);
  assert.equal(quizModeFor(null), 'pre');
});

test('МОДУЛЬ 3: миграция v5→v6 добавляет quiz { pre, post, postOffered }', () => {
  const s = migrate({ version: 5, coins: 7 });
  assert.equal(s.version, SAVE_VERSION);
  assert.ok(SAVE_VERSION >= 6);
  assert.deepEqual(s.quiz, { pre: null, post: null, postOffered: false });
  assert.equal(s.coins, 7, 'прочие поля не тронуты');
});

/* ===== МОДУЛЬ 4: выгрузка результатов + «Код пилота» ===== */
import { buildExportText } from '../src/core/game.js';

test('МОДУЛЬ 4: миграция v6→v7 добавляет pilotCode', () => {
  const s = migrate({ version: 6, coins: 3 });
  assert.equal(s.version, SAVE_VERSION);
  assert.ok(SAVE_VERSION >= 7);
  assert.equal(s.pilotCode, '');
  assert.equal(s.coins, 3, 'прочие поля не тронуты');
});

test('МОДУЛЬ 4: buildExportText — полный вид (код, дата, сценарии X/15, pre→post (+N), рейтинг, streak/lvl)', () => {
  const s = freshState();
  s.pilotCode = 'BGU2027';
  const sec = securityEvents(CONTENT.events);
  s.seenEvents = sec.slice(0, 12).map((e) => e.id);
  s.quiz = { pre: { pct: 40, at: 1 }, post: { pct: 60, at: 2 }, postOffered: true };
  s.stats = { correct: 3, total: 4 }; // рейтинг = 75% из stats.correct/total
  s.streak = 5;
  s.lvl = 3;
  const txt = buildExportText(s, CONTENT.events, new Date(2025, 11, 6, 12, 0, 0).getTime());
  const lines = txt.split('\n');
  assert.equal(lines.length, 7);
  assert.equal(lines[0], '🐹 Хомягочи — результаты пилота');
  assert.equal(lines[1], 'Код пилота: BGU2027');
  assert.equal(lines[2], 'Дата: 06.12.2025');
  assert.equal(lines[3], 'Сценарии безопасности: 12/18');
  assert.equal(lines[4], 'Распознавание: 40% → 60% (+20)');
  assert.equal(lines[5], 'Рейтинг кибербезопасности: 75%');
  assert.equal(lines[6], 'Серия: 5 дн. · Уровень: 3');
});

test('МОДУЛЬ 4: buildExportText — без кода пилота, без тестов, без рейтинга', () => {
  const s = freshState(); // pilotCode '', quiz null, stats 0/0
  const txt = buildExportText(s, CONTENT.events, new Date(2025, 0, 2, 10, 0, 0).getTime());
  const lines = txt.split('\n');
  assert.equal(lines.length, 6);
  assert.ok(!txt.includes('Код пилота:'), 'без кода строка кода не выводится');
  assert.equal(lines[1], 'Дата: 02.01.2025');
  assert.equal(lines[2], 'Сценарии безопасности: 0/18');
  assert.ok(lines[3].length > 10, 'recog-net строка на месте');
  assert.ok(lines[4].includes('пока нет данных'), 'рейтинг без данных');
  assert.ok(lines[5].includes('Серия: 0 дн.') && lines[5].includes('Уровень: 1'));
});

test('МОДУЛЬ 4: buildExportText — только pre пройден (post ещё нет, стрелки нет)', () => {
  const s = freshState();
  s.quiz = { pre: { pct: 40, at: 1 }, post: null, postOffered: false };
  const txt = buildExportText(s, CONTENT.events);
  assert.ok(txt.includes('40%'));
  assert.ok(!txt.includes('→'), 'pre→post стрелки нет, пока post не пройден');
});
