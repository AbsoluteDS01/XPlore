import {
  isCloudMode,
  fetchCloudCollection,
  syncCloudCollection,
  importCollectionIfCloudEmpty,
  notifyRepoError,
  readLocalJson,
} from './cloudSync.js';

let cloudQuizzesCache = null;

function readLocalQuizzes() {
  const { found, value } = readLocalJson(['xplore_cms_quizzes', 'orbit_cms_quizzes']);
  if (found && Array.isArray(value)) return value;
  return null;
}

export function getQuizzes(fallback = []) {
  if (isCloudMode() && cloudQuizzesCache !== null) {
    return cloudQuizzesCache;
  }
  const local = readLocalQuizzes();
  return local !== null ? local : fallback;
}

export function getActiveQuizzes() {
  const list = getQuizzes([]);
  if (Array.isArray(list) && list.length > 0) {
    return list.filter((q) => q.active !== false);
  }
  return [];
}

export function saveQuizzes(quizzes) {
  const list = Array.isArray(quizzes) ? quizzes : [];
  if (isCloudMode()) {
    cloudQuizzesCache = [...list];
    syncCloudCollection('cms_quizzes', list, (q) => ({ active: q?.active !== false })).catch((err) => {
      notifyRepoError('Failed to save quizzes to cloud.', err);
    });
    return;
  }

  try {
    localStorage.setItem('xplore_cms_quizzes', JSON.stringify(list));
    localStorage.setItem('orbit_cms_quizzes', JSON.stringify(list));
  } catch {
    // ignore storage errors
  }
}

export function clearCloudQuizzesCache() {
  cloudQuizzesCache = null;
}

export async function importLocalQuizzesIfEmpty() {
  const local = readLocalQuizzes();
  if (!local || local.length === 0) return false;
  return importCollectionIfCloudEmpty('cms_quizzes', local, (q) => ({ active: q?.active !== false }));
}

export async function hydrateQuizzes() {
  if (!isCloudMode()) {
    cloudQuizzesCache = null;
    return getQuizzes([]);
  }
  const rows = await fetchCloudCollection('cms_quizzes');
  cloudQuizzesCache = rows || [];
  return cloudQuizzesCache;
}
