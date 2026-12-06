import { test } from 'node:test';
import assert from 'node:assert';
import { readFileSync } from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const CONTENT = JSON.parse(readFileSync(path.join(ROOT, 'content/content.json'), 'utf8'));

const isSec = (e) => /SECURITY/i.test(e.cat || '');

test('МОДУЛЬ 1: в категории SECURITY ровно 15 событий, каждое по формату id/q/a[3]/ok/tip/xp/aud', () => {
  const sec = CONTENT.events.filter(isSec);
  assert.equal(sec.length, 15, 'security-событий должно быть 15 (счётчик «X из 15»)');
  for (const e of sec) {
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
  assert.equal(securityEvents(CONTENT.events).length, 15);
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
