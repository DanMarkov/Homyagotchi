import { test } from 'node:test';
import assert from 'node:assert';
import { readFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { courseProgress, totalProgress, lessonKey } from '../src/core/lessons.js';
import { freshState } from '../src/core/store.js';
import { t, tr, setLang } from '../src/i18n.js?v=53';
import RU_JSON from '../locales/ru.json' with { type: 'json' };
import EN_JSON from '../locales/en.json' with { type: 'json' };
import FR_JSON from '../locales/fr.json' with { type: 'json' };

/* ===== theory-content-pack: 14 новых уроков из фрагмента (9 sec_basics + 3 psych_hygiene + 2 soft_skills) ===== */

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const __w = {};
new Function('window', readFileSync(path.join(ROOT, 'content/lessons.js'), 'utf8'))(__w);
const LESSONS = __w.__LESSONS__;
assert.ok(LESSONS && Array.isArray(LESSONS.courses) && LESSONS.courses.length > 0, 'lessons.js грузится');

const NEW_SEC = ['twofa', 'malware', 'exploits', 'dns_webrtc', 'fingerprint', 'wifi_vpn', 'payments', 'dataleak', 'threatmodel'];
const NEW_PSYCH = ['distortions', 'exam_anxiety', 'sleep_hygiene'];
const NEW_SOFT = ['study_science', 'feelgood'];
const ALL_NEW = [...NEW_SEC.map((id) => ['sec_basics', id]), ...NEW_PSYCH.map((id) => ['psych_hygiene', id]), ...NEW_SOFT.map((id) => ['soft_skills', id])];

const courseById = (cid) => LESSONS.courses.find((c) => c.id === cid);
const lessonById = (cid, lid) => courseById(cid).lessons.find((l) => l.id === lid);

test('структура курсов: sec_basics=13, psych_hygiene=3 (🧠 #b388ff), soft_skills=4; старые уроки не тронуты', () => {
  assert.equal(courseById('sec_basics').lessons.length, 13);
  assert.equal(courseById('psych_hygiene').lessons.length, 3);
  assert.equal(courseById('soft_skills').lessons.length, 4);
  const psych = courseById('psych_hygiene');
  assert.equal(psych.emoji, '🧠');
  assert.equal(psych.color, '#b388ff');
  assert.ok(psych.title.length > 0);
  // старые уроки на месте
  for (const id of ['phishing', 'passwords', 'social', 'browser']) assert.ok(lessonById('sec_basics', id), 'sec_basics.' + id);
  for (const id of ['feedback', 'time']) assert.ok(lessonById('soft_skills', id), 'soft_skills.' + id);
  // новые id уникальны внутри курса
  for (const c of LESSONS.courses) {
    const ids = c.lessons.map((l) => l.id);
    assert.equal(new Set(ids).size, ids.length, 'дубли id в курсе ' + c.id);
  }
});

/* на каждый новый урок — схема валидна */
for (const [cid, lid] of ALL_NEW) {
  test(`схема урока ${cid}/${lid}: scenes непустые, у q есть a/ok/tip, у text есть xp`, () => {
    const l = lessonById(cid, lid);
    assert.ok(l, `урок ${cid}/${lid} существует`);
    assert.ok(typeof l.title === 'string' && l.title.trim(), 'title');
    assert.ok(Array.isArray(l.scenes) && l.scenes.length > 0, 'scenes непустые');
    let hasText = false, hasQ = false;
    for (const [i, sc] of l.scenes.entries()) {
      if (sc.text !== undefined) {
        hasText = true;
        assert.ok(sc.text.trim().length > 20, `scenes.${i}.text`);
        assert.ok(Number.isInteger(sc.xp) && sc.xp > 0, `scenes.${i}.xp > 0`);
        assert.ok(!sc.q && !sc.a, `scenes.${i}: text-сцена без вопроса`);
      } else if (sc.q !== undefined) {
        hasQ = true;
        assert.ok(sc.q.trim().length > 5, `scenes.${i}.q`);
        assert.ok(Array.isArray(sc.a) && sc.a.length >= 2, `scenes.${i}.a`);
        for (const [j, opt] of sc.a.entries()) assert.ok(typeof opt === 'string' && opt.trim(), `scenes.${i}.a.${j}`);
        assert.ok(Number.isInteger(sc.ok) && sc.ok >= 0 && sc.ok < sc.a.length, `scenes.${i}.ok в диапазоне a`);
        assert.ok(typeof sc.tip === 'string' && sc.tip.trim().length > 10, `scenes.${i}.tip`);
      } else {
        assert.fail(`scenes.${i}: неизвестный тип сцены (нет ни text, ни q)`);
      }
    }
    assert.ok(hasText && hasQ, 'в уроке есть и текстовые сцены, и вопросы');
  });
}

test('content/lessons.js — единственный источник уроков: валиден, 3 курса / 20 уроков, lessons.json удалён', () => {
  const w = {};
  new Function('window', readFileSync(path.join(ROOT, 'content/lessons.js'), 'utf8'))(w);
  assert.ok(w.__LESSONS__ && Array.isArray(w.__LESSONS__.courses), 'window.__LESSONS__ грузится');
  assert.equal(w.__LESSONS__.courses.length, 3);
  assert.equal(w.__LESSONS__.courses.reduce((n, c) => n + c.lessons.length, 0), 20);
  assert.deepEqual(w.__LESSONS__, LESSONS);
  assert.ok(!existsSync(path.join(ROOT, 'content/lessons.json')), 'content/lessons.json удалён — нет двух расходящихся источников');
});

test('courseProgress/totalProgress считают новые уроки (всего 20)', () => {
  const s = freshState();
  const tp0 = totalProgress(s, LESSONS.courses);
  assert.equal(tp0.total, 20, '13 + 3 + 4');
  assert.equal(tp0.done, 0);
  assert.equal(courseProgress(s, courseById('sec_basics')).total, 13);
  assert.equal(courseProgress(s, courseById('psych_hygiene')).total, 3);
  assert.equal(courseProgress(s, courseById('soft_skills')).total, 4);
  // «проходим» новый урок twofa (4 сцены)
  const twofa = lessonById('sec_basics', 'twofa');
  s.lessons[lessonKey('sec_basics', 'twofa')] = twofa.scenes.length;
  const cp = courseProgress(s, courseById('sec_basics'));
  assert.equal(cp.done, 1);
  assert.equal(cp.total, 13);
  assert.equal(Math.round(1 / 13 * 100), cp.pct);
  const tp = totalProgress(s, LESSONS.courses);
  assert.equal(tp.done, 1);
  assert.equal(tp.total, 20);
  assert.equal(tp.pct, 5);
  // новый курс psych_hygiene тоже считается
  const dist = lessonById('psych_hygiene', 'distortions');
  s.lessons[lessonKey('psych_hygiene', 'distortions')] = dist.scenes.length;
  assert.equal(courseProgress(s, courseById('psych_hygiene')).done, 1);
  assert.equal(totalProgress(s, LESSONS.courses).done, 2);
});

test('lessonMap в app.js: каждая тема теории ведёт на СВОЙ урок (fingerprint→fingerprint, scripts→malware, exploits→exploits, dns→dns_webrtc, phishing→phishing, passwords→twofa)', () => {
  const app = readFileSync(path.join(ROOT, 'src/ui/app.js'), 'utf8');
  const m = app.match(/const lessonMap = \{([^}]+)\}/);
  assert.ok(m, 'lessonMap найден');
  const map = {};
  for (const pair of m[1].split(',')) {
    const [k, v] = pair.split(':').map((x) => x.trim().replace(/'/g, ''));
    if (k && v) map[k] = v;
  }
  assert.deepEqual(map, {
    fingerprint: 'fingerprint',
    phishing: 'phishing',
    scripts: 'malware',
    exploits: 'exploits',
    dns: 'dns_webrtc',
    passwords: 'passwords',
  });
  const secIds = courseById('sec_basics').lessons.map((l) => l.id);
  for (const [topic, lid] of Object.entries(map)) {
    assert.ok(secIds.includes(lid), `тема ${topic} → урок '${lid}' существует в sec_basics`);
  }
  // темы экрана теории все покрыты маппингом
  const topicsM = app.match(/const THEORY_TOPICS = \[([\s\S]*?)\n\];/);
  assert.ok(topicsM);
  for (const tm of topicsM[1].matchAll(/id: '([^']+)'/g)) {
    assert.ok(map[tm[1]], `тема ${tm[1]} есть в lessonMap`);
  }
});

test('плашка «новый раздел теории» (updateRoomNote в app.js) считает уроки через lessonKey, а не ключи сохранения', () => {
  const app = readFileSync(path.join(ROOT, 'src/ui/app.js'), 'utf8');
  const fn = app.slice(app.indexOf('function updateRoomNote'), app.indexOf('const TOOL_BG'));
  assert.ok(fn.includes('lessonKey(c.id, l.id)'), 'уроки считаются по lessonKey(course.id, lesson.id)');
  assert.ok(!fn.includes('Object.keys(S.lessons'), 'не считает сырые ключи сохранения (там ещё :done)');
  assert.ok(app.includes("import { beginLessonRun, advanceLessonRun, lessonKey }"), 'lessonKey импортирован в app.js');
});

test('рендер новой сцены: tr() + t() отдают локализованный вопрос (ru/en/fr) — как LessonRunnerUI.showScene', () => {
  const w = {};
  new Function('window', readFileSync(path.join(ROOT, 'content/lessons.js'), 'utf8'))(w);
  const cid = 'sec_basics', lid = 'twofa', idx = 1; // вопрос «Какой второй фактор надёжнее?"
  const base = `c.lessons.courses.${cid}.lessons.${lid}.scenes.${idx}`;
  // ru (дефолт в Node): tr возвращает объект как есть, строки = t(...)
  const L_ru = tr(w.__LESSONS__, 'c.lessons');
  const sc_ru = L_ru.courses.find((c) => c.id === cid).lessons.find((l) => l.id === lid).scenes[idx];
  assert.equal(sc_ru.q, t(`${base}.q`));
  assert.equal(sc_ru.a[1], t(`${base}.a.1`));
  assert.equal(sc_ru.tip, t(`${base}.tip`));
  assert.equal(sc_ru.ok, 1);
  // en: tr переводит по id-путям
  setLang('en');
  const L_en = tr(w.__LESSONS__, 'c.lessons');
  const sc_en = L_en.courses.find((c) => c.id === cid).lessons.find((l) => l.id === lid).scenes[idx];
  assert.equal(sc_en.q, EN_JSON[`${base}.q`]);
  assert.equal(sc_en.a[0], EN_JSON[`${base}.a.0`]);
  assert.equal(sc_en.a[1], EN_JSON[`${base}.a.1`]);
  assert.equal(sc_en.tip, EN_JSON[`${base}.tip`]);
  assert.notEqual(sc_en.q, sc_ru.q, 'en отличается от ru');
  assert.equal(sc_en.ok, 1, 'ok не переводится');
  const title_en = L_en.courses.find((c) => c.id === 'psych_hygiene').lessons.find((l) => l.id === 'distortions').title;
  assert.equal(title_en, EN_JSON['c.lessons.courses.psych_hygiene.lessons.distortions.title']);
  // fr
  setLang('fr');
  const L_fr = tr(w.__LESSONS__, 'c.lessons');
  const sc_fr = L_fr.courses.find((c) => c.id === cid).lessons.find((l) => l.id === lid).scenes[idx];
  assert.equal(sc_fr.q, FR_JSON[`${base}.q`]);
  assert.equal(sc_fr.a[2], FR_JSON[`${base}.a.2`]);
  assert.equal(sc_fr.tip, FR_JSON[`${base}.tip`]);
  setLang('ru');
});

test('локали: все c.lessons-ключи новых уроков есть в ru/en/fr, непустые, без кириллицы в en/fr, плейсхолдеры совпадают', () => {
  const CYR = /[А-Яа-яЁё]/;
  const BRAND = /Хомягочи|ХОРИ|Хори/g;
  const ph = (s) => (String(s).match(/\{[a-zA-Z0-9_]+\}/g) || []).sort().join(',');
  const walk = (v, p, out) => {
    if (typeof v === 'string') { if (CYR.test(v)) out[p] = v; return; }
    if (Array.isArray(v)) v.forEach((x, i) => walk(x, p + '.' + ((x && x.id) ? x.id : i), out));
    else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) walk(x, p + '.' + k, out);
  };
  const leaves = {};
  walk(LESSONS, 'c.lessons', leaves);
  const newLeaves = Object.entries(leaves).filter(([k]) => ALL_NEW.some(([cid, lid]) => k.includes(`.courses.${cid}.lessons.${lid}.`)) || k === 'c.lessons.courses.psych_hygiene.title');
  assert.equal(newLeaves.length, 182, 'ожидалось 182 новых ключа (14 уроков ×13 + title курса psych_hygiene; feelgood.title — латиница, без ключа)');
  for (const [k, ruVal] of newLeaves) {
    assert.equal(RU_JSON[k], ruVal, 'ru: точное совпадение с контентом ' + k);
    for (const [lang, D] of [['en', EN_JSON], ['fr', FR_JSON]]) {
      assert.ok(k in D && String(D[k]).trim(), `${lang}: ключ ${k} непустой`);
      assert.ok(!CYR.test(String(D[k]).replace(BRAND, '')), `${lang}: нет кириллицы в ${k}`);
      assert.equal(ph(D[k]), ph(ruVal), `${lang}: плейсхолдеры ${k}`);
    }
  }
});
