import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { useLocalSearchParams } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useState } from 'react';
import { FlatList, RefreshControl, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import OfflineEmpty from '../../components/OfflineEmpty';
import ScreenHeader from '../../components/ScreenHeader';
import Skeleton from '../../components/Skeleton';
import Toast from '../../components/Toast';
import { dateLabel, fmt } from '../../lib/attendance';
import { read, write } from '../../lib/attendanceStore';
import { friendlyError } from '../../lib/errors';
import { isOffline } from '../../lib/network';
import { supabase } from '../../lib/supabase';
import { useReconnect } from '../../lib/useReconnect';

// attendance table mein status 'leave' hai, app ke baqi hisson mein 'on_leave'
const statuses = {
    present: { db: 'present', title: 'Present', icon: 'checkmark-circle', tint: '#047857', soft: '#D1FAE5' },
    absent: { db: 'absent', title: 'Absent', icon: 'close-circle', tint: '#B91C1C', soft: '#FEE2E2' },
    on_leave: { db: 'leave', title: 'Leave', icon: 'document-text', tint: '#B45309', soft: '#FEF3C7' },
};
const shadow = { shadowColor: '#0A1F4D', shadowOpacity: 0.08, shadowRadius: 12, shadowOffset: { width: 0, height: 4 }, elevation: 2 };

const day = (value) => new Date(`${value}T00:00:00`);
const shortDate = (value) => day(value).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });

// Class ke students, un ki photo aur attendance
async function loadClass(name, mode, period) {
    const rooms = await supabase.from('classes').select('id').eq('name', name);
    if (rooms.error) throw rooms.error;

    const students = await supabase.from('students').select('id, name, roll_no, user_id')
        .in('class_id', rooms.data.map((r) => r.id));
    if (students.error) throw students.error;
    const ids = students.data.map((s) => s.id);
    if (!ids.length) return { students: [], records: [] };

    const userIds = students.data.map((s) => s.user_id).filter(Boolean);
    let photos = new Map();
    if (userIds.length) {
        const profiles = await supabase.from('profiles').select('id, avatar_url').in('id', userIds);
        photos = new Map((profiles.data ?? []).map((p) => [p.id, p.avatar_url]));
    }

    const start = day(period);
    const to = mode === 'daily' ? period : fmt(new Date(start.getFullYear(), start.getMonth() + 1, 0));

    // Supabase aik dafa mein 1000 rows tak deta hai, is liye hisson mein
    const records = [];
    for (let from = 0; ; from += 1000) {
        const { data, error } = await supabase.from('attendance').select('*')
            .in('student_id', ids).gte('date', period).lte('date', to)
            .order('date').order('student_id').range(from, from + 999);
        if (error) throw error;
        records.push(...data);
        if (data.length < 1000) break;
    }

    const list = students.data
        .map((s) => ({ ...s, avatar_url: photos.get(s.user_id) ?? null }))
        .sort((a, b) => String(a.roll_no ?? '').localeCompare(String(b.roll_no ?? ''), undefined, { numeric: true }));
    return { students: list, records };
}

function Avatar({ name, uri }) {
    const [broken, setBroken] = useState(false);
    const shape = { width: 56, height: 56, borderRadius: 28 };
    if (uri && !broken) return <Image source={{ uri }} onError={() => setBroken(true)} style={shape} />;
    return (
        <View className="items-center justify-center bg-[#0F3D99]" style={shape}>
            <Text className="text-xl font-extrabold text-white">{String(name ?? '').trim().charAt(0).toUpperCase() || '?'}</Text>
        </View>
    );
}

function StudentCard({ item, current, mode }) {
    const count = item.entries.length;
    const leave = current.db === 'leave';
    return (
        <View className="rounded-3xl bg-white p-4" style={shadow}>
            <View className="flex-row items-center gap-3">
                <Avatar name={item.name} uri={item.avatar_url} />
                <View className="flex-1">
                    <Text numberOfLines={1} className="text-base font-extrabold capitalize text-[#0A1F4D]">{item.name}</Text>
                    <Text className="text-xs text-slate-500">Roll no. {item.roll_no ?? '–'}</Text>
                </View>
                <View className="rounded-full px-3 py-1.5" style={{ backgroundColor: current.soft }}>
                    <Text className="text-xs font-extrabold" style={{ color: current.tint }}>
                        {mode === 'daily' ? current.title : `${count} ${count === 1 ? 'day' : 'days'}`}
                    </Text>
                </View>
            </View>

            {(mode === 'monthly' || leave) && (
                <View className={`mt-3 gap-2 border-t border-slate-100 pt-3 ${leave ? '' : 'flex-row flex-wrap'}`}>
                    {item.entries.map((entry) => (
                        <View key={entry.date} className="rounded-xl bg-[#F3F6FC] px-3 py-2">
                            <Text className="text-xs font-bold text-[#0A1F4D]">{shortDate(entry.date)}</Text>
                            {leave && <Text className="mt-0.5 text-xs text-slate-500">Reason: {entry.reason || 'Not given'}</Text>}
                        </View>
                    ))}
                </View>
            )}
        </View>
    );
}

