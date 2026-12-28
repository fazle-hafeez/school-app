import { Ionicons } from '@expo/vector-icons';
import { router, useFocusEffect } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useCallback, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import FilterModal from '../../components/FilterModal';
import HomeSkeleton from '../../components/HomeSkeleton';
import Toast from '../../components/Toast';
import { dateLabel, periodOf } from '../../lib/attendance';
import { clearCache } from '../../lib/attendanceStore';
import { loadCached } from '../../lib/cache';
import { friendlyError } from '../../lib/errors';
import { isOffline } from '../../lib/network';
import { supabase } from '../../lib/supabase';
import { useReconnect } from '../../lib/useReconnect';

const menu = [
  { title: 'Homework', sub: 'View homework', icon: 'book', color: 'bg-peach', tint: '#B45309', path: '/shared/homework' },
  { title: 'Results', sub: 'Coming soon', icon: 'trophy', color: 'bg-purple-100', tint: '#7E22CE' },
];

const STATS = [
  { status: 'present', label: 'Present', icon: 'checkmark-circle', color: '#C8F560' },
  { status: 'absent', label: 'Absent', icon: 'close-circle', color: '#FCA5A5' },
  { status: 'leave', label: 'Leave', icon: 'document-text', color: '#FFE3C2' },
];

const pad = (n) => String(n).padStart(2, '0');
const dayKey = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const titleCase = (text) => text.toLowerCase().replace(/(^|[\s-])(\S)/g, (m, space, letter) => space + letter.toUpperCase());

export default function StudentHome() {
  const [filter, setFilter] = useState({ mode: 'monthly', date: new Date() });
  const [open, setOpen] = useState(false);
  const [result, setResult] = useState(null);
  const [toast, setToast] = useState(null);
  const reconnected = useReconnect(); // net aate hi dobara fetch

  const { mode, date } = filter;
  const firstDay = periodOf('monthly', date);
  const loading = result?.key !== firstDay;

  useFocusEffect(
    useCallback(() => {
      let active = true;
      loadCached(`student:${firstDay}`, async () => {
        const { data, error } = await supabase.rpc('my_dashboard', { first_day: firstDay });
        if (error) throw error;
        return data;
      })
        .then(({ data, offline }) => active && setResult({
          key: firstDay, data, offline, error: data ? '' : 'Student record not found.',
        }))
        .catch((e) => active && setResult({ key: firstDay, data: null, error: friendlyError(e) }));
      return () => { active = false; };
    }, [firstDay, reconnected])
  );

  const needInternet = () => setToast({ type: 'error', message: 'Internet connection required.' });

  async function openFilter() {
    if (await isOffline()) return needInternet();
    setOpen(true);
  }

  async function signOut() {
    // Offline logout ke baad dobara login nahi ho sakta
    if (await isOffline()) return needInternet();
    await clearCache();
    await supabase.auth.signOut();
    router.replace('/');
  }

  if (!result) return <HomeSkeleton />;

  const data = result.data;
  const daily = mode === 'daily';
  const prefix = daily ? dayKey(date) : dayKey(date).slice(0, 7);
  const records = loading ? [] : (data?.records ?? []).filter((r) => r.date.startsWith(prefix));
  const count = (s) => records.filter((r) => r.status === s).length;
  const present = count('present');
  const percent = records.length ? Math.round((present / records.length) * 100) : 0;
  const openList = (s) => router.push({
    pathname: '/principal/attendance-list',
    params: { view: 'students', mode, period: periodOf(mode, date), status: s === 'leave' ? 'on_leave' : s },
  });

  return (
    <SafeAreaView className="flex-1 bg-brand" edges={['top', 'bottom']}>
      <StatusBar style="light" />
      <ScrollView className="bg-page" contentContainerClassName="pb-8" bounces={false} overScrollMode="never">
        <View className="rounded-b-[32px] bg-brand px-5 pb-6 pt-4">
          <View className="flex-row items-start gap-3">
            <View className="flex-1">
              <Text className="text-sm text-soft">Welcome,</Text>
              <Text className="mt-1 text-2xl font-extrabold text-white">{titleCase(data?.name ?? 'Student')}</Text>
              {data && <Text className="mt-2 text-xs text-lime">Class {data.class_name}, Roll no. {data.roll_no ?? '–'}</Text>}
            </View>
            <Pressable accessibilityRole="button" accessibilityLabel="Sign out" onPress={signOut} className="h-12 w-12 items-center justify-center rounded-2xl bg-white/10 active:opacity-70">
              <Ionicons name="log-out-outline" size={22} color="#fff" />
            </Pressable>
          </View>

          <View className="mt-5 rounded-3xl bg-lime p-5">
            <View className="flex-row items-center justify-between">
              <Text className="text-sm font-semibold text-brand">My attendance · {dateLabel(mode, date)}</Text>
              <Pressable accessibilityRole="button" accessibilityLabel="Filter" onPress={openFilter} className="rounded-xl bg-brand p-2">
                <Ionicons name="options-outline" size={20} color="#C8F560" />
              </Pressable>
            </View>
            {loading ? (
              <ActivityIndicator size="large" color="#0B2E26" className="py-8" />
            ) : (
              <>
                <Text className="text-6xl font-extrabold text-brand">{records.length ? `${percent}%` : '—'}</Text>
                <View className="h-2.5 overflow-hidden rounded-full bg-brand/20">
                  <View className="h-full bg-brand" style={{ width: `${percent}%` }} />
                </View>
                <Text className="mt-2.5 text-sm font-semibold text-brand">
                  {!records.length
                    ? 'Attendance not marked'
                    : daily
                      ? `Marked ${records[0].status}`
                      : `${present} present out of ${records.length} days`}
                </Text>
              </>
            )}
          </View>

          <View className="mt-3 flex-row gap-3">
            {STATS.map((s) => (
              <Pressable key={s.status} accessibilityRole="button" onPress={() => openList(s.status)}
                className="flex-1 items-center rounded-2xl bg-white/10 py-3 active:opacity-70">
                <Ionicons name={s.icon} size={20} color={s.color} />
                <Text className="mt-1 text-xl font-extrabold text-white">{loading ? '…' : count(s.status)}</Text>
                <Text className="text-xs text-soft">{s.label} ›</Text>
              </Pressable>
            ))}
          </View>
        </View>

        {!loading && result.offline ? <Text className="px-5 pt-3 text-muted">Offline: showing saved data</Text> : null}
        {!loading && result.error ? <Text className="px-5 pt-3 text-red-700">{result.error}</Text> : null}

        <Text className="px-5 pt-5 text-lg font-extrabold text-brand">Explore</Text>
        <View className="flex-row flex-wrap justify-between gap-y-3 p-5 pt-3">
          {menu.map((item) => (
            <Pressable
              key={item.title}
              accessibilityRole="button"
              accessibilityState={{ disabled: !item.path }}
              disabled={!item.path}
              onPress={() => router.push(item.path)}
              className={`w-[48%] rounded-3xl bg-white p-4 active:opacity-70 ${item.path ? '' : 'opacity-50'}`}
            >
              <View className={`h-12 w-12 items-center justify-center rounded-2xl ${item.color}`}>
                <Ionicons name={item.icon} size={24} color={item.tint} />
              </View>
              <Text className="mt-3 text-base font-bold text-brand">{item.title}</Text>
              <Text className="mt-0.5 text-xs text-muted">{item.sub}</Text>
            </Pressable>
          ))}
        </View>
      </ScrollView>

      <Toast toast={toast} onHide={() => setToast(null)} />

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