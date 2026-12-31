import { Ionicons } from '@expo/vector-icons';
import { router, useFocusEffect } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useCallback, useState } from 'react';
import { Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Toast from '../../components/Toast';
import { fmt } from '../../lib/attendance';
import { friendlyError } from '../../lib/errors';
import { isOffline } from '../../lib/network';
import { supabase } from '../../lib/supabase';

const STATUS = {
    pending: ['time', '#B45309', 'bg-amber-50'],
    approved: ['checkmark-circle', '#15803D', 'bg-green-50'],
    rejected: ['close-circle', '#B91C1C', 'bg-red-50'],
};

const dayAfter = (n) => {
    const d = new Date();
    d.setDate(d.getDate() + n);
    return fmt(d);
};
const pretty = (n) => new Date(`${dayAfter(n)}T00:00:00`).toLocaleDateString('en-US', { weekday: 'short', day: 'numeric', month: 'short' });

export default function MyLeave() {
    const [list, setList] = useState(null);
    const [start, setStart] = useState(0); // aaj se kitne din baad
    const [length, setLength] = useState(1);
    const [reason, setReason] = useState('');
    const [busy, setBusy] = useState(false);
    const [toast, setToast] = useState(null);

    const showError = (e) => setToast({ type: 'error', message: friendlyError(e) });

    const load = useCallback(async () => {
        const { data, error } = await supabase.rpc('my_teacher_leaves');
        if (error) throw error;
        setList(data);
    }, []);

    useFocusEffect(useCallback(() => { load().catch(showError); }, [load]));

    async function send() {
        if (!reason.trim()) return showError(new Error('Please write a reason.'));
        if (await isOffline()) return showError(new Error('Internet connection required.'));
        setBusy(true);
        try {
            const { error } = await supabase.rpc('request_teacher_leave', {
                p_from: dayAfter(start), p_to: dayAfter(start + length - 1), p_reason: reason.trim(),
            });
            if (error) throw error;
            setReason('');
            setStart(0);
            setLength(1);
            setToast({ type: 'success', message: 'Leave request sent.' });
            await load();
        } catch (e) {
            showError(e);
        } finally {
            setBusy(false);
        }
    }

    return (
        <SafeAreaView className="flex-1 bg-[#0F3D99]" edges={['top', 'bottom']}>
            <StatusBar style="light" />
            <View className="flex-row items-center gap-3 px-4 py-3">
                <Pressable accessibilityRole="button" accessibilityLabel="Go back" onPress={() => router.back()} hitSlop={10}>
                    <Ionicons name="arrow-back" size={26} color="#fff" />
                </Pressable>
                <Text className="text-xl font-extrabold text-white">My Leave</Text>
            </View>

            <ScrollView className="bg-[#F3F6FC]" contentContainerClassName="p-4 pb-10" keyboardShouldPersistTaps="handled">
                <View className="rounded-[32px] bg-white p-4 shadow-sm">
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

                {list && !list.length && <Text className="py-8 text-center text-slate-500">No leave requests yet</Text>}
                {(list ?? []).map((l) => {
                    const [icon, color, bg] = STATUS[l.status];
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
            </ScrollView>
            <Toast toast={toast} onHide={() => setToast(null)} />
        </SafeAreaView>
    );
}