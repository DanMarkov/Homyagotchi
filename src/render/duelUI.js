/* ===== «Кибердуэль» — UI дуэли против бота-мошенника =====
   Движок — чистая логика в src/core/duel.js (без DOM); контент — данные window.__DUEL__
   (content/duel.js, сборка tools/build-duel.mjs). Весь UI-текст — через t() с клю-
   чами h.duel.* / j.duel.* из locales. Модуль аддитивный: ничего не ломает.
   Интеграция: каждый вопрос игрока пишется в state.stats через recordAnswer(),
   результат матча — через recordMatchResult() + gainXP/addCoins + ctx.persist(). */
import { t } from '../i18n.js?v=68';
import { sfx } from '../ui/audio.js?v=68';
import { gainXP, addCoins, recordAnswer, shuffleOrder } from '../core/game.js?v=68';
import {
  DUEL_SECTORS, DUEL_ROUNDS,
  createMatch, duelCommand,
  effectivePower, sectorPower, duelProgress, recordMatchResult,
  serializeMatch, hydrateMatch, newDuelSeed
} from '../core/duel.js?v=68';

const els = (id) => document.getElementById(id);

/* Ключи-литералы: check-locales 4c сканирует только вызовы t с двойными кавычками — динамические ключи прячем в мапы ниже */
const SECTOR_KEYS = { social: "j.duel.sector-social", money: "j.duel.sector-money", device: "j.duel.sector-device" };
const TYPE_KEYS = { defense: "j.duel.type-defense", attack: "j.duel.type-attack" };
const RULE_KEYS = { spamCheap: "j.duel.rule-spamCheap", buffAttacks: "j.duel.rule-buffAttacks", stealStrongest: "j.duel.rule-stealStrongest" };
const AB_KEYS = {
  none: "j.duel.ab-none",
  blockFirstEnemy: "j.duel.ab-blockFirstEnemy",
  buffAlliesSector: "j.duel.ab-buffAlliesSector",
  weakenStrongestEnemy: "j.duel.ab-weakenStrongestEnemy",
  nextEnemyMinus1: "j.duel.ab-nextEnemyMinus1",
  reviveLastDestroyed: "j.duel.ab-reviveLastDestroyed",
  rampPerRound: "j.duel.ab-rampPerRound",
  drainStrongestEnemy: "j.duel.ab-drainStrongestEnemy"
};

export class DuelUI {
  constructor(content, state, ctx) {
    this.content = content || { sectors: [], cards: [], bots: [], difficulties: [], questions: [] };
    this.state = state;
    this.ctx = ctx || {}; // { toast, persist, mountSprite, hat }
    this.match = null;
    this.rand = Math.random;
    this.lastOrder = null; // порядок ответов текущего вопроса: display-индекс → исходный
    this.diffId = null;
    this.wireStatic();
  }

  wireStatic() {
    const back = els('btnDuelBack');
    if (back) back.onclick = () => { sfx.click(); this.abandonMatch(); };
    const et = els('btnDuelEndTurn');
    if (et) et.onclick = () => this.endTurn();
    const nm = els('btnDuelNewMatch');
    if (nm) nm.onclick = () => { sfx.click(); this.hidePop('duelResultPop'); if (this.diffId) this.startMatch(this.diffId); };
    const tm = els('btnDuelToMenu');
    if (tm) tm.onclick = () => { sfx.click(); this.abandonMatch(); };
  }

  showPop(id) { const el = els(id); if (el) el.classList.remove('hidden'); }
  hidePop(id) { const el = els(id); if (el) el.classList.add('hidden'); }

  /* ===== вход на экран: список соперников или продолжение активного матча ===== */
  render() {
    this.hidePop('duelQPop');
    this.hidePop('duelResultPop');
    const browse = els('duelBrowse');
    const matchEl = els('duelMatch');
    if (this.match && !this.match.over) {
      if (browse) browse.classList.add('hidden');
      if (matchEl) matchEl.classList.remove('hidden');
      this.renderMatch();
      if (this.match.phase === 'question' && this.match.pending) this.resumeQuestion();
    } else {
      this.match = null;
      if (matchEl) matchEl.classList.add('hidden');
      if (browse) browse.classList.remove('hidden');
      this.renderBrowse();
    }
  }

