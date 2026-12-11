import { test } from 'node:test';
import assert from 'node:assert';
import { migrate, freshState, SAVE_VERSION, load, save, wipe, SAVE_KEY, BACKUP_KEY } from '../src/core/store.js';

test('migrates v4 save to v5: seenEvents initialized, old data kept', () => {
  const s = migrate({ version: 4, coins: 9, seenEvents: ['ev_sms_package'] });
  assert.equal(s.version, SAVE_VERSION);
  assert.ok(SAVE_VERSION >= 5);
  assert.equal(s.coins, 9);
  assert.deepEqual(s.seenEvents, ['ev_sms_package']);
  assert.deepEqual(s.quiz, { pre: null, post: null, postOffered: false }); // v6 (модуль 3)
  const s2 = migrate({ version: 4 });
  assert.deepEqual(s2.seenEvents, []);
});

test('fresh state has version and defaults', () => {
  const s = freshState();
  assert.equal(s.version, SAVE_VERSION);
  assert.equal(s.health, 80);
  assert.deepEqual(s.owned, ['hat_none', 'wall_sky']);
  assert.equal(s.equipped.wall, 'wall_sky');
  assert.equal(s.satiety, 80);
  assert.deepEqual(s.fr, { boxes: {}, lessons: {}, delf: { sets: {} } });
  assert.deepEqual(s.seenEvents, []);
});

test('migrates v1 save (no version) to v3 with new fields', () => {
  const v1 = { health: 50, coins: 99, lastDay: 'x', habits: [{ id: 'a' }] };
  const s = migrate(v1);
  assert.equal(s.version, SAVE_VERSION);
  assert.ok(SAVE_VERSION >= 3);
  assert.equal(s.health, 50);
  assert.equal(s.coins, 99);
  assert.equal(s.frozenStreak, 0);
  assert.equal(s.dailyXp, 0);
  assert.deepEqual(s.lessons, {});
  assert.equal(s.mood, 70);
});

test('corrupt save falls back to defaults', () => {
  const s = migrate(undefined);
  assert.equal(s.version, SAVE_VERSION);
  assert.equal(s.coins, 30);
});

test('fresh state has article-alignment defaults (audience, rating stats, notifications)', () => {
  const s = freshState();
  assert.equal(s.audience, 'student');
  assert.deepEqual(s.stats, { correct: 0, total: 0 });
  assert.equal(s.notifications, false);
  assert.equal(s.onboarded, false);
});

test('old v2 save migrates with new default fields filled', () => {
  const s = migrate({ version: 2, health: 50 });
  assert.equal(s.audience, 'student');
  assert.deepEqual(s.stats, { correct: 0, total: 0 });
  assert.equal(s.notifications, false);
});

test('migrates v2 save: satiety init + wall_rose→wall_sky default + fr state (v4)', () => {
  const v2 = { version: 2, health: 50, coins: 10, owned: ['hat_none', 'wall_rose'], equipped: { hat: 'hat_none', wall: 'wall_rose' } };
  const s = migrate(v2);
  assert.equal(s.version, SAVE_VERSION);
  assert.ok(SAVE_VERSION >= 4);
  assert.equal(s.satiety, 80);
  assert.ok(s.satietyAt > 0);
  assert.ok(s.owned.includes('wall_sky'));
  assert.equal(s.equipped.wall, 'wall_sky');
  assert.deepEqual(s.fr, { boxes: {}, lessons: {}, delf: { sets: {} } });
  // если wall_sky уже куплены — не дублируем и не трогаем выбор
  const v2b = { version: 2, owned: ['hat_none', 'wall_rose', 'wall_mint'], equipped: { hat: 'hat_cap', wall: 'wall_mint' } };
  const s2 = migrate(v2b);
  assert.equal(s2.equipped.wall, 'wall_mint');
  assert.equal(s2.equipped.hat, 'hat_cap');
  assert.ok(!s2.owned.includes('wall_sky'));
});

test('migrates v3 save: fr boxes/lessons initialized, old data kept', () => {
  const v3 = { version: 3, coins: 42, fr: { boxes: { w_bonjour: { box: 2, nextReview: 123 } }, lessons: { l1_salutations: { done: true, mistakes: 1, at: 5 } } } };
  const s = migrate(v3);
  assert.equal(s.version, SAVE_VERSION);
  assert.equal(s.coins, 42);
  assert.deepEqual(s.fr.boxes.w_bonjour, { box: 2, nextReview: 123 });
  assert.equal(s.fr.lessons.l1_salutations.done, true);
  const v3b = { version: 3 };
  const s2 = migrate(v3b);
  assert.deepEqual(s2.fr, { boxes: {}, lessons: {}, delf: { sets: {} } });
});

test('save writes main + backup; load falls back to backup when main is corrupt', () => {
  const mem = {};
  global.localStorage = {
    getItem: (k) => (k in mem ? mem[k] : null),
    setItem: (k, v) => { mem[k] = String(v); },
    removeItem: (k) => { delete mem[k]; }
  };
  try {
    const s = freshState();
    s.coins = 77;
    save(s);
    assert.ok(mem[SAVE_KEY], 'main key written');
    assert.ok(mem[BACKUP_KEY], 'backup key written');
    // портим основной ключ — load должен взять бэкап и сохранить прогресс
    mem[SAVE_KEY] = '{broken json!!!';
    const loaded = load();
    assert.equal(loaded.coins, 77);
    assert.equal(loaded.version, SAVE_VERSION);
    // wipe чистит оба ключа
    wipe();
    assert.equal(mem[SAVE_KEY], undefined);
    assert.equal(mem[BACKUP_KEY], undefined);
  } finally {
    delete global.localStorage;
  }
});

test('migrates v7 save to v8: quiz results get byType breakdown, old {pct,at} preserved', () => {
  const s = migrate({ version: 7, quiz: { pre: { pct: 70, at: 42 }, post: null, postOffered: false } });
  assert.equal(s.version, SAVE_VERSION);
  assert.ok(SAVE_VERSION >= 8);
  assert.equal(s.quiz.pre.pct, 70);
  assert.equal(s.quiz.pre.at, 42);
  assert.deepEqual(s.quiz.pre.byType, { text: { c: 7, t: 10 }, spot: { c: 0, t: 0 } });
  assert.equal(s.quiz.post, null);
});

test('migrates v8 save to v9: lesson progress keys ":" → "/" (lessonKey), progress preserved', () => {
  const s = migrate({ version: 8, lessons: { 'sec_basics:phishing': 4, 'sec_basics:phishing:done': 1, 'sec_basics/social': 2 } });
  assert.equal(s.version, SAVE_VERSION);
  assert.ok(SAVE_VERSION >= 9);
  assert.equal(s.lessons['sec_basics/phishing'], 4, 'старый ключ сконвертирован, прогресс сохранён');
  assert.equal(s.lessons['sec_basics/phishing:done'], 1, 'done-флаг сохранён');
  assert.equal(s.lessons['sec_basics/social'], 2, 'новый формат не тронут');
  assert.ok(!('sec_basics:phishing' in s.lessons), 'старого ключа нет');
  // коллизия: оба формата есть → берём максимум
  const s2 = migrate({ version: 8, lessons: { 'sec_basics:passwords': 2, 'sec_basics/passwords': 3 } });
  assert.equal(s2.lessons['sec_basics/passwords'], 3);
});
