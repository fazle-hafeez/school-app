import { Ionicons } from '@expo/vector-icons';
import DateTimePicker from '@react-native-community/datetimepicker';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useState } from 'react';
import { Alert, Animated, Keyboard, Platform, Pressable, ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Button, Field } from '../../components/AuthUI';
import BottomSheet from '../../components/BottomSheet';
import ScreenHeader from '../../components/ScreenHeader';
import Toast from '../../components/Toast';
import { fmt } from '../../lib/attendance';
import { friendlyError } from '../../lib/errors';
import { isOffline } from '../../lib/network';
import { supabase } from '../../lib/supabase';

const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const STYLE = {
    full: { label: 'Full day', box: 'bg-emerald-50 border-emerald-200', text: 'text-emerald-700', dot: 'bg-emerald-500' },
    half: { label: 'Half day', box: 'bg-amber-50 border-amber-200', text: 'text-amber-700', dot: 'bg-amber-500' },
    off: { label: 'Day off', box: 'bg-rose-500 border-rose-500', text: 'text-white', dot: 'bg-rose-500' },
};
const IDEAS = ['Eid', 'Winter break', 'Summer break', 'Sports day'];
const MAX_DAYS = 120;
const toDate = (value) => new Date(`${value}T00:00:00`);
const addDays = (day, n) => {
    const copy = new Date(day);
    copy.setDate(copy.getDate() + n);
    return copy;
};

// Join back-to-back dates with the same title into one holiday
function groupHolidays(rows) {
    const groups = [];
    for (const row of rows) {
        const last = groups[groups.length - 1];
        if (last && last.title === row.title && fmt(addDays(toDate(last.end), 1)) === row.date) {
            last.end = row.date;
            last.days += 1;
        } else {
            groups.push({ title: row.title, start: row.date, end: row.date, days: 1 });
        }
    }
    return groups;
}

const rangeText = (g) => (g.days === 1 ? toDate(g.start).toDateString() : `${toDate(g.start).toDateString()} - ${toDate(g.end).toDateString()}`);

// Placeholder with the same layout as the page, pulsing while data loads
function Skeleton() {
    const [opacity] = useState(() => new Animated.Value(1));

    useEffect(() => {
        const pulse = Animated.loop(Animated.sequence([
            Animated.timing(opacity, { toValue: 0.4, duration: 700, useNativeDriver: true }),
            Animated.timing(opacity, { toValue: 1, duration: 700, useNativeDriver: true }),
        ]));
        pulse.start();
        return () => pulse.stop();
    }, [opacity]);

    return (
        <Animated.View accessible accessibilityLabel="Loading school days" style={{ opacity }}>
            <View className="gap-5 p-5">
                {/* Next holiday card */}
                <View className="rounded-[28px] bg-slate-200 p-5">
                    <View className="h-3 w-24 rounded-full bg-slate-300" />
                    <View className="mt-3 h-7 w-48 rounded-full bg-slate-300" />
                    <View className="mt-2 h-4 w-36 rounded-full bg-slate-300" />
                    <View className="mt-5 flex-row gap-2">
                        {[0, 1, 2].map((i) => (
                            <View key={i} className="h-16 flex-1 rounded-2xl bg-slate-300" />
                        ))}
                    </View>
                </View>

                {/* Week strip */}
                <View>
                    <View className="h-5 w-28 rounded-full bg-slate-200" />
                    <View className="mt-2 h-3 w-52 rounded-full bg-slate-200" />
                    <View className="mt-3 flex-row gap-1.5">
                        {DAYS.map((name) => (
                            <View key={name} className="h-20 flex-1 rounded-2xl bg-slate-200" />
                        ))}
                    </View>
                </View>

                {/* Holiday list */}
                <View className="gap-2">
                    <View className="h-5 w-44 rounded-full bg-slate-200" />
                    {[0, 1, 2].map((i) => (
                        <View key={i} className="flex-row items-center gap-4 rounded-3xl bg-white p-3">
                            <View className="h-14 w-14 rounded-2xl bg-slate-200" />
                            <View className="flex-1 gap-2">
                                <View className="h-4 w-32 rounded-full bg-slate-200" />
                                <View className="h-3 w-20 rounded-full bg-slate-200" />
                            </View>
                        </View>
                    ))}
                </View>
            </View>
        </Animated.View>
    );
}

