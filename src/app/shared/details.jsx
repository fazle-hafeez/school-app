import { Ionicons } from '@expo/vector-icons';
import { router, useLocalSearchParams } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useState } from 'react';
import { Animated, Image, Pressable, ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { EmptyState } from '../../components/CardStates';
import ScreenHeader from '../../components/ScreenHeader';
import { fmt } from '../../lib/attendance';
import { loadCached } from '../../lib/cache';
import { friendlyError } from '../../lib/errors';
import { supabase } from '../../lib/supabase';
import { useReconnect } from '../../lib/useReconnect';

const TITLES = { classes: 'My Classes', students: 'My Students', progress: 'Student Progress' };
const GROUPS = [
    ['all', 'All'],
    ['excellent', 'Excellent'],
    ['good', 'Good'],
    ['average', 'Average'],
    ['needs_help', 'Needs Help'],
];
const TONES = {
    excellent: ['#059669', '#ECFDF5'],
    good: ['#2563EB', '#EFF6FF'],
    average: ['#D97706', '#FFFBEB'],
    needs_help: ['#DC2626', '#FEF2F2'],
    none: ['#64748B', '#F1F5F9'],
};
const COLORS = ['#F59E0B', '#2F80ED', '#7C3AED', '#10B981', '#EF4444'];

const groupOf = (pct) => (pct === null ? 'none' : pct >= 80 ? 'excellent' : pct >= 60 ? 'good' : pct >= 40 ? 'average' : 'needs_help');
const percent = (list) => {
    const total = list.reduce((t, r) => t + Number(r.total), 0);
    return total ? (100 * list.reduce((t, r) => t + Number(r.marks), 0)) / total : null;
};
// Photo wale column ka naam yahan check karein
const photoOf = (s) => s.avatar_url;

async function fetchResults(from) {
    const all = [];
    for (let start = 0; ; start += 1000) {
        let query = supabase.from('test_results').select('id, student_id, subject, title, marks, total, exam_date')
            .order('exam_date', { ascending: false }).order('id').range(start, start + 999);
        if (from) query = query.gte('exam_date', from);
        const { data, error } = await query;
        if (error) throw error;
        all.push(...data);
        if (data.length < 1000) return all;
    }
}

function Pulse({ children, style }) {
    const [opacity] = useState(() => new Animated.Value(1));
    useEffect(() => {
        const loop = Animated.loop(Animated.sequence([
            Animated.timing(opacity, { toValue: 0.4, duration: 700, useNativeDriver: true }),
            Animated.timing(opacity, { toValue: 1, duration: 700, useNativeDriver: true }),
        ]));
        loop.start();
        return () => loop.stop();
    }, [opacity]);
    return <Animated.View style={[style, { opacity }]}>{children}</Animated.View>;
}

// Upar neele hisse ke numbers ka skeleton
function StatsSkeleton() {
    return (
        <Pulse style={{ flexDirection: 'row', paddingHorizontal: 16, paddingBottom: 20 }}>
            {[0, 1].map((i) => (
                <View key={i} className="flex-1 items-center gap-2">
                    <View className="h-8 w-14 rounded-lg bg-white/25" />
                    <View className="h-3 w-20 rounded bg-white/15" />
                </View>
            ))}
        </Pulse>
    );
}

// ClassCard aur StudentCard jaisi shakal
function CardsSkeleton({ type }) {
    const classes = type === 'classes';
    return (
        <Pulse style={{ gap: 12 }}>
            {[0, 1, 2, 3, 4].map((i) => (
                <View key={i} className="rounded-3xl bg-white p-4">
                    <View className="flex-row items-center gap-3">
                        <View className={`bg-slate-200 ${classes ? 'h-14 w-14 rounded-2xl' : 'rounded-full'}`} style={classes ? undefined : { width: 52, height: 52 }} />
                        <View className="flex-1 gap-2">
                            <View className="h-4 w-2/3 rounded bg-slate-200" />
                            <View className="h-3 w-1/3 rounded bg-slate-100" />
                        </View>
                        {!classes && <View className="h-8 w-16 rounded-full bg-slate-100" />}
                    </View>
                    {classes ? (
                        <View className="mt-3 flex-row border-t border-slate-100 pt-3">
                            {[0, 1, 2, 3, 4].map((j) => (
                                <View key={j} className="h-8 w-8 rounded-full border-2 border-white bg-slate-200" style={{ marginLeft: j ? -10 : 0 }} />
                            ))}
                        </View>
                    ) : (
                        <View className="mt-3 h-2 rounded-full bg-slate-100" />
                    )}
                </View>
            ))}
        </Pulse>
    );
}

async function fetchDetails(type) {
    const { data: { session } } = await supabase.auth.getSession();
    if (!session) throw new Error('Please log in again.');
    const userId = session.user.id;
    const [own, subjects] = await Promise.all([
        supabase.from('classes').select('id, name').eq('teacher_id', userId),
        supabase.from('class_subjects').select('class_id, classes(name)').eq('teacher_id', userId),
    ]);
    if (own.error || subjects.error) throw own.error || subjects.error;

    const names = new Map([
        ...own.data.map((c) => [c.id, c.name]),
        ...subjects.data.map((s) => [s.class_id, s.classes?.name]),
    ]);
    const classes = [...names].map(([id, name]) => ({ id, name }))
        .sort((a, b) => String(a.name).localeCompare(String(b.name), undefined, { numeric: true }));
    if (!classes.length) return { classes, students: [] };

    const students = await supabase.from('students').select('*').in('class_id', [...names.keys()]);
    if (students.error) throw students.error;
    const ids = students.data.map((s) => s.user_id).filter(Boolean);
    let photos = new Map();
    if (ids.length) {
        const profiles = await supabase.from('profiles').select('id, avatar_url').in('id', ids);
        console.log('PROFILES:', ids.length, profiles.data, profiles.error?.message);
        photos = new Map((profiles.data ?? []).map((p) => [p.id, p.avatar_url]));
    }

    const now = new Date();
    const results = type === 'classes' ? []
        : await fetchResults(type === 'progress' ? fmt(new Date(now.getFullYear(), now.getMonth(), 1)) : null);

    return {
        classes,
        students: students.data.map((s) => {
            const tests = results.filter((r) => r.student_id === s.id);
            return { ...s, avatar_url: photos.get(s.user_id), label: String(s.name ?? 'Student'), className: names.get(s.class_id), tests, pct: percent(tests) };
        }).sort((a, b) => a.label.localeCompare(b.label)),
    };
}

// Photo ho to photo, warna naam ka pehla harf
function Avatar({ student, color, size = 52 }) {
    const [broken, setBroken] = useState(false);
    const uri = photoOf(student);
    const shape = { width: size, height: size, borderRadius: size / 2 };

    if (uri && !broken) {
        return <Image source={{ uri }} onError={() => setBroken(true)} style={[shape, { borderWidth: 2, borderColor: color }]} />;
    }
    return (
        <View className="items-center justify-center" style={[shape, { backgroundColor: color }]}>
            <Text className="font-extrabold text-white" style={{ fontSize: size * 0.4 }}>{student.label.trim().charAt(0).toUpperCase()}</Text>
        </View>
    );
}

function Stat({ value, label }) {
    return (
        <View className="flex-1 items-center">
            <Text className="text-3xl font-extrabold text-white">{value}</Text>
            <Text className="text-xs text-white/70">{label}</Text>
        </View>
    );
}

function ClassCard({ room, students, color }) {
    const open = () => router.push({ pathname: '/shared/details', params: { type: 'students', classId: String(room.id), title: room.name } });
    return (
        <Pressable accessibilityRole="button" onPress={open} className="rounded-3xl bg-white p-4 active:opacity-70">
            <View className="flex-row items-center gap-3">
                <View className="h-14 w-14 items-center justify-center rounded-2xl" style={{ backgroundColor: color }}>
                    <Ionicons name="school" size={26} color="#fff" />
                </View>
                <View className="flex-1">
                    <Text className="text-lg font-extrabold text-[#0A1F4D]">{room.name}</Text>
                    <Text className="text-xs text-slate-500">{students.length} students</Text>
                </View>
                <Ionicons name="chevron-forward" size={20} color="#94A3B8" />
            </View>
            {students.length ? (
                <View className="mt-3 flex-row items-center border-t border-slate-100 pt-3">
                    {students.slice(0, 5).map((s, i) => (
                        <View key={s.id} className="rounded-full border-2 border-white" style={{ marginLeft: i ? -10 : 0 }}>
                            <Avatar student={s} color={COLORS[i]} size={32} />
                        </View>
                    ))}
                    {students.length > 5 ? <Text className="ml-2 text-xs font-bold text-slate-500">+{students.length - 5} more</Text> : null}
                </View>
            ) : null}
        </Pressable>
    );
}

function StudentCard({ student, expanded, onPress }) {
    const [color, tint] = TONES[groupOf(student.pct)];
    const score = student.pct === null ? null : Math.round(student.pct);
    return (
        <Pressable accessibilityRole="button" accessibilityState={{ expanded }} onPress={onPress} className="rounded-3xl bg-white p-4 active:opacity-80">
            <View className="flex-row items-center gap-3">
                <Avatar student={student} color={color} />
                <View className="flex-1">
                    <Text numberOfLines={1} className="text-base font-extrabold text-[#0A1F4D]">{student.label}</Text>
                    <Text className="text-xs text-slate-500">{student.className}</Text>
                </View>
                <View className="rounded-full px-3 py-1.5" style={{ backgroundColor: tint }}>
                    <Text className="text-sm font-extrabold" style={{ color }}>{score === null ? 'No results' : `${score}%`}</Text>
                </View>
                <Ionicons name={expanded ? 'chevron-up' : 'chevron-down'} size={18} color="#94A3B8" />
            </View>

            {score !== null ? (
                <View className="mt-3 h-2 overflow-hidden rounded-full bg-slate-100">
                    <View className="h-2 rounded-full" style={{ width: `${Math.min(score, 100)}%`, backgroundColor: color }} />
                </View>
            ) : null}

            {expanded ? (
                <View className="mt-3 gap-2">
                    {!student.tests.length ? (
                        <Text className="py-2 text-center text-xs text-slate-500">No test results yet</Text>
                    ) : student.tests.map((t) => (
                        <View key={t.id} className="flex-row items-center gap-3 rounded-2xl bg-slate-50 p-3">
                            <View className="flex-1">
                                <Text className="text-sm font-bold text-[#0A1F4D]">{t.subject}</Text>
                                <Text className="text-xs text-slate-500">{t.title} · {t.exam_date}</Text>
                            </View>
                            <Text className="text-sm font-extrabold text-[#0A1F4D]">{t.marks}/{t.total}</Text>
                        </View>
                    ))}
                </View>
            ) : null}
        </Pressable>
    );
}

export default function Details() {
    const params = useLocalSearchParams();
    const type = TITLES[params.type] ? params.type : 'students';
    const [data, setData] = useState(null);
    const [error, setError] = useState('');
    const [group, setGroup] = useState(params.group ?? 'all');
    const [openId, setOpenId] = useState(null);
    const [offline, setOffline] = useState(false);
    const reconnected = useReconnect();

    useEffect(() => {
        let active = true;
        setError('');
        loadCached(`teacher:details-${type}`, () => fetchDetails(type))
            .then((r) => {
                if (!active) return;
                if (!r.data) return setError('No saved data. Connect to the internet once.');
                setData(r.data);
                setOffline(r.offline);
            })
            .catch((e) => active && setError(friendlyError(e)));
        return () => { active = false; };
    }, [type, reconnected]);

    let students = data?.students ?? [];
    if (params.classId) students = students.filter((s) => String(s.class_id) === params.classId);
    if (type === 'progress') students = students.filter((s) => s.pct !== null);
    const all = students;
    if (type === 'progress' && group !== 'all') students = students.filter((s) => groupOf(s.pct) === group);
    const list = type === 'classes' ? data?.classes ?? [] : students;

    const scored = students.filter((s) => s.pct !== null);
    const average = scored.length ? `${Math.round(scored.reduce((t, s) => t + s.pct, 0) / scored.length)}%` : '—';

    return (
        <SafeAreaView className="flex-1 bg-[#0F3D99]" edges={['top']}>
            <StatusBar style="light" />
            <ScreenHeader title={params.title ?? TITLES[type]} />

            {data ? (
                <View className="flex-row px-4 pb-5">
                    {type === 'classes' ? <Stat value={list.length} label="Classes" /> : null}
                    <Stat value={type === 'classes' ? data.students.length : list.length} label="Students" />
                    {type !== 'classes' ? <Stat value={average} label="Average score" /> : null}
                </View>
            ) : !error ? <StatsSkeleton /> : null}

            <View className="flex-1 overflow-hidden rounded-t-[32px] bg-[#F3F6FC]">
                {type === 'progress' ? (
                    <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ flexGrow: 0 }} contentContainerClassName="gap-2 px-4 pt-4">
                        {GROUPS.map(([value, label]) => {
                            const count = value === 'all' ? all.length : all.filter((s) => groupOf(s.pct) === value).length;
                            return (
                                <Pressable key={value} accessibilityRole="button" accessibilityState={{ selected: group === value }} onPress={() => setGroup(value)} className={`rounded-full px-4 py-2.5 ${group === value ? 'bg-[#0F3D99]' : 'bg-white'}`}>
                                    <Text className={`text-xs font-bold ${group === value ? 'text-white' : 'text-slate-600'}`}>{label} ({count})</Text>
                                </Pressable>
                            );
                        })}
                    </ScrollView>
                ) : null}

                <ScrollView contentContainerClassName="gap-3 p-4 pb-10">
                    {error ? (
                        <View className="rounded-3xl bg-white p-4">
                            <EmptyState icon="cloud-offline-outline" title="Could not load details" message={error} />
                        </View>
                    ) : !data ? (
                        <View className="rounded-3xl bg-white p-4">
                            <CardsSkeleton type={type} />
                        </View>
                    ) : !list.length ? (
                        <View className="rounded-3xl bg-white p-4">
                            <EmptyState icon="folder-open-outline" title="Nothing here yet" message={type === 'progress' ? 'No students in this group this month.' : 'Details will appear here once added.'} />
                        </View>
                    ) : type === 'classes' ? list.map((c, i) => (
                        <ClassCard key={c.id} room={c} color={COLORS[i % COLORS.length]} students={data.students.filter((s) => s.class_id === c.id)} />
                    )) : list.map((s) => (
                        <StudentCard key={s.id} student={s} expanded={openId === s.id} onPress={() => setOpenId(openId === s.id ? null : s.id)} />
                    ))}
                </ScrollView>
            </View>
        </SafeAreaView>
    );
}