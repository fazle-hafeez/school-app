import { Ionicons } from '@expo/vector-icons';
import { router, useFocusEffect } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useCallback, useRef, useState } from 'react';
import { ActivityIndicator, AppState, Pressable, ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import FilterModal from '../../components/FilterModal';
import HomeSkeleton from '../../components/HomeSkeleton';
import Toast from '../../components/Toast';
import { dateLabel, fetchRows, periodOf } from '../../lib/attendance';
import { clearCache, sync } from '../../lib/attendanceStore';
import { loadCached } from '../../lib/cache';
import { isOffline } from '../../lib/network';
import { getProfile, supabase } from '../../lib/supabase';
import { useReconnect } from '../../lib/useReconnect';

const menu = [
  { title: 'Teachers', sub: 'Add and list', icon: 'people', color: 'bg-blue-100', tint: '#1D4ED8', path: '/principal/teachers' },
  { title: 'Students', sub: 'Classes and list', icon: 'school', color: 'bg-lime/50', tint: '#0B2E26', path: '/principal/classes' },
  { title: 'Homework', sub: 'Add and list', icon: 'book', color: 'bg-peach', tint: '#B45309', path: '/shared/homework' },
  { title: 'Absent', sub: 'Message parents', icon: 'person-remove', color: 'bg-red-100', tint: '#B91C1C', path: '/principal/absent' },
  { title: 'Results', sub: 'Coming soon', icon: 'trophy', color: 'bg-purple-100', tint: '#7E22CE' },
];

const titleCase = (text) => text.toLowerCase().replace(/(^|[\s-])(\S)/g, (m, space, letter) => space + letter.toUpperCase());

function Stat({ icon, color, value, label, onPress }) {
  return (
    <Pressable accessibilityRole="button" onPress={onPress} className="flex-1 items-center rounded-2xl bg-white/10 py-3 active:opacity-70">
      <Ionicons name={icon} size={20} color={color} />
      <Text className="mt-1 text-xl font-extrabold text-white">{value}</Text>
      <Text className="text-xs text-soft">{label} ›</Text>
    </Pressable>
  );
}

export default function Home() {
  const [profile, setProfile] = useState(null);
  const [filter, setFilter] = useState({ view: 'students', mode: 'daily', date: new Date() });
  const [open, setOpen] = useState(false);
  const [result, setResult] = useState(null);
  const [toast, setToast] = useState(null);

  const { view, mode, date } = filter;
  const period = periodOf(mode, date);
  const key = `${view}-${mode}-${period}`;
  const loading = result?.key !== key;
  const rows = loading ? [] : result.rows;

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
        // User ne koi aur date chuni ho to usay na chherein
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
        // Pehle phone mein pari attendance bhejein, phir naya data layein
        if (!(await isOffline())) {
          const failed = await sync().catch((e) => e.message);
          if (failed && active) setToast({ type: 'error', message: failed });
        }
        const attendance = await loadCached(`rows:${key}`, () => fetchRows(view, mode, period));
        if (active) setResult({ key, rows: attendance.data, offline: attendance.offline, error: '' });
      }
      load().catch((e) => active && setResult({ key, rows: [], error: e.message }));
      return () => { active = false; };
    }, [view, mode, period, key, reconnected])
  );

  async function signOut() {
    // Offline logout ke baad dobara login nahi ho sakta
    if (await isOffline()) return needInternet();
    await clearCache(); // logout se pehle: pending attendance bhi sync hoti hai
    await supabase.auth.signOut();
    router.replace('/');
  }

  const sum = (field) => rows.reduce((t, r) => t + Number(r[field] ?? 0), 0);
  const present = sum('present');
  const absent = sum('absent');
  const leave = sum('on_leave');
  const marked = present + absent + leave;
  const base = mode === 'daily' ? sum('total') : marked;
  const percent = base ? Math.round((present / base) * 100) : 0;
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const monthEnd = new Date(date.getFullYear(), date.getMonth() + 1, 0);
  const running = mode === 'monthly' && monthEnd >= today;

  const approved = profile?.schools?.status === 'approved';
  const daily = mode === 'daily';
  const isStudents = view === 'students';
  const pending = rows.filter((r) => {
    const done = Number(r.present) + Number(r.absent) + Number(r.on_leave);
    return daily ? done < r.total : done === 0;
  });
  const noTeachers = !loading && !result.error && !isStudents && rows.length === 0;
  const openList = (status) => router.push({ pathname: '/principal/attendance-list', params: { view, mode, period, status } });
  const openDay = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;

  if (loading && !profile) return <HomeSkeleton />;
  return (
    <SafeAreaView className="flex-1 bg-brand" edges={['top', 'bottom']}>
      <StatusBar style="light" />
      <ScrollView
        className="bg-page"
        contentContainerClassName="pb-8"
        bounces={false}
        overScrollMode="never"
      >
        <View className="rounded-b-[32px] bg-brand px-5 pb-6 pt-4">
          <View className="flex-row items-start gap-3">
            <View className="flex-1">
              <Text className="text-sm text-soft">Welcome, {titleCase(profile?.full_name ?? 'Principal')}</Text>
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
              <Text className="text-sm font-semibold capitalize text-brand">{view} · {dateLabel(mode, date)}</Text>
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
                    ? `${marked} of ${sum('total')} ${view} marked`
                    : `${running ? 'So far' : 'Final'}: ${present} present out of ${marked} entries`}
                </Text>
                {running && (
                  <Text className="text-xs text-brand">Final result after {monthEnd.toDateString()}</Text>
                )}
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
        {!loading && result.error ? <Text className="px-5 pt-3 text-red-700">{result.error}</Text> : null}

        <Text className="px-5 pt-5 text-lg font-extrabold text-brand">Manage</Text>
        <View className="flex-row flex-wrap justify-between gap-y-3 p-5 pt-3">
          {menu.map((item) => (
            <Pressable
              key={item.title}
              disabled={!item.path}
              accessibilityRole="button"
              onPress={() => {
                if (!item.path) return;
                // Absent screen ko filter wala mode aur date bhejein
                if (item.path === '/principal/absent') {
                  return router.push({ pathname: item.path, params: { mode, date: openDay } });
                }
                if (item.path === '/principal/classes') {
                  return router.push({ pathname: item.path, params: { date: openDay } });
                }
                router.push(item.path);
              }}
              className={`w-[48%] rounded-3xl bg-white p-4 active:opacity-70 ${item.path ? '' : 'opacity-70'}`}
            >
              <View className={`h-12 w-12 items-center justify-center rounded-2xl ${item.color}`}>
                <Ionicons name={item.icon} size={24} color={item.tint} />
              </View>
              <Text className="mt-3 text-base font-bold text-brand">{item.title}</Text>
              <Text className="mt-0.5 text-xs text-muted">{item.sub}</Text>
            </Pressable>
          ))}
        </View>
        {pending.length > 0 && (
          <Pressable
            accessibilityRole="button"
            onPress={() => router.push({
              pathname: isStudents ? '/principal/classes' : '/principal/teachers',
              params: { date: openDay },
            })} className="mx-5 flex-row items-center gap-3 rounded-3xl bg-peach p-4 active:opacity-70"
          >
            <Ionicons name="alert-circle" size={28} color="#B45309" />
            <View className="flex-1">
              <Text numberOfLines={2} ellipsizeMode="tail" className="font-bold text-brand">
                {daily ? 'Attendance pending for' : 'No attendance for'} {pending.length}{' '}
                {isStudents
                  ? pending.length === 1 ? 'class' : 'classes'
                  : pending.length === 1 ? 'teacher' : 'teachers'}
                {daily ? '' : ` in ${dateLabel(mode, date)}`}
              </Text>

              <Text numberOfLines={2} ellipsizeMode="tail" className="mt-0.5 text-brand">
                {pending.slice(0, 3).map((r) => r.name).join(', ')}
                {pending.length > 3 ? ` +${pending.length - 3} more` : ''}
              </Text>
            </View>
            <Ionicons name="chevron-forward" size={20} color="#0B2E26" />
          </Pressable>
        )}
        {noTeachers && (
          <View className="mx-5 flex-row items-center gap-3 rounded-3xl bg-white p-4">
            <Ionicons name="people-outline" size={28} color="#0B2E26" />
            <Text className="flex-1 font-bold text-brand">No teachers added yet</Text>
          </View>
        )}
      </ScrollView>

      <Toast toast={toast} onHide={() => setToast(null)} />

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