import { setActiveUserId, notifyRepoError } from './cloudSync.js';
import {
  DEFAULT_STUDENT_STATE,
  hydrateStudentState,
  importLocalStudentStateIfEmpty,
  clearCloudStudentStateCache,
} from './studentStateRepo.js';
import {
  hydrateMaterials,
  importLocalMaterialsIfEmpty,
  clearCloudMaterialsCache,
} from './materialsRepo.js';
import {
  hydrateQuizzes,
  importLocalQuizzesIfEmpty,
  clearCloudQuizzesCache,
} from './quizzesRepo.js';
import {
  hydrateChallenges,
  importLocalChallengesIfEmpty,
  clearCloudChallengesCache,
} from './challengesRepo.js';
import {
  hydrateRosterCollections,
  importLocalRosterIfEmpty,
  clearCloudRosterCache,
} from './cmsRosterRepo.js';
import {
  hydrateCodingTasks,
  importLocalCodingTasksIfEmpty,
  clearCloudCodingTasksCache,
} from './codingTasksRepo.js';

const importInFlight = new Map();

function importFlagKey(userId) {
  return `xplore_cloud_imported_v1_${userId}`;
}

export function clearAllCloudCaches() {
  setActiveUserId(null);
  clearCloudStudentStateCache();
  clearCloudMaterialsCache();
  clearCloudQuizzesCache();
  clearCloudChallengesCache();
  clearCloudRosterCache();
  clearCloudCodingTasksCache();
}

export async function hydrateUserCloudWorkspace(user, defaultStudentState = DEFAULT_STUDENT_STATE) {
  if (!user?.id) {
    clearAllCloudCaches();
    return { imported: false };
  }

  setActiveUserId(user.id);
  const flagKey = importFlagKey(user.id);
  const alreadyChecked = localStorage.getItem(flagKey) === 'true';
  let imported = false;

  if (!alreadyChecked) {
    if (!importInFlight.has(user.id)) {
      const task = (async () => {
        try {
          const results = await Promise.all([
            defaultStudentState ? importLocalStudentStateIfEmpty(user.id, defaultStudentState) : false,
            importLocalMaterialsIfEmpty(),
            importLocalQuizzesIfEmpty(),
            importLocalChallengesIfEmpty(),
            importLocalRosterIfEmpty(),
            importLocalCodingTasksIfEmpty(user.id),
          ]);
          localStorage.setItem(flagKey, 'true');
          return results.some(Boolean);
        } finally {
          importInFlight.delete(user.id);
        }
      })();
      importInFlight.set(user.id, task);
    }
    imported = await importInFlight.get(user.id);
  }

  await Promise.all([
    defaultStudentState ? hydrateStudentState(user, defaultStudentState) : Promise.resolve(null),
    hydrateMaterials(),
    hydrateQuizzes(),
    hydrateChallenges(),
    hydrateRosterCollections(),
    hydrateCodingTasks(),
  ]);

  return { imported };
}

export { notifyRepoError };
