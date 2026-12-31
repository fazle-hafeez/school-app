import { Ionicons } from '@expo/vector-icons';
import DateTimePicker from '@react-native-community/datetimepicker';
import { router, useLocalSearchParams } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Platform, Pressable, ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Button, Field } from '../../components/AuthUI';
import BottomSheet from '../../components/BottomSheet';
import ConfirmModal from '../../components/ConfirmModal';
import Toast from '../../components/Toast';
import { fmt } from '../../lib/attendance';
import { friendlyError } from '../../lib/errors';
import { isOffline } from '../../lib/network';
import { supabase } from '../../lib/supabase';

const daysLeft = (d) => {
    const days = Math.round((new Date(`${d}T00:00:00`) - new Date().setHours(0, 0, 0, 0)) / 86400000);
    return days === 0 ? 'Today' : days === 1 ? 'Tomorrow' : `${days} days left`;
};

export default function Exams() {
    const { readOnly } = useLocalSearchParams(); // teacher sirf dekhta hai
    const [exams, setExams] = useState([]);
    const [loading, setLoading] = useState(true);
    const [classes, setClasses] = useState([]);
    const [classId, setClassId] = useState(null); // null = all classes
    const [title, setTitle] = useState('');
    const [date, setDate] = useState(null);
    const [picking, setPicking] = useState(false);
    const [open, setOpen] = useState(false);
    const [saving, setSaving] = useState(false);
    const [toDelete, setToDelete] = useState(null);
    const [toast, setToast] = useState(null);

    const showError = (message) => setToast({ type: 'error', message });

    async function load() {
        const [list, rooms] = await Promise.all([
            supabase.from('exams').select('id, title, exam_date, classes(name)').gte('exam_date', fmt(new Date())).order('exam_date'),
            supabase.from('classes').select('id, name').order('name'),
        ]);
        setLoading(false);
        const error = list.error || rooms.error;
        if (error) return showError(friendlyError(error));
        setExams(list.data);
        setClasses(rooms.data);
    }

    useEffect(() => {
        load();
    }, []);

    async function add() {
        if (!title.trim() || !date) return showError('Enter a title and choose a date.');
        if (await isOffline()) return showError('Internet connection required.');
        setSaving(true);
        const { data: { session } } = await supabase.auth.getSession();
        const me = await supabase.from('profiles').select('school_id').eq('id', session.user.id).single();
        if (me.error) {
            setSaving(false);
            return showError(friendlyError(me.error));
        }
        const { error } = await supabase.from('exams')
            .insert({ school_id: me.data.school_id, class_id: classId, title: title.trim(), exam_date: fmt(date) });
        setSaving(false);
        if (error) return showError(friendlyError(error));
        setTitle('');
        setDate(null);
        setOpen(false);
        load();
    }

    async function remove() {
        const exam = toDelete;
        setToDelete(null);
        if (await isOffline()) return showError('Internet connection required.');
        const { error } = await supabase.from('exams').delete().eq('id', exam.id);
        if (error) return showError(friendlyError(error));
        load();
    }

    return (
        <SafeAreaView className="flex-1 bg-[#0F3D99]" edges={['top', 'bottom']}>
            <StatusBar style="light" />
            <View className="flex-row items-center gap-3 px-4 py-4">
                <Pressable accessibilityRole="button" accessibilityLabel="Go back" onPress={() => router.back()} hitSlop={10}>
                    <Ionicons name="arrow-back" size={26} color="#fff" />
                </Pressable>
                <Text className="text-xl font-extrabold text-white">Exams</Text>
            </View>
            <View className="flex-1 overflow-hidden rounded-t-[32px] bg-[#F3F6FC]">
                <ScrollView contentContainerStyle={{ flexGrow: 1, gap: 12, padding: 20, paddingBottom: 112 }}>
                    {loading ? (
                        <ActivityIndicator className="py-16" size="large" color="#0F3D99" />
                    ) : !exams.length ? (
                        <View className="items-center px-6 pt-16">
                            <Ionicons name="calendar-outline" size={44} color="#64748B" />
                            <Text className="mt-4 text-lg font-extrabold text-[#0A1F4D]">No upcoming exams</Text>
                        </View>
                    ) : (
                        <View className="gap-3">
                            {exams.map((e, i) => {
                                const d = new Date(`${e.exam_date}T00:00:00`);
                                const next = i === 0;
                                const month = d.toLocaleDateString('en-US', { month: 'short' }).toUpperCase();
                                const day = d.toLocaleDateString('en-US', { weekday: 'long' });
                                const remove = !readOnly && (
                                    <Pressable accessibilityRole="button" accessibilityLabel={`Delete ${e.title}`} onPress={() => setToDelete(e)} hitSlop={10}>
                                        <Ionicons name="trash-outline" size={20} color={next ? '#FFFFFF' : '#B91C1C'} />
                                    </Pressable>
                                );

                                if (next) {
                                    return (
                                        <View key={e.id}>
                                            <View className="overflow-hidden rounded-3xl bg-[#0F3D99] p-5">
                                                <View style={{ position: 'absolute', right: -30, top: -30, width: 140, height: 140, borderRadius: 70, backgroundColor: 'rgba(255,255,255,0.08)' }} />
                                                <View className="flex-row items-center justify-between">
                                                    <View className="rounded-full bg-[#FFC83D] px-3 py-1">
                                                        <Text className="text-xs font-extrabold text-[#0A1F4D]">NEXT EXAM · {daysLeft(e.exam_date)}</Text>
                                                    </View>
                                                    {remove}
                                                </View>
                                                <Text numberOfLines={2} className="mt-4 text-2xl font-extrabold text-white">{e.title}</Text>
                                                <Text className="mt-1 text-sm text-white/70">{e.classes?.name ?? 'All classes'}</Text>
                                                <View className="mt-4 flex-row items-center gap-2 border-t border-white/20 pt-3">
                                                    <Ionicons name="calendar-outline" size={16} color="#4CC3FF" />
                                                    <Text className="text-sm font-bold text-white">{day}, {d.getDate()} {month} {d.getFullYear()}</Text>
                                                </View>
                                            </View>
                                            {exams.length > 1 && <Text className="mt-6 text-base font-extrabold text-[#0A1F4D]">Coming up</Text>}
                                        </View>
                                    );
                                }

                                return (
                                    <View key={e.id} className="flex-row items-center gap-4 rounded-2xl bg-white p-4">
                                        <View className="w-12 items-center">
                                            <Text className="text-2xl font-extrabold text-[#0F3D99]">{d.getDate()}</Text>
                                            <Text className="text-[11px] font-bold text-slate-500">{month}</Text>
                                        </View>
                                        <View className="h-10 w-1 rounded-full bg-[#FFC83D]" />
                                        <View className="flex-1">
                                            <Text numberOfLines={1} className="text-base font-bold text-[#0A1F4D]">{e.title}</Text>
                                            <Text className="text-xs text-slate-500">{e.classes?.name ?? 'All classes'} · {daysLeft(e.exam_date)}</Text>
                                        </View>
                                        {remove}
                                    </View>
                                );
                            })}
                        </View>
                    )}
                </ScrollView>
                {!readOnly && (
                    <Pressable accessibilityRole="button" accessibilityLabel="Add exam" onPress={() => setOpen(true)} style={{ position: 'absolute', right: 20, bottom: 24 }} className="h-16 w-16 items-center justify-center rounded-full bg-[#0F3D99] active:opacity-80">
                        <Ionicons name="add" size={32} color="#fff" />
                    </Pressable>
                )}
            </View>

            <BottomSheet visible={open} onClose={() => setOpen(false)}>
                <Text className="text-xl font-extrabold text-[#0A1F4D]">Add exam</Text>
                <Field label="Exam title" value={title} onChangeText={setTitle} placeholder="e.g. Mid-term Math" />

                <Text className="font-semibold text-[#0A1F4D]">Date</Text>
                <Pressable accessibilityRole="button" onPress={() => setPicking(true)} className="min-h-[52px] flex-row items-center justify-between rounded-xl border border-slate-200 bg-white px-4">
                    <Text className={date ? 'text-[#0A1F4D]' : 'text-slate-500'}>
                        {date ? date.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' }) : 'Select date'}
                    </Text>
                    <Ionicons name="calendar-outline" size={20} color="#0F3D99" />
                </Pressable>
                {picking && (
                    <DateTimePicker
                        value={date ?? new Date()}
                        mode="date"
                        minimumDate={new Date()}
                        display={Platform.OS === 'ios' ? 'inline' : 'default'}
                        onChange={(event, value) => {
                            setPicking(false);
                            if (event.type === 'set') setDate(value);
                        }}
                    />
                )}

                <Text className="font-semibold text-[#0A1F4D]">Class</Text>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerClassName="gap-2" keyboardShouldPersistTaps="handled">
                    {[{ id: null, name: 'All classes' }, ...classes].map((c) => (
                        <Pressable key={c.id ?? 'all'} accessibilityRole="button" onPress={() => setClassId(c.id)} className={`h-11 justify-center rounded-full px-4 ${classId === c.id ? 'bg-[#0F3D99]' : 'bg-white'}`}>
                            <Text className={`font-bold ${classId === c.id ? 'text-white' : 'text-[#0A1F4D]'}`}>{c.name}</Text>
                        </Pressable>
                    ))}
                </ScrollView>
                <Button title="Add exam" loading={saving} onPress={add} />
                {open && <Toast toast={toast} onHide={() => setToast(null)} />}
            </BottomSheet>

            <ConfirmModal visible={!!toDelete} title="Delete exam?" message={`"${toDelete?.title}" will be permanently deleted.`} confirmLabel="Delete" onCancel={() => setToDelete(null)} onConfirm={remove} />
            {!open && <Toast toast={toast} onHide={() => setToast(null)} />}
        </SafeAreaView>
    );
}