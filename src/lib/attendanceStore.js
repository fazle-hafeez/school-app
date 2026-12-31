import 'expo-sqlite/localStorage/install';
import { supabase } from './supabase';

const PENDING = 'attendance:pending';

export const read = (key, fallback) => JSON.parse(localStorage.getItem(key) ?? 'null') ?? fallback;
export const write = (key, value) => localStorage.setItem(key, JSON.stringify(value));
export const isPending = (key) => Boolean(read(PENDING, {})[key]);

export function queue(key, rows) {
  write(PENDING, { ...read(PENDING, {}), [key]: rows });
}

// Sends everything that is waiting. Returns an error message, or null on success.
export async function sync() {
  const { data: { session } } = await supabase.auth.getSession();
  if (!session) return 'Not signed in';

  let failed = null;
  for (const [key, rows] of Object.entries(read(PENDING, {}))) {
    const { error } = await supabase.from('attendance').upsert(
      rows.map((row) => ({ ...row, marked_by: session.user.id })),
      { onConflict: 'student_id,date' }
    );
    if (error) {
      // The database rejects holiday attendance, so retrying will never work
      const holiday = error.code === 'P0001' && /holiday/i.test(error.message);
      failed = error.message;
      if (holiday) {
        const waiting = read(PENDING, {});
        delete waiting[key];
        write(PENDING, waiting);
      }
      continue; // other classes keep syncing
    }

    const pending = read(PENDING, {});
    // Keep it if the user saved again while we were sending
    if (JSON.stringify(pending[key]) === JSON.stringify(rows)) {
      delete pending[key];
      write(PENDING, pending);
    }
  }
  return failed;
}

// Logout se PEHLE chalayein. Sirf hamara cache mitata hai, login ka data nahi chherta.
export async function clearCache() {
  try {
    await sync();
  } catch {
    // internet na ho to pending attendance phone mein hi rehti hai
  }
  const pending = Object.keys(read(PENDING, {}));
  const keep = new Set([PENDING, ...pending, ...pending.map((k) => `${k}:reasons`)]);
  const keys = Array.from({ length: localStorage.length }, (_, i) => localStorage.key(i));
  keys
    .filter((k) => k === 'lastUser' || /^(attendance|students|classes):/.test(k))
    .filter((k) => !keep.has(k))
    .forEach((k) => localStorage.removeItem(k));
}