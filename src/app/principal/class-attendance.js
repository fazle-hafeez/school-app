import { Ionicons } from '@expo/vector-icons';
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
    present: { db: 'present', title: 'Present', icon: 'checkmark-circle', tint: '#15803D' },
    absent: { db: 'absent', title: 'Absent', icon: 'close-circle', tint: '#B91C1C' },
    on_leave: { db: 'leave', title: 'Leave', icon: 'document-text', tint: '#B45309' },
};

const day = (value) => new Date(`${value}T00:00:00`);

// Class ke students aur un ki attendance
async function loadClass(name, mode, period) {
    const rooms = await supabase.from('classes').select('id').eq('name', name);
    if (rooms.error) throw rooms.error;

    const students = await supabase.from('students').select('id, name, roll_no')
        .in('class_id', rooms.data.map((r) => r.id)).order('roll_no');
    if (students.error) throw students.error;
    const ids = students.data.map((s) => s.id);
    if (!ids.length) return { students: [], records: [] };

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
    return { students: students.data, records };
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
                if (!saved) throw e; // saved data ho to offline par wohi dikhta rahe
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
        <SafeAreaView className="flex-1 bg-brand" edges={['top']}>
            <StatusBar style="light" />
            <ScreenHeader title={`${current.title} · ${name}`} />

            <FlatList
                className="flex-1 rounded-t-[32px] bg-page"
                data={rows}
                refreshControl={
                    <RefreshControl refreshing={refreshing} onRefresh={refresh} colors={['#0B2E26']} tintColor="#0B2E26" />
                }
                keyExtractor={(item) => String(item.id)}
                contentContainerClassName="gap-3 p-5 pb-10"
                ListHeaderComponent={
                    <View className="gap-3">
                        <View className="flex-row items-center gap-4 rounded-3xl bg-white p-4">
                            <Ionicons name={current.icon} size={36} color={current.tint} />
                            <View className="flex-1">
                                <Text className="text-base font-bold text-brand">{dateLabel(mode, day(period))}</Text>
                                <Text className="text-xs text-muted">Total {current.title.toLowerCase()}</Text>
                            </View>
                            <Text className="text-3xl font-extrabold text-brand">{fetching ? '…' : result.offline ? '—' : total}</Text>
                        </View>
                        {result?.message ? <Text className="text-red-700">{result.message}</Text> : null}
                    </View>
                }
                ListEmptyComponent={
                    fetching ? <Skeleton rows={7} /> : result.offline ? <OfflineEmpty /> : result.message ? null : (
                        <View className="items-center rounded-3xl bg-white px-6 py-10">
                            <View className="h-20 w-20 items-center justify-center rounded-full bg-lime/50">
                                <Ionicons name={`${current.icon}-outline`} size={40} color="#0B2E26" />
                            </View>
                            <Text className="mt-4 text-lg font-extrabold text-brand">No {current.title.toLowerCase()} records</Text>
                            <Text className="mt-1 text-center text-muted">
                                No student in {name} is marked {current.title.toLowerCase()} {mode === 'monthly' ? 'in this month' : 'on this day'}.
                            </Text>
                        </View>
                    )
                }
                renderItem={({ item }) => (
                    <View className="rounded-3xl bg-white p-4">
                        <View className="flex-row items-center gap-4">
                            <View className="h-12 w-12 items-center justify-center rounded-full bg-lime">
                                <Text className="text-lg font-extrabold text-brand">
                                    {String(item.name ?? '').trim().charAt(0).toUpperCase() || '?'}
                                </Text>
                            </View>

                            <View className="flex-1">
                                <Text className="text-base font-bold text-brand">{item.name}</Text>
                                <Text className="text-xs text-muted">Roll no: {item.roll_no ?? '—'}</Text>
                            </View>

                            <View className="rounded-full px-3 py-1" style={{ backgroundColor: `${current.tint}1A` }}>
                                <Text className="text-xs font-extrabold" style={{ color: current.tint }}>
                                    {mode === 'daily' ? current.title : `${item.entries.length} ${item.entries.length === 1 ? 'day' : 'days'}`}
                                </Text>
                            </View>
                        </View>

                        {(mode === 'monthly' || current.db === 'leave') && (
                            <View className="ml-16 mt-2 gap-2">
                                {item.entries.map((entry) => (
                                    <View key={entry.date}>
                                        {mode === 'monthly' && (
                                            <Text className="text-sm font-bold text-brand">{day(entry.date).toDateString()}</Text>
                                        )}
                                        {current.db === 'leave' && (
                                            <Text className="text-xs text-muted">Reason: {entry.reason || 'Not given'}</Text>
                                        )}
                                    </View>
                                ))}
                            </View>
                        )}
                    </View>
                )}
            />

            <Toast toast={toast} onHide={() => setToast(null)} />
        </SafeAreaView>
    );
}