  renderBrowse() {
    const prog = duelProgress(this.state);
    const sl = els('duelStatsLine');
    if (sl) sl.textContent = t("j.duel.stats-line", { w: prog.wins, l: prog.losses, d: prog.draws });
    const list = els('duelDiffList');
    if (!list) return;
    list.innerHTML = '';
    const diffs = (this.content.difficulties || []).slice().sort((a, b) => a.level - b.level);
    for (const df of diffs) {
      const bot = (this.content.bots || []).find((b) => b.id === df.botId) || {};
      const locked = df.level > prog.unlocked;
      const card = document.createElement('button');
      card.className = 'duel-diff-card' + (locked ? ' locked' : '');
      const icon = document.createElement('span');
      icon.className = 'dd-icon';
      icon.textContent = bot.emoji || '🤖';
      const body = document.createElement('span');
      body.className = 'dd-body';
      const title = document.createElement('span');
      title.className = 'dd-title';
      title.textContent = t("j.duel.diff-label", { n: df.level }) + ' — ' + (bot.name || df.id);
      const desc = document.createElement('span');
      desc.className = 'dd-desc';
      const ruleKey = RULE_KEYS[bot.rule];
      desc.textContent = (ruleKey ? t(ruleKey) : '') + ' · ' + t("j.duel.diff-reward", { xp: df.reward.xp, coins: df.reward.coins });
      body.appendChild(title);
      body.appendChild(desc);
      const st = document.createElement('span');
      st.className = 'dd-state';
      st.textContent = locked ? t("j.duel.locked") : t("j.duel.unlocked");
      card.appendChild(icon);
      card.appendChild(body);
      card.appendChild(st);
      if (!locked) card.onclick = () => { sfx.click(); this.startMatch(df.id); };
      else card.disabled = true;
      list.appendChild(card);
    }
    // mid-game save: активный матч можно продолжить
    const rw = els('duelResumeWrap');
    if (rw) {
      rw.innerHTML = '';
      const am = this.state.duel && this.state.duel.activeMatch;
      if (am) {
        const b = document.createElement('button');
        b.className = 'btn btn-purple btn-block duel-resume-btn';
        b.textContent = t("j.duel.resume-duel");
        b.onclick = () => { sfx.click(); this.resumeMatch(); };
        rw.appendChild(b);
      }
    }
  }

  /* snapshot активного матча в save (вместе с seed — матч воспроизводим из rngState) */
  saveActive() {
    if (!this.state.duel || typeof this.state.duel !== 'object') {
      this.state.duel = { unlocked: 1, wins: 0, losses: 0, draws: 0, lastMatch: null, activeMatch: null };
    }
    this.state.duel.activeMatch = (this.match && !this.match.over) ? serializeMatch(this.match) : null;
    if (this.ctx.persist) this.ctx.persist();
  }

  /* продолжить матч из save */
  resumeMatch() {
    const am = this.state.duel && this.state.duel.activeMatch;
    if (!am) return;
    try {
      this.match = hydrateMatch(JSON.parse(JSON.stringify(am)), this.content);
    } catch (e) {
      this.state.duel.activeMatch = null;
      if (this.ctx.persist) this.ctx.persist();
      this.render();
      return;
    }
    const browse = els('duelBrowse');
    const matchEl = els('duelMatch');
    if (browse) browse.classList.add('hidden');
    if (matchEl) matchEl.classList.remove('hidden');
    if (this.ctx.mountSprite) this.ctx.mountSprite('duelPlayerPet', 'hori_head', 2, this.ctx.hat ? this.ctx.hat() : null);
    this.renderMatch();
    if (this.match.phase === 'question' && this.match.pending) this.resumeQuestion();
  }

