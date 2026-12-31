import { Ionicons } from '@expo/vector-icons';
import { router, useFocusEffect } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useCallback, useState } from 'react';
import { Image, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Svg, { Circle } from 'react-native-svg';
import Avatar from '../../components/Avatar';
import { Sidebar } from '../../components/DashboardUI';
import LeaveBell from '../../components/LeaveBell';
import ParentSkeleton from '../../components/ParentSkeleton';
import Toast from '../../components/Toast';
import { fmt } from '../../lib/attendance';
import { clearCache } from '../../lib/attendanceStore';
import { loadCached } from '../../lib/cache';
import { friendlyError } from '../../lib/errors';
import { isOffline } from '../../lib/network';
import { fetchCalendar, offReason } from '../../lib/schoolCalendar';
import { getProfile, supabase } from '../../lib/supabase';

const menu = [
    { title: 'Dashboard', icon: 'home' },
    { title: 'Profile', icon: 'person-circle', path: '/shared/profile' },
];
const COLORS = {
    present: ['bg-emerald-500', 'text-white', 'Present'],
    absent: ['bg-red-500', 'text-white', 'Absent'],
    leave: ['bg-amber-400', 'text-white', 'Leave'],
    off: ['bg-red-100', 'text-red-700', 'Holiday'],
};
const money = (n) => `Rs ${Number(n).toLocaleString('en-US')}`;

function Card({ title, icon, children }) {
    return (
        <View className="mx-4 mt-4 rounded-[32px] bg-white p-5 shadow-sm">
            <View className="mb-3 flex-row items-center gap-2">
                {icon && (
                    <View className="h-9 w-9 items-center justify-center rounded-xl bg-[#E8F1FF]">
                        <Ionicons name={icon} size={18} color="#0A6CFF" />
                    </View>
                )}
                <Text className="text-lg font-extrabold text-[#0A1F4D]">{title}</Text>
            </View>
            {children}
        </View>
    );
}

function Stat({ icon, label, value, box, color }) {
    return (
        <View className="flex-1 items-center rounded-3xl bg-white p-3 shadow-sm">
            <View className={`h-11 w-11 items-center justify-center rounded-full ${box}`}>
                <Ionicons name={icon} size={22} color={color} />
            </View>
            <Text numberOfLines={1} adjustsFontSizeToFit className="mt-2 text-lg font-extrabold text-[#0A1F4D]">{value}</Text>
            <Text className="text-[11px] text-slate-500">{label}</Text>
        </View>
    );
}

// Attendance ka gol chart
function Ring({ percent }) {
    const length = 2 * Math.PI * 34;
    const value = parseInt(percent, 10) || 0;
    return (
        <View className="h-20 w-20 items-center justify-center">
            <Svg width={80} height={80} style={{ position: 'absolute' }}>
                <Circle cx={40} cy={40} r={34} stroke="rgba(255,255,255,0.18)" strokeWidth={8} fill="none" />
                {value > 0 && (
                    <Circle cx={40} cy={40} r={34} stroke="#4CC3FF" strokeWidth={8} fill="none" strokeLinecap="round" strokeDasharray={`${(length * value) / 100} ${length}`} transform="rotate(-90 40 40)" />
                )}
            </Svg>
            <Text className="text-lg font-extrabold text-white">{percent}</Text>
        </View>
    );
}

function FeeRow({ row }) {
    const left = row.amount - row.paid;
    const discount = row.has_concession ? Math.max(0, row.class_fee - row.amount) : 0;
    const [label, color, bg] = row.amount === 0 ? ['Waived', '#6D28D9', 'bg-purple-50']
        : left <= 0 ? ['Paid', '#15803D', 'bg-green-50']
            : [`Due ${money(left)}`, '#B91C1C', 'bg-red-50'];
    return (
        <View className={`mb-2 rounded-2xl p-3 ${bg}`}>
            <View className="flex-row items-center justify-between">
                <Text className="font-bold text-[#0A1F4D]">{new Date(`${row.month}T00:00:00`).toLocaleDateString('en-US', { month: 'long', year: 'numeric' })}</Text>
                <Text className="font-extrabold" style={{ color }}>{label}</Text>
            </View>
            <Text className="text-xs text-slate-500">Paid {money(row.paid)} of {money(row.amount)}</Text>
            {discount > 0 && (
                <Text className="text-xs font-semibold text-amber-700">Actual {money(row.class_fee)} · Discount {money(discount)}</Text>
            )}
        </View>
    );
}

// Homework, result aur leave: sirf chune hue bache ka
function Extras({ studentId, onError, onDone }) {
    const [data, setData] = useState(null);
    const [start, setStart] = useState(0); // aaj se kitne din baad
    const [length, setLength] = useState(1);
    const [reason, setReason] = useState('');
    const [busy, setBusy] = useState(false);

    const load = useCallback(async () => {
        const { data: result, error } = await supabase.rpc('child_extras', { p_student: studentId });
        if (error) throw error;
        const { data: why } = await supabase.rpc('child_reject_reasons', { p_student: studentId });
        return { ...result, leaves: result.leaves.map((l) => ({ ...l, reject_reason: why?.[l.id] })) };
    }, [studentId]);

    useFocusEffect(
        useCallback(() => {
            let active = true;
            load().then((r) => active && setData(r)).catch((e) => active && onError(e));
            return () => { active = false; };
        }, [load])
    );

    const dayAfter = (n) => {
        const d = new Date();
        d.setDate(d.getDate() + n);
        return fmt(d);
    };

    const pretty = (n) => new Date(`${dayAfter(n)}T00:00:00`).toLocaleDateString('en-US', { weekday: 'short', day: 'numeric', month: 'short' });

    async function send() {
        if (!reason.trim()) return onError(new Error('Please write a reason.'));
        if (await isOffline()) return onError(new Error('Internet connection required.'));
        setBusy(true);
        try {
            const { error } = await supabase.rpc('request_leave', {
                p_student: studentId, p_from: dayAfter(start), p_to: dayAfter(start + length - 1), p_reason: reason.trim(),
            });
            if (error) throw error;
            setReason('');
            setAdding(false);
            setStart(0);
            setLength(1);
            setData(await load());
            onDone('Leave request sent.');
        } catch (e) {
            onError(e);
        } finally {
            setBusy(false);
        }
    }

    const [tab, setTab] = useState('Homework');
    const [adding, setAdding] = useState(false); // leave form khula hai?

    const empty = (icon, color, bg, title, text) => (
        <View className={`items-center rounded-3xl px-5 py-8 ${bg}`}>
            <View className="h-20 w-20 items-center justify-center rounded-full bg-white">
                <Ionicons name={icon} size={38} color={color} />
            </View>
            <Text className="mt-4 text-center text-lg font-extrabold text-[#0A1F4D]">{data ? title : 'Loading...'}</Text>
            {data && <Text className="mt-1 text-center text-sm text-slate-500">{text}</Text>}
        </View>
    );

    return (
        <View className="mx-4 mt-4 rounded-[32px] bg-white p-4 shadow-sm">
            <View className="mb-4 flex-row gap-2">
                {[['Homework', 'book'], ['Results', 'trophy'], ['Leave', 'airplane']].map(([name, icon]) => (
                    <Pressable key={name} accessibilityRole="button" onPress={() => setTab(name)} className={`flex-1 items-center gap-1 rounded-2xl py-3 ${tab === name ? 'bg-[#0A6CFF]' : 'bg-[#F3F6FC]'}`}>
                        <Ionicons name={icon} size={22} color={tab === name ? '#fff' : '#0A6CFF'} />
                        <Text className={`text-xs font-bold ${tab === name ? 'text-white' : 'text-[#0A1F4D]'}`}>{name}</Text>
                    </Pressable>
                ))}
            </View>

            {tab === 'Homework' && (!data?.homework.length
                ? empty('happy', '#0A6CFF', 'bg-blue-50', 'No homework, yay! 🎉', 'Enjoy the free time. New homework will show up here.')
                : data.homework.map((h) => (
                    <View key={h.id} className="mb-3 flex-row items-center gap-3 rounded-3xl bg-blue-50 p-4">
                        <View className="h-12 w-12 items-center justify-center rounded-2xl bg-white">
                            <Ionicons name="book" size={24} color="#0A6CFF" />
                        </View>
                        <View className="flex-1">
                            <Text className="font-extrabold text-[#0A1F4D]">{h.subject}</Text>
                            <Text className="text-xs text-slate-600">{h.title}</Text>
                            <Text className="mt-1 text-xs font-bold text-[#0A6CFF]">Due {h.due_date}</Text>
                        </View>
                    </View>
                )))}

            {tab === 'Results' && (!data?.results.length
                ? empty('trophy', '#D97706', 'bg-amber-50', 'Trophy is waiting 🏆', 'Results will appear here once the teacher adds them.')
                : data.results.map((r) => {
                    const percent = Math.round((r.marks / r.total) * 100);
                    return (
                        <View key={r.id} className="mb-3 rounded-3xl bg-emerald-50 p-4">
                            <View className="flex-row items-center gap-3">
                                <View className="h-12 w-12 items-center justify-center rounded-2xl bg-white">
                                    <Ionicons name={percent >= 80 ? 'star' : 'ribbon'} size={24} color={percent >= 80 ? '#D97706' : '#059669'} />
                                </View>
                                <View className="flex-1">
                                    <Text className="font-extrabold text-[#0A1F4D]">{r.subject}</Text>
                                    <Text className="text-xs text-slate-500">{r.exam} · {r.marks}/{r.total}</Text>
                                </View>
                                <Text className="text-2xl font-extrabold text-emerald-700">{percent}%</Text>
                            </View>
                            <View className="mt-3 h-2 overflow-hidden rounded-full bg-white">
                                <View className="h-full rounded-full bg-emerald-500" style={{ width: `${percent}%` }} />
                            </View>
                        </View>
                    );
                }))}

            {tab === 'Leave' && (
                <>
                    <View className="mb-3 flex-row items-center justify-between">
                        <Text className="text-base font-extrabold text-[#0A1F4D]">
                            {adding ? 'New leave' : data?.leaves.length ? `My requests (${data.leaves.length})` : 'No leave requests'}
                        </Text>
                        <Pressable accessibilityRole="button" accessibilityLabel={adding ? 'Close leave form' : 'Add leave request'} onPress={() => setAdding(!adding)} className="h-12 w-12 items-center justify-center rounded-full bg-[#0A6CFF] active:opacity-70">
                            <Ionicons name={adding ? 'close' : 'add'} size={28} color="#fff" />
                        </Pressable>
                    </View>
                    {adding && (
                        <View>
                            {[
                                ['From', start, (n) => setStart(Math.max(0, start + n))],
                                ['To', start + length - 1, (n) => setLength(Math.max(1, length + n))],
                            ].map(([label, offset, change]) => (
                                <View key={label} className="mb-2 flex-row items-center rounded-3xl bg-[#F3F6FC] p-2">
                                    <Pressable accessibilityRole="button" accessibilityLabel={`${label} date earlier`} onPress={() => change(-1)} className="h-11 w-11 items-center justify-center rounded-2xl bg-white active:opacity-60">
                                        <Ionicons name="remove" size={22} color="#0A6CFF" />
                                    </Pressable>
                                    <View className="flex-1 items-center">
                                        <Text className="text-xs text-slate-500">{label}</Text>
                                        <Text className="text-base font-extrabold text-[#0A1F4D]">{pretty(offset)}</Text>
                                    </View>
                                    <Pressable accessibilityRole="button" accessibilityLabel={`${label} date later`} onPress={() => change(1)} className="h-11 w-11 items-center justify-center rounded-2xl bg-[#0A6CFF] active:opacity-60">
                                        <Ionicons name="add" size={22} color="#fff" />
                                    </Pressable>
                                </View>
                            ))}
                            <Text className="mb-1 text-center text-sm font-bold text-[#0A6CFF]">Total {length} {length === 1 ? 'day' : 'days'}</Text>
                            <TextInput accessibilityLabel="Leave reason" value={reason} onChangeText={setReason} placeholder="Reason, e.g. fever" placeholderTextColor="#94A3B8" className="mt-2 min-h-[52px] rounded-2xl bg-[#F3F6FC] px-4 text-[#0A1F4D]" />
                            <Pressable accessibilityRole="button" disabled={busy} onPress={send} className={`mt-2 min-h-[52px] flex-row items-center justify-center gap-2 rounded-2xl bg-[#0A6CFF] ${busy ? 'opacity-50' : ''}`}>
                                <Ionicons name="paper-plane" size={18} color="#fff" />
                                <Text className="font-bold text-white">{busy ? 'Sending...' : 'Send request'}</Text>
                            </Pressable>
                        </View>
                    )}
                    {!adding && data?.leaves.map((l) => {
                        const [icon, color, bg] = l.status === 'approved' ? ['checkmark-circle', '#15803D', 'bg-green-50']
                            : l.status === 'rejected' ? ['close-circle', '#B91C1C', 'bg-red-50']
                                : ['time', '#B45309', 'bg-amber-50'];
                        return (
                            <View key={l.id} className={`mt-3 flex-row items-center gap-3 rounded-2xl p-3 ${bg}`}>
                                <Ionicons name={icon} size={26} color={color} />
                                <View className="flex-1">
                                    <Text className="font-bold text-[#0A1F4D]">{l.reason}</Text>
                                    <Text className="text-xs text-slate-500">{l.from_date} to {l.to_date}</Text>
                                    {!!l.reject_reason && <Text className="mt-1 text-xs font-semibold text-red-700">Reason: {l.reject_reason}</Text>}
                                </View>
                                <Text className="text-xs font-bold capitalize" style={{ color }}>{l.status}</Text>
                            </View>
                        );
                    })}
                </>
            )}
        </View>
    );
}

export default function ParentDashboard() {
    const [profile, setProfile] = useState(null);
    const [children, setChildren] = useState(null);
    const [childId, setChildId] = useState(null);
    const [calendar, setCalendar] = useState(null);
    const [month, setMonth] = useState(() => new Date(new Date().getFullYear(), new Date().getMonth(), 1));
    const [attendance, setAttendance] = useState(null);
    const [fees, setFees] = useState(null);
    const [photos, setPhotos] = useState({}); // { student_id: url }
    const [menuOpen, setMenuOpen] = useState(false);
    const [toast, setToast] = useState(null);

    const child = children?.find((c) => c.id === childId) ?? children?.[0];
    const from = fmt(month);
    const to = fmt(new Date(month.getFullYear(), month.getMonth() + 1, 0));
    const key = `${child?.id}:${from}`;

    const showError = (e) => setToast({ type: 'error', message: friendlyError(e) });

    useFocusEffect(
        useCallback(() => {
            let active = true;
            async function load() {
                const user = await loadCached('profile', getProfile);
                if (active) setProfile(user.data);
                fetchCalendar().then((c) => active && setCalendar(c)).catch(() => { });
                const { data: { session } } = await supabase.auth.getSession();
                const list = await loadCached(`parent:children:${session.user.id}`, async () => {
                    const { data, error } = await supabase.rpc('my_children');
                    if (error) throw error;
                    return data;
                });
                if (active) setChildren(list.data);
            }
            load().catch((e) => active && showError(e));
            return () => { active = false; };
        }, [])
    );

    useFocusEffect(
        useCallback(() => {
            if (!child?.id) return;
            let active = true;
            loadCached(`parent:attendance:${key}`, async () => {
                const { data, error } = await supabase.rpc('child_attendance', { p_student: child.id, p_from: from, p_to: to });
                if (error) throw error;
                return data;
            })
                .then((r) => active && setAttendance({ key, rows: r.data }))
                .catch((e) => active && showError(e));
            return () => { active = false; };
        }, [key])
    );

    useFocusEffect(
        useCallback(() => {
            if (!child?.id) return;
            let active = true;
            loadCached(`parent:fees:${child.id}`, async () => {
                const { data, error } = await supabase.rpc('child_fees', { p_student: child.id });
                if (error) throw error;
                return data;
            })
                .then((r) => active && setFees({ id: child.id, rows: r.data }))
                .catch((e) => active && showError(e));
            return () => { active = false; };
        }, [child?.id])
    );

    useFocusEffect(
        useCallback(() => {
            let active = true;
            supabase.rpc('child_photos').then(({ data }) => {
                if (active && data) setPhotos(Object.fromEntries(data.map((x) => [x.id, x.url])));
            });
            return () => { active = false; };
        }, [])
    );


    async function signOut() {
        if (await isOffline()) return setToast({ type: 'error', message: 'Internet connection required.' });
        await clearCache();
        await supabase.auth.signOut();
        router.replace('/');
    }

    const rows = attendance?.key === key ? attendance.rows : null;
    const statusOf = (day) => (offReason(calendar, day) ? 'off' : rows?.find((r) => r.date === day)?.status);
    const days = Array.from({ length: Number(to.slice(8)) }, (_, i) => fmt(new Date(month.getFullYear(), month.getMonth(), i + 1)));
    // Holidays are left out of the percentage
    const counted = (rows ?? []).filter((r) => !offReason(calendar, r.date));
    const count = (status) => counted.filter((r) => r.status === status).length;
    const percent = counted.length ? `${Math.round((count('present') / counted.length) * 100)}%` : '—';
    const feeRows = fees && fees.id === child?.id ? fees.rows : null;
    const feeDue = feeRows?.length ? money(feeRows.reduce((t, r) => t + Math.max(0, r.amount - r.paid), 0)) : '—';
    const today = fmt(new Date());
    const upcoming = (calendar?.holidays ?? []).filter((h) => h.date >= today).sort((a, b) => a.date.localeCompare(b.date)).slice(0, 3);
    const move = (n) => setMonth(new Date(month.getFullYear(), month.getMonth() + n, 1));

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
                <LeaveBell parent studentId={child?.id} />
            </View>

            <ScrollView className="bg-[#F3F6FC]" contentContainerClassName="pb-10" bounces={false} overScrollMode="never">
                {children && (
                    <View className="flex-row items-center gap-4 rounded-b-[32px] bg-[#0F3D99] px-5 pb-6 pt-2">
                        <View className="h-16 w-16 items-center justify-center overflow-hidden rounded-full border-2 border-[#FFC83D] bg-white">
                            {profile?.schools?.logo_url ? (
                                <Image source={{ uri: profile.schools.logo_url }} style={{ width: '100%', height: '100%' }} />
                            ) : (
                                <Ionicons name="school" size={32} color="#0F3D99" />
                            )}
                        </View>
                        <View className="flex-1">
                            <Text className="text-sm text-white/70">Welcome, {profile?.full_name ?? 'Parent'}</Text>
                            <Text numberOfLines={2} className="text-xl font-extrabold text-white">{profile?.schools?.name ?? ''}</Text>
                        </View>
                    </View>
                )}

                {!children ? (
                    <ParentSkeleton />
                ) : !child ? (
                    <Card title="No child linked yet">
                        <Text className="text-slate-500">Please ask the school to link your child to this account.</Text>
                    </Card>
                ) : (
                    <>
                        {children.length > 1 && (
                            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerClassName="gap-3 px-4 pt-4">
                                {children.map((c) => (
                                    <Pressable key={c.id} accessibilityRole="button" onPress={() => setChildId(c.id)} className={`flex-row items-center gap-3 rounded-3xl border-2 bg-white p-3 pr-5 ${c.id === child.id ? 'border-[#0F3D99]' : 'border-transparent'}`}>
                                        <Avatar name={c.name} uri={photos[c.id]} size={52} />
                                        <View>
                                            <Text className="font-bold text-[#0A1F4D]">{c.name}</Text>
                                            <Text className="text-xs text-slate-500">{c.class_name}</Text>
                                        </View>
                                    </Pressable>
                                ))}
                            </ScrollView>
                        )}

                        <View className="mx-4 mt-4 flex-row items-center gap-4 rounded-[32px] bg-[#0F3D99] p-5">
                            <Avatar name={child.name} uri={photos[child.id]} size={76} dot={{ present: '#10B981', absent: '#EF4444', leave: '#F59E0B' }[statusOf(today)]} />
                            <View className="flex-1">
                                <Text numberOfLines={1} className="text-xl font-extrabold text-white">{child.name}</Text>
                                <Text className="text-sm text-white/70">{child.class_name}</Text>
                                <View className="mt-3 flex-row items-center gap-1.5 self-start rounded-full bg-white/15 px-3 py-1.5">
                                    <Ionicons name="today" size={14} color="#FFC83D" />
                                    <Text className="text-xs font-bold text-white">
                                        Today: {COLORS[statusOf(today)]?.[2] ?? (month.getMonth() === new Date().getMonth() && month.getFullYear() === new Date().getFullYear() ? 'Not marked' : '—')}
                                    </Text>
                                </View>
                            </View>
                            <Ring percent={percent} />
                        </View>

                        <View className="flex-row gap-3 px-4 pt-3">
                            <Stat icon="checkmark-circle" label="Present" value={rows ? count('present') : '—'} box="bg-emerald-50" color="#059669" />
                            <Stat icon="close-circle" label="Absent" value={rows ? count('absent') : '—'} box="bg-red-50" color="#DC2626" />
                            <Stat icon="card" label="Fee due" value={feeDue} box="bg-violet-50" color="#7C3AED" />
                        </View>

                        <Card title="Attendance calendar" icon="calendar">
                            <View className="flex-row items-center justify-between">
                                <Pressable accessibilityRole="button" accessibilityLabel="Previous month" hitSlop={12} onPress={() => move(-1)}>
                                    <Ionicons name="chevron-back" size={22} color="#0F3D99" />
                                </Pressable>
                                <Text className="font-bold text-[#0A1F4D]">{month.toLocaleDateString('en-US', { month: 'long', year: 'numeric' })}</Text>
                                <Pressable accessibilityRole="button" accessibilityLabel="Next month" hitSlop={12} onPress={() => move(1)}>
                                    <Ionicons name="chevron-forward" size={22} color="#0F3D99" />
                                </Pressable>
                            </View>
                            <View className="mt-3 flex-row flex-wrap">
                                {['S', 'M', 'T', 'W', 'T', 'F', 'S'].map((d, i) => (
                                    <Text key={i} style={{ width: '14.28%' }} className="pb-1 text-center text-xs text-slate-400">{d}</Text>
                                ))}
                                {Array.from({ length: month.getDay() }, (_, i) => <View key={`blank-${i}`} style={{ width: '14.28%' }} />)}
                                {days.map((day) => {
                                    const style = COLORS[statusOf(day)];
                                    return (
                                        <View key={day} style={{ width: '14.28%' }} className="items-center py-1">
                                            <View accessible accessibilityLabel={`${day} ${style?.[2] ?? 'not marked'}`} className={`h-9 w-9 items-center justify-center rounded-full ${style?.[0] ?? ''} ${day === today ? 'border-2 border-[#0F3D99]' : ''}`}>
                                                <Text className={`text-xs font-bold ${style?.[1] ?? 'text-slate-600'}`}>{Number(day.slice(8))}</Text>
                                            </View>
                                        </View>
                                    );
                                })}
                            </View>
                            <View className="mt-3 flex-row flex-wrap justify-center gap-3">
                                {Object.entries(COLORS).map(([status, [bg, , label]]) => (
                                    <View key={status} className="flex-row items-center gap-1">
                                        <View className={`h-3 w-3 rounded-full ${bg}`} />
                                        <Text className="text-xs text-slate-500">{label}{status === 'off' ? '' : ` ${count(status)}`}</Text>
                                    </View>
                                ))}
                            </View>
                        </Card>

                        <Card title="Fee status" icon="wallet">
                            {!feeRows ? (
                                <View className="h-20 rounded-2xl bg-slate-100" />
                            ) : !feeRows.length ? (
                                <Text className="text-slate-500">No fee records yet</Text>
                            ) : (
                                feeRows.slice(0, 6).map((r) => <FeeRow key={r.month} row={r} />)
                            )}
                        </Card>


                        <Extras key={child.id} studentId={child.id} onError={showError} onDone={(message) => setToast({ type: 'success', message })} />

                        <Card title="Announcements" icon="megaphone">
                            {!upcoming.length && (
                                <View className="items-center justify-center py-6">
                                    <View className="h-16 w-16 items-center justify-center rounded-full bg-[#E8F1FF]">
                                        <Ionicons name="megaphone-outline" size={32} color="#0A6CFF" />
                                    </View>
                                    <Text className="mt-3 text-center text-slate-500">No announcements</Text>
                                </View>
                            )}
                            {upcoming.map((h) => (
                                <View key={h.date} className="flex-row items-center gap-3 py-2">
                                    <Ionicons name="megaphone-outline" size={22} color="#0A6CFF" />
                                    <Text className="flex-1 text-sm text-[#0A1F4D]">School is closed on {new Date(`${h.date}T00:00:00`).toDateString()} ({h.title}).</Text>
                                </View>
                            ))}
                        </Card>
                    </>
                )}
            </ScrollView>

            <Sidebar
                visible={menuOpen}
                items={menu}
                name={profile?.full_name ?? 'Parent'}
                photo={profile?.avatar_url}
                schoolLogo={profile?.schools?.logo_url}
                schoolName={profile?.schools?.name ?? ''}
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
            <Toast toast={toast} onHide={() => setToast(null)} />
        </SafeAreaView>
    );
}