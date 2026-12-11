export function lessonKey(courseId, lessonId) { return courseId + '/' + lessonId; }

export function lessonProgress(state, key) { return state.lessons[key] || 0; }

export function saveLessonProgress(state, key, sceneIdx, totalScenes, gainedXp, gainXPFn) {
  const prev = state.lessons[key] || 0;
  if (sceneIdx + 1 > prev) state.lessons[key] = Math.min(totalScenes, sceneIdx + 1);
  if (state.lessons[key] >= totalScenes) {
    const doneKey = key + ':done';
    if (!state.lessons[doneKey]) {
      state.lessons[doneKey] = 1;
      if (gainXPFn) gainXPFn(state, gainedXp);
      return { completed: true, firstTime: true };
    }
    return { completed: true, firstTime: false };
  }
  return { completed: false };
}

export function courseProgress(state, course) {
  const total = course.lessons.length;
  const done = course.lessons.filter((l) => (state.lessons[course.id + '/' + l.id] || 0) >= l.scenes.length).length;
  return { done, total, pct: total ? Math.round(done / total * 100) : 0 };
}

export function totalProgress(state, courses) {
  let done = 0, total = 0;
  courses.forEach((c) => {
    const p = courseProgress(state, c);
    done += p.done; total += p.total;
  });
  return { done, total, pct: total ? Math.round(done / total * 100) : 0 };
}

/* ============ THEORY-RUNNER: старт урока и анти-фарм XP ============ */

/* Урок всегда стартует с первой сцены (idx: 0), даже если он уже пройден.
   prev — сохранённый прогресс ДО запуска: нужен, чтобы не начислять XP за повторно пройденные сцены. */
export function beginLessonRun(state, courseId, lessonId) {
  const key = lessonKey(courseId, lessonId);
  return { key, prev: lessonProgress(state, key), idx: 0 };
}

/* Продвижение по сцене: XP за сцену начисляется ТОЛЬКО если эта сцена не была пройдена раньше
   (sceneIdx >= prev). Возвращает { awarded, completed, firstTime } — firstTime = урок завершён впервые. */
export function advanceLessonRun(state, key, sceneIdx, totalScenes, scene, prev, gainXPFn) {
  const award = scene && scene.xp && sceneIdx >= prev ? scene.xp : 0;
  if (award && gainXPFn) gainXPFn(state, award);
  const before = lessonProgress(state, key);
  if (sceneIdx + 1 > before) state.lessons[key] = Math.min(totalScenes, sceneIdx + 1);
  const completed = lessonProgress(state, key) >= totalScenes;
  return { awarded: award, completed, firstTime: completed && before < totalScenes };
}

/* Динамическое меню теории: модель «курсы → уроки» с прогрессом (чистая ф-я, покрыта тестами) */
export function theoryMenuModel(state, courses) {
  return (courses || []).map((c) => {
    const p = courseProgress(state, c);
    return {
      id: c.id, emoji: c.emoji, title: c.title, color: c.color, progress: p,
      lessons: (c.lessons || []).map((l, i) => {
        const prog = lessonProgress(state, lessonKey(c.id, l.id));
        return { id: l.id, title: l.title, idx: i, scenes: l.scenes.length, done: prog >= l.scenes.length, started: prog > 0 };
      })
    };
  });
}