  /* abandon: «Назад»/«К выбору соперника» — матч снимается из save */
  abandonMatch() {
    this.match = null;
    if (this.state.duel) {
      this.state.duel.activeMatch = null;
      if (this.ctx.persist) this.ctx.persist();
    }
    this.hidePop('duelResultPop');
    this.render();
  }

  instByUid(uid) {
    const m = this.match;
    if (!m) return null;
    for (const s of DUEL_SECTORS) {
      for (const side of ['player', 'bot']) {
        const f = m.sectors[s][side].find((c) => c.uid === uid);
        if (f) return f;
      }
    }
    return null;
  }

  /* вопрос, открытый до перезагрузки: порядок ответов лежит в pending.order */
  resumeQuestion() {
    const p = this.match && this.match.pending;
    if (!p || !p.question) return;
    const q = p.question;
    this.lastOrder = (Array.isArray(p.order) && p.order.length === q.a.length) ? p.order.slice() : shuffleOrder(q.a.length, this.rand);
    this.fillQuestionModal(q, this.instByUid(p.uid));
    this.showPop('duelQPop');
  }

  startMatch(diffId) {
    const df = (this.content.difficulties || []).find((d) => d.id === diffId);
    if (!df) return;
    this.diffId = diffId;
    const seed = newDuelSeed(); // детерминированный матч: seed хранится в rngState, матч сериализуем
    this.match = createMatch(this.content, df.botId, diffId, { seed });
    this.hidePop('duelQPop');
    this.hidePop('duelResultPop');
    const browse = els('duelBrowse');
    const matchEl = els('duelMatch');
    if (browse) browse.classList.add('hidden');
    if (matchEl) matchEl.classList.remove('hidden');
    // аватар игрока — пиксель-арт Хори
    if (this.ctx.mountSprite) this.ctx.mountSprite('duelPlayerPet', 'hori_head', 2, this.ctx.hat ? this.ctx.hat() : null);
    this.renderMatch();
    this.saveActive();
  }

  renderMatch() {
    const m = this.match;
    if (!m) return;
    const bot = m.bot || {};
    const r = els('duelRound'); if (r) r.textContent = t("j.duel.round", { r: m.round, n: DUEL_ROUNDS });
    const en = els('duelEnergy'); if (en) en.textContent = t("j.duel.energy", { n: m.energy.player });
    const vs = els('duelVsText'); if (vs) vs.textContent = t("j.duel.vs", { you: t("j.duel.you"), bot: bot.name || t("j.duel.bot-label") });
    const be = els('duelBotEmoji'); if (be) be.textContent = bot.emoji || '🤖';
    const st = els('duelStatus');
    if (st) st.textContent = m.phase === 'question' ? t("j.duel.question") : t("j.duel.your-turn");
    const et = els('btnDuelEndTurn');
    if (et) et.disabled = m.phase !== 'play' || m.over;
    this.renderField();
    this.renderHand();
    this.renderLog();
  }

  renderField() {
    const m = this.match;
    const field = els('duelField');
    if (!field || !m) return;
    field.innerHTML = '';
    const sectorEmoji = {};
    (this.content.sectors || []).forEach((s) => { sectorEmoji[s.id] = s.emoji || ''; });
    for (const s of DUEL_SECTORS) {
      const sec = document.createElement('div');
      sec.className = 'duel-sector';
      sec.dataset.sector = s; // для cue-слоя (ghost уничтоженных)
      const head = document.createElement('div');
      head.className = 'duel-sector-head';
      const name = document.createElement('span');
      name.textContent = (sectorEmoji[s] || '') + ' ' + t(SECTOR_KEYS[s]);
      const sum = document.createElement('span');
      sum.className = 'duel-sector-sum';
      const pp = sectorPower(m, 'player', s);
      const bp = sectorPower(m, 'bot', s);
      sum.textContent = pp + ' : ' + bp;
      sum.setAttribute('title', t("j.duel.sectors-line", { you: pp, bot: bp }));
      head.appendChild(name);
      head.appendChild(sum);
      sec.appendChild(head);
      const botRow = document.createElement('div');
      botRow.className = 'duel-row bot-row';
      botRow.dataset.side = 'bot';
      for (const inst of m.sectors[s].bot) botRow.appendChild(this.cardEl(inst));
      sec.appendChild(botRow);
      const plRow = document.createElement('div');
      plRow.className = 'duel-row player-row';
      plRow.dataset.side = 'player';
      for (const inst of m.sectors[s].player) plRow.appendChild(this.cardEl(inst));
      sec.appendChild(plRow);
      field.appendChild(sec);
    }
  }

