import { supabase } from '../lib/supabase.js';
import { isCloudMode, getActiveUserId, notifyRepoError, readLocalJson } from './cloudSync.js';

const PLATFORM_KEYS = {
  leetcode: ['xplore_active_leetcode_task', 'orbit_active_leetcode_task'],
  codeforces: ['xplore_active_codeforces_task', 'orbit_active_codeforces_task'],
  github: ['xplore_active_github_task', 'orbit_active_github_task'],
};

let cloudTasksCache = null;

function readLocalTask(platform) {
  const keys = PLATFORM_KEYS[platform] || [];
  const { found, value } = readLocalJson(keys);
  return found && value && typeof value === 'object' ? value : null;
}

export function getCodingTask(platform) {
  if (isCloudMode() && cloudTasksCache && platform in cloudTasksCache) {
    return cloudTasksCache[platform];
  }
  return readLocalTask(platform);
}

export function saveCodingTask(platform, taskData) {
  if (isCloudMode()) {
    cloudTasksCache = { ...(cloudTasksCache || {}), [platform]: taskData };
    supabase
      .from('coding_tasks')
      .upsert(
        {
          user_id: getActiveUserId(),
          platform,
          data: taskData,
        },
        { onConflict: 'user_id,platform' }
      )
      .then(({ error }) => {
        if (error) notifyRepoError('Failed to save coding assignment to cloud.', error);
      });
    return;
  }

  const keys = PLATFORM_KEYS[platform] || [];
  keys.forEach((k) => {
    try {
      localStorage.setItem(k, JSON.stringify(taskData));
    } catch {
      // ignore
    }
  });
}

export function clearCloudCodingTasksCache() {
  cloudTasksCache = null;
}

export async function importLocalCodingTasksIfEmpty(userId) {
  const localEntries = Object.keys(PLATFORM_KEYS)
    .map((platform) => [platform, readLocalTask(platform)])
    .filter(([, data]) => Boolean(data));
  if (localEntries.length === 0) return false;

  const { data: existing, error } = await supabase
    .from('coding_tasks')
    .select('platform')
    .eq('user_id', userId)
    .limit(1);
  if (error) throw error;
  if (existing && existing.length > 0) return false;

  const rows = localEntries.map(([platform, data]) => ({
    user_id: userId,
    platform,
    data,
  }));

  const { error: insertErr } = await supabase
    .from('coding_tasks')
    .upsert(rows, { onConflict: 'user_id,platform', ignoreDuplicates: true });
  if (insertErr) throw insertErr;
  return true;
}

export async function hydrateCodingTasks() {
  if (!isCloudMode()) {
    cloudTasksCache = null;
    return {};
  }

  const { data, error } = await supabase
    .from('coding_tasks')
    .select('platform, data')
    .eq('user_id', getActiveUserId());
  if (error) throw error;

  const map = {};
  (data || []).forEach((row) => {
    map[row.platform] = row.data;
  });
  cloudTasksCache = map;
  return map;
}
