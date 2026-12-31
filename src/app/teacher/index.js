import { Ionicons } from '@expo/vector-icons';
import { router, useFocusEffect } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useCallback, useRef, useState } from 'react';
import { AppState, Image, Pressable, ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AttendanceSkeleton, EmptyState, HomeworkSkeleton, ProgressSkeleton } from '../../components/CardStates';
import { Card, Donut, Sidebar, StatCard } from '../../components/DashboardUI';
import FilterModal from '../../components/FilterModal';
import HomeSkeleton from '../../components/HomeSkeleton';
import LeaveBell from '../../components/LeaveBell';
import Toast from '../../components/Toast';
import UpcomingExams from '../../components/UpcomingExams';
import { dateLabel, fetchRows, fmt, periodOf } from '../../lib/attendance';
import { clearCache, sync } from '../../lib/attendanceStore';
import { loadCached } from '../../lib/cache';
import { friendlyError } from '../../lib/errors';
import { isOffline } from '../../lib/network';
import { getProfile, supabase } from '../../lib/supabase';
import { useReconnect } from '../../lib/useReconnect';

const menu = [
  { title: 'Dashboard', icon: 'home' },
  { title: 'Attendance', icon: 'checkbox', action: 'class' },
  { title: 'Homework', icon: 'book', path: '/shared/homework' },
  { title: 'Results', icon: 'stats-chart', path: '/shared/results' },
  { title: 'Absent Messages', icon: 'chatbubbles', path: '/principal/absent' },
  { title: 'My Leave', icon: 'airplane', path: '/shared/my-leave' },
  { title: 'Profile', icon: 'person-circle', path: '/shared/profile' },
];

const PROGRESS = [
  ['excellent', 'Excellent', 'trophy', '#059669', '#ECFDF5'],
  ['good', 'Good', 'thumbs-up', '#2563EB', '#EFF6FF'],
  ['average', 'Average', 'trending-up', '#D97706', '#FFFBEB'],
  ['needs_help', 'Needs Help', 'hand-left', '#DC2626', '#FEF2F2'],
];

const COLORS = ['#F59E0B', '#2F80ED', '#7C3AED']; // homework icons
const clean = (name) => String(name ?? '').trim().toLowerCase();
const titleCase = (text) => text.toLowerCase().replace(/(^|[\s-])(\S)/g, (m, space, letter) => space + letter.toUpperCase());

async function currentUser() {
  const { data: { session } } = await supabase.auth.getSession();
  if (!session) throw new Error('Please log in again.');
  return session.user.id;
}

// Class incharge wali classes aur un ki hazri
async function fetchClasses(mode, date) {
  const userId = await currentUser();
  const from = periodOf(mode, date);
  const to = mode === 'daily' ? from : fmt(new Date(date.getFullYear(), date.getMonth() + 1, 0));

  const rooms = await supabase.from('classes').select('id, name').eq('teacher_id', userId).order('name');
  if (rooms.error) throw rooms.error;

  return Promise.all(rooms.data.map(async (room) => {
    const students = await supabase.from('students').select('id').eq('class_id', room.id);
    if (students.error) throw students.error;
    const ids = students.data.map((s) => s.id);

    const [present, absent, leave] = await Promise.all(['present', 'absent', 'leave'].map(async (status) => {
      if (!ids.length) return 0;
      const { count, error } = await supabase.from('attendance')
        .select('student_id', { count: 'exact', head: true })
        .eq('status', status).gte('date', from).lte('date', to).in('student_id', ids);
      if (error) throw error;
      return count;
    }));

    return { ...room, total: ids.length, present, absent, leave };
  }));
}

// Tamam classes (incharge + subject), students aur homework
async function fetchSummary() {
  const userId = await currentUser();
  const [own, subjects, homework] = await Promise.all([
    supabase.from('classes').select('id, name').eq('teacher_id', userId),
    supabase.from('class_subjects').select('class_id, classes(name)').eq('teacher_id', userId),
    supabase.from('homework').select('id, subject, title, due_date, classes(name)')
      .gte('due_date', fmt(new Date())).order('due_date'),
  ]);
  const error = own.error || subjects.error || homework.error;
  if (error) throw error;

  const names = Object.fromEntries([
    ...own.data.map((c) => [c.id, c.name]),
    ...subjects.data.map((s) => [s.class_id, s.classes?.name]),
  ]);
  const ids = Object.keys(names);
  let students = 0;
  if (ids.length) {
    const result = await supabase.from('students').select('id', { count: 'exact', head: true }).in('class_id', ids);
    if (result.error) throw result.error;
    students = result.count;
  }
  return {
    classNames: Object.values(names).filter(Boolean).sort((a, b) => a.localeCompare(b, undefined, { numeric: true })),
    classCount: ids.length,
    students,
    homework: homework.data,
  };
}