  /* карта на поле: гипотеза/теория + эффективная сила */
  cardEl(inst) {
    const m = this.match;
    const data = m.cardMap[inst.cardId] || {};
    const el = document.createElement('div');
    el.className = 'duel-card ' + inst.status + (inst.side === 'bot' ? ' bot-side' : '');
    el.dataset.uid = String(inst.uid); // для cue-слоя (поиск элемента по событию из log)
    const top = document.createElement('div');
    top.className = 'dc-top';
    const em = document.createElement('span');
    em.className = 'dc-emoji';
    em.textContent = data.emoji || '🃏';
    const badge = document.createElement('span');
    badge.className = 'dc-badge';
    badge.textContent = inst.status === 'theory' ? t("j.duel.theory") : t("j.duel.hypothesis");
    const pow = document.createElement('span');
    pow.className = 'dc-pow';
    pow.textContent = t("j.duel.power", { n: effectivePower(m, inst) });
    top.appendChild(em);
    top.appendChild(badge);
    top.appendChild(pow);
    const nm = document.createElement('div');
    nm.className = 'dc-name';
    nm.textContent = data.name || inst.cardId;
    el.appendChild(top);
    el.appendChild(nm);
    el.setAttribute('title', data.text || '');
    return el;
  }

  renderHand() {
    const m = this.match;
    const hand = els('duelHand');
    if (!hand || !m) return;
    hand.innerHTML = '';
    if (!m.player.hand.length) {
      const em = document.createElement('div');
      em.className = 'duel-hand-empty';
      em.textContent = t("j.duel.empty-hand");
      hand.appendChild(em);
      return;
    }
    m.player.hand.forEach((cardId, i) => {
      const data = m.cardMap[cardId] || {};
      const ab = data.ability || { kind: 'none' };
      const btn = document.createElement('button');
      btn.className = 'duel-hand-card';
      btn.disabled = m.phase !== 'play' || m.over || m.energy.player < data.cost;
      btn.setAttribute('title', t("j.duel.play"));
      const top = document.createElement('div');
      top.className = 'hc-top';
      const em = document.createElement('span');
      em.textContent = data.emoji || '🃏';
      const cost = document.createElement('span');
      cost.className = 'hc-cost';
      cost.textContent = t("j.duel.cost", { n: data.cost });
      top.appendChild(em);
      top.appendChild(cost);
      const nm = document.createElement('div');
      nm.className = 'hc-name';
      nm.textContent = data.name || cardId;
      const meta = document.createElement('div');
      meta.className = 'hc-meta';
      meta.textContent = t("j.duel.power", { n: data.power }) + ' · ' + t(TYPE_KEYS[data.type] || "j.duel.type-defense");
      const abEl = document.createElement('div');
      abEl.className = 'hc-ab';
      const abKey = AB_KEYS[ab.kind] || "j.duel.ab-none";
      abEl.textContent = t(abKey, ab.amount !== undefined ? { amount: ab.amount } : {});
      btn.appendChild(top);
      btn.appendChild(nm);
      btn.appendChild(meta);
      btn.appendChild(abEl);
      btn.onclick = () => this.tryPlay(i);
      hand.appendChild(btn);
    });
  }

