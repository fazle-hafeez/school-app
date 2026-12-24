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

  for (const [key, rows] of Object.entries(read(PENDING, {}))) {
    const { error } = await supabase.from('attendance').upsert(
      rows.map((row) => ({ ...row, marked_by: session.user.id })),
      { onConflict: 'student_id,date' }
    );
    if (error) return error.message;

    const pending = read(PENDING, {});
    // Keep it if the user saved again while we were sending
    if (JSON.stringify(pending[key]) === JSON.stringify(rows)) {
      delete pending[key];
      write(PENDING, pending);
    }
  }
  return null;
}