// Is mahine ke results se students ki progress
async function fetchProgress() {
  const now = new Date();
  const { data, error } = await supabase
    .rpc('student_progress', { from_date: fmt(new Date(now.getFullYear(), now.getMonth(), 1)) })
    .single();
  if (error) throw error;
  return data;
}

// Sirf login teacher ki apni hazri
async function fetchOwn(mode, period) {
  const me = await getProfile();
  const { data } = await loadCached(`rows:teachers-${mode}-${period}`, () => fetchRows('teachers', mode, period));
  return data
    .filter((r) => clean(r.name) === clean(me.full_name))
    .map((r) => ({ total: 1, present: Number(r.present), absent: Number(r.absent), leave: Number(r.on_leave) }));
}

function dueBadge(day) {
  const now = new Date();
  if (day === fmt(now)) return ['Today', 'bg-red-100', 'text-red-600'];
  now.setDate(now.getDate() + 1);
  if (day === fmt(now)) return ['Tomorrow', 'bg-blue-100', 'text-blue-700'];
  const text = new Date(`${day}T00:00:00`).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
  return [text, 'bg-slate-100', 'text-slate-600'];
}

export default function TeacherHome() {
  const [profile, setProfile] = useState(null);
  const [filter, setFilter] = useState({ view: 'students', mode: 'daily', date: new Date() });
  const [open, setOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [result, setResult] = useState(null);
  const [own, setOwn] = useState(null);
  const [summary, setSummary] = useState(null);
  const [progress, setProgress] = useState(null);
  const [toast, setToast] = useState(null);
  const [failed, setFailed] = useState({});
  const [me, setMe] = useState(null);
  const { view, mode, date } = filter;
  const isOwn = view === 'teachers';
  const daily = mode === 'daily';
  const period = periodOf(mode, date);
  const key = `${mode}-${period}`;
  const loading = result?.key !== key || (isOwn && own?.key !== key);
  const rows = loading ? [] : result.rows;
  const stats = loading ? [] : isOwn ? own.rows : rows;
  const reconnected = useReconnect();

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
      supabase.auth.getSession().then(async ({ data: { session } }) => {
        if (!session) return;
        const { data } = await supabase.from('profiles').select('full_name, avatar_url').eq('id', session.user.id).single();
        if (active && data) setMe(data);
      });

      async function load() {
        if (!(await isOffline())) {
          const failed = await sync().catch((e) => e.message);
          if (failed && active) setToast({ type: 'error', message: failed });
        }
        const { data, offline } = await loadCached(`teacher:${key}`, () => fetchClasses(mode, date));
        if (active) setResult({ key, rows: data, offline, error: '' });
      }
      load().catch((e) => active && setResult({ key, rows: [], error: friendlyError(e) }));

      loadCached('teacher:summary', fetchSummary)
        .then((r) => active && setSummary(r.data))
        .catch((e) => {
          if (!active) return;
          setFailed((f) => ({ ...f, summary: true }));
          setToast({ type: 'error', message: friendlyError(e) });
        });

      loadCached('teacher:progress', fetchProgress)
        .then((r) => active && setProgress(r.data))
        .catch((e) => {
          if (!active) return;
          setFailed((f) => ({ ...f, progress: true }));
          setToast({ type: 'error', message: friendlyError(e) });
        });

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
  const error = loading ? '' : result.error || (isOwn ? own.error : '');
  const pending = rows.find((r) => r.total > 0 && r.present + r.absent + r.leave < r.total);
  const room = pending ?? rows[0];
  const approved = profile?.schools?.status === 'approved';
  const assessed = progress ? PROGRESS.reduce((t, [field]) => t + Number(progress[field]), 0) : 0;

  const needInternet = () => setToast({ type: 'error', message: 'Internet connection required.' });
  const openHomework = () => router.push('/shared/homework');
  const openResults = () => router.push('/shared/results');
  const openDetails = (type, extra) =>
    router.push({ pathname: '/shared/details', params: { type, ...extra } });
  const openList = (status) =>
    router.push({ pathname: '/principal/attendance-list', params: { view, mode, period, status } });
  const openClass = () =>
    room && router.push({ pathname: '/principal/students', params: { id: room.id, title: room.name, date: fmt(date) } });

  function go(path) {
    setMenuOpen(false);
    if (!path) return;
    if (path === '/principal/absent') return router.push({ pathname: path, params: { mode, date: fmt(date) } });
    router.push(path);
  }

  async function openFilter() {
    if (await isOffline()) return needInternet();
    setOpen(true);
  }

  async function signOut() {
    if (await isOffline()) return needInternet();
    await clearCache();
    await supabase.auth.signOut();
    router.replace('/');
  }

  if (loading && !profile) return <HomeSkeleton />;
  return (
    <SafeAreaView className="flex-1 bg-[#0F3D99]" edges={['top', 'bottom']}>
      <StatusBar style="light" />
      <View className="flex-row items-center gap-3 bg-[#0F3D99] px-4 py-3">
        <Pressable accessibilityRole="button" accessibilityLabel="Open menu" onPress={() => setMenuOpen(true)} hitSlop={10}>
          <Ionicons name="menu" size={28} color="#fff" />
        </Pressable>
        <Ionicons name="school" size={26} color="#4CC3FF" />
        <Text className="flex-1 text-xl font-extrabold text-white">
          Class <Text className="text-[#4CC3FF]">Bridge</Text>
        </Text>
        <LeaveBell teacher />
        <Pressable accessibilityRole="button" accessibilityLabel="Filter" onPress={openFilter} className="rounded-xl bg-[#0A6CFF] p-2.5 active:opacity-70">
          <Ionicons name="options-outline" size={20} color="#fff" />
        </Pressable>
      </View>

      <ScrollView className="bg-[#F3F6FC]" contentContainerClassName="pb-8" bounces={false} overScrollMode="never">
        <View className="rounded-b-[32px] bg-[#0F3D99] px-5 pb-5 pt-2">
          <View className="flex-row items-center gap-4">
            <View className="h-16 w-16 items-center justify-center overflow-hidden rounded-full border-2 border-[#FFC83D] bg-white">
              {profile?.schools?.logo_url ? (
                <Image source={{ uri: profile.schools.logo_url }} style={{ width: '100%', height: '100%' }} />
              ) : (
                <Ionicons name="school" size={32} color="#0F3D99" />
              )}
            </View>
            <View className="flex-1">
              <Text className="text-sm text-white/70">Welcome, {titleCase(profile?.full_name ?? 'Teacher')}</Text>
              <Text numberOfLines={2} className="text-xl font-extrabold text-white">{titleCase(profile?.schools?.name ?? '')}</Text>
            </View>
          </View>
          <View className="mt-4 flex-row items-center justify-between border-t border-white/15 pt-3">
            <View className="flex-1 flex-row items-center gap-1.5">
              <Ionicons name={approved ? 'checkmark-circle' : 'time'} size={16} color={approved ? '#34D399' : '#FBBF24'} />
              <Text className="text-xs font-semibold text-white/80">{approved ? 'Verified school' : 'Approval pending'}</Text>
            </View>
            <View className="flex-row items-center gap-1.5 rounded-full bg-white/10 px-3 py-1.5">
              <Ionicons name="calendar-outline" size={14} color="#fff" />
              <Text className="text-xs font-semibold text-white">{dateLabel(mode, date)}</Text>
            </View>
          </View>
        </View>

        {!loading && result.offline ? <Text className="px-4 pt-3 text-slate-500">Offline: showing saved data</Text> : null}
        {error ? <Text className="px-4 pt-3 text-red-700">{error}</Text> : null}

        <View className="flex-row flex-wrap justify-between gap-y-3 px-4 pt-4">
          <StatCard tone="blue" icon="grid" label="My Classes" value={summary?.classCount ?? '…'} onPress={() => openDetails('classes')} />
          <StatCard tone="green" icon="people" label="Total Students" value={summary?.students ?? '…'} onPress={() => openDetails('students')} />
          <StatCard tone="purple" icon="checkmark-done" label="Attendance" value={loading ? '…' : marked ? `${percent}%` : '—'} onPress={() => openList('present')} />
          <StatCard tone="teal" icon="book" label="Homework Due" value={summary?.homework.length ?? '…'} onPress={openHomework} />
          </View>

        <Card title={isOwn ? 'My Attendance' : daily ? "Today's Attendance" : 'Monthly Attendance'}>
          {loading ? (
            <AttendanceSkeleton />
          ) : error ? (
            <EmptyState icon="cloud-offline-outline" title="Could not load attendance" message="Check your connection and try again." />
          ) : !isOwn && !room ? (
            <EmptyState icon="school-outline" title="No class assigned yet" message="Attendance will appear here once the principal assigns you a class." />
          ) : !marked ? (
            <EmptyState
              icon="calendar-outline"
              title="No attendance yet"
              message={isOwn ? 'Your attendance has not been marked for this period.' : `Nothing marked for ${room.name} in this period.`}
              button={isOwn ? null : 'Mark Attendance'}
              onPress={openClass}
            />
          ) : (
            <>
              <View className="flex-row items-center justify-around">
                <Donut percent={percent} label={marked ? `${percent}%` : '—'} />
                <View className="gap-1">
                  {[
                    ['present', 'Present', present, 'checkmark-circle', '#10B981'],
                    ['absent', 'Absent', absent, 'close-circle', '#EF4444'],
                    ['on_leave', 'Leave', leave, 'document-text', '#F59E0B'],
                  ].map(([status, label, value, icon, color]) => (
                    <Pressable key={status} accessibilityRole="button" onPress={() => openList(status)} className="min-h-[44px] flex-row items-center gap-3 active:opacity-60">
                      <Ionicons name={icon} size={22} color={color} />
                      <View>
                        <Text className="text-xs text-slate-500">{label}</Text>
                        <Text className="text-base font-extrabold text-[#0A1F4D]">{value}</Text>
                      </View>
                    </Pressable>
                  ))}
                </View>
              </View>
              {!isOwn && room && (
                <Pressable accessibilityRole="button" onPress={openClass} className="mt-3 min-h-[48px] flex-row items-center justify-center gap-2 rounded-xl bg-[#0A6CFF] active:opacity-80">
                  <Ionicons name="checkmark-circle" size={18} color="#fff" />
                  <Text className="font-extrabold text-white">Mark Attendance · {room.name}</Text>
                </Pressable>
              )}
            </>
          )}
        </Card>

        <Card title="Homework Due" action="View All" onAction={openHomework}>
          {!summary ? (
            failed.summary ? (
              <EmptyState icon="cloud-offline-outline" title="Could not load homework" message="Check your connection and try again." />
            ) : <HomeworkSkeleton />
          ) : !summary.homework.length ? (
            <EmptyState icon="checkmark-done-outline" title="All caught up!" message="There is no homework due right now." button="Open Homework" onPress={openHomework} />
          ) : summary.homework.slice(0, 3).map((h, i) => {
            const [text, bg, color] = dueBadge(h.due_date);
            return (
              <Pressable key={h.id} accessibilityRole="button" onPress={openHomework} className={`flex-row items-center gap-3 py-2.5 ${i ? 'border-t border-slate-100' : ''}`}>
                <View className="h-10 w-10 items-center justify-center rounded-xl" style={{ backgroundColor: COLORS[i] }}>
                  <Ionicons name="book" size={18} color="#fff" />
                </View>
                <View className="flex-1">
                  <Text numberOfLines={1} className="text-sm font-bold text-[#0A1F4D]">{h.subject}</Text>
                  <Text numberOfLines={1} className="text-xs text-slate-500">{h.classes?.name ? `${h.classes.name} - ` : ''}{h.title}</Text>
                </View>
                <View className={`rounded-lg px-3 py-1 ${bg}`}>
                  <Text className={`text-xs font-bold ${color}`}>{text}</Text>
                </View>
              </Pressable>
            );
          })}
        </Card>

        <Card title="Student Progress" action="Add Results" onAction={openResults}>
          {!progress ? (
            failed.progress ? (
              <EmptyState icon="cloud-offline-outline" title="Could not load progress" message="Check your connection and try again." />
            ) : <ProgressSkeleton />
          ) : !assessed ? (
            <EmptyState icon="stats-chart-outline" title="No results this month" message="Add test marks to see how your students are doing." button="Add Results" onPress={openResults} />
          ) : (
            <View className="flex-row items-end justify-between">
              {PROGRESS.map(([field, label]) => (
                <Pressable key={field} accessibilityRole="button" onPress={() => openDetails('progress', { group: field })} className="items-center active:opacity-60">
                  <Text className="mb-1 text-xs font-bold text-[#0A1F4D]">{progress[field]}</Text>
                  <View className="h-24 justify-end">
                    <View className="w-12 rounded-t-lg bg-[#0A6CFF]" style={{ height: `${(progress[field] / assessed) * 100}%` }} />
                  </View>
                  <Text className="mt-1 text-[11px] font-semibold text-slate-600">{label}</Text>
                </Pressable>
              ))}
            </View>
          )}
        </Card>

        <UpcomingExams readOnly />
      </ScrollView>

      <Toast toast={toast} onHide={() => setToast(null)} />
      <Sidebar
        visible={menuOpen}
        items={menu}
        role="Teacher"
        name={titleCase(me?.full_name ?? profile?.full_name ?? 'Teacher')}
        photo={me?.avatar_url}
        schoolLogo={profile?.schools?.logo_url}
        schoolName={titleCase(profile?.schools?.name ?? '')}
        onClose={() => setMenuOpen(false)}
        onSelect={(item) => {
          if (item.action === 'class') {
            setMenuOpen(false);
            return openClass();
          }
          go(item.path);
        }}
        onSignOut={() => {
          setMenuOpen(false);
          signOut();
        }}
      />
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