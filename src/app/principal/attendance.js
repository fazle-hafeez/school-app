import { useLocalSearchParams } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useState } from 'react';
import { FlatList, KeyboardAvoidingView, Platform, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Button } from '../../components/AuthUI';
import ReasonInput from '../../components/ReasonInput';
import ScreenHeader from '../../components/ScreenHeader';
import Skeleton from '../../components/Skeleton';
import StatusPicker from '../../components/StatusPicker';
import { isPending, queue, read, sync, write } from '../../lib/attendanceStore';
import { supabase } from '../../lib/supabase';

function today() {
    const d = new Date();
    const pad = (n) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export default function Attendance() {
    const { id, title } = useLocalSearchParams();
    const [date] = useState(today);
    const [students, setStudents] = useState([]);
    const [marks, setMarks] = useState({});
    const [reasons, setReasons] = useState({});
    const [fetching, setFetching] = useState(true);
    const [saving, setSaving] = useState(false);
    const [message, setMessage] = useState('');
    const key = `attendance:${id}:${date}`;

    useEffect(() => {
        async function load() {
            await sync();

            const { data, error } = await supabase.from('students').select('id, name, roll_no').eq('class_id', id).order('name');
            const list = data ?? read(`students:${id}`, []);
            if (!error) write(`students:${id}`, list);

            let saved = read(key, {});
            let notes = read(`${key}:reasons`, {});
            if (!isPending(key)) {
                const server = await supabase.from('attendance').select('student_id, status, reason').eq('date', date).in('student_id', list.map((s) => s.id));
                if (!server.error) {
                    saved = Object.fromEntries(server.data.map((r) => [r.student_id, r.status]));
                    notes = Object.fromEntries(server.data.map((r) => [r.student_id, r.reason ?? '']));
                }
            }

            setStudents(list);
            setMarks(saved);
            setReasons(notes);
            setFetching(false);
        }
        load().catch((e) => {
            setMessage(e.message);
            setFetching(false);
        });
    }, [id]);

    async function save() {
        setSaving(true);
        setMessage('');
        try {
            const rows = students.map((s) => {
                const status = marks[s.id] ?? 'present';
                const reason = status === 'leave' ? reasons[s.id]?.trim() || null : null;
                return { student_id: s.id, date, status, reason };
            });
            write(key, Object.fromEntries(rows.map((r) => [r.student_id, r.status])));
            write(`${key}:reasons`, Object.fromEntries(rows.map((r) => [r.student_id, r.reason ?? ''])));
            queue(key, rows);
            const error = await sync();
            setMessage(error ? `Saved on phone, sync pending: ${error}` : 'Saved and synced ✓');
        } catch (e) {
            setMessage(e.message);
        } finally {
            setSaving(false);
        }
    }

    return (
        <SafeAreaView className="flex-1 bg-brand" edges={['top', 'bottom']}>
            <StatusBar style="light" />
            <ScreenHeader title={title} />

            <KeyboardAvoidingView className="flex-1 overflow-hidden rounded-t-[32px] bg-page" behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
                <FlatList
                    data={students}
                    keyExtractor={(item) => item.id}
                    contentContainerClassName="gap-3 p-5"
                    removeClippedSubviews={false}
                    keyboardDismissMode="none"
                    keyboardShouldPersistTaps="handled"
                    ListHeaderComponent={<Text className="text-muted">{date} · Tap the badge to change the status.</Text>}
                    ListEmptyComponent={fetching ? <Skeleton rows = {8} /> : <Text className="py-6 text-center text-muted">No students found.</Text>}
                    renderItem={({ item }) => (
                        <View className="gap-2">
                            <StatusPicker
                                label={item.roll_no ? `${item.roll_no}. ${item.name}` : item.name}
                                status={marks[item.id] ?? 'present'}
                                onSelect={(status) => setMarks((m) => ({ ...m, [item.id]: status }))}
                            />
                            {marks[item.id] === 'leave' && (
                                <ReasonInput
                                    accessibilityLabel={`Leave reason for ${item.name}`}
                                    value={reasons[item.id] ?? ''}
                                    onChangeText={(text) => setReasons((r) => ({ ...r, [item.id]: text }))}
                                />
                            )}
                        </View>
                    )}
                />

                {students.length > 0 && (
                    <View className="px-5 pb-4">
                        {message ? <Text className="pt-2 text-brand">{message}</Text> : null}
                        <Button title="Save attendance" loading={saving} onPress={save} />
                    </View>
                )}
            </KeyboardAvoidingView>
        </SafeAreaView>
    );
}