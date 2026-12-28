import { supabase } from './supabase';

export const fmt = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

export function dateLabel(mode, date) {
  if (mode === 'monthly') return date.toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
  return fmt(date) === fmt(new Date()) ? 'Today' : date.toDateString();
}

export const periodOf = (mode, date) =>
  fmt(mode === 'daily' ? date : new Date(date.getFullYear(), date.getMonth(), 1));

export async function fetchRows(view, mode, period) {
  const students = view === 'students';
  const daily = mode === 'daily';
  const name = daily
    ? (students ? 'class_summary' : 'teacher_summary')
    : (students ? 'student_month' : 'teacher_month');
  const { data, error } = await supabase.rpc(name, daily ? { day: period } : { first_day: period });
  if (error) throw error;
  if (students || !daily) return data;
  return data.map((t) => ({
    name: t.name,
    present: t.status === 'present' ? 1 : 0,
    absent: t.status === 'absent' ? 1 : 0,
    on_leave: t.status === 'leave' ? 1 : 0,
    total: 1,
    reasons: t.status === 'leave' ? [{ date: period, reason: t.reason }] : [],
  }));
}