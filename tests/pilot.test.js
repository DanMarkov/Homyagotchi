import { test } from 'node:test';
import assert from 'node:assert';
import { readFileSync } from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const CONTENT = JSON.parse(readFileSync(path.join(ROOT, 'content/content.json'), 'utf8'));

const isSec = (e) => /SECURITY/i.test(e.cat || '');

test('МОДУЛЬ 1: в категории SECURITY ровно 15 событий (12 текстовых + 3 spot), каждое по формату id/q/a[3]/ok/tip/xp/aud', () => {
  const sec = CONTENT.events.filter(isSec);
  assert.equal(sec.filter((e) => e.type !== 'spot').length, 12, 'классических (не spot) security-событий 12');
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
  assert.equal(securityEvents(CONTENT.events).length, 15); // 12 классических + 3 spot = честные 15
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
import { quizPct, quizModeFor, quizItemType, quizSpotEvent, quizAnswerOk, quizBreakdown, quizTypePct } from '../src/core/game.js';

test('МОДУЛЬ 3: в content.json отдельный массив quiz — 10 текстовых + 3 spot-вопроса (сцена), формат id/scam/text или id/type/ref', () => {
  assert.ok(Array.isArray(CONTENT.quiz), 'quiz — отдельный массив верхнего уровня');
  assert.equal(CONTENT.quiz.length, 13);
  const textQ = CONTENT.quiz.filter((q) => !q.type || q.type === 'text');
  const spotQ = CONTENT.quiz.filter((q) => q.type === 'spot');
  assert.equal(textQ.length, 10);
  assert.equal(textQ.filter((q) => q.scam).length, 5, 'ровно 5 scam из 10 текстовых');
  for (const q of textQ) {
    assert.ok(q.id && q.id.startsWith('qz'), 'id: ' + q.id);
    assert.equal(typeof q.scam, 'boolean', q.id + ': scam boolean');
    assert.ok(typeof q.text === 'string' && q.text.length > 10, q.id + ': text');
  }
  const spotIds = new Set(CONTENT.events.filter((e) => e.type === 'spot').map((e) => e.id));
  assert.equal(spotQ.length, 3, '3 spot-вопроса в квизе');
  for (const q of spotQ) {
    assert.ok(q.id && q.id.startsWith('qz'), 'id: ' + q.id);
    assert.ok(spotIds.has(q.ref), q.id + ': ref ведёт на существующую spot-сцену (' + q.ref + ')');
  }
});

test('МОДУЛЬ 3: content.js синхронизирован с content.json (включая quiz)', () => {
  const w = {};
  new Function('window', readFileSync(path.join(ROOT, 'content/content.js'), 'utf8'))(w);
  assert.deepEqual(w.__CONTENT__.quiz, CONTENT.quiz);
});

test('МОДУЛЬ 3: quizPct — процент верных (текст: «scam»⇔q.scam; spot: «danger» за клик по опасной области)', () => {
  const items = CONTENT.quiz;
  const right = (q) => (q.type === 'spot' ? 'danger' : (q.scam ? 'scam' : 'ok'));
  const wrong = (q) => (q.type === 'spot' ? 'safe' : (q.scam ? 'ok' : 'scam'));
  const allRight = items.map(right);
  assert.equal(quizPct(allRight, items), 100);
  const allWrong = items.map(wrong);
  assert.equal(quizPct(allWrong, items), 0);
  const mixed = items.map((q, i) => (i < 6 ? right(q) : wrong(q)));
  assert.equal(quizPct(mixed, items), Math.round(6 / items.length * 100), '6 из ' + items.length + ' верно');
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
  assert.equal(lines[3], 'Сценарии безопасности: 12/15');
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
  assert.equal(lines[2], 'Сценарии безопасности: 0/15');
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

/* ===== SPOT-QUIZ-STATS: spot-сцены внутри pre/post-квиза + разбивка в статистике ===== */

test('spot-quiz: quizItemType/quizSpotEvent/quizAnswerOk — текст vs spot', () => {
  const spotQ = CONTENT.quiz.find((q) => q.type === 'spot');
  const textQ = CONTENT.quiz.find((q) => !q.type);
  assert.equal(quizItemType(spotQ), 'spot');
  assert.equal(quizItemType(textQ), 'text');
  const ev = quizSpotEvent(spotQ, CONTENT.events);
  assert.ok(ev && ev.type === 'spot' && ev.id === spotQ.ref, 'spot-вопрос резолвится в событие сцены');
  assert.equal(quizSpotEvent(textQ, CONTENT.events), null);
  assert.equal(quizAnswerOk(spotQ, 'danger'), true);
  assert.equal(quizAnswerOk(spotQ, 'safe'), false);
  assert.equal(quizAnswerOk({ scam: true }, 'scam'), true);
  assert.equal(quizAnswerOk({ scam: true }, 'ok'), false);
});

test('spot-quiz: quizBreakdown — разбивка ответов «текст vs сцена»', () => {
  const items = CONTENT.quiz; // 10 text + 3 spot
  const answers = items.map((q) => (q.type === 'spot' ? 'danger' : (q.scam ? 'scam' : 'ok'))); // все верно
  const br = quizBreakdown(answers, items);
  assert.deepEqual(br.text, { c: 10, t: 10, pct: 100 });
  assert.deepEqual(br.spot, { c: 3, t: 3, pct: 100 });
  assert.equal(br.all.pct, 100);
  const half = items.map((q, i) => (i % 2 === 0 ? (q.type === 'spot' ? 'danger' : (q.scam ? 'scam' : 'ok')) : (q.type === 'spot' ? 'safe' : (q.scam ? 'ok' : 'scam'))));
  const br2 = quizBreakdown(half, items);
  assert.equal(br2.text.t, 10);
  assert.equal(br2.spot.t, 3);
  assert.equal(br2.spot.c + br2.text.c, br2.all.c);
  assert.equal(quizBreakdown([], []).spot.pct, null, 'нет spot-вопросов → pct null');
});

test('spot-quiz: quizTypePct из сохранённого результата { byType }', () => {
  const r = { pct: 77, at: 1, byType: { text: { c: 8, t: 10 }, spot: { c: 2, t: 3 } } };
  assert.equal(quizTypePct(r, 'text'), 80);
  assert.equal(quizTypePct(r, 'spot'), 67);
  assert.equal(quizTypePct({ pct: 40, at: 1 }, 'spot'), null, 'старый формат без byType → null');
  assert.equal(quizTypePct(r, 'nope'), null);
});

test('spot-quiz: миграция v7→v8 добавляет quiz.pre/post.byType (старый {pct,at} → text 10 вопросов, spot 0)', () => {
  const s = migrate({ version: 7, coins: 5, quiz: { pre: { pct: 40, at: 123 }, post: null, postOffered: true } });
  assert.equal(s.version, SAVE_VERSION);
  assert.ok(SAVE_VERSION >= 8);
  assert.equal(s.quiz.pre.pct, 40, 'pct сохранён');
  assert.equal(s.quiz.pre.at, 123, 'at сохранён');
  assert.deepEqual(s.quiz.pre.byType, { text: { c: 4, t: 10 }, spot: { c: 0, t: 0 } });
  assert.equal(s.quiz.post, null);
  assert.equal(s.quiz.postOffered, true);
  assert.equal(s.coins, 5, 'прочие поля не тронуты');
  // новый формат с byType не перезаписывается
  const s2 = migrate({ version: 7, quiz: { pre: { pct: 62, at: 9, byType: { text: { c: 8, t: 10 }, spot: { c: 2, t: 3 } } }, post: null, postOffered: false } });
  assert.deepEqual(s2.quiz.pre.byType, { text: { c: 8, t: 10 }, spot: { c: 2, t: 3 } });
});

test('spot-quiz: buildExportText включает разбивку по типам (текст/сцена) при наличии byType', () => {
  const st = {
    pilotCode: 'BGU2027', streak: 3, lvl: 2, stats: { correct: 9, total: 10 },
    seenEvents: [],
    quiz: {
      pre: { pct: 40, at: 1, byType: { text: { c: 4, t: 10 }, spot: { c: 0, t: 3 } } },
      post: { pct: 77, at: 2, byType: { text: { c: 8, t: 10 }, spot: { c: 2, t: 3 } } },
      postOffered: true,
    },
  };
  const txt = buildExportText(st, CONTENT.events, 0);
  assert.ok(txt.includes('BGU2027'), 'код пилота в выгрузке');
  const ru = JSON.parse(readFileSync(path.join(ROOT, 'locales/ru.json'), 'utf8'));
  assert.ok(txt.includes(ru['j.stats.type-text'].replace('📄 ', '').split(' ')[0]) || txt.includes('текст'), 'есть строка «текст»');
  assert.ok(txt.includes('40%') && txt.includes('77%'), 'overall pre→post в выгрузке');
  assert.ok(txt.includes('80%') && txt.includes('67%'), 'разбивка text 80% / spot 67% в выгрузке');
  // старый формат (без byType) — без падений, только overall
  const txtOld = buildExportText({ ...st, quiz: { pre: { pct: 40, at: 1 }, post: { pct: 60, at: 2 }, postOffered: true } }, CONTENT.events, 0);
  assert.ok(txtOld.includes('40') && txtOld.includes('60'), 'старый формат: overall есть');
});

test('spot-quiz: UI — квиз рендерит spot-сцены, finishQuiz пишет byType, stats показывает recogTypes', () => {
  const app = readFileSync(path.join(ROOT, 'src/ui/app.js'), 'utf8');
  const rq = app.slice(app.indexOf('function renderQuiz'), app.indexOf('function quizAnswer'));
  assert.ok(rq.includes("quizItemType(q) === 'spot'"), 'renderQuiz: ветка spot-вопроса');
  assert.ok(rq.includes('quizSpotEvent(q, CONTENT.events)'), 'renderQuiz: резолв ref → событие сцены');
  assert.ok(rq.includes('spot-scene'), 'renderQuiz: рендерит сцену (те же классы, что в игре)');
  assert.ok(app.includes('function quizSpotClick'), 'quizSpotClick: клик по области в квизе');
  const fq = app.slice(app.indexOf('function finishQuiz'), app.indexOf('function openModal'));
  assert.ok(fq.includes('quizBreakdown(quizRun.answers, items)'), 'finishQuiz: разбивка ответов');
  assert.ok(fq.includes('byType: { text: { c: br.text.c, t: br.text.t }, spot: { c: br.spot.c, t: br.spot.t } }'), 'finishQuiz: пишет byType в quiz[mode]');
  assert.ok(fq.includes("t('j.quiz.result-types'"), 'finishQuiz: разбивка на экране результата');
  const rs = app.slice(app.indexOf('function renderStats'), app.indexOf('function renderHabits'));
  assert.ok(rs.includes("els('recogTypes')"), 'renderStats: заполняет #recogTypes');
  assert.ok(rs.includes("t('j.stats.recog-type-pp'"), 'renderStats: pre→post по типам');
  assert.ok(rs.includes("t('j.stats.recog-type'"), 'renderStats: одиночный результат по типам');
  const html = readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  assert.ok(html.includes('id="recogTypes"'), 'index.html: #recogTypes в статистике');
  assert.ok(html.includes('.recog-types'), 'index.html: CSS .recog-types');
});

test('spot-quiz: локали — новые ключи во всех языках, плейсхолдеры совпадают, RU-текст на месте', () => {
  const keys = ['j.quiz.spot-hint', 'j.quiz.result-types', 'j.stats.type-text', 'j.stats.type-spot', 'j.stats.recog-type-pp', 'j.stats.recog-type'];
  const ph = (x) => (String(x).match(/\{[a-zA-Z0-9_]+\}/g) || []).sort().join(',');
  const ru = JSON.parse(readFileSync(path.join(ROOT, 'locales/ru.json'), 'utf8'));
  assert.ok(ru['j.stats.type-text'].includes('тексте'), 'RU: «узнавание ловушки в тексте»');
  assert.ok(ru['j.stats.type-spot'].includes('сцене'), 'RU: «поиск ловушки в сцене»');
  assert.ok(ru['h.quiz-opisanie'].includes('13'), 'описание квиза: 13 заданий');
  for (const l of ['en', 'fr']) {
    const d = JSON.parse(readFileSync(path.join(ROOT, 'locales', l + '.json'), 'utf8'));
    for (const k of keys.concat(['h.quiz-opisanie'])) {
      assert.ok(k in d && String(d[k]).trim(), l + ': ' + k);
      assert.equal(ph(d[k]), ph(ru[k]), k + ' плейсхолдеры (' + l + ')');
    }
  }
});

test('счётчик «X из 15»: seenEvents считает и текстовые, и spot-события (честные 15 = 12 + 3)', () => {
  const s = freshState();
  const sec = CONTENT.events.filter((e) => /SECURITY/i.test(e.cat || ''));
  assert.equal(sec.length, 15, 'всего security-событий 15');
  assert.equal(sec.filter((e) => e.type === 'spot').length, 3, 'из них 3 spot');
  // текстовое событие считается
  const textEv = sec.find((e) => e.type !== 'spot');
  assert.equal(recordSeenEvent(s, textEv), true);
  assert.equal(seenSecurityCount(s, CONTENT.events), 1);
  // spot-событие тоже считается
  const spotEv = sec.find((e) => e.type === 'spot');
  assert.equal(recordSeenEvent(s, spotEv), true);
  assert.equal(seenSecurityCount(s, CONTENT.events), 2, 'spot-событие включено в счётчик');
  // дубликат не растёт, не-security не считается
  assert.equal(recordSeenEvent(s, spotEv), false);
  const nonSec = CONTENT.events.find((e) => !/SECURITY/i.test(e.cat || ''));
  if (nonSec) assert.equal(recordSeenEvent(s, nonSec), false);
  assert.equal(seenSecurityCount(s, CONTENT.events), 2);
  // все 15 → «15 из 15»
  for (const e of sec) recordSeenEvent(s, e);
  assert.equal(seenSecurityCount(s, CONTENT.events), 15);
  assert.equal(securityEvents(CONTENT.events).length, 15, 'знаменатель счётчика = 15');
});