export default function SchoolDays() {
    const [school, setSchool] = useState(null);
    const [holidays, setHolidays] = useState([]);
    const [title, setTitle] = useState('');
    const [date, setDate] = useState(null);
    const [endDate, setEndDate] = useState(null);
    const [picking, setPicking] = useState(null); // 'start' | 'end' | null
    const [saving, setSaving] = useState(false);
    const [toast, setToast] = useState(null);
    const [adding, setAdding] = useState(false);
    const showError = (message) => setToast({ type: 'error', message });

    async function load() {
        const { data: { session } } = await supabase.auth.getSession();
        const me = await supabase.from('profiles').select('school_id').eq('id', session.user.id).single();
        if (me.error) throw me.error;
        const [info, list] = await Promise.all([
            supabase.from('schools').select('id, weekly_off, half_days').eq('id', me.data.school_id).single(),
            supabase.from('school_holidays').select('date, title').eq('school_id', me.data.school_id).gte('date', fmt(new Date())).order('date'),
        ]);
        if (info.error || list.error) throw info.error || list.error;
        setSchool(info.data);
        setHolidays(list.data);
    }

    useEffect(() => {
        load().catch((e) => showError(friendlyError(e)));
    }, []);

    // Run the action only when online, then refresh the list
    async function run(action, success) {
        if (await isOffline()) return showError('Internet connection required.');
        setSaving(true);
        try {
            const { error } = await action();
            if (error) throw error;
            await load();
            setToast({ type: 'success', message: success });
            return true;
        } catch (e) {
            showError(friendlyError(e));
        } finally {
            setSaving(false);
        }
    }

    const typeOf = (d) => (school.weekly_off.includes(d) ? 'off' : school.half_days.includes(d) ? 'half' : 'full');

    // Each tap cycles: Full day -> Half day -> Day off
    function change(d) {
        const next = { full: 'half', half: 'off', off: 'full' }[typeOf(d)];
        const without = (list) => list.filter((x) => x !== d);
        const off = next === 'off' ? [...school.weekly_off, d] : without(school.weekly_off);
        const half = next === 'half' ? [...school.half_days, d] : without(school.half_days);
        run(() => supabase.rpc('set_school_days', { off, half }), `${DAYS[d]} set to ${STYLE[next].label}.`);
    }

    async function addHoliday() {
        setToast(null);
        if (!title.trim() || !date) return showError('Enter a title and choose a date.');
        // No end date means a one day holiday
        const last = fmt(endDate ?? date);
        const rows = [];
        for (let day = date; fmt(day) <= last; day = addDays(day, 1)) {
            if (rows.length === MAX_DAYS) return showError(`A holiday can be at most ${MAX_DAYS} days.`);
            rows.push({ school_id: school.id, date: fmt(day), title: title.trim() });
        }
        const ok = await run(() => supabase.from('school_holidays').upsert(rows, { onConflict: 'school_id,date' }), 'Holiday saved.');
        if (ok) {
            setTitle('');
            setDate(null);
            setEndDate(null);
            setAdding(false);
        }
    }

    function pick(event, value) {
        const field = picking;
        setPicking(null);
        if (event.type !== 'set') return;
        if (field === 'end') return setEndDate(value);
        setDate(value);
        if (endDate && fmt(endDate) < fmt(value)) setEndDate(null);
    }

    function confirmDelete(h) {
        Alert.alert('Delete holiday?', `${h.title}\n${rangeText(h)}`, [
            { text: 'Cancel', style: 'cancel' },
            {
                text: 'Delete',
                style: 'destructive',
                onPress: () => run(() => supabase.from('school_holidays').delete().eq('school_id', school.id).gte('date', h.start).lte('date', h.end), 'Holiday deleted.'),
            },
        ]);
    }

    function closeSheet() {
        Keyboard.dismiss();
        setAdding(false);
        setPicking(null);
        // Clear form errors only, so the success message stays
        setToast((t) => (t?.type === 'error' ? null : t));
    }

    const count = (type) => DAYS.filter((_, d) => typeOf(d) === type).length;
    const groups = groupHolidays(holidays);
    const next = groups[0];

    return (
        <SafeAreaView className="flex-1 bg-[#0F3D99]" edges={['top', 'bottom']}>
            <StatusBar style="light" />
            <ScreenHeader title="School Days" />
            <View className="flex-1 overflow-hidden rounded-t-[32px] bg-[#F3F6FC]">
                {!school ? (
                    <Skeleton />
                ) : (
                    <>
                        <ScrollView contentContainerClassName="gap-5 p-5 pb-28">
                            <View className="rounded-[28px] bg-[#0A1F4D] p-5">
                                <Text className="text-xs font-bold uppercase tracking-widest text-blue-200">Next holiday</Text>
                                <Text className="mt-2 text-2xl font-extrabold text-white">{next ? next.title : 'Nothing planned'}</Text>
                                <Text className="mt-1 text-sm text-blue-200">{next ? rangeText(next) : 'Add one with the button below'}</Text>
                                <View className="mt-5 flex-row gap-2">
                                    {['full', 'half', 'off'].map((type) => (
                                        <View key={type} className="flex-1 rounded-2xl bg-white/10 p-3">
                                            <Text className="text-xl font-extrabold text-white">{count(type)}</Text>
                                            <View className="mt-1 flex-row items-center gap-1.5">
                                                <View className={`h-2 w-2 rounded-full ${STYLE[type].dot}`} />
                                                <Text className="text-[11px] text-blue-100">{STYLE[type].label}</Text>
                                            </View>
                                        </View>
                                    ))}
                                </View>
                            </View>

                            <View>
                                <Text className="text-lg font-extrabold text-[#0A1F4D]">Your week</Text>
                                <Text className="text-xs text-slate-500">Tap a day to switch: full, half, off</Text>
                                <View className="mt-3 flex-row gap-1.5">
                                    {DAYS.map((name, d) => {
                                        const style = STYLE[typeOf(d)];
                                        return (
                                            <Pressable key={name} accessibilityRole="button" accessibilityLabel={`${name}, ${style.label}`} disabled={saving} onPress={() => change(d)} className={`h-20 flex-1 items-center justify-center gap-2 rounded-2xl border active:opacity-60 ${style.box}`}>
                                                <Text className={`text-xs font-bold ${style.text}`}>{name.slice(0, 3)}</Text>
                                                <Text className={`text-base font-extrabold ${style.text}`}>{{ full: '●', half: '◐', off: '✕' }[typeOf(d)]}</Text>
                                            </Pressable>
                                        );
                                    })}
                                </View>
                            </View>

                            <View className="gap-2">
                                <Text className="text-lg font-extrabold text-[#0A1F4D]">Upcoming holidays</Text>
                                {groups.length === 0 && (
                                    <View className="items-center gap-2 rounded-3xl border border-dashed border-slate-300 p-8">
                                        <Ionicons name="calendar-clear-outline" size={32} color="#94A3B8" />
                                        <Text className="text-slate-500">No holidays yet</Text>
                                    </View>
                                )}
                                {groups.map((h) => (
                                    <View key={h.start} className="flex-row items-center gap-4 rounded-3xl bg-white p-3 shadow-sm">
                                        <View className="h-14 w-14 items-center justify-center rounded-2xl bg-blue-50">
                                            <Text className="text-lg font-extrabold text-[#0F3D99]">{toDate(h.start).getDate()}</Text>
                                            <Text className="text-[10px] font-bold uppercase text-[#0F3D99]">{toDate(h.start).toDateString().slice(4, 7)}</Text>
                                        </View>
                                        <View className="flex-1">
                                            <Text className="font-bold text-[#0A1F4D]">{h.title}</Text>
                                            <Text className="text-xs text-slate-500">{h.days === 1 ? DAYS[toDate(h.start).getDay()] : `${h.days} days, until ${toDate(h.end).toDateString()}`}</Text>
                                        </View>
                                        <Pressable accessibilityRole="button" accessibilityLabel={`Delete ${h.title}`} hitSlop={10} disabled={saving} onPress={() => confirmDelete(h)} className="p-2">
                                            <Ionicons name="trash-outline" size={20} color="#94A3B8" />
                                        </Pressable>
                                    </View>
                                ))}
                            </View>
                        </ScrollView>

                        <Pressable accessibilityRole="button" onPress={() => setAdding(true)} className="absolute bottom-4 left-5 right-5 h-14 flex-row items-center justify-center gap-2 rounded-full bg-[#0F3D99] shadow-lg active:opacity-80">
                            <Ionicons name="add" size={22} color="#FFFFFF" />
                            <Text className="text-base font-extrabold text-white">Add holiday</Text>
                        </Pressable>
                    </>
                )}
            </View>

            <BottomSheet visible={adding} onClose={closeSheet}>
                <View className="gap-4 px-6 pb-10">
                    <Text className="text-xl font-extrabold text-[#0A1F4D]">New holiday</Text>
                    <View className="flex-row flex-wrap gap-2">
                        {IDEAS.map((idea) => (
                            <Pressable key={idea} accessibilityRole="button" onPress={() => setTitle(idea)} className={`rounded-full px-4 py-2 ${title === idea ? 'bg-[#0F3D99]' : 'bg-slate-100'}`}>
                                <Text className={`text-xs font-bold ${title === idea ? 'text-white' : 'text-slate-600'}`}>{idea}</Text>
                            </Pressable>
                        ))}
                    </View>
                    <Field label="Holiday name" value={title} onChangeText={setTitle} placeholder="e.g. Eid" />
                    <View className="flex-row gap-3">
                        {[['start', 'Start date', date], ['end', 'End date', endDate ?? date]].map(([field, label, value]) => (
                            <View key={field} className="flex-1 gap-1">
                                <Text className="text-xs font-bold text-slate-500">{label}</Text>
                                <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={() => setPicking(field)} className={`min-h-[52px] flex-row items-center justify-between rounded-xl border px-3 ${picking === field ? 'border-[#0F3D99]' : 'border-slate-200'}`}>
                                    <Text className={value ? 'text-xs text-[#0A1F4D]' : 'text-xs text-slate-400'}>{value ? value.toDateString() : 'Select'}</Text>
                                    <Ionicons name="calendar-outline" size={18} color="#0F3D99" />
                                </Pressable>
                            </View>
                        ))}
                    </View>
                    {picking && (
                        <DateTimePicker
                            key={picking}
                            value={(picking === 'end' ? endDate ?? date : date) ?? new Date()}
                            mode="date"
                            minimumDate={picking === 'end' && date ? date : new Date()}
                            display={Platform.OS === 'ios' ? 'inline' : 'default'}
                            onChange={pick}
                        />
                    )}
                    {toast?.type === 'error' && <Text className="text-sm text-rose-600">{toast.message}</Text>}
                    <Button title="Save holiday" loading={saving} onPress={addHoliday} />
                </View>
            </BottomSheet>
            {!adding && <Toast toast={toast} onHide={() => setToast(null)} />}
        </SafeAreaView>
    );
}