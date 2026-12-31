import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Button, Field } from '../../components/AuthUI';
import Toast from '../../components/Toast';
import { friendlyError } from '../../lib/errors';
import { isOffline } from '../../lib/network';
import { supabase } from '../../lib/supabase';

export default function Results() {
    const [subjects, setSubjects] = useState([]);
    const [picked, setPicked] = useState(null);
    const [students, setStudents] = useState([]);
    const [marks, setMarks] = useState({});
    const [test, setTest] = useState('');
    const [total, setTotal] = useState('');
    const [saving, setSaving] = useState(false);
    const [toast, setToast] = useState(null);

    const showError = (message) => setToast({ type: 'error', message });

    useEffect(() => {
        supabase.auth.getSession().then(async ({ data: { session } }) => {
            const { data, error } = await supabase.from('class_subjects')
                .select('school_id, class_id, subject, classes(name)').eq('teacher_id', session.user.id);
            if (error) return showError(friendlyError(error));
            setSubjects(data);
        });
    }, []);

    async function choose(item) {
        setPicked(item);
        setMarks({});
        setStudents([]);
        const { data, error } = await supabase.from('students').select('id, name, roll_no').eq('class_id', item.class_id).order('name');
        if (error) return showError(friendlyError(error));
        setStudents(data);
    }

    async function save() {
        const max = Number(total);
        const entered = students.filter((s) => marks[s.id]?.trim());
        if (!picked || !test.trim() || !(max > 0) || !entered.length) return showError('Choose a subject, then enter test name, total and marks.');
        if (entered.some((s) => !(Number(marks[s.id]) >= 0 && Number(marks[s.id]) <= max))) return showError(`Marks must be between 0 and ${max}.`);
        if (await isOffline()) return showError('Internet connection required.');
        setSaving(true);
        const { data: { session } } = await supabase.auth.getSession();
        const { error } = await supabase.from('results').upsert(entered.map((s) => ({
            school_id: picked.school_id, class_id: picked.class_id, subject: picked.subject,
            student_id: s.id, teacher_id: session.user.id, test_name: test.trim(), marks: Number(marks[s.id]), total: max,
        })));
        setSaving(false);
        if (error) return showError(friendlyError(error));
        setToast({ type: 'success', message: 'Marks saved.' });
    }

    return (
        <SafeAreaView className="flex-1 bg-[#0F3D99]" edges={['top', 'bottom']}>
            <View className="flex-row items-center gap-3 px-4 py-4">
                <Pressable accessibilityRole="button" accessibilityLabel="Back" onPress={() => router.back()} hitSlop={10}>
                    <Ionicons name="arrow-back" size={26} color="#fff" />
                </Pressable>
                <Text className="text-xl font-extrabold text-white">Results</Text>
            </View>
            <KeyboardAvoidingView className="flex-1 overflow-hidden rounded-t-[32px] bg-[#F3F6FC]" behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
                <ScrollView contentContainerClassName="gap-3 p-5 pb-10" keyboardShouldPersistTaps="handled">
                    <View className="flex-row flex-wrap gap-2">
                        {subjects.map((s) => (
                            <Pressable key={`${s.class_id}-${s.subject}`} accessibilityRole="button" onPress={() => choose(s)} className={`h-11 justify-center rounded-full px-4 ${picked === s ? 'bg-[#0F3D99]' : 'bg-white'}`}>
                                <Text className={`font-bold ${picked === s ? 'text-white' : 'text-[#0A1F4D]'}`}>{s.classes?.name} · {s.subject}</Text>
                            </Pressable>
                        ))}
                    </View>
                    {!subjects.length && <Text className="text-center text-slate-500">No subjects assigned yet.</Text>}
                    <Field label="Test name" value={test} onChangeText={setTest} placeholder="e.g. Monthly test" />
                    <Field label="Total marks" value={total} onChangeText={setTotal} keyboardType="numeric" placeholder="e.g. 50" />
                    {students.map((s) => (
                        <View key={s.id} className="flex-row items-center gap-3 rounded-2xl bg-white px-4 py-2">
                            <Text className="flex-1 font-bold text-[#0A1F4D]">{s.name}</Text>
                            <TextInput accessibilityLabel={`Marks for ${s.name}`} value={marks[s.id] ?? ''} onChangeText={(v) => setMarks((old) => ({ ...old, [s.id]: v }))} keyboardType="numeric" placeholder="Marks" placeholderTextColor="#94A3B8" className="h-11 w-20 rounded-xl border border-slate-200 text-center text-[#0A1F4D]" />
                        </View>
                    ))}
                    <Button title="Save marks" loading={saving} onPress={save} />
                </ScrollView>
            </KeyboardAvoidingView>
            <Toast toast={toast} onHide={() => setToast(null)} />
        </SafeAreaView>
    );
}