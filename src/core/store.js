const SAVE_KEY = 'khomyagochi_pixel';
const SAVE_VERSION = 12;

const DEFAULT_STATE = () => ({
  version: SAVE_VERSION,
  health: 80, sec: 60, mood: 70,
  satiety: 80, satietyAt: 0,
  coins: 30, lvl: 1, xp: 0, streak: 0,
  lastDay: '',
  frozenStreak: 0,
  dailyXp: 0, dailyXpDay: '',
  habits: [], habitState: {},
  moodLog: [],
  lessons: {},
  owned: ['hat_none', 'wall_sky'],
  equipped: { hat: 'hat_none', wall: 'wall_sky' },
  items: { wifi: 0, cold: 0, key: 0, hint: 0 },
  buffs: { wifiUntil: 0, coldLeft: 0 },
  audience: 'student',
  onboarded: false,
  notifications: false,
  stats: { correct: 0, total: 0 },
  fr: { boxes: {}, lessons: {}, delf: { sets: {} } }, // модуль «Французский»: SRS-боксы, уроки, прогресс DELF-сетов (статьи — лениво в frState)
  seenEvents: [], // пилот: id встреченных security-событий (счётчик «Сценарии: X из 15»)
  quiz: { pre: null, post: null, postOffered: false }, // пилот: pre/post-тест «Проверь себя», результат { pct, at, byType: { text: {c,t}, spot: {c,t} } }
  pilotCode: '', // пилот: код участника (напр. BGU2027) — в начале выгрузки результатов
  duel: { unlocked: 1, wins: 0, losses: 0, draws: 0, lastMatch: null, activeMatch: null } // «Кибердуэль»: прогресс + последний матч + активный матч (миграции 10→11, 11→12)
});

