/* ===== Внутренняя история экранов через History API =====
   Каждый экран игры — шаг истории браузера, жест «назад» ходит по экранам.
   Все обращения к history обёрнуты в try/catch: в iframe / standalone PWA /
   там, где History API недоступен, игра просто работает без внутренней истории. */

/* Текущее состояние history (или null). */
export function readScreenState(hist) {
  try {
    const st = hist && hist.state;
    return st && typeof st === 'object' ? st : null;
  } catch { return null; }
}

/* pushState одного шага. Повторный переход на тот же экран/оверлей не дублируется.
   Возвращает true, если шаг записан. */
export function pushScreen(hist, entry, now = Date.now()) {
  try {
    if (!hist || typeof hist.pushState !== 'function') return false;
    const cur = readScreenState(hist);
    if (cur && cur.screen === entry.screen && (cur.overlay || null) === (entry.overlay || null)) return false;
    hist.pushState({ screen: entry.screen, overlay: entry.overlay || null, ts: now }, '');
    return true;
  } catch { return false; }
}

/* replaceState для стартового экрана при загрузке — не раздувает историю. */
export function replaceScreen(hist, entry, now = Date.now()) {
  try {
    if (!hist || typeof hist.replaceState !== 'function') return false;
    hist.replaceState({ screen: entry.screen, overlay: entry.overlay || null, ts: now }, '');
    return true;
  } catch { return false; }
}

/* popstate → что делать:
   { action: 'none' }                    — state нет/чужой: браузер ведёт себя стандартно (выход с сайта)
   { action: 'screen', screen }          — перейти на экран без нового pushState
   { action: 'overlay', screen, overlay }— закрыть оверлей и перейти на экран (без pushState) */
export function resolvePopState(event) {
  const st = event && event.state;
  if (!st || typeof st !== 'object' || typeof st.screen !== 'string') return { action: 'none' };
  if (st.overlay) return { action: 'overlay', screen: st.screen, overlay: st.overlay };
  return { action: 'screen', screen: st.screen };
}
