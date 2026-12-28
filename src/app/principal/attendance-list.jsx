import { Ionicons } from '@expo/vector-icons';
import { router, useLocalSearchParams } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useState } from 'react';
import { FlatList, Pressable, RefreshControl, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import OfflineEmpty from '../../components/OfflineEmpty';
import ScreenHeader from '../../components/ScreenHeader';
import Skeleton from '../../components/Skeleton';
import Toast from '../../components/Toast';
import { dateLabel, fetchRows, periodOf } from '../../lib/attendance';
import { read, write } from '../../lib/attendanceStore';
import { loadCached } from '../../lib/cache';
import { friendlyError } from '../../lib/errors';
import { isOffline } from '../../lib/network';
import { getProfile, supabase } from '../../lib/supabase';
import { useReconnect } from '../../lib/useReconnect';

const clean = (name) => String(name ?? '').trim().toLowerCase();

const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const TILE = { present: 'bg-lime', absent: 'bg-red-200', on_leave: 'bg-peach' };

// Student ke liye calendar jaisi row
function DayRow({ item, status }) {
    const date = new Date(`${item.date}T00:00:00`);
    const reason = item.reasons[0]?.reason;
    return (
        <View className="flex-row items-center gap-4 rounded-3xl bg-white p-3">
            <View className={`h-16 w-16 items-center justify-center rounded-2xl ${TILE[status]}`}>
                <Text className="text-2xl font-extrabold text-brand">{date.getDate()}</Text>
                <Text className="text-xs font-bold text-brand">{MONTHS[date.getMonth()]}</Text>
            </View>
            <View className="flex-1">
                <Text className="text-base font-bold text-brand">{WEEKDAYS[date.getDay()]}</Text>
                <Text className="mt-0.5 text-xs text-muted">
                    {status === 'on_leave' ? `Reason: ${reason || 'Not given'}` : `Marked ${status}`}
                </Text>
            </View>
            <Ionicons name={statuses[status].icon} size={26} color={statuses[status].tint} />
        </View>
    );
}

// Student ko sirf apne records, har din ki aik row
async function loadStudentRows(mode, period) {
    const firstDay = periodOf('monthly', new Date(`${period}T00:00:00`));
    // Wahi cache key jo student dashboard use karta hai
    const { data } = await loadCached(`student:${firstDay}`, async () => {
        const res = await supabase.rpc('my_dashboard', { first_day: firstDay });
        if (res.error) throw res.error;
        return res.data;
    });
    if (!data) throw new Error('Student record not found.');

    const prefix = mode === 'daily' ? period : period.slice(0, 7);
    return (data.records ?? [])
        .filter((r) => r.date.startsWith(prefix))
        .map((r) => ({
            name: r.date,
            date: r.date,
            present: r.status === 'present' ? 1 : 0,
            absent: r.status === 'absent' ? 1 : 0,
            on_leave: r.status === 'leave' ? 1 : 0,
            reasons: r.status === 'leave' ? [{ reason: r.reason }] : [],
        }));
}

// Teacher ko sirf apni class ki rows, aur "teachers" view mein sirf apni row dikhao
async function loadRows(view, mode, period) {
    const profile = await getProfile();
    if (profile?.role === 'student') {
        return { student: true, teacher: false, rows: await loadStudentRows(mode, period) };
    }

    const { data } = await loadCached(`rows:${view}-${mode}-${period}`, () => fetchRows(view, mode, period));
    const teacher = profile?.role === 'teacher';
    if (!teacher) return { teacher, rows: data };

    if (view === 'teachers') {
        return { teacher, rows: data.filter((r) => clean(r.name) === clean(profile.full_name)) };
    }

    const { data: { session } } = await supabase.auth.getSession();
    const mine = await supabase.from('classes').select('name').eq('teacher_id', session.user.id);
    if (mine.error) throw mine.error;
    const names = mine.data.map((c) => c.name);
    return { teacher, rows: data.filter((r) => names.includes(r.name)) };
}

const statuses = {
    present: { title: 'Present', icon: 'checkmark-circle', tint: '#15803D' },
    absent: { title: 'Absent', icon: 'close-circle', tint: '#B91C1C' },
    on_leave: { title: 'Leave', icon: 'document-text', tint: '#B45309' },
};
const views = { students: 'Students', teachers: 'Teachers' };

export default function AttendanceList() {
    const { view, mode, period, status } = useLocalSearchParams();
    const [result, setResult] = useState(null);
    const [teacher, setTeacher] = useState(false);
    const [student, setStudent] = useState(false);
    const [reload, setReload] = useState(0); // badhne par dobara load
    const [refreshing, setRefreshing] = useState(false);
    const [toast, setToast] = useState(null);
    const reconnected = useReconnect(); // net aate hi dobara load

    const key = `${view}-${mode}-${period}-${status}`;
    const fetching = result?.key !== key;
    const rows = fetching ? [] : result.rows;
    const message = fetching ? '' : result.message;

    useEffect(() => {
        let active = true;
        const show = (data) => {
            setTeacher(data.teacher);
            setStudent(!!data.student);
            setResult({ key, rows: data.rows.filter((r) => Number(r[status]) > 0), message: '' });
        };

        async function load() {
            const { data: { session } } = await supabase.auth.getSession();
            const userId = session?.user.id ?? read('lastUser', '');
            if (session) write('lastUser', userId);
            const cacheKey = `students:list:${userId}:${view}-${mode}-${period}`;

            // Pehle phone mein saved list, phir server se taaza
            const saved = read(cacheKey, null);
            if (saved && active) show(saved);

            // Offline: loadRows sirf dashboard ka saved data parhta hai
            const offline = await isOffline();
            try {
                const data = await loadRows(view, mode, period);
                if (!offline) write(cacheKey, data);
                if (active) show(data);
            } catch (e) {
                if (saved) return; // saved list dikhti rahe
                if (!offline) throw e;
                if (active) setResult({ key, rows: [], message: '', offline: true });
            }
        }

        load()
            .catch((e) => active && setResult({ key, rows: [], message: friendlyError(e) }))
            .finally(() => active && setRefreshing(false));
        return () => { active = false; };
    }, [view, mode, period, status, key, reload, reconnected]);

    // Neeche kheenchne par dobara load
    async function refresh() {
        if (await isOffline()) {
            return setToast({ type: 'error', message: 'Internet connection required.' });
        }
        setRefreshing(true);
        setReload((n) => n + 1);
    }

    const { title, icon, tint } = statuses[status];
    const total = rows.reduce((t, r) => t + Number(r[status]), 0);
    const label = dateLabel(mode, new Date(`${period}T00:00:00`));
    const own = student || (teacher && view === 'teachers');
    const canOpen = !student && view === 'students';

    return (
        <SafeAreaView className="flex-1 bg-brand" edges={['top']}>
            <StatusBar style="light" />
            <ScreenHeader title={own ? `My ${title}` : `${title} ${views[view]}`} />

            <FlatList
                className="flex-1 rounded-t-[32px] bg-page"
                data={rows}
                refreshControl={
                    <RefreshControl refreshing={refreshing} onRefresh={refresh} colors={['#0B2E26']} tintColor="#0B2E26" />
                }
                keyExtractor={(item, index) => `${item.name}-${index}`}
                contentContainerClassName="gap-3 p-5 pb-10"
                ListHeaderComponent={
                    <View className="gap-3">
                        <View className="flex-row items-center gap-4 rounded-3xl bg-white p-4">
                            <Ionicons name={icon} size={36} color={tint} />
                            <View className="flex-1">
                                <Text className="text-base font-bold text-brand">{label}</Text>
                                <Text className="text-xs text-muted">{student ? `${title} days` : `Total ${title.toLowerCase()}`}</Text>
                            </View>
                            <Text className="text-3xl font-extrabold text-brand">{fetching ? '…' : result.offline ? '—' : total}</Text>
                        </View>
                        {message ? <Text className="text-red-700">{message}</Text> : null}
                    </View>
                }
                ListEmptyComponent={
                    fetching ? <Skeleton rows={7} /> : result.offline ? <OfflineEmpty /> : message ? null : (
                        <View className="items-center rounded-3xl bg-white px-6 py-10">
                            <View className="h-20 w-20 items-center justify-center rounded-full bg-lime/50">
                                <Ionicons name={`${icon}-outline`} size={40} color="#0B2E26" />
                            </View>
                            <Text className="mt-4 text-lg font-extrabold text-brand">No records found</Text>
                            <Text className="mt-1 text-center text-muted">
                                {own ? 'You are not' : `No ${views[view].toLowerCase()} are`} marked {title.toLowerCase()} {mode === 'monthly' ? 'in this month' : 'on this day'}.
                            </Text>
                        </View>
                    )
                }
                renderItem={({ item }) => student ? <DayRow item={item} status={status} /> : view === 'teachers' ? (
                    <View className="rounded-3xl bg-white p-4">
                        <View className="flex-row items-center gap-3">
                            <View className="h-12 w-12 items-center justify-center rounded-full bg-lime/90">
                                <Text className="text-lg font-extrabold text-brand">{item.name.charAt(0).toUpperCase()}</Text>
                            </View>
                            <View className="flex-1">
                                <Text numberOfLines={1} className="text-base font-bold text-brand">{item.name}</Text>
                                <Text className="mt-0.5 text-xs text-muted">{label}</Text>
                            </View>
                            <View className={`rounded-full px-3 py-1.5 ${TILE[status]}`}>
                                <Text className="text-xs font-bold text-brand">
                                    {mode === 'monthly' ? `${item[status]} ${Number(item[status]) === 1 ? 'day' : 'days'}` : title}
                                </Text>
                            </View>
                        </View>

                        {status === 'on_leave' && item.reasons?.map((r, i) => (
                            <View key={i} className="mt-3 rounded-2xl bg-page px-3 py-2">
                                <Text className="text-xs text-muted">Reason: {r.reason || 'Not given'}</Text>
                            </View>
                        ))}
                    </View>
                ) : (
                    <Pressable
                        accessibilityRole="button"
                        disabled={!canOpen}
                        onPress={() => router.push({ pathname: '/principal/class-attendance', params: { name: item.name, mode, period, status } })}
                        className="flex-row items-center gap-4 rounded-3xl bg-white p-4 active:opacity-70"
                    >
                        <View className="h-12 w-12 items-center justify-center rounded-2xl bg-lime/90">
                            <Ionicons name="school" size={24} color="#0B2E26" />
                        </View>
                        <View className="flex-1">
                            <Text numberOfLines={1} className="text-base font-bold text-brand">{item.name}</Text>
                            <Text className="mt-0.5 text-sm text-muted">{title}: {item[status]}</Text>
                        </View>
                        {canOpen && <Ionicons name="chevron-forward" size={20} color="#4F625C" />}
                    </Pressable>
                )}
            />

            <Toast toast={toast} onHide={() => setToast(null)} />
        </SafeAreaView>
    );
}