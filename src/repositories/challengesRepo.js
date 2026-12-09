import {
  isCloudMode,
  fetchCloudCollection,
  syncCloudCollection,
  importCollectionIfCloudEmpty,
  notifyRepoError,
  readLocalJson,
} from './cloudSync.js';

let cloudChallengesCache = null;

function readLocalChallenges() {
  const { found, value } = readLocalJson(['xplore_cms_challenges']);
  if (found && Array.isArray(value)) return value;
  return null;
}

export function getChallenges(fallback = []) {
  if (isCloudMode() && cloudChallengesCache !== null) {
    return cloudChallengesCache;
  }
  const local = readLocalChallenges();
  return local !== null ? local : fallback;
}

export function saveChallenges(challenges) {
  const list = Array.isArray(challenges) ? challenges : [];
  if (isCloudMode()) {
    cloudChallengesCache = [...list];
    syncCloudCollection('cms_challenges', list).catch((err) => {
      notifyRepoError('Failed to save challenges to cloud.', err);
    });
    return;
  }

  try {
    localStorage.setItem('xplore_cms_challenges', JSON.stringify(list));
  } catch {
    // ignore storage errors
  }
}

export function clearCloudChallengesCache() {
  cloudChallengesCache = null;
}

export async function importLocalChallengesIfEmpty() {
  const local = readLocalChallenges();
  if (!local || local.length === 0) return false;
  return importCollectionIfCloudEmpty('cms_challenges', local);
}

export async function hydrateChallenges() {
  if (!isCloudMode()) {
    cloudChallengesCache = null;
    return getChallenges([]);
  }
  const rows = await fetchCloudCollection('cms_challenges');
  cloudChallengesCache = rows || [];
  return cloudChallengesCache;
}