  /* сыграть карту из руки → вопрос из банка (карта встаёт «гипотезой») */
  /* ===== P1 module 2: cue-анимации СЛОЕМ поверх перерисовки (сначала render, потом playCues; CSS keyframes, без библиотек) ===== */
  reducedMotion() {
    try { return typeof matchMedia === 'function' && !!matchMedia('(prefers-reduced-motion: reduce)').matches; }
    catch (e) { return false; }
  }

  cardElByUid(uid) {
    const f = els('duelField');
    if (!f || !f.querySelectorAll) return null;
    const list = Array.from(f.querySelectorAll('.duel-card') || []);
    for (const el of list) if (el.dataset && String(el.dataset.uid) === String(uid)) return el;
    return null;
  }

  /* проиграть ТОЛЬКО новые события команды (r.log из duelCommand) */
  playCues(events) {
    if (!events || !events.length) return;
    if (this.reducedMotion()) return; // prefers-reduced-motion: деградация до мгновенной перерисовки, без ошибок
    for (const e of events) {
      if (e.t === 'play' || e.t === 'revive') this.cueClass(e.uid, 'cue-enter'); // въезд карты в сектор
      else if (e.t === 'answer' && e.correct) this.cueClass(e.uid, 'cue-theory'); // вспышка бейджа ТЕОРИЯ
      else if (e.t === 'weaken' || e.t === 'drain' || e.t === 'minus-enter') this.cueClass(e.uid, 'cue-shake'); // встряска при ослаблении
      else if (e.t === 'destroy') this.cueDestroyed(e); // зачёркивание уничтоженной
    }
  }

  cueClass(uid, cls) {
    const el = this.cardElByUid(uid);
    if (!el || !el.classList) return;
    el.classList.remove(cls);
    void el.offsetWidth; // рестарт CSS-анимации
    el.classList.add(cls);
    setTimeout(() => { try { el.classList.remove(cls); } catch (err) { /* noop */ } }, 800);
  }

  /* уничтоженная карта уже удалена из состояния — «призрак» со strike-through в её ряду */
  cueDestroyed(e) {
    const m = this.match;
    const data = (m && m.cardMap && m.cardMap[e.card]) || {};
    const f = els('duelField');
    if (!f) return;
    const sectors = Array.from(f.querySelectorAll('.duel-sector') || []);
    const sec = sectors.find((s) => s.dataset && s.dataset.sector === data.sector);
    const rows = sec ? Array.from(sec.querySelectorAll('.duel-row') || []) : [];
    const row = rows.find((r) => r.dataset && r.dataset.side === e.side);
    const ghost = document.createElement('div');
    ghost.className = 'duel-card cue-destroyed' + (e.side === 'bot' ? ' bot-side' : '');
    ghost.dataset.uid = 'ghost-' + e.uid;
    const nm = document.createElement('div');
    nm.className = 'dc-name';
    nm.textContent = (data.emoji || '') + ' ' + (data.name || e.card || '');
    ghost.appendChild(nm);
    (row || f).appendChild(ghost);
    setTimeout(() => { try { ghost.remove(); } catch (err) { /* noop */ } }, 950);
  }

  tryPlay(i) {
    const m = this.match;
    if (!m || m.over || m.phase !== 'play') return;
    const r = duelCommand(m, { type: 'play', side: 'player', handIdx: i }); // UI ходит ТОЛЬКО через duelCommand
    if (!r.ok) {
      if (r.error === 'energy' && this.ctx.toast) this.ctx.toast(t("j.duel.no-energy"));
      else if (r.error === 'sector-full' && this.ctx.toast) this.ctx.toast(t("j.duel.sector-full"));
      this.renderMatch();
      return;
    }
    sfx.click();
    this.openQuestion(r.question, r.inst);
    this.playCues(r.log); // въезд карты-гипотезы (render уже выполнен внутри openQuestion)
  }

  openQuestion(q, inst) {
    const m = this.match;
    this.lastOrder = shuffleOrder(q.a.length, this.rand);
    if (m.pending) m.pending.order = this.lastOrder.slice(); // порядок ответов сериализуется вместе с матчем
    this.fillQuestionModal(q, inst);
    this.showPop('duelQPop');
    this.renderMatch(); // карта уже на поле как гипотеза
    this.saveActive();
  }

