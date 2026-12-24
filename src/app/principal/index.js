import { Ionicons } from '@expo/vector-icons';
import { router, useFocusEffect } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useCallback, useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import HomeSkeleton from '../../components/HomeSkeleton';
import { getProfile, supabase } from '../../lib/supabase';

const menu = [
  { title: 'Teachers', sub: 'Coming soon', icon: 'people', color: 'bg-blue-100', tint: '#1D4ED8' },
  { title: 'Students', sub: 'Classes and list', icon: 'school', color: 'bg-lime/50', tint: '#0B2E26', path: '/principal/classes' },
  { title: 'Homework', sub: 'Coming soon', icon: 'book', color: 'bg-peach', tint: '#B45309' },
  { title: 'Results', sub: 'Coming soon', icon: 'trophy', color: 'bg-purple-100', tint: '#7E22CE' },
];

const titleCase = (text) => text.toLowerCase().replace(/(^|[\s-])(\S)/g, (m, space, letter) => space + letter.toUpperCase());

function today() {
  const d = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function Stat({ icon, color, value, label }) {
  return (
    <View className="flex-1 items-center rounded-2xl bg-white/10 py-3">
      <Ionicons name={icon} size={20} color={color} />
      <Text className="mt-1 text-xl font-extrabold text-white">{value}</Text>
      <Text className="text-xs text-soft">{label}</Text>
    </View>
  );
}

export default function Home() {
  const [profile, setProfile] = useState(null);
  const [classes, setClasses] = useState(null);
  const [message, setMessage] = useState('');

  useFocusEffect(
    useCallback(() => {
      async function load() {
        setProfile(await getProfile());
        const { data, error } = await supabase.rpc('class_summary', { day: today() });
        if (error) throw error;
        setClasses(data);
        setMessage('');
      }
      load().catch((e) => setMessage(e.message));
    }, [])
  );

  async function signOut() {
    await supabase.auth.signOut();
    router.replace('/');
  }

  const sum = (field) => (classes ?? []).reduce((t, c) => t + c[field], 0);
  const present = sum('present');
  const absent = sum('absent');
  const leave = sum('on_leave');
  const total = sum('total');
  const marked = present + absent + leave;
  const percent = marked ? Math.round((present / marked) * 100) : 0;
  const pending = (classes ?? []).filter((c) => c.present + c.absent + c.on_leave < c.total);
  const approved = profile?.schools?.status === 'approved';

  if (!message && (!profile || !classes)) return <HomeSkeleton />;
  return (
    <SafeAreaView className="flex-1 bg-brand" edges={['top', 'bottom']}>
      <StatusBar style="light" />
      <ScrollView className="bg-page" contentContainerClassName="pb-8">
        <View className="rounded-b-[32px] bg-brand px-5 pb-6 pt-4">
          <View className="flex-row items-start gap-3">
            <View className="flex-1">
              <Text className="text-sm text-soft">Welcome, {titleCase(profile?.full_name ?? 'Principal')}</Text>
              <Text className="mt-1 text-2xl font-extrabold text-white">
                {profile?.schools?.name ? titleCase(profile.schools.name) : 'Loading…'}
              </Text>
              {profile ? (
                <View className="mt-2 flex-row items-center gap-1.5">
                  <Ionicons name={approved ? 'checkmark-circle' : 'time'} size={16} color="#C8F560" />
                  <Text className="text-xs text-lime">{approved ? 'Verified school' : 'Approval pending'}</Text>
                </View>
              ) : null}
            </View>
            <Pressable accessibilityRole="button" accessibilityLabel="Sign out" onPress={signOut} className="h-12 w-12 items-center justify-center rounded-2xl bg-white/10 active:opacity-70">
              <Ionicons name="log-out-outline" size={22} color="#fff" />
            </Pressable>
          </View>

          <View className="mt-5 rounded-3xl bg-lime p-5">
            <View className="flex-row items-center justify-between">
              <Text className="text-sm font-semibold text-brand">Today’s attendance</Text>
              <Ionicons name="calendar-outline" size={20} color="#0B2E26" />
            </View>
            <Text className="text-6xl font-extrabold text-brand">{marked ? `${percent}%` : '—'}</Text>
            <View className="h-2.5 overflow-hidden rounded-full bg-brand/20">
              <View className="h-full bg-brand" style={{ width: `${percent}%` }} />
            </View>
            <Text className="mt-2.5 text-sm font-semibold text-brand">
              {marked} of {total} students marked{total > marked ? `, ${total - marked} pending` : ''}
            </Text>
          </View>

          <View className="mt-3 flex-row gap-3">
            <Stat icon="checkmark-circle" color="#C8F560" value={present} label="Present" />
            <Stat icon="close-circle" color="#FCA5A5" value={absent} label="Absent" />
            <Stat icon="document-text" color="#FFE3C2" value={leave} label="Leave" />
          </View>
        </View>

        <Text className="px-5 pt-5 text-lg font-extrabold text-brand">Manage</Text>
        <View className="flex-row flex-wrap justify-between gap-y-3 p-5 pt-3">
          {menu.map((item) => (
            <Pressable
              key={item.title}
              accessibilityRole="button"
              onPress={() => item.path && router.push(item.path)}
              className="w-[48%] rounded-3xl bg-white p-4 active:opacity-70"
            >
              <View className={`h-12 w-12 items-center justify-center rounded-2xl ${item.color}`}>
                <Ionicons name={item.icon} size={24} color={item.tint} />
              </View>
              <Text className="mt-3 text-base font-bold text-brand">{item.title}</Text>
              <Text className="mt-0.5 text-xs text-muted">{item.sub}</Text>
            </Pressable>
          ))}
        </View>

        {message ? <Text className="px-5 pb-3 text-red-700">{message}</Text> : null}

        {pending.length > 0 && (
          <Pressable accessibilityRole="button" onPress={() => router.push('/principal/classes')} className="mx-5 flex-row items-center gap-3 rounded-3xl bg-peach p-4 active:opacity-70">
            <Ionicons name="alert-circle" size={28} color="#B45309" />
            <View className="flex-1">
              <Text className="font-bold text-brand">{pending.length} {pending.length === 1 ? 'class has' : 'classes have'} attendance pending</Text>
              <Text className="mt-0.5 text-brand">{pending.map((c) => c.name).join(', ')}</Text>
            </View>
            <Ionicons name="chevron-forward" size={20} color="#0B2E26" />
          </Pressable>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}