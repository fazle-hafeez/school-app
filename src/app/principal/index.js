import { Ionicons } from '@expo/vector-icons';
import { router, useFocusEffect } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useCallback, useRef, useState } from 'react';
import { AppState, Image, Pressable, ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import AbsentStudentsCard from '../../components/AbsentStudentsCard';
import BottomBar from "../../components/BottomBar";
import { ClassBarsSkeleton, DetailSheet, DonutSkeleton, WeekSkeleton } from '../../components/DashboardExtras';
import { BarChart, Card, Donut, NAVY, Sidebar, StatCard } from '../../components/DashboardUI';
import FeeCard from '../../components/FeeCard';
import FilterModal from '../../components/FilterModal';
import HomeSkeleton from '../../components/HomeSkeleton';
import LeaveBell from '../../components/LeaveBell';
import { FadeIn, WeekStack } from '../../components/PremiumWidgets';
import RecentActivity from '../../components/RecentActivity';
import Toast from '../../components/Toast';
import { fetchAbsent } from '../../lib/absent';
import { dateLabel, fetchRows, periodOf } from '../../lib/attendance';
import { clearCache, sync } from '../../lib/attendanceStore';
import { loadCached } from '../../lib/cache';
import { isOffline } from '../../lib/network';
import { fetchCalendar, offReason } from '../../lib/schoolCalendar';
import { getProfile, supabase } from '../../lib/supabase';
import { useReconnect } from '../../lib/useReconnect';

const menu = [
  { title: 'Dashboard', icon: 'home' },
  { title: 'Students', icon: 'school', path: '/principal/classes' },
  { title: 'Teachers', icon: 'people', path: '/principal/teachers' },
  { title: 'Homework', icon: 'book', path: '/shared/homework' },
  { title: 'Absent Messages', icon: 'chatbubbles', path: '/principal/absent' },
    { title: 'Leave Requests', icon: 'mail-unread', path: '/shared/leave-requests' },
  { title: 'Payments', icon: 'card', path: '/principal/payments' },
  { title: 'School Days', icon: 'calendar', path: '/principal/school-days' },
  { title: 'Profile', icon: 'person-circle', path: '/shared/profile' },
  { title: 'Exams', icon: 'document-text', path: '/principal/exams' },
];

const dayText = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const percentOf = (part, whole) => (whole ? Math.round((part / whole) * 100) : 0);
const total = (rows, field) => rows.reduce((t, r) => t + Number(r[field] ?? 0), 0);
const markedOf = (rows) => total(rows, 'present') + total(rows, 'absent') + total(rows, 'on_leave');

// Rows for a day or month; null if unavailable (offline with empty cache)
const periodRows = (view, date, mode = 'daily') => {
  const period = periodOf(mode, date);
  return loadCached(`rows:${view}-${mode}-${period}`, () => fetchRows(view, mode, period))
    .then((r) => r.data)
    .catch(() => null);
};

// Cards and charts for the selected date or month
async function fetchOverview(date, mode) {
  const monthly = mode === 'monthly';
  const now = new Date();
  const monthEnd = new Date(date.getFullYear(), date.getMonth() + 1, 0);
  // Past month: up to its last day, otherwise up to today
  const end = monthly ? (monthEnd < now ? monthEnd : now) : date;
  const days = Array.from({ length: 7 }, (_, i) => new Date(end.getFullYear(), end.getMonth(), end.getDate() - 6 + i));
  const [teachers, monthRows, ...week] = await Promise.all([
    periodRows('teachers', end),
    monthly ? periodRows('students', date, 'monthly') : null,
    ...days.map((d) => periodRows('students', d)),
  ]);
  return {
    teachers,
    classes: week[6],
    stats: monthly ? monthRows : week[6], // for attendance and absent counts
    trend: days.map((d, i) => {
      const rows = week[i];
      return {
        present: total(rows ?? [], 'present'),
        absent: total(rows ?? [], 'absent'),
        leave: total(rows ?? [], 'on_leave'),
        date: dayText(d),
        label: d.toLocaleDateString('en-US', { weekday: 'short' }),
        value: rows && markedOf(rows) ? percentOf(total(rows, 'present'), total(rows, 'total')) : null,
      };
    }),
  };
}

const titleCase = (text) => text.toLowerCase().replace(/(^|[\s-])(\S)/g, (m, space, letter) => space + letter.toUpperCase());

// 7 day trend: every day shows a percentage, "Off" for a holiday or "None" if not marked
function WeekTrend({ days }) {
  return (
    <View>
      <View className="flex-row gap-1.5">
        {days.map((d) => {
          const off = Boolean(d.reason);
          const has = !off && d.value !== null;
          return (
            <View key={d.date} accessible accessibilityLabel={`${d.date}: ${off ? d.reason : has ? `${d.value}%` : 'no attendance'}`} className="flex-1 items-center gap-1.5">
              <Text numberOfLines={1} className={`text-[10px] font-bold ${has ? 'text-[#0A1F4D]' : off ? 'text-red-700' : 'text-slate-400'}`}>
                {has ? `${d.value}%` : off ? 'Off' : 'None'}
              </Text>
              <View className={`h-28 w-full justify-end overflow-hidden rounded-xl ${off ? 'bg-red-100' : 'bg-slate-100'}`}>
                {has ? <View className="w-full rounded-xl bg-[#0A6CFF]" style={{ height: `${Math.min(d.value, 100)}%` }} /> : null}
                {off ? (
                  <View className="h-full items-center justify-center">
                    <Ionicons name="sunny-outline" size={18} color="#B91C1C" />
                  </View>
                ) : null}
              </View>
              <Text className="text-[11px] text-slate-500">{d.label}</Text>
            </View>
          );
        })}
      </View>
      <Text className="mt-3 text-center text-xs text-slate-500">Off = holiday · None = attendance not marked</Text>
    </View>
  );
}

export default function Home() {
  const [profile, setProfile] = useState(null);
  const [filter, setFilter] = useState({ view: 'students', mode: 'daily', date: new Date() });
  const [open, setOpen] = useState(false);
  const [result, setResult] = useState(null);
  const [toast, setToast] = useState(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [overview, setOverview] = useState(null);
  const [absentList, setAbsentList] = useState(null);
  const [refresh, setRefresh] = useState(0);
  const [detail, setDetail] = useState(null);
  const [calendar, setCalendar] = useState(null);
  const { view, mode, date } = filter;
  const period = periodOf(mode, date);
  const key = `${view}-${mode}-${period}`;
  const openDay = dayText(date);
  const overviewKey = `${mode}-${openDay}`;
  const loading = result?.key !== key;
  const rows = loading ? [] : result.rows;

  const reconnected = useReconnect(); // fetch again when back online

  // Move the 'today' date forward when the day changes
  const lastDay = useRef(new Date().toDateString());
  useFocusEffect(
    useCallback(() => {
      const roll = () => {
        const now = new Date();
        const old = lastDay.current;
        if (now.toDateString() === old) return;
        lastDay.current = now.toDateString();
        // Keep a date the user picked
        setFilter((f) => (f.date.toDateString() === old ? { ...f, date: now } : f));
      };
      roll();
      const sub = AppState.addEventListener('change', (state) => state === 'active' && roll());
      return () => sub.remove();
    }, [])
  );

  const needInternet = () => setToast({ type: 'error', message: 'Internet connection required.' });

  async function openFilter() {
    if (await isOffline()) return needInternet();
    setOpen(true);
  }

  useFocusEffect(
    useCallback(() => {
      let active = true;
      async function load() {
        const user = await loadCached('profile', getProfile);
        if (active) setProfile(user.data);
        // Upload attendance saved on the phone first, then fetch new data
        if (!(await isOffline())) {
          const failed = await sync().catch((e) => e.message);
          if (failed && active) setToast({ type: 'error', message: failed });
        }
        const nextCalendar = await fetchCalendar().catch(() => null);
        if (active) setCalendar(nextCalendar);
        const attendance = await loadCached(`rows:${key}`, () => fetchRows(view, mode, period));
        if (active) setResult({ key, rows: attendance.data, offline: attendance.offline, error: '' });
        loadCached(`absent:${overviewKey}`, async () => {
          const { data: { session } } = await supabase.auth.getSession();
          return fetchAbsent(mode === 'monthly', openDay, session.user.id);
        })
          .then((r) => active && setAbsentList({ key: overviewKey, ...r.data }))
          .catch(() => { });
        const next = await fetchOverview(date, mode);
        if (active) setOverview({ key: overviewKey, ...next });
      }
      load().catch((e) => active && setResult({ key, rows: [], error: e.message }));
      return () => { active = false; };
    }, [view, mode, period, key, openDay, reconnected, refresh])
  );

  async function signOut() {
    // Logging in again is not possible while offline
    if (await isOffline()) return needInternet();
    await clearCache(); // before logout: also syncs pending attendance
    await supabase.auth.signOut();
    router.replace('/');
  }

  const present = total(rows, 'present');
  const absent = total(rows, 'absent');
  const leave = total(rows, 'on_leave');
  const marked = present + absent + leave;
  // Set when the chosen day is a holiday or weekly day off
  const offDay = mode === 'daily' ? offReason(calendar, openDay) : null;
  const percent = percentOf(present, mode === 'daily' ? total(rows, 'total') : marked);
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const monthEnd = new Date(date.getFullYear(), date.getMonth() + 1, 0);
  const running = mode === 'monthly' && monthEnd >= today;

  const approved = profile?.schools?.status === 'approved';
  const daily = mode === 'daily';
  const isStudents = view === 'students';
  const pending = offDay ? [] : rows.filter((r) => {
    const done = Number(r.present) + Number(r.absent) + Number(r.on_leave);
    return daily ? done < r.total : done === 0;
  });
  const noTeachers = !loading && !result.error && !isStudents && rows.length === 0;
  const openList = (status) => router.push({ pathname: '/principal/attendance-list', params: { view, mode, period, status } });
  const day = overview?.key === overviewKey ? overview : null;
  const classes = day?.classes ?? null;
  const stats = day?.stats ?? null;
  const show = (value) => (value === null || value === undefined ? (day ? '—' : '…') : value);
  const attendanceRate = offDay
    ? 'Off'
    : stats && markedOf(stats)
      ? `${percentOf(total(stats, 'present'), daily ? total(stats, 'total') : markedOf(stats))}%`
      : null;
  // Off days are left out of the 7 day charts
  const trend = (day?.trend ?? []).map((d) => {
    const reason = offReason(calendar, d.date);
    return reason ? { ...d, present: 0, absent: 0, leave: 0, value: null, reason } : d;
  });
  const absentData = absentList?.key === overviewKey ? absentList : null;
  const viewAllAbsent = () =>
    router.push({ pathname: '/principal/absent', params: { mode, date: openDay, all: '1' } });

  const detailRows = detail === 'week'
    ? trend.map((d) => ({ ...d, id: d.date, title: new Date(`${d.date}T00:00:00`).toDateString() }))
    : (stats ?? []).map((r) => ({ ...r, id: r.name, title: r.name, reason: offDay }));

  function openDetail(row, status) {
    const type = detail;
    setDetail(null);
    if (type === 'class') {
      return router.push({ pathname: '/principal/class-attendance', params: { name: row.name, mode, period: periodOf(mode, date), status } });
    }
    const chosen = new Date(`${row.date}T00:00:00`);
    router.push({ pathname: '/principal/attendance-list', params: { view: 'students', mode: 'daily', period: periodOf('daily', chosen), status } });
  }

  function go(path) {
    setMenuOpen(false);
    if (!path) return;
    // Pass the filter mode and date to the Absent screen
    if (path === '/principal/absent') return router.push({ pathname: path, params: { mode, date: openDay } });
    if (path === '/principal/classes' || path === '/principal/teachers') return router.push({ pathname: path, params: { date: openDay } });
    router.push(path);
  }

  if (loading && !profile) return <HomeSkeleton />;
  return (
    <SafeAreaView className="flex-1 bg-[#0F3D99]" edges={['top']}>
      <StatusBar style="light" />
      <View className="flex-row items-center gap-3 bg-[#0F3D99] px-4 py-3">
        <Pressable accessibilityRole="button" accessibilityLabel="Open menu" onPress={() => setMenuOpen(true)} hitSlop={10}>
          <Ionicons name="menu" size={28} color="#fff" />
        </Pressable>
        <Ionicons name="school" size={26} color="#4CC3FF" />
        <Text className="flex-1 text-xl font-extrabold text-white">
          Class <Text className="text-[#4CC3FF]">Bridge</Text>
        </Text>
        <LeaveBell />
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
              <Text className="text-sm text-white/70">Welcome, {titleCase(profile?.full_name ?? 'Principal')}</Text>
              <Text numberOfLines={2} className="text-xl font-extrabold text-white">
                {titleCase(profile?.schools?.name ?? '')}
              </Text>
            </View>
          </View>

          <View className="mt-4 flex-row items-center justify-between border-t border-white/15 pt-3">
            <View className="flex-row items-center gap-1.5">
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
        {!loading && result.error ? <Text className="px-4 pt-3 text-red-700">{result.error}</Text> : null}

        <FadeIn>
          <View className="flex-row flex-wrap justify-between gap-y-3 px-4 pt-4">
            <StatCard tone="blue" icon="school" label="Total Students" value={show(classes && total(classes, 'total'))} onPress={() => go('/principal/classes')} />
            <StatCard tone="green" icon="people" label="Teachers" value={show(day?.teachers?.length)} onPress={() => go('/principal/teachers')} />
            <StatCard tone="purple" icon="grid" label="Classes" value={show(classes?.length)} onPress={() => go('/principal/classes')} />
            <StatCard tone="teal" icon="checkmark-done" label="Attendance" value={show(attendanceRate)} onPress={() => openList('present')} />
          </View>
        </FadeIn>

        <Card title={`${isStudents ? 'Students' : 'Teachers'} · ${dateLabel(mode, date)}`}>
          {loading ? (
            <DonutSkeleton />
          ) : offDay ? (
            <View className="items-center gap-2 py-6">
              <View className="h-16 w-16 items-center justify-center rounded-full bg-red-100">
                <Ionicons name="sunny-outline" size={32} color="#B91C1C" />
              </View>
              <Text className="text-lg font-extrabold text-[#0A1F4D]">Holiday</Text>
              <Text className="text-center text-sm text-slate-500">{offDay}. No attendance on this day.</Text>
            </View>
          ) : (
            <>
              <View className="flex-row items-center justify-around">
                <Donut percent={percent} label={marked ? `${percent}%` : '—'} />
                <View className="gap-2">
                  {[
                    ['present', 'Present', present, 'checkmark-circle', '#10B981'],
                    ['absent', 'Absent', absent, 'close-circle', '#EF4444'],
                    ['on_leave', 'Leave', leave, 'document-text', '#F59E0B'],
                  ].map(([status, label, value, icon, color]) => (
                    <Pressable key={status} accessibilityRole="button" onPress={() => openList(status)} className="flex-row items-center gap-2 py-1 active:opacity-60">
                      <Ionicons name={icon} size={22} color={color} />
                      <Text className="w-16 text-sm text-slate-500">{label}</Text>
                      <Text className="text-base font-extrabold text-[#0A1F4D]">{value} ›</Text>
                    </Pressable>
                  ))}
                </View>
              </View>
              <Text className="mt-3 text-center text-xs font-semibold text-slate-500">
                {daily
                  ? `${marked} of ${total(rows, 'total')} ${view} marked`
                  : `${running ? 'So far' : 'Final'}: ${present} present out of ${marked} entries`}
              </Text>
              {running && (
                <Text className="text-center text-xs text-slate-500">Final result after {monthEnd.toDateString()}</Text>
              )}
            </>
          )}
        </Card>
        <Card title="Attendance Trend (7 days)" action={day ? 'Details' : undefined} onAction={() => setDetail('week')}>
          {day ? <WeekTrend days={trend} /> : <WeekSkeleton />}
        </Card>

        <Card title="Weekly Breakdown" action={day ? 'Details' : undefined} onAction={() => setDetail('week')}>
          {day ? <WeekStack days={trend} /> : <WeekSkeleton />}
        </Card>

        <Card title="Class-wise Attendance" action={day ? 'Details' : undefined} onAction={() => setDetail('class')}>
          {day ? (
            <BarChart
              items={(stats ?? []).map((r) => ({
                name: r.name,
                percent: !offDay && markedOf([r]) ? percentOf(Number(r.present), daily ? Number(r.total) : markedOf([r])) : null,
              }))}
            />
          ) : (
            <ClassBarsSkeleton />
          )}
        </Card>

        <AbsentStudentsCard
          title={mode === 'daily' && openDay === dayText(new Date()) ? 'Absent Students (Today)' : `Absent · ${dateLabel(mode, date)}`}
          students={absentData?.students ?? []}
          sent={absentData?.sent ?? {}}
          onViewAll={viewAllAbsent}
          onSent={() => setRefresh((n) => n + 1)}
        />
        <RecentActivity />
        <FeeCard date={date} />
        {pending.length > 0 && (
          <Pressable
            accessibilityRole="button"
            onPress={() => router.push({
              pathname: isStudents ? '/principal/classes' : '/principal/teachers',
              params: { date: openDay },
            })} className="mx-4 mt-5 flex-row items-center gap-3 rounded-3xl bg-[#FFF1DF] p-4 active:opacity-70"
          >
            <Ionicons name="alert-circle" size={28} color="#B45309" />
            <View className="flex-1">
              <Text numberOfLines={2} ellipsizeMode="tail" className="font-bold text-[#0A1F4D]">
                {daily ? 'Attendance pending for' : 'No attendance for'} {pending.length}{' '}
                {isStudents
                  ? pending.length === 1 ? 'class' : 'classes'
                  : pending.length === 1 ? 'teacher' : 'teachers'}
                {daily ? '' : ` in ${dateLabel(mode, date)}`}
              </Text>

              <Text numberOfLines={2} ellipsizeMode="tail" className="mt-0.5 text-[#0A1F4D]">
                {pending.slice(0, 3).map((r) => r.name).join(', ')}
                {pending.length > 3 ? ` +${pending.length - 3} more` : ''}
              </Text>
            </View>
            <Ionicons name="chevron-forward" size={20} color={NAVY} />
          </Pressable>
        )}
        {noTeachers && (
          <View className="mx-4 mt-5 flex-row items-center gap-3 rounded-3xl bg-white p-4">
            <Ionicons name="people-outline" size={28} color={NAVY} />
            <Text className="flex-1 font-bold text-[#0A1F4D]">No teachers added yet</Text>
          </View>
        )}
      </ScrollView>
      <BottomBar date={openDay} />
      <Toast toast={toast} onHide={() => setToast(null)} />

      <Sidebar
        visible={menuOpen}
        items={menu}
        name={titleCase(profile?.full_name ?? 'Principal')}
        onClose={() => setMenuOpen(false)}
        photo={profile?.avatar_url}
        onSelect={(item) => go(item.path)}
        schoolLogo={profile?.schools?.logo_url}
        schoolName={titleCase(profile?.schools?.name ?? '')}
        onSignOut={() => {
          setMenuOpen(false);
          signOut();
        }}
      />

      {detail ? (
        <DetailSheet
          visible
          title={detail === 'week' ? 'Last 7 days' : `Classes · ${dateLabel(mode, date)}`}
          rows={detailRows}
          onClose={() => setDetail(null)}
          onSelect={openDetail}
        />
      ) : null}

      <FilterModal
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