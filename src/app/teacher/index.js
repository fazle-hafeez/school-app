import { Ionicons } from '@expo/vector-icons';
import { router, useFocusEffect } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useCallback, useRef, useState } from 'react';
import { ActivityIndicator, AppState, Pressable, ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import FilterModal from '../../components/FilterModal';
import HomeSkeleton from '../../components/HomeSkeleton';
import Toast from '../../components/Toast';
import { dateLabel, fetchRows, fmt, periodOf } from '../../lib/attendance';
import { clearCache, sync } from '../../lib/attendanceStore';
import { loadCached } from '../../lib/cache';
import { friendlyError } from '../../lib/errors';
import { isOffline } from '../../lib/network';
import { getProfile, supabase } from '../../lib/supabase';
import { useReconnect } from '../../lib/useReconnect';

const clean = (name) => String(name ?? '').trim().toLowerCase();
const titleCase = (text) => text.toLowerCase().replace(/(^|[\s-])(\S)/g, (m, space, letter) => space + letter.toUpperCase());

// Teacher ki classes aur har class ki ginti
async function fetchClasses(mode, date) {
  const { data: { session } } = await supabase.auth.getSession();
  if (!session) throw new Error('Please log in again.');

  const from = periodOf(mode, date);
  const to = mode === 'daily' ? from : fmt(new Date(date.getFullYear(), date.getMonth() + 1, 0));

  const rooms = await supabase.from('classes').select('id, name').eq('teacher_id', session.user.id).order('name');
  if (rooms.error) throw rooms.error;

  return Promise.all(rooms.data.map(async (room) => {
    const students = await supabase.from('students').select('id, name, roll_no').eq('class_id', room.id);
    if (students.error) throw students.error;
    const ids = students.data.map((s) => s.id);

    const [present, absent, leave] = await Promise.all(['present', 'absent', 'leave'].map(async (status) => {
      if (!ids.length) return 0;
      const { count, error } = await supabase
        .from('attendance')
        .select('student_id', { count: 'exact', head: true })
        .eq('status', status)
        .gte('date', from)
        .lte('date', to)
        .in('student_id', ids);
      if (error) throw error;
      return count;
    }));

    return { ...room, students: students.data, total: ids.length, present, absent, leave };
  }));
}

// Sirf login teacher ki apni hazri
async function fetchOwn(mode, period) {
  const me = await getProfile();
  const { data } = await loadCached(`rows:teachers-${mode}-${period}`, () => fetchRows('teachers', mode, period));
  return data
    .filter((r) => clean(r.name) === clean(me.full_name))
    .map((r) => ({ total: 1, present: Number(r.present), absent: Number(r.absent), leave: Number(r.on_leave) }));
}

function Stat({ icon, color, value, label, onPress }) {
  return (
    <Pressable accessibilityRole="button" onPress={onPress} className="flex-1 items-center rounded-2xl bg-white/10 py-3 active:opacity-70">
      <Ionicons name={icon} size={20} color={color} />
      <Text className="mt-1 text-xl font-extrabold text-white">{value}</Text>
      <Text className="text-xs text-soft">{label} ›</Text>
    </Pressable>
  );
}

function MenuCard({ title, sub, icon, color, tint, disabled, onPress }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: !!disabled }}
      disabled={disabled}
      onPress={onPress}
      className={`w-[48%] rounded-3xl bg-white p-4 active:opacity-70 ${disabled ? 'opacity-50' : ''}`}
    >
      <View className={`h-12 w-12 items-center justify-center rounded-2xl ${color}`}>
        <Ionicons name={icon} size={24} color={tint} />
      </View>
      <Text numberOfLines={1} className="mt-3 text-base font-bold text-brand">{title}</Text>
      <Text className="mt-0.5 text-xs text-muted">{sub}</Text>
    </Pressable>
  );
}