export default function ClassAttendance() {
    const { name, mode, period, status } = useLocalSearchParams();
    const [result, setResult] = useState(null);
    const [reload, setReload] = useState(0); // badhne par dobara load
    const [refreshing, setRefreshing] = useState(false);
    const [toast, setToast] = useState(null);
    const reconnected = useReconnect(); // net aate hi dobara load

    useEffect(() => {
        let active = true;
        const show = (data) => active && setResult({ ...data, message: '' });

        async function load() {
            const { data: { session } } = await supabase.auth.getSession();
            const userId = session?.user.id ?? read('lastUser', '');
            if (session) write('lastUser', userId);
            const cacheKey = `students:class:${userId}:${name}-${mode}-${period}`;

            // Pehle phone mein saved data, phir server se taaza
            const saved = read(cacheKey, null);
            if (saved) show(saved);

            // Offline ho to server ko call hi nahi
            if (await isOffline()) {
                if (!saved && active) setResult({ students: [], records: [], message: '', offline: true });
                return;
            }

            try {
                const data = await loadClass(name, mode, period);
                write(cacheKey, data);
                show(data);
            } catch (e) {
                if (!saved) throw e; // saved data ho to wohi dikhta rahe
            }
        }

        load()
            .catch((e) => active && setResult({ students: [], records: [], message: friendlyError(e) }))
            .finally(() => active && setRefreshing(false));
        return () => { active = false; };
    }, [name, mode, period, reload, reconnected]);

    // Neeche kheenchne par dobara load
    async function refresh() {
        if (await isOffline()) {
            return setToast({ type: 'error', message: 'Internet connection required.' });
        }
        setRefreshing(true);
        setReload((n) => n + 1);
    }

    const fetching = !result;
    const current = statuses[status] ?? statuses.present;
    const rows = (result?.students ?? [])
        .map((s) => ({ ...s, entries: result.records.filter((r) => r.student_id === s.id && r.status === current.db) }))
        .filter((s) => s.entries.length > 0);
    const total = rows.reduce((t, s) => t + s.entries.length, 0);

    return (
        <SafeAreaView className="flex-1 bg-[#0F3D99]" edges={['top']}>
            <StatusBar style="light" />
            <ScreenHeader title={`${current.title} · ${name}`} />

            <FlatList
                className="flex-1 rounded-t-[32px] bg-[#F3F6FC]"
                data={rows}
                refreshControl={
                    <RefreshControl refreshing={refreshing} onRefresh={refresh} colors={['#0F3D99']} tintColor="#0F3D99" />
                }
                keyExtractor={(item) => String(item.id)}
                contentContainerClassName="gap-3 p-4 pb-10"
                ListHeaderComponent={
                    <View className="gap-3">
                        <View className="flex-row items-center gap-4 rounded-3xl bg-white p-4" style={shadow}>
                            <View className="h-14 w-14 items-center justify-center rounded-2xl" style={{ backgroundColor: current.soft }}>
                                <Ionicons name={current.icon} size={30} color={current.tint} />
                            </View>
                            <View className="flex-1">
                                <Text className="text-base font-extrabold text-[#0A1F4D]">{dateLabel(mode, day(period))}</Text>
                                <Text className="text-xs text-slate-500">
                                    {fetching || result.offline ? current.title : `${rows.length} ${rows.length === 1 ? 'student' : 'students'}`}
                                </Text>
                            </View>
                            <Text className="text-3xl font-extrabold" style={{ color: current.tint }}>{fetching ? '…' : result.offline ? '—' : total}</Text>
                        </View>
                        {result?.message ? <Text className="text-red-700">{result.message}</Text> : null}
                    </View>
                }
                ListEmptyComponent={
                    fetching ? <Skeleton rows={7} /> : result.offline ? <OfflineEmpty /> : result.message ? null : (
                        <View className="items-center rounded-3xl bg-white px-6 py-10">
                            <Ionicons name={`${current.icon}-outline`} size={44} color={current.tint} />
                            <Text className="mt-4 text-lg font-extrabold text-[#0A1F4D]">No {current.title.toLowerCase()} records</Text>
                            <Text className="mt-1 text-center text-slate-500">
                                No student in {name} is marked {current.title.toLowerCase()} {mode === 'monthly' ? 'in this month' : 'on this day'}.
                            </Text>
                        </View>
                    )
                }
                renderItem={({ item }) => <StudentCard item={item} current={current} mode={mode} />}
            />

            <Toast toast={toast} onHide={() => setToast(null)} />
        </SafeAreaView>
    );
}