const MIGRATIONS = {
  1: (s) => {
    s.version = 2;
    if (!s.frozenStreak) s.frozenStreak = 0;
    if (s.dailyXp === undefined) { s.dailyXp = 0; s.dailyXpDay = ''; }
    if (!s.lessons) s.lessons = {};
    return s;
  },
  2: (s) => {
    s.version = 3;
    if (s.satiety === undefined || s.satiety === null) s.satiety = 80;
    if (!s.satietyAt) s.satietyAt = Date.now();
    // дефолтные обои теперь «Небесные» (wall_sky) — сохраняем прежний голубой вид комнаты
    if (s.equipped && s.equipped.wall === 'wall_rose' && !(s.owned || []).includes('wall_sky')) {
      s.owned.push('wall_sky');
      s.equipped.wall = 'wall_sky';
    }
    return s;
  },
  3: (s) => {
    s.version = 4;
    if (!s.fr || typeof s.fr !== 'object') s.fr = { boxes: {}, lessons: {} };
    if (!s.fr.boxes) s.fr.boxes = {};
    if (!s.fr.lessons) s.fr.lessons = {};
    return s;
  },
  4: (s) => {
    s.version = 5;
    if (!Array.isArray(s.seenEvents)) s.seenEvents = [];
    return s;
  },
  5: (s) => {
    s.version = 6;
    if (!s.quiz || typeof s.quiz !== 'object') s.quiz = { pre: null, post: null, postOffered: false };
    if (s.quiz.pre === undefined) s.quiz.pre = null;
    if (s.quiz.post === undefined) s.quiz.post = null;
    if (s.quiz.postOffered === undefined) s.quiz.postOffered = false;
    return s;
  },
  6: (s) => {
    s.version = 7;
    if (typeof s.pilotCode !== 'string') s.pilotCode = '';
    return s;
  },
  7: (s) => {
    s.version = 8;
    // квиз: добавляем разбивку по типам вопросов (текст vs spot-сцена); старый формат { pct, at } — 10 текстовых вопросов, spot ещё не было
    const fixResult = (r) => {
      if (!r || typeof r !== 'object') return r;
      if (!r.byType || typeof r.byType !== 'object') {
        r.byType = { text: { c: Math.round((r.pct || 0) / 100 * 10), t: 10 }, spot: { c: 0, t: 0 } };
      }
      return r;
    };
    if (s.quiz && typeof s.quiz === 'object') {
      s.quiz.pre = fixResult(s.quiz.pre);
      s.quiz.post = fixResult(s.quiz.post);
    }
    return s;
  },
  8: (s) => {
    s.version = 9;
    // прогресс уроков: единый ключ 'course/lesson' (lessonKey); старые ключи 'course:lesson' переводим в новый формат
    if (s.lessons && typeof s.lessons === 'object') {
      const out = {};
      for (const [k, v] of Object.entries(s.lessons)) {
        const nk = k.indexOf(':') >= 0 ? k.replace(':', '/') : k; // первый ':' → '/' ('sec_basics:phishing:done' → 'sec_basics/phishing:done')
        out[nk] = Math.max(out[nk] || 0, typeof v === 'number' ? v : 0);
      }
      s.lessons = out;
    }
    return s;
  },
  9: (s) => {
    s.version = 10;
    // DELF-тренажёр: прогресс пройденных сетов живёт в fr.delf.sets
    if (!s.fr || typeof s.fr !== 'object') s.fr = { boxes: {}, lessons: {} };
    if (!s.fr.delf || typeof s.fr.delf !== 'object') s.fr.delf = { sets: {} };
    if (!s.fr.delf.sets || typeof s.fr.delf.sets !== 'object') s.fr.delf.sets = {};
    return s;
  },
  10: (s) => {
    s.version = 11;
    // «Кибердуэль»: прогресс дуэлей (unlocked/wins/losses/draws/lastMatch) — идемпотентно
    if (!s.duel || typeof s.duel !== 'object') s.duel = {};
    if (!Number.isInteger(s.duel.unlocked) || s.duel.unlocked < 1) s.duel.unlocked = 1;
    if (!Number.isInteger(s.duel.wins) || s.duel.wins < 0) s.duel.wins = 0;
    if (!Number.isInteger(s.duel.losses) || s.duel.losses < 0) s.duel.losses = 0;
    if (!Number.isInteger(s.duel.draws) || s.duel.draws < 0) s.duel.draws = 0;
    if (!s.duel.lastMatch || typeof s.duel.lastMatch !== 'object') s.duel.lastMatch = null;
    return s;
  },
  11: (s) => {
    s.version = 12;
    // «Кибердуэль»: активный (незавершённый) матч — сериализованное состояние движка; старый прогресс не теряется
    if (!s.duel || typeof s.duel !== 'object') s.duel = { unlocked: 1, wins: 0, losses: 0, draws: 0, lastMatch: null };
    if (s.duel.activeMatch === undefined) s.duel.activeMatch = null;
    return s;
  }
};

function migrate(raw) {
  if (!raw || typeof raw !== 'object') return DEFAULT_STATE();
  let s = Object.assign(DEFAULT_STATE(), raw);
  const v = raw.version || 1;
  let cur = v;
  while (cur < SAVE_VERSION) {
    s = (MIGRATIONS[cur] || ((x) => x))(s);
    cur = s.version;
  }
  return s;
}

const BACKUP_KEY = SAVE_KEY + '.bak';

export function load() {
  // Сначала основной ключ, при порче/отсутствии — бэкап (чтобы прогресс не «пропадал»)
  try {
    const d = localStorage.getItem(SAVE_KEY);
    if (d) return migrate(JSON.parse(d));
  } catch (e) { /* падаем на бэкап ниже */ }
  try {
    const b = localStorage.getItem(BACKUP_KEY);
    if (b) return migrate(JSON.parse(b));
  } catch (e) { /* бэкап тоже битый */ }
  return DEFAULT_STATE();
}

export function save(state) {
  try {
    const json = JSON.stringify(state);
    localStorage.setItem(SAVE_KEY, json);
    localStorage.setItem(BACKUP_KEY, json); // страховка от потери сохранения
  } catch (e) {}
}

export function wipe() {
  try { localStorage.removeItem(SAVE_KEY); localStorage.removeItem(BACKUP_KEY); } catch (e) {}
}

export function freshState() { return DEFAULT_STATE(); }
export { SAVE_VERSION, SAVE_KEY, BACKUP_KEY, migrate, DEFAULT_STATE, MIGRATIONS };