export default function TeacherHome() {
  const [profile, setProfile] = useState(null);
  const [filter, setFilter] = useState({ view: 'students', mode: 'daily', date: new Date() });
  const [open, setOpen] = useState(false);
  const [result, setResult] = useState(null); // classes
  const [own, setOwn] = useState(null); // apni hazri
  const [toast, setToast] = useState(null);

  const { view, mode, date } = filter;
  const isOwn = view === 'teachers';
  const daily = mode === 'daily';
  const period = periodOf(mode, date);
  const key = `${mode}-${period}`;
  const loading = result?.key !== key || (isOwn && own?.key !== key);
  const rows = loading ? [] : result.rows;
  const stats = loading ? [] : isOwn ? own.rows : rows;

  const reconnected = useReconnect(); // net aate hi dobara fetch

  // Din badal jaye to "aaj" wali date khud aage barhe
  const lastDay = useRef(new Date().toDateString());
  useFocusEffect(
    useCallback(() => {
      const roll = () => {
        const now = new Date();
        const old = lastDay.current;
        if (now.toDateString() === old) return;
        lastDay.current = now.toDateString();
        setFilter((f) => (f.date.toDateString() === old ? { ...f, date: now } : f));
      };
      roll();
      const sub = AppState.addEventListener('change', (state) => state === 'active' && roll());
      return () => sub.remove();
    }, [])
  );

  useFocusEffect(
    useCallback(() => {
      let active = true;
      getProfile().then((p) => active && setProfile(p)).catch(() => { });

      async function load() {
        // Pehle phone mein pari attendance bhejein, phir naya data layein
        if (!(await isOffline())) {
          const failed = await sync().catch((e) => e.message);
          if (failed && active) setToast({ type: 'error', message: failed });
        }
        const { data, offline } = await loadCached(`teacher:${key}`, () => fetchClasses(mode, date));
        if (active) setResult({ key, rows: data, offline, error: '' });
      }
      load().catch((e) => active && setResult({ key, rows: [], error: friendlyError(e) }));

      if (isOwn) {
        fetchOwn(mode, period)
          .then((data) => active && setOwn({ key, rows: data, error: '' }))
          .catch((e) => active && setOwn({ key, rows: [], error: friendlyError(e) }));
      }
      return () => { active = false; };
    }, [view, mode, date, key, reconnected])
  );

  const sum = (field) => stats.reduce((t, r) => t + r[field], 0);
  const present = sum('present');
  const absent = sum('absent');
  const leave = sum('leave');
  const marked = present + absent + leave;
  const base = daily ? sum('total') : marked;
  const percent = base ? Math.round((present / base) * 100) : 0;
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const monthEnd = new Date(date.getFullYear(), date.getMonth() + 1, 0);
  const running = !daily && monthEnd >= today; // mahina abhi chal raha hai
  const pending = rows.filter((r) => r.total > 0 && (daily ? r.present + r.absent + r.leave < r.total : r.present + r.absent + r.leave === 0));
  const approved = profile?.schools?.status === 'approved';
  const error = loading ? '' : result.error || (isOwn ? own.error : '');
  const noClass = !loading && !result.error && rows.length === 0;

  const needInternet = () => setToast({ type: 'error', message: 'Internet connection required.' });

  const openList = (status) =>
    router.push({ pathname: '/principal/attendance-list', params: { view, mode, period, status } });

  function openClass(room) {
    router.push({ pathname: '/principal/students', params: { id: room.id, title: room.name, date: fmt(date) } });
  }

  // Absent students ke parents ko message
  function openAbsent() {
    router.push({ pathname: '/principal/absent', params: { mode, date: fmt(date) } });
  }

  async function openFilter() {
    if (await isOffline()) return needInternet();
    setOpen(true);
  }

  async function signOut() {
    // Offline logout ke baad dobara login nahi ho sakta
    if (await isOffline()) return needInternet();
    await clearCache(); // pehle pending attendance sync hoti hai
    await supabase.auth.signOut();
    router.replace('/');
  }

  if (loading && !profile) return <HomeSkeleton />;
  return (
    <SafeAreaView className="flex-1 bg-brand" edges={['top', 'bottom']}>
      <StatusBar style="light" />
      <ScrollView className="bg-page" contentContainerClassName="pb-8" bounces={false} overScrollMode="never">
        <View className="rounded-b-[32px] bg-brand px-5 pb-6 pt-4">
          <View className="flex-row items-start gap-3">
            <View className="flex-1">
              <Text className="text-sm text-soft">Welcome, {titleCase(profile?.full_name ?? 'Teacher')}</Text>
              <Text className="mt-1 text-2xl font-extrabold text-white">{titleCase(profile?.schools?.name ?? '')}</Text>
              <View className="mt-2 flex-row items-center gap-1.5">
                <Ionicons name={approved ? 'checkmark-circle' : 'time'} size={16} color="#C8F560" />
                <Text className="text-xs text-lime">{approved ? 'Verified school' : 'Approval pending'}</Text>
              </View>
            </View>
            <Pressable accessibilityRole="button" accessibilityLabel="Sign out" onPress={signOut} className="h-12 w-12 items-center justify-center rounded-2xl bg-white/10 active:opacity-70">
              <Ionicons name="log-out-outline" size={22} color="#fff" />
            </Pressable>
          </View>

          <View className="mt-5 rounded-3xl bg-lime p-5">
            <View className="flex-row items-center justify-between">
              <Text className="text-sm font-semibold text-brand">{isOwn ? 'My attendance' : 'Students'} · {dateLabel(mode, date)}</Text>
              <Pressable accessibilityRole="button" accessibilityLabel="Filter" onPress={openFilter} className="rounded-xl bg-brand p-2">
                <Ionicons name="options-outline" size={20} color="#C8F560" />
              </Pressable>
            </View>
            {loading ? (
              <ActivityIndicator size="large" color="#0B2E26" className="py-8" />
            ) : (
              <>
                <Text className="text-6xl font-extrabold text-brand">{marked ? `${percent}%` : '—'}</Text>
                <View className="h-2.5 overflow-hidden rounded-full bg-brand/20">
                  <View className="h-full bg-brand" style={{ width: `${percent}%` }} />
                </View>
                <Text className="mt-2.5 text-sm font-semibold text-brand">
                  {daily
                    ? isOwn
                      ? marked ? 'Your attendance is marked' : 'Your attendance is not marked'
                      : `${marked} of ${sum('total')} students marked`
                    : `${running ? 'So far' : 'Final'}: ${present} present out of ${marked} entries`}
                </Text>
                {running && <Text className="text-xs text-brand">Final result after {monthEnd.toDateString()}</Text>}
              </>
            )}
          </View>

          <View className="mt-3 flex-row gap-3">
            <Stat icon="checkmark-circle" color="#C8F560" value={loading ? '…' : present} label="Present" onPress={() => openList('present')} />
            <Stat icon="close-circle" color="#FCA5A5" value={loading ? '…' : absent} label="Absent" onPress={() => openList('absent')} />
            <Stat icon="document-text" color="#FFE3C2" value={loading ? '…' : leave} label="Leave" onPress={() => openList('on_leave')} />
          </View>
        </View>

        {!loading && result.offline ? <Text className="px-5 pt-3 text-muted">Offline: showing saved data</Text> : null}
        {error ? <Text className="px-5 pt-3 text-red-700">{error}</Text> : null}

        <Text className="px-5 pt-5 text-lg font-extrabold text-brand">Manage</Text>
        <View className="flex-row flex-wrap justify-between gap-y-3 p-5 pt-3">
          {rows.map((room) => (
            <MenuCard key={room.id} title={room.name} sub={`${room.total} students`} icon="school" color="bg-lime/50" tint="#0B2E26" onPress={() => openClass(room)} />
          ))}
          {noClass && <MenuCard title="My class" sub="Not assigned" icon="school" color="bg-gray-100" tint="#6B7280" disabled />}
          <MenuCard title="Homework" sub="Add and list" icon="book" color="bg-peach" tint="#B45309" onPress={() => router.push('/shared/homework')} />
          <MenuCard title="Absent" sub="Message parents" icon="person-remove" color="bg-red-100" tint="#B91C1C" disabled={loading || rows.length === 0} onPress={openAbsent} />
          <MenuCard title="Results" sub="Coming soon" icon="trophy" color="bg-purple-100" tint="#7E22CE" disabled />
        </View>

        {pending.length > 0 && (
          <Pressable accessibilityRole="button" onPress={() => openClass(pending[0])} className="mx-5 flex-row items-center gap-3 rounded-3xl bg-peach p-4 active:opacity-70">
            <Ionicons name="alert-circle" size={28} color="#B45309" />
            <View className="flex-1">
              <Text className="font-bold text-brand">
                {daily ? 'Attendance pending for' : 'No attendance for'} {pending.length} {pending.length === 1 ? 'class' : 'classes'}
              </Text>
              <Text numberOfLines={2} className="mt-0.5 text-brand">{pending.map((r) => r.name).join(', ')}</Text>
            </View>
            <Ionicons name="chevron-forward" size={20} color="#0B2E26" />
          </Pressable>
        )}
      </ScrollView>

      <Toast toast={toast} onHide={() => setToast(null)} />

      <FilterModal
        visible={open}
        filter={filter}
        teacher
        onClose={() => setOpen(false)}
        onApply={(next) => {
          setFilter(next);
          setOpen(false);
        }}
      />
    </SafeAreaView>
  );
}