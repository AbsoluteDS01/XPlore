import {
  isCloudMode,
  fetchCloudCollection,
  syncCloudCollection,
  importCollectionIfCloudEmpty,
  notifyRepoError,
  readLocalJson,
} from './cloudSync.js';

const KEY_TO_TABLE = {
  xplore_cms_students: 'cms_students',
  xplore_cms_announcements: 'cms_announcements',
  xplore_cms_activities: 'cms_activities',
};

const cloudCache = {
  xplore_cms_students: null,
  xplore_cms_announcements: null,
  xplore_cms_activities: null,
};

function readLocalArray(key) {
  const { found, value } = readLocalJson([key]);
  if (found && Array.isArray(value)) return value;
  return null;
}

export function getRosterCollection(key, fallback = []) {
  if (isCloudMode() && cloudCache[key] !== null) {
    return cloudCache[key];
  }
  const local = readLocalArray(key);
  if (local !== null) return local;
  try {
    localStorage.setItem(key, JSON.stringify(fallback));
  } catch {
    // ignore
  }
  return fallback;
}

export function saveRosterCollection(key, items) {
  const list = Array.isArray(items) ? items : [];
  const table = KEY_TO_TABLE[key];
  if (isCloudMode() && table) {
    cloudCache[key] = [...list];
    syncCloudCollection(table, list).catch((err) => {
      notifyRepoError(`Failed to sync ${table} to cloud.`, err);
    });
    return;
  }

  try {
    localStorage.setItem(key, JSON.stringify(list));
  } catch {
    // ignore
  }
}

export function clearCloudRosterCache() {
  Object.keys(cloudCache).forEach((k) => {
    cloudCache[k] = null;
  });
}

export async function importLocalRosterIfEmpty() {
  const results = [];
  for (const [key, table] of Object.entries(KEY_TO_TABLE)) {
    const local = readLocalArray(key);
    if (local && local.length > 0) {
      results.push(await importCollectionIfCloudEmpty(table, local));
    }
  }
  return results.some(Boolean);
}

export async function hydrateRosterCollections() {
  if (!isCloudMode()) {
    clearCloudRosterCache();
    return {};
  }
  const entries = await Promise.all(
    Object.entries(KEY_TO_TABLE).map(async ([key, table]) => {
      const rows = await fetchCloudCollection(table);
      cloudCache[key] = rows || [];
      return [key, cloudCache[key]];
    })
  );
  return Object.fromEntries(entries);
}
