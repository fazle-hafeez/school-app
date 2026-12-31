import { Ionicons } from '@expo/vector-icons';
import { router, useFocusEffect } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useCallback, useState } from 'react';
import { Image, Pressable, ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AttendanceSkeleton, EmptyState, HomeworkSkeleton, ProgressSkeleton } from '../../components/CardStates';
import { Card, Donut, Sidebar, StatCard } from '../../components/DashboardUI';
import FilterModal from '../../components/FilterModal';
import HomeSkeleton from '../../components/HomeSkeleton';
import Toast from '../../components/Toast';
import UpcomingExams from '../../components/UpcomingExams';
import { dateLabel, fmt, periodOf } from '../../lib/attendance';
import { clearCache } from '../../lib/attendanceStore';
import { loadCached } from '../../lib/cache';
import { friendlyError } from '../../lib/errors';
import { isOffline } from '../../lib/network';
import { getProfile, supabase } from '../../lib/supabase';
import { useReconnect } from '../../lib/useReconnect';

const menu = [
  { title: 'Dashboard', icon: 'home' },
  { title: 'Homework', icon: 'book', path: '/shared/homework' },
  { title: 'Profile', icon: 'person-circle', path: '/shared/profile' },
];
const COLORS = ['#F59E0B', '#2F80ED', '#7C3AED'];
const titleCase = (text) => text.toLowerCase().replace(/(^|[\s-])(\S)/g, (m, space, letter) => space + letter.toUpperCase());

async function fetchDashboard(firstDay) {
  const { data, error } = await supabase.rpc('my_dashboard', { first_day: firstDay });
  if (error) throw error;
  return data;
}

async function fetchHomework() {
  const { data, error } = await supabase.from('homework').select('id, subject, title, due_date')
    .gte('due_date', fmt(new Date())).order('due_date');
  if (error) throw error;
  return data;
}

// RLS se student ko sirf apne results milne chahiye
async function fetchGrades(firstDay) {
  const [year, month] = firstDay.split('-').map(Number);
  const { data, error } = await supabase.from('test_results').select('student_id, subject, marks, total')
    .gte('exam_date', firstDay).lte('exam_date', fmt(new Date(year, month, 0)));
  if (error) throw error;
  // Ehtiyat: aik se zyada students ka data aaye to kuch na dikhayein
  if (new Set(data.map((r) => r.student_id)).size > 1) throw new Error('Results are not private yet.');
  return data;
}