  fillQuestionModal(q, inst) {
    const m = this.match;
    const data = inst ? (m.cardMap[inst.cardId] || {}) : {};
    const card = els('duelQCard');
    if (card) card.textContent = (data.emoji || '') + ' ' + (data.name || (inst ? inst.cardId : '')) + ' — ' + t("j.duel.hypothesis");
    const qt = els('duelQText');
    if (qt) qt.textContent = q.q;
    const box = els('duelQAnswers');
    if (box) {
      box.innerHTML = '';
      q.a.forEach((_, dispIdx) => {
        const orig = this.lastOrder[dispIdx];
        const b = document.createElement('button');
        b.className = 'btn btn-ghost btn-block duel-q-ans';
        b.textContent = q.a[orig];
        b.onclick = () => this.answer(orig);
        box.appendChild(b);
      });
    }
    const fb = els('duelQFeedback');
    if (fb) { fb.classList.add('hidden'); fb.innerHTML = ''; }
  }

  /* ответ игрока: origIdx — индекс в ИСХОДНОМ порядке вариантов вопроса */
  answer(origIdx) {
    const m = this.match;
    if (!m || !m.pending) return;
    const q = m.pending.question;
    const box = els('duelQAnswers');
    if (box) box.querySelectorAll('.duel-q-ans').forEach((b) => { b.disabled = true; });
    const res = duelCommand(m, { type: 'answer', idx: origIdx });
    if (!res.ok) return;
    recordAnswer(this.state, res.correct); // stats {correct,total} — дуэль кормит pre/post-метрику
    this.saveActive(); // снапшот матча после ответа
    if (res.correct) sfx.correct(); else sfx.wrong();
    const fb = els('duelQFeedback');
    if (fb) {
      fb.innerHTML = '';
      fb.classList.remove('hidden');
      const v = document.createElement('div');
      v.className = 'dq-verdict';
      v.textContent = res.correct ? t("j.duel.correct") : t("j.duel.wrong");
      const tip = document.createElement('div');
      tip.className = 'dq-tip';
      tip.textContent = q.tip; // микро-урок после любого ответа
      const cont = document.createElement('button');
      cont.className = 'btn btn-blue btn-block';
      cont.textContent = t("j.duel.continue");
      cont.onclick = () => { this.hidePop('duelQPop'); this.renderMatch(); };
      fb.appendChild(v);
      fb.appendChild(tip);
      fb.appendChild(cont);
    }
    this.renderMatch();
    this.playCues(res.log); // вспышка ТЕОРИЯ / встряска / уничтожение по новым событиям ответа
  }

  endTurn() {
    const m = this.match;
    if (!m || m.over || m.phase !== 'play') return;
    sfx.click();
    const r = duelCommand(m, { type: 'endTurn' }); // внутри — ход бота (карты + ответы на вопросы), все через duelCommand
    if (!r.ok) return;
    this.renderMatch();
    this.playCues(r.log); // ходы бота: въезд, ответы, ослабления, уничтожения
    this.saveActive();
    if (r.finished) this.finishMatch();
  }

