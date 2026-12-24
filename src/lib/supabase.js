import { createClient } from '@supabase/supabase-js';
import 'expo-sqlite/localStorage/install';

export const supabase = createClient(
  process.env.EXPO_PUBLIC_SUPABASE_URL,
  process.env.EXPO_PUBLIC_SUPABASE_KEY,
  { auth: { storage: localStorage, autoRefreshToken: true, persistSession: true, detectSessionInUrl: false } }
);

export async function getProfile() {
  const { data: { session } } = await supabase.auth.getSession();
  if (!session) return null;
  const { data, error } = await supabase
    .from('profiles')
    .select('role, full_name, schools(name, status)')
    .eq('id', session.user.id)
    .maybeSingle();
  if (error) throw error;
  return data;
}