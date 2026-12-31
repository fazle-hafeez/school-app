import { createClient } from '@supabase/supabase-js';
import 'expo-sqlite/localStorage/install';
import { isOffline } from './network';

export const supabase = createClient(
  process.env.EXPO_PUBLIC_SUPABASE_URL,
  process.env.EXPO_PUBLIC_SUPABASE_KEY,
  { auth: { storage: localStorage, autoRefreshToken: true, persistSession: true, detectSessionInUrl: false } }
);

// "attendance:" se shuru, taake attendanceStore ka clearCache() ise bhi saaf kare
const PROFILE_KEY = 'attendance:profile';

export function savedProfile() {
  try {
    return JSON.parse(localStorage.getItem(PROFILE_KEY));
  } catch {
    return null;
  }
}

// Kisi bhi screen se logout ho, saved profile mit jaye
supabase.auth.onAuthStateChange((event) => {
  if (event === 'SIGNED_OUT') localStorage.removeItem(PROFILE_KEY);
});

export async function getProfile() {
  const saved = savedProfile();
  if (await isOffline()) return saved;

  const { data: { session } } = await supabase.auth.getSession();
  if (!session) return null;
  const { data, error } = await supabase
    .from('profiles')
    .select('role, full_name, avatar_url, schools(name, status, logo_url)')
    .eq('id', session.user.id)
    .maybeSingle();
  if (error) {
    if (saved?.id === session.user.id) return saved;
    throw error;
  }
  if (data) localStorage.setItem(PROFILE_KEY, JSON.stringify({ id: session.user.id, ...data }));
  return data;
}