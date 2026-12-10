import { test } from 'node:test';
import assert from 'node:assert';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { isSpotEvent, spotAreas, spotKind, spotAnswer, isSecurityEvent } from '../src/core/game.js';
import { freshState } from '../src/core/store.js';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const CONTENT = JSON.parse(readFileSync(path.join(ROOT, 'content/content.json'), 'utf8'));

const SPOT_IDS = ['ev_spot_phishing_chat', 'ev_spot_fake_bank', 'ev_spot_friend_request'];

test('spot: 3 новых события type=spot в content.json, все SECURITY, aud со student, xp:5, intro есть', () => {
  const spots = CONTENT.events.filter((e) => e.type === 'spot');
  assert.deepEqual(spots.map((e) => e.id).sort(), SPOT_IDS.slice().sort());
  for (const e of spots) {
    assert.ok(isSecurityEvent(e), e.id + ' — SECURITY (счетчик и интро работают)');
    assert.ok(e.aud.includes('student'), e.id + ': aud student');
    assert.equal(e.xp, 5, e.id + ': xp=5');
    assert.ok(e.intro && e.intro.title && e.intro.tease, e.id + ': intro');
    assert.ok(typeof e.q === 'string' && e.q.length > 10, e.id + ': q-инструкция');
    assert.ok(typeof e.tip === 'string' && e.tip.length > 10, e.id + ': tip');
  }
});

test('spot: format spot {kind, areas:[{label, danger, tip}]} — 4/3/3 области, ровно одна danger', () => {
  const expect = { ev_spot_phishing_chat: ['chat', 4], ev_spot_fake_bank: ['sites', 3], ev_spot_friend_request: ['friends', 3] };
  for (const e of CONTENT.events.filter((x) => x.type === 'spot')) {
    assert.ok(isSpotEvent(e), e.id);
    assert.equal(spotKind(e), expect[e.id][0], e.id + ': kind');
    const areas = spotAreas(e);
    assert.equal(areas.length, expect[e.id][1], e.id + ': число областей');
    assert.equal(areas.filter((a) => a.danger).length, 1, e.id + ': ровно одна опасная область');
    for (const a of areas) {
      assert.ok(typeof a.label === 'string' && a.label.length > 3, e.id + ': area.label');
      assert.equal(typeof a.danger, 'boolean', e.id + ': area.danger boolean');
      assert.ok(typeof a.tip === 'string' && a.tip.length > 10, e.id + ': area.tip (объяснение)');
    }
  }
  assert.equal(isSpotEvent({ id: 'x', cat: 'shield SECURITY' }), false, 'обычное событие — не spot');
  assert.equal(isSpotEvent(null), false);
});

test('spot: content.js синхронизирован с content.json (spot.areas на месте)', () => {
  const w = {};
  new Function('window', readFileSync(path.join(ROOT, 'content/content.js'), 'utf8'))(w);
  assert.deepEqual(w.__CONTENT__.events, CONTENT.events);
});

test('spotAnswer: клик по опасной области = верный ответ (stats/coins/sec/xp), по безопасной — только подсказка без штрафа', () => {
  const ev = CONTENT.events.find((e) => e.id === 'ev_spot_phishing_chat');
  const dangerIdx = spotAreas(ev).findIndex((a) => a.danger);
  const safeIdx = spotAreas(ev).findIndex((a) => !a.danger);

  const s = freshState();
  const coins0 = s.coins, sec0 = s.sec, total0 = s.stats.total, correct0 = s.stats.correct;
  assert.equal(spotAnswer(s, ev, safeIdx), 'safe', 'безопасная область → safe');
  assert.equal(s.stats.total, total0, 'попытка НЕ сгорает: stats не меняются');
  assert.equal(s.stats.correct, correct0);
  assert.equal(s.coins, coins0, 'монеты не снимаются');
  assert.equal(s.sec, sec0);
  assert.equal(spotAnswer(s, ev, 999), null, 'несуществующая область → null');

  assert.equal(spotAnswer(s, ev, dangerIdx), 'danger', 'опасная область → danger');
  assert.equal(s.stats.correct, correct0 + 1, 'верный ответ засчитан');
  assert.equal(s.stats.total, total0 + 1);
  assert.equal(s.coins, coins0 + 10, '+10 монет');
  assert.equal(s.sec, Math.min(100, sec0 + 10), '+10 sec');
});

test('spot: рендер в app.js (renderSpotScene/spotClick) и CSS (.spot-scene/.spot-area) на месте; интро перед spot', () => {
  const app = readFileSync(path.join(ROOT, 'src/ui/app.js'), 'utf8');
  assert.ok(app.includes('renderSpotScene'), 'app.js: renderSpotScene');
  assert.ok(app.includes('spotClick'), 'app.js: spotClick');
  assert.ok(app.includes('isSpotEvent(currentEvent)'), 'ветка spot в showCurrentEvent');
  assert.ok(app.includes("t('j.spot.safe'"), 'подсказка для безопасной области');
  assert.ok(app.includes("t('j.spot.found'"), 'победа на опасной области');
  assert.ok(app.includes('pet-jump'), 'Хори радуется (прыжок)');
  const html = readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  for (const c of ['spot-scene', 'spot-device', 'spot-area', 'sa-label', 'sa-sub', 'danger-found', 'safe-marked']) {
    assert.ok(html.includes(c), 'index.html CSS: .' + c);
  }
});
