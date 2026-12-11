import { test } from 'node:test';
import assert from 'node:assert';
import { readFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import { introKindFor, introForEvent, isSecurityEvent } from '../src/core/game.js';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const CONTENT = JSON.parse(readFileSync(path.join(ROOT, 'content/content.json'), 'utf8'));
const isSec = (e) => /SECURITY/i.test(e.cat || '');

test('intro: у всех 15 security-событий (12 классических + 3 spot) в content.json есть intro {title, tease}', () => {
  const sec = CONTENT.events.filter(isSec);
  assert.equal(sec.length, 15);
  for (const e of sec) {
    assert.ok(e.intro && typeof e.intro.title === 'string' && e.intro.title.length >= 4, e.id + ': intro.title');
    assert.ok(typeof e.intro.tease === 'string' && e.intro.tease.length >= 10, e.id + ': intro.tease');
  }
});

test('intro: content.js синхронизирован с content.json (intro на месте)', () => {
  const w = {};
  new Function('window', readFileSync(path.join(ROOT, 'content/content.js'), 'utf8'))(w);
  assert.deepEqual(w.__CONTENT__.events, CONTENT.events);
  const sec = w.__CONTENT__.events.filter(isSec);
  assert.ok(sec.every((e) => e.intro && e.intro.title && e.intro.tease));
});

test('introKindFor: fallback-вид по категории — соцсети / деньги / данные', () => {
  assert.equal(introKindFor({ id: 'ev_friend_hacked', cat: 'shield SECURITY' }), 'social');
  assert.equal(introKindFor({ id: 'ev_fake_profile', cat: 'shield SECURITY' }), 'social');
  assert.equal(introKindFor({ id: 'ev_class_link', cat: 'shield SECURITY' }), 'social');
  assert.equal(introKindFor({ id: 'ev_bank_sms_code', cat: 'shield SECURITY' }), 'money');
  assert.equal(introKindFor({ id: 'ev_free_iphone', cat: 'shield SECURITY' }), 'money');
  assert.equal(introKindFor({ id: 'ev_sms_package', cat: 'shield SECURITY' }), 'money');
  assert.equal(introKindFor({ id: 'ev_public_wifi', cat: 'shield SECURITY' }), 'data');
  assert.equal(introKindFor({ id: 'ev_geolocation', cat: 'shield SECURITY' }), 'data');
  assert.equal(introKindFor({ id: 'ev_remote_access', cat: 'shield SECURITY' }), 'data');
  assert.equal(introKindFor(null), 'data');
  assert.equal(introKindFor({}), 'data');
});

test('introForEvent: явный intro берётся как есть; без intro — fallback по категории', () => {
  const ev = CONTENT.events.find((e) => e.id === 'ev_friend_hacked');
  const intro = introForEvent(ev);
  assert.equal(intro.title, ev.intro.title);
  assert.equal(intro.tease, ev.intro.tease);
  // fallback: событие без intro → заголовок/тизер из j.intro.fb.<kind>.* (в Node — RU-строки)
  const fbSocial = introForEvent({ id: 'ev_something_new_friend', cat: 'shield SECURITY' });
  assert.equal(fbSocial.title, 'СОЦСЕТИ');
  assert.ok(fbSocial.tease.length > 10);
  const fbMoney = introForEvent({ id: 'ev_new_bank_card_offer', cat: 'shield SECURITY' });
  assert.equal(fbMoney.title, 'ДЕНЬГИ');
  const fbData = introForEvent({ id: 'ev_wifi_login', cat: 'shield SECURITY' });
  assert.equal(fbData.title, 'ВАШИ ДАННЫЕ');
});

test('intro: vendored GSAP в репо (без CDN) и валиден; index.html подключает vendor/gsap.min.js и #introOverlay', () => {
  const gsapPath = path.join(ROOT, 'vendor/gsap.min.js');
  assert.ok(existsSync(gsapPath), 'vendor/gsap.min.js существует');
  const src = readFileSync(gsapPath, 'utf8');
  assert.ok(src.includes('GSAP'), 'это настоящий gsap.min.js');
  const html = readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  assert.ok(/<script src="vendor\/gsap\.min\.js\?v=\d+"><\/script>/.test(html), 'gsap подключён локальным файлом');
  assert.ok(!/cdn|jsdelivr|unpkg/.test(html), 'CDN в index.html нет');
  for (const id of ['introOverlay', 'introTitle', 'introTease', 'introSteps', 'introBarFill']) {
    assert.ok(html.includes('id="' + id + '"'), 'index.html: #' + id);
  }
  for (const k of ['h.intro.stop', 'h.intro.look', 'h.intro.check']) {
    assert.ok(html.includes('data-i18n="' + k + '"'), 'index.html: data-i18n ' + k);
  }
  // app.js: интро собирается как gsap.timeline, без CSS-переходов для последовательностей
  const app = readFileSync(path.join(ROOT, 'src/ui/app.js'), 'utf8');
  assert.ok(app.includes('gsap.timeline') || app.includes('g.timeline'), 'app.js: gsap.timeline()');
  assert.ok(app.includes("back.out"), 'заголовок с ease back.out');
  assert.ok(app.includes('stagger: 0.15'), 'шаги каскадом с offset 0.15');
  assert.ok(app.includes('scaleX: 1, duration: 1.5'), 'таймер-полоска scaleX за 1.5s');
  assert.ok(app.includes('isSecurityEvent(currentEvent)'), 'интро только перед security-ловушкой');
  assert.ok(isSecurityEvent({ cat: 'shield SECURITY' }));
});
