import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const html = readFileSync(path.join(ROOT, 'index.html'), 'utf8');

test("kawaii: pastel palitra — CSS-peremennye v :root, roli zamapleny", () => {
  const vars = [
    '--kawaii-cream: #FFF6E9',
    '--kawaii-blush: #FFB7C5',
    '--kawaii-mint: #B8E8D0',
    '--kawaii-sky: #CDEBFA',
    '--kawaii-lavender: #D9C8FF',
    '--kawaii-butter: #FFE9A8',
    '--kawaii-ink: #3B2B33',
    '--kawaii-shadow: rgba(59,43,51,.25)',
  ];
  for (const v of vars) {
    assert.ok(html.includes(v + ';'), `index.html: ${v};`);
  }
  // starye roli ssylayutsya na novye peremennye (otkat — odna pravka :root)
  assert.ok(html.includes('--bg: var(--kawaii-cream);'), '--bg -> kawaii-cream');
  assert.ok(html.includes('--ink: var(--kawaii-ink);'), '--ink -> kawaii-ink');
  assert.ok(html.includes('--line: var(--kawaii-ink);'), '--line -> kawaii-ink');
  assert.ok(html.includes('--green: var(--kawaii-mint);'), '--green -> kawaii-mint');
  assert.ok(html.includes('--blue: var(--kawaii-sky);'), '--blue -> kawaii-sky');
  assert.ok(html.includes('--purple: var(--kawaii-lavender);'), '--purple -> kawaii-lavender');
  assert.ok(!html.includes('rgba(26,58,92,'), 'starye sinie teni ubrany');
});

test("kawaii: knopki ledency — 5px chernilnaya ramka, radius 20-26px, ten 0 6px 0, blik ::after, :active utaplivaet", () => {
  assert.ok(/\.btn \{[^}]*border:\s*5px solid var\(--ink\)/.test(html), '.btn: border 5px solid var(--ink)');
  assert.ok(/\.btn \{[^}]*border-radius:\s*2[0-6]px/.test(html), '.btn: border-radius 20-26px');
  assert.ok(/\.btn \{[^}]*box-shadow:\s*0 6px 0 var\(--kawaii-shadow\)/.test(html), '.btn: box-shadow 0 6px 0');
  assert.ok(/\.btn::after\s*\{[^}]*rgba\(255,255,255,\.55\)/.test(html), '.btn::after blik rgba(255,255,255,.55)');
  assert.ok(/\.btn:active\s*\{[^}]*transform:\s*translateY\(2px\)/.test(html), '.btn:active translateY(2px)');
  assert.ok(/\.btn:active\s*\{[^}]*box-shadow:\s*0 3px 0/.test(html), '.btn:active ten 3px');
  // HUD-chipy — kapsuly
  assert.ok(/\.stat-chip \{[^}]*border-radius:\s*999px/.test(html), '.stat-chip kapsula');
  assert.ok(/\.stat-chip \{[^}]*border:\s*4px solid var\(--ink\)/.test(html), '.stat-chip tolstaya ramka');
});

test("kawaii: mikroanimacii — keyframes twinkle/drift/noteSway + dekor v razmetke home-ekrana", () => {
  for (const k of ['@keyframes twinkle', '@keyframes drift', '@keyframes noteSway']) {
    assert.ok(html.includes(k), `index.html: ${k}`);
  }
  assert.ok(/class="kawaii-sky" aria-hidden="true"/.test(html), 'dekor kawaii-sky s aria-hidden');
  const sparkles = html.match(/class="sparkle s\d"/g) || [];
  assert.ok(sparkles.length >= 3, `sparklov >= 3 (est ${sparkles.length})`);
  const em = html.match(/class="sparkle s\d">[^<]+</g) || [];
  assert.ok(em.some(e => e.includes('✨')) && em.some(e => e.includes('💖')) && em.some(e => e.includes('⭐')), 'sparkly ✨💖⭐');
  const clouds = html.match(/class="kawaii-cloud c\d"/g) || [];
  assert.strictEqual(clouds.length, 2, 'dva oblaka v komnate');
  // dykhanie konteynera sprita Hori: 2-3s, steps(3)
  assert.ok(/\.room-pet \.pet-sprite-wrap \{ animation: petBreathe 2\.6s steps\(3\) infinite/.test(html), 'dykhanie pet-sprite-wrap 2.6s steps(3)');
  // bantik 🎀 v prefikse uvedomleniya o teorii
  assert.ok(/\.room-note::before\s*\{[^}]*🎀/.test(html), '🎀 v room-note::before');
  assert.ok(/\.room-note \{[^}]*animation:\s*noteSway 3\.2s/.test(html), 'room-note kachaetsya');
});

test("kawaii: prefers-reduced-motion reduce otklyuchaet novye animacii i pryachet sparkly/oblaka", () => {
  const media = html.match(/@media \(prefers-reduced-motion: reduce\)/g) || [];
  assert.ok(media.length >= 2, 'est otdelnyy kawaii-blok reduce (pomimo duel-cue)');
  assert.ok(html.includes('.sparkle, .kawaii-cloud { display: none; }'), 'sparkly/oblaka skryty pri reduce');
  assert.ok(/\.room-pet \.pet-sprite-wrap \{ animation: none; \}/.test(html), 'dykhanie off pri reduce');
  assert.ok(/\.room-note \{ animation: none; \}/.test(html), 'kachanie uvedomleniya off pri reduce');
});

test("kawaii: mobilnaya verstka 767px — nizhniy ryad skryt, verhiy vidim (kak bylo)", () => {
  const m = html.match(/@media \(max-width: 767px\) \{\n[\s\S]*?\n  \}\n/);
  assert.ok(m, 'media 767px est');
  assert.ok(m[0].includes('.room-actions-bottom { display: none; }'), 'nizhniy ryad skryt na mobilnykh');
  assert.ok(!m[0].includes('.room-actions-top { display: none; }'), 'verhniy ryad NE skryt na mobilnykh');
});
