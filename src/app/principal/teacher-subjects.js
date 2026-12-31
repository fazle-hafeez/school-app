import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Button, Field } from '../../components/AuthUI';
import BottomSheet from '../../components/BottomSheet';
import ConfirmModal from '../../components/ConfirmModal';
import ScreenHeader from '../../components/ScreenHeader';
import Toast from '../../components/Toast';
import { friendlyError } from '../../lib/errors';
import { isOffline } from '../../lib/network';
import { supabase } from '../../lib/supabase';

export default function TeacherSubjects() {
    const { id, name } = useLocalSearchParams();
    const [classes, setClasses] = useState([]);
    const [rows, setRows] = useState([]);
    const [loading, setLoading] = useState(true);
    const [open, setOpen] = useState(false);
    const [classId, setClassId] = useState(null);
    const [subject, setSubject] = useState('');
    const [saving, setSaving] = useState(false);
    const [toast, setToast] = useState(null);
    const [toRemove, setToRemove] = useState(null);

    const showError = (message) => setToast({ type: 'error', message });

    async function load() {
        const [rooms, list] = await Promise.all([
            supabase.from('classes').select('id, name, school_id').order('name'),
            supabase.from('class_subjects').select('class_id, subject').eq('teacher_id', id).order('subject'),
        ]);
        setLoading(false);
        const error = rooms.error || list.error;
        if (error) return showError(friendlyError(error));
        setClasses(rooms.data);
        setRows(list.data);
    }

    useEffect(() => {
        load();
    }, [id]);

    async function online() {
        if (!(await isOffline())) return true;
        showError('Internet connection required.');
        return false;
    }

    async function add() {
        const room = classes.find((c) => c.id === classId);
        const value = subject.trim();
        if (!room || !value) return showError('Choose a class and enter a subject.');
        if (!(await online())) return;
        setSaving(true);
        const { error } = await supabase.from('class_subjects')
            .upsert({ school_id: room.school_id, class_id: room.id, teacher_id: id, subject: value });
        setSaving(false);
        if (error) return showError(friendlyError(error));
        setSubject('');
        setOpen(false);
        load();
    }

    async function remove(row) {
        setToRemove(null);
        if (!(await online())) return;
        const { error } = await supabase.from('class_subjects').delete()
            .match({ teacher_id: id, class_id: row.class_id, subject: row.subject });
        if (error) return showError(friendlyError(error));
        load();
    }

    // Class ke hisaab se group: 6th, 7th, 8th
    const groups = classes
        .map((c) => ({ ...c, subjects: rows.filter((r) => r.class_id === c.id) }))
        .filter((c) => c.subjects.length)
        .sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));

    function openAdd(room) {
        setClassId(room ?? null);
        setSubject('');
        setOpen(true);
    }

    const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
    const className = (room) => classes.find((c) => c.id === room)?.name;

    return (
        <SafeAreaView className="flex-1 bg-brand" edges={['top', 'bottom']}>
            <StatusBar style="light" />
            <ScreenHeader title="Classes & subjects" />

            <View className="flex-1 overflow-hidden rounded-t-[32px] bg-page">
                <ScrollView contentContainerClassName="gap-4 p-5">
                    <View className="flex-row items-center gap-4 rounded-3xl bg-white p-5">
                        <View className="h-14 w-14 items-center justify-center rounded-full bg-lime">
                            <Text className="text-xl font-extrabold text-brand">{name?.charAt(0).toUpperCase()}</Text>
                        </View>
                        <View className="flex-1">
                            <Text numberOfLines={1} className="text-lg font-extrabold capitalize text-brand">{name}</Text>
                            <Text className="text-sm text-muted">
                                {plural(groups.length, 'class', 'classes')}, {plural(rows.length, 'subject', 'subjects')}
                            </Text>
                        </View>
                    </View>

                    {loading ? (
                        <ActivityIndicator className="py-10" color="#0B2E26" />
                    ) : !groups.length ? (
                        <View className="items-center px-6 py-12">
                            <Ionicons name="book-outline" size={40} color="#4F625C" />
                            <Text className="mt-3 text-base font-bold text-brand">No subjects assigned</Text>
                            <Text className="mt-1 text-center text-muted">Assign a class and subject so this teacher can add homework.</Text>
                        </View>
                    ) : groups.map((c) => (
                        <View key={c.id} className="rounded-3xl bg-white px-5 py-2">
                            <View className="flex-row items-center justify-between border-b border-brand/10">
                                <Text className="text-base font-extrabold text-brand">{c.name}</Text>
                                <Pressable accessibilityRole="button" accessibilityLabel={`Add subject to ${c.name}`} onPress={() => openAdd(c.id)} className="h-12 flex-row items-center gap-1 pl-4 active:opacity-60">
                                    <Ionicons name="add" size={18} color="#0B2E26" />
                                    <Text className="text-sm font-bold text-brand">Add</Text>
                                </Pressable>
                            </View>
                            {c.subjects.map((r, i) => (
                                <View key={r.subject} className={`min-h-[52px] flex-row items-center gap-3 ${i ? 'border-t border-brand/10' : ''}`}>
                                    <Ionicons name="book-outline" size={18} color="#4F625C" />
                                    <Text className="flex-1 text-base capitalize text-brand">{r.subject}</Text>
                                    <Pressable accessibilityRole="button" accessibilityLabel={`Remove ${r.subject}`} onPress={() => setToRemove(r)} className="h-11 w-11 items-end justify-center active:opacity-60">
                                        <Ionicons name="trash-outline" size={18} color="#B91C1C" />
                                    </Pressable>
                                </View>
                            ))}
                        </View>
                    ))}
                </ScrollView>

                <View className="px-5 pb-8 pt-3">
                    <Button title="Assign subject" onPress={() => openAdd()} />
                </View>
            </View>

            <BottomSheet visible={open} onClose={() => setOpen(false)}>
                <Text className="text-xl font-extrabold text-brand">Assign subject</Text>
                <Text className="font-semibold text-brand">Class</Text>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerClassName="gap-2" keyboardShouldPersistTaps="handled">
                    {classes.map((c) => (
                        <Pressable key={c.id} accessibilityRole="button" onPress={() => setClassId(c.id)} className={`h-11 justify-center rounded-full px-4 ${classId === c.id ? 'bg-brand' : 'bg-white'}`}>
                            <Text className={`font-bold ${classId === c.id ? 'text-lime' : 'text-brand'}`}>{c.name}</Text>
                        </Pressable>
                    ))}
                </ScrollView>
                <Field label="Subject" value={subject} onChangeText={setSubject} placeholder="e.g. Math" />
                <Button title="Assign subject" loading={saving} onPress={add} />
                {open && <Toast toast={toast} onHide={() => setToast(null)} />}
            </BottomSheet>

            <ConfirmModal
                visible={!!toRemove}
                title="Remove subject?"
                message={`${name} will no longer see ${toRemove?.subject} homework for ${className(toRemove?.class_id)}.`}
                confirmLabel="Remove"
                onCancel={() => setToRemove(null)}
                onConfirm={() => remove(toRemove)}
            />

            {!open && <Toast toast={toast} onHide={() => setToast(null)} />}
        </SafeAreaView>
    );
}