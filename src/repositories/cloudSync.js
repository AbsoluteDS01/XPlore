import { supabase, isSupabaseConfigured } from '../lib/supabase.js';

let activeUserId = null;
let errorHandler = null;

export function setActiveUserId(userId) {
  activeUserId = userId || null;
}

export function getActiveUserId() {
  return activeUserId;
}

export function isCloudMode() {
  return Boolean(activeUserId && isSupabaseConfigured && supabase);
}

export function setRepoErrorHandler(fn) {
  errorHandler = typeof fn === 'function' ? fn : null;
}

export function notifyRepoError(message, err) {
  if (err) {
    console.warn('[XPlore Sync]', message, err?.message || err);
  }
  if (errorHandler) {
    errorHandler(message);
  }
}

export async function fetchCloudCollection(table) {
  if (!isCloudMode()) return null;
  const { data, error } = await supabase
    .from(table)
    .select('item_id, data, created_at')
    .eq('user_id', activeUserId)
    .order('created_at', { ascending: true });
  if (error) throw error;
  return (data || []).map((row) => ({
    ...(row.data || {}),
    id: row.data?.id ?? row.item_id,
  }));
}

export async function syncCloudCollection(table, items, mapExtra = null) {
  if (!isCloudMode()) return;
  const userId = activeUserId;
  const list = Array.isArray(items) ? items : [];

  const rows = list.map((item, idx) => {
    const itemId = String(item?.id ?? `${table}_${idx}`);
    const base = {
      user_id: userId,
      item_id: itemId,
      data: { ...item, id: item?.id ?? itemId },
    };
    return mapExtra ? { ...base, ...mapExtra(item) } : base;
  });

  if (rows.length > 0) {
    const { error: upsertErr } = await supabase
      .from(table)
      .upsert(rows, { onConflict: 'user_id,item_id' });
    if (upsertErr) throw upsertErr;
  }

  const { data: existing, error: listErr } = await supabase
    .from(table)
    .select('item_id')
    .eq('user_id', userId);
  if (listErr) throw listErr;

  const keepIds = new Set(rows.map((r) => r.item_id));
  const toDelete = (existing || [])
    .map((r) => r.item_id)
    .filter((id) => !keepIds.has(id));

  if (toDelete.length > 0) {
    const { error: delErr } = await supabase
      .from(table)
      .delete()
      .eq('user_id', userId)
      .in('item_id', toDelete);
    if (delErr) throw delErr;
  }
}

export async function importCollectionIfCloudEmpty(table, items, mapExtra = null) {
  if (!isCloudMode() || !Array.isArray(items) || items.length === 0) return false;
  const { data: existing, error } = await supabase
    .from(table)
    .select('item_id')
    .eq('user_id', activeUserId)
    .limit(1);
  if (error) throw error;
  if (existing && existing.length > 0) return false;

  const rows = items.map((item, idx) => {
    const itemId = String(item?.id ?? `${table}_${idx}`);
    const base = {
      user_id: activeUserId,
      item_id: itemId,
      data: { ...item, id: item?.id ?? itemId },
    };
    return mapExtra ? { ...base, ...mapExtra(item) } : base;
  });

  const { error: insertErr } = await supabase
    .from(table)
    .upsert(rows, { onConflict: 'user_id,item_id', ignoreDuplicates: true });
  if (insertErr) throw insertErr;
  return true;
}

export function readLocalJson(keys) {
  for (const key of keys) {
    try {
      const raw = localStorage.getItem(key);
      if (raw !== null) {
        return { found: true, key, value: JSON.parse(raw) };
      }
    } catch {
      // ignore malformed JSON
    }
  }
  return { found: false, key: null, value: null };
}