export default function StudentHome() {
  const [filter, setFilter] = useState({ mode: 'monthly', date: new Date() });
  const [open, setOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [profile, setProfile] = useState(null);
  const [result, setResult] = useState(null);
  const [homework, setHomework] = useState(null);
  const [grades, setGrades] = useState(null);
  const [toast, setToast] = useState(null);
  const reconnected = useReconnect();

  const { mode, date } = filter;
  const firstDay = periodOf('monthly', date);
  const loading = result?.key !== firstDay;

  useFocusEffect(
    useCallback(() => {
      let active = true;
      getProfile().then((p) => active && setProfile(p)).catch(() => { });

      loadCached(`student:${firstDay}`, () => fetchDashboard(firstDay))
        .then(({ data, offline }) => active && setResult({ key: firstDay, data, offline, error: data ? '' : 'Student record not found.' }))
        .catch((e) => active && setResult({ key: firstDay, data: null, error: friendlyError(e) }));

      loadCached('student:homework', fetchHomework)
        .then((r) => active && setHomework({ rows: r.data }))
        .catch(() => active && setHomework({ rows: [], failed: true }));

      loadCached(`student:grades-${firstDay}`, () => fetchGrades(firstDay))
        .then((r) => active && setGrades({ key: firstDay, rows: r.data }))
        .catch(() => active && setGrades({ key: firstDay, rows: [], failed: true }));

      return () => { active = false; };
    }, [firstDay, reconnected])
  );

  const needInternet = () => setToast({ type: 'error', message: 'Internet connection required.' });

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

  if (!result) return <HomeSkeleton />;

  const data = result.data;
  const daily = mode === 'daily';
  const prefix = daily ? fmt(date) : fmt(date).slice(0, 7);
  const records = loading ? [] : (data?.records ?? []).filter((r) => r.date.startsWith(prefix));
  const count = (s) => records.filter((r) => r.status === s).length;
  const present = count('present');
  const percent = records.length ? Math.round((present / records.length) * 100) : 0;

  const gradesReady = grades?.key === firstDay;
  const subjects = {};
  (gradesReady ? grades.rows : []).forEach((r) => {
    const s = subjects[r.subject] ?? (subjects[r.subject] = { marks: 0, total: 0 });
    s.marks += Number(r.marks);
    s.total += Number(r.total);
  });
  const bars = Object.entries(subjects).filter(([, s]) => s.total > 0)
    .map(([name, s]) => ({ name, pct: Math.round((s.marks / s.total) * 100) }));
  const average = bars.length ? `${Math.round(bars.reduce((t, b) => t + b.pct, 0) / bars.length)}%` : '—';

  const name = titleCase(data?.name ?? profile?.full_name ?? 'Student');
  const school = titleCase(profile?.schools?.name ?? '');
  const openHomework = () => router.push('/shared/homework');
  const openList = (status) => router.push({
    pathname: '/principal/attendance-list',
    params: { view: 'students', mode, period: periodOf(mode, date), status },
  });

  return (
    <SafeAreaView className="flex-1 bg-[#0F3D99]" edges={['top', 'bottom']}>
      <StatusBar style="light" />
      <View className="flex-row items-center gap-3 px-4 py-3">
        <Pressable accessibilityRole="button" accessibilityLabel="Open menu" onPress={() => setMenuOpen(true)} hitSlop={10}>
          <Ionicons name="menu" size={28} color="#fff" />
        </Pressable>
        <Ionicons name="school" size={26} color="#4CC3FF" />
        <Text className="flex-1 text-xl font-extrabold text-white">
          Class <Text className="text-[#4CC3FF]">Bridge</Text>
        </Text>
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
              <Text className="text-sm text-white/70">Welcome, {name}</Text>
              <Text numberOfLines={2} className="text-xl font-extrabold text-white">{school}</Text>
            </View>
          </View>
          <View className="mt-4 flex-row items-center justify-between border-t border-white/15 pt-3">
            <Text className="flex-1 text-xs font-semibold text-white/80">
              {data ? `Class ${data.class_name}, Roll no. ${data.roll_no ?? '–'}` : ''}
            </Text>
            <View className="flex-row items-center gap-1.5 rounded-full bg-white/10 px-3 py-1.5">
              <Ionicons name="calendar-outline" size={14} color="#fff" />
              <Text className="text-xs font-semibold text-white">{dateLabel(mode, date)}</Text>
            </View>
          </View>
        </View>

        {!loading && result.offline ? <Text className="px-4 pt-3 text-slate-500">Offline: showing saved data</Text> : null}
        {!loading && result.error ? <Text className="px-4 pt-3 text-red-700">{result.error}</Text> : null}

        <View className="flex-row flex-wrap justify-between gap-y-3 px-4 pt-4">
          <StatCard tone="blue" icon="checkmark-done" label="Attendance" value={records.length ? `${percent}%` : '—'} onPress={() => openList('present')} />
          <StatCard tone="green" icon="calendar" label="Present Days" value={loading ? '…' : `${present}/${records.length}`} onPress={() => openList('present')} />
          <StatCard tone="purple" icon="trophy" label="Avg Marks" value={average} />
          <StatCard tone="teal" icon="book" label="Homework Due" value={homework ? homework.rows.length : '…'} onPress={openHomework} />
        </View>

        <Card title="My Attendance">
          {loading ? (
            <AttendanceSkeleton />
          ) : !records.length ? (
            <EmptyState icon="calendar-outline" title="No attendance yet" message="Your attendance has not been marked for this period." />
          ) : (
            <View className="flex-row items-center justify-around">
              <Donut percent={percent} label={`${percent}%`} />
              <View>
                {[
                  ['present', 'Present', 'checkmark-circle', '#10B981'],
                  ['absent', 'Absent', 'close-circle', '#EF4444'],
                  ['leave', 'Leave', 'document-text', '#F59E0B'],
                ].map(([status, label, icon, color]) => (
                  <Pressable key={status} accessibilityRole="button" onPress={() => openList(status === 'leave' ? 'on_leave' : status)} className="min-h-[44px] flex-row items-center gap-3 active:opacity-60">
                    <Ionicons name={icon} size={22} color={color} />
                    <View>
                      <Text className="text-xs text-slate-500">{label}</Text>
                      <Text className="text-base font-extrabold text-[#0A1F4D]">{count(status)}</Text>
                    </View>
                  </Pressable>
                ))}
              </View>
            </View>
          )}
        </Card>

        <Card title="My Grades">
          {!gradesReady ? (
            <ProgressSkeleton />
          ) : grades.failed ? (
            <EmptyState icon="cloud-offline-outline" title="Could not load grades" message="Please try again later." />
          ) : !bars.length ? (
            <EmptyState icon="stats-chart-outline" title="No results yet" message="Your marks for this month will appear here." />
          ) : (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerClassName="grow justify-around gap-4">
              {bars.map((b) => (
                <View key={b.name} className="w-16 items-center">
                  <Text className="mb-1 text-xs font-bold text-[#0A1F4D]">{b.pct}%</Text>
                  <View className="h-28 justify-end">
                    <View className="w-10 rounded-t-lg bg-[#0A6CFF]" style={{ height: `${Math.min(b.pct, 100)}%` }} />
                  </View>
                  <Text numberOfLines={1} className="mt-1 text-[11px] font-semibold text-slate-600">{b.name}</Text>
                </View>
              ))}
            </ScrollView>
          )}
        </Card>

        <Card title="My Homework" action="View All" onAction={openHomework}>
          {!homework ? (
            <HomeworkSkeleton />
          ) : homework.failed ? (
            <EmptyState icon="cloud-offline-outline" title="Could not load homework" message="Check your connection and try again." />
          ) : !homework.rows.length ? (
            <EmptyState icon="checkmark-done-outline" title="All caught up!" message="There is no homework due right now." />
          ) : homework.rows.slice(0, 3).map((h, i) => (
            <Pressable key={h.id} accessibilityRole="button" onPress={openHomework} className="flex-row items-center gap-3 py-2.5">
              <View className="h-10 w-10 items-center justify-center rounded-xl" style={{ backgroundColor: COLORS[i] }}>
                <Ionicons name="book" size={18} color="#fff" />
              </View>
              <View className="flex-1">
                <Text numberOfLines={1} className="text-sm font-bold text-[#0A1F4D]">{h.subject}</Text>
                <Text numberOfLines={1} className="text-xs text-slate-500">{h.title}</Text>
              </View>
              <View className={`rounded-lg px-3 py-1 ${h.due_date === fmt(new Date()) ? 'bg-red-100' : 'bg-blue-100'}`}>
                <Text className={`text-xs font-bold ${h.due_date === fmt(new Date()) ? 'text-red-600' : 'text-blue-700'}`}>
                  {h.due_date === fmt(new Date()) ? 'Due Today' : h.due_date.slice(5)}
                </Text>
              </View>
            </Pressable>
          ))}
        </Card>

        <UpcomingExams readOnly />
      </ScrollView>

      <Toast toast={toast} onHide={() => setToast(null)} />
      <Sidebar
        visible={menuOpen}
        items={menu}
        role="Student"
        name={name}
        photo={profile?.avatar_url}
        schoolLogo={profile?.schools?.logo_url}
        schoolName={school}
        onClose={() => setMenuOpen(false)}
        onSelect={(item) => {
          setMenuOpen(false);
          if (item.path) router.push(item.path);
        }}
        onSignOut={() => {
          setMenuOpen(false);
          signOut();
        }}
      />
      <FilterModal
        student
        visible={open}
        filter={filter}
        onClose={() => setOpen(false)}
        onApply={(next) => {
          setFilter(next);
          setOpen(false);
        }}
      />
    </SafeAreaView>
  );
}