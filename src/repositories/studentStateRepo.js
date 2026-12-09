import { supabase } from '../lib/supabase.js';
import { isCloudMode, getActiveUserId, notifyRepoError, readLocalJson } from './cloudSync.js';

export const DEFAULT_STUDENT_STATE = {
  name: 'Maya Chen',
  email: 'maya.chen@university.edu',
  xp: 0,
  xpTarget: 1200,
  level: 1,
  levelTitle: 'Candidate',
  tasksDone: 0,
  streak: 1,
  badgesEarned: 0,
  avatar: 'MC',
  quizCompleted: false,
  challengeCompleted: false,
  rollBadgeRedeemed: false,
  flashcardsMastered: false,
  activeQuizId: null,
  completedQuizIds: {},
  readMaterialIds: {},
};

let cloudStateCache = null;

function mapRowToState(row, defaultState) {
  return {
    ...defaultState,
    name: row.name ?? defaultState.name,
    email: row.email ?? defaultState.email,
    xp: row.xp ?? defaultState.xp,
    xpTarget: row.xp_target ?? defaultState.xpTarget,
    level: row.level ?? defaultState.level,
    levelTitle: row.level_title ?? defaultState.levelTitle,
    tasksDone: row.tasks_done ?? defaultState.tasksDone,
    streak: row.streak ?? defaultState.streak,
    badgesEarned: row.badges_earned ?? defaultState.badgesEarned,
    avatar: row.avatar ?? defaultState.avatar,
    quizCompleted: Boolean(row.quiz_completed),
    challengeCompleted: Boolean(row.challenge_completed),
    rollBadgeRedeemed: Boolean(row.roll_badge_redeemed),
    flashcardsMastered: Boolean(row.flashcards_mastered),
    activeQuizId: row.active_quiz_id ?? null,
    completedQuizIds: row.completed_quiz_ids || {},
    readMaterialIds: row.read_material_ids || {},
  };
}

function mapStateToRow(userId, state) {
  return {
    user_id: userId,
    name: state.name || 'Maya Chen',
    email: state.email || null,
    xp: Number(state.xp) || 0,
    xp_target: Number(state.xpTarget) || 1200,
    level: Number(state.level) || 1,
    level_title: state.levelTitle || 'Candidate',
    tasks_done: Number(state.tasksDone) || 0,
    streak: Number(state.streak) || 1,
    badges_earned: Number(state.badgesEarned) || 0,
    avatar: state.avatar || 'MC',
    quiz_completed: Boolean(state.quizCompleted),
    challenge_completed: Boolean(state.challengeCompleted),
    roll_badge_redeemed: Boolean(state.rollBadgeRedeemed),
    flashcards_mastered: Boolean(state.flashcardsMastered),
    active_quiz_id: state.activeQuizId || null,
    completed_quiz_ids: state.completedQuizIds || {},
    read_material_ids: state.readMaterialIds || {},
  };
}

function normalizeLegacyState(parsed, defaultState) {
  const next = { ...defaultState, ...parsed };
  if (!next.avatar || next.avatar.length > 2 || next.levelTitle === 'Explorer' || next.levelTitle === 'Stellar Voyager') {
    next.avatar = 'MC';
    next.levelTitle = 'Enrolled Student';
  }
  return next;
}

export function loadLocalStudentState(defaultState) {
  const { found, value } = readLocalJson(['xplore_merged_state', 'orbit_merged_state']);
  if (found && value && typeof value === 'object') {
    return normalizeLegacyState(value, defaultState);
  }
  return null;
}

export function loadState(defaultState) {
  if (isCloudMode() && cloudStateCache) {
    return { ...defaultState, ...cloudStateCache };
  }
  const local = loadLocalStudentState(defaultState);
  return local || { ...defaultState };
}

export function saveState(state) {
  if (isCloudMode()) {
    cloudStateCache = { ...state };
    const userId = getActiveUserId();
    supabase
      .from('student_states')
      .upsert(mapStateToRow(userId, state), { onConflict: 'user_id' })
      .then(({ error }) => {
        if (error) notifyRepoError('Failed to save progress to cloud.', error);
      });
    return;
  }

  try {
    localStorage.setItem('xplore_merged_state', JSON.stringify(state));
    localStorage.setItem('orbit_merged_state', JSON.stringify(state));
  } catch {
    // ignore storage quota errors
  }
}

export function clearCloudStudentStateCache() {
  cloudStateCache = null;
}

export async function importLocalStudentStateIfEmpty(userId, defaultState) {
  const local = loadLocalStudentState(defaultState);
  if (!local) return false;

  const { data: existing, error } = await supabase
    .from('student_states')
    .select('user_id')
    .eq('user_id', userId)
    .maybeSingle();
  if (error) throw error;
  if (existing) return false;

  const { error: insertErr } = await supabase
    .from('student_states')
    .upsert(mapStateToRow(userId, local), { onConflict: 'user_id', ignoreDuplicates: true });
  if (insertErr) throw insertErr;
  return true;
}

export async function hydrateStudentState(user, defaultState) {
  if (!isCloudMode()) {
    cloudStateCache = null;
    return loadState(defaultState);
  }

  const { data, error } = await supabase
    .from('student_states')
    .select('*')
    .eq('user_id', user.id)
    .maybeSingle();
  if (error) throw error;

  if (data) {
    cloudStateCache = mapRowToState(data, defaultState);
    return { ...cloudStateCache };
  }

  const displayName =
    user.user_metadata?.full_name ||
    user.user_metadata?.name ||
    (user.email ? user.email.split('@')[0] : user.phone || 'Student');
  const initials = displayName
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0].toUpperCase())
    .join('') || 'XP';

  cloudStateCache = {
    ...defaultState,
    name: displayName,
    email: user.email || user.phone || '',
    avatar: initials,
  };
  return { ...cloudStateCache };
}