  finishMatch() {
    const m = this.match;
    const res = m.result;
    if (!res) return;
    const df = m.difficulty;
    recordMatchResult(this.state, res, { botId: m.bot.id, difficultyId: df.id, level: df.level });
    // награда по «коэффициентам» сложности: победа — полная, ничья — половина, поражение — четверть (минимум 1)
    let xp = 0, coins = 0;
    if (res.winner === 'player') { xp = df.reward.xp; coins = df.reward.coins; }
    else if (res.winner === 'draw') { xp = Math.floor(df.reward.xp / 2); coins = Math.floor(df.reward.coins / 2); }
    else { xp = Math.max(1, Math.floor(df.reward.xp / 4)); coins = Math.max(1, Math.floor(df.reward.coins / 4)); }
    gainXP(this.state, xp);
    addCoins(this.state, coins);
    this.saveActive(); // матч завершён → activeMatch = null, persist
    if (res.winner === 'player') sfx.correct(); else sfx.wrong();
    const title = els('duelResultTitle');
    if (title) title.textContent = res.winner === 'player' ? t("j.duel.win") : res.winner === 'bot' ? t("j.duel.lose") : t("j.duel.draw");
    const sec = els('duelResultSectors');
    if (sec) sec.textContent = t("j.duel.sectors-line", { you: res.sectorsWon.player, bot: res.sectorsWon.bot });
    const rw = els('duelResultReward');
    if (rw) rw.textContent = t("j.duel.reward", { xp, coins });
    const pet = els('duelResultPet');
    if (pet) {
      pet.classList.remove('happy', 'sad');
      if (this.ctx.mountSprite) this.ctx.mountSprite('duelResultPet', 'hori_desk', 3, this.ctx.hat ? this.ctx.hat() : null);
      pet.classList.add(res.winner === 'player' ? 'happy' : 'sad');
    }
    this.showPop('duelResultPop');
    this.renderMatch();
  }

  /* журнал матча из m.log */
  renderLog() {
    const m = this.match;
    const log = els('duelLog');
    if (!log || !m) return;
    log.innerHTML = '';
    const sideLabel = (side) => side === 'player' ? t("j.duel.you") : (m.bot.name || t("j.duel.bot-label"));
    const cardName = (uid) => {
      for (const s of DUEL_SECTORS) {
        for (const side of ['player', 'bot']) {
          const f = m.sectors[s][side].find((c) => c.uid === uid);
          if (f) return (m.cardMap[f.cardId] || {}).name || f.cardId;
        }
      }
      for (const side of ['player', 'bot']) {
        for (const c of m.destroyed[side]) if (c.uid === uid) return (m.cardMap[c.cardId] || {}).name || c.cardId;
      }
      return '?';
    };
    const cardNameById = (cardId) => (m.cardMap[cardId] || {}).name || cardId;
    for (const e of m.log) {
      const line = document.createElement('div');
      line.className = 'dl-line' + (e.t === 'round' ? ' dl-round' : '');
      let txt = e.t;
      if (e.t === 'start') txt = t("j.duel.log-start", { bot: m.bot.name || m.bot.id, difficulty: m.difficulty.id });
      else if (e.t === 'round') txt = t("j.duel.log-round", { n: e.n, energy: e.energy });
      else if (e.t === 'play') txt = t("j.duel.log-play", { side: sideLabel(e.side), card: cardNameById(e.card), sector: t(SECTOR_KEYS[e.sector] || "j.duel.sector-social") });
      else if (e.t === 'answer') txt = t(e.correct ? "j.duel.log-answer-ok" : "j.duel.log-answer-bad", { side: sideLabel(e.side) });
      else if (e.t === 'blocked') txt = t("j.duel.log-blocked");
      else if (e.t === 'weaken') txt = t("j.duel.log-weaken", { by: cardName(e.by), card: cardName(e.uid), amount: e.amount });
      else if (e.t === 'drain') txt = t("j.duel.log-drain", { by: cardName(e.by), card: cardName(e.uid), amount: e.amount });
      else if (e.t === 'revive') txt = t("j.duel.log-revive", { card: cardNameById(e.card), amount: e.amount });
      else if (e.t === 'destroy') txt = t("j.duel.log-destroy", { card: cardNameById(e.card) });
      else if (e.t === 'minus-enter') txt = t("j.duel.log-minus-enter", { amount: e.amount });
      else if (e.t === 'buff-attack') txt = t("j.duel.log-buff-attack");
      else if (e.t === 'result') txt = t("j.duel.log-result", { result: e.winner === 'player' ? t("j.duel.win") : e.winner === 'bot' ? t("j.duel.lose") : t("j.duel.draw") });
      line.textContent = txt;
      log.appendChild(line);
    }
    log.scrollTop = log.scrollHeight;
  }
}
