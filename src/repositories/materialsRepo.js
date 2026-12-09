import {
  isCloudMode,
  fetchCloudCollection,
  syncCloudCollection,
  importCollectionIfCloudEmpty,
  notifyRepoError,
  readLocalJson,
} from './cloudSync.js';

let cloudMaterialsCache = null;

function readLocalMaterials() {
  const { found, value } = readLocalJson(['xplore_cms_materials']);
  if (!found || !Array.isArray(value)) return null;
  const serialized = JSON.stringify(value);
  const legacyCheck = ['Kep' + 'ler', 'Pla' + 'netary', 'Tree_Algorithms'];
  if (legacyCheck.some((kw) => serialized.includes(kw))) {
    return [];
  }
  return value;
}

export function getMaterials(defaultMaterials = []) {
  if (isCloudMode() && cloudMaterialsCache !== null) {
    return cloudMaterialsCache;
  }
  const local = readLocalMaterials();
  return local !== null ? local : defaultMaterials;
}

export function saveMaterials(materials) {
  const list = Array.isArray(materials) ? materials : [];
  if (isCloudMode()) {
    cloudMaterialsCache = [...list];
    syncCloudCollection('cms_materials', list).catch((err) => {
      notifyRepoError('Failed to save materials to cloud.', err);
    });
    return;
  }

  try {
    localStorage.setItem('xplore_cms_materials', JSON.stringify(list));
  } catch {
    // ignore storage errors
  }
}

export function clearCloudMaterialsCache() {
  cloudMaterialsCache = null;
}

export async function importLocalMaterialsIfEmpty() {
  const local = readLocalMaterials();
  if (!local || local.length === 0) return false;
  return importCollectionIfCloudEmpty('cms_materials', local);
}

export async function hydrateMaterials() {
  if (!isCloudMode()) {
    cloudMaterialsCache = null;
    return getMaterials([]);
  }
  const rows = await fetchCloudCollection('cms_materials');
  cloudMaterialsCache = rows || [];
  return cloudMaterialsCache;
}
