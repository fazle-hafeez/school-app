import { Ionicons } from '@expo/vector-icons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { supabase } from '../lib/supabase';
import BottomSheet from './BottomSheet';

const STATUS = {
    pending: ['time', '#B45309', 'bg-amber-50'],
    approved: ['checkmark-circle', '#15803D', 'bg-green-50'],
    rejected: ['close-circle', '#B91C1C', 'bg-red-50'],
};

// parent: bache ki requests. teacher: students ki pending + apni leave ka jawab. warna principal
export default function LeaveBell({ studentId, parent, teacher }) {
    const [list, setList] = useState([]);
    const [open, setOpen] = useState(false);
    const [seen, setSeen] = useState(null); // dekhi hui notifications, null = load ho raha hai
    const [pending, setPending] = useState(0); // jin par faisla karna hai
    const seenKey = `leave-seen:${teacher ? 'teacher' : studentId}`;
    const mark = (l) => `${l.id}:${l.status}`;
    const unseen = seen ? list.filter((l) => l.status !== 'pending' && !seen.includes(mark(l))).length : 0;
    const count = pending + unseen;

    const load = useCallback(async () => {
        if (parent && !studentId) return;
        if (!parent) {
            const { data, error } = await supabase.rpc('leave_list');
            if (!error) setPending(data.filter((x) => x.status === 'pending').length);
            if (!teacher) return;
        }
        const { data, error } = parent
            ? await supabase.rpc('child_extras', { p_student: studentId })
            : await supabase.rpc('my_teacher_leaves');
        if (error) return;
        let leaves = data;
        if (parent) {
            const { data: why } = await supabase.rpc('child_reject_reasons', { p_student: studentId });
            leaves = data.leaves.map((l) => ({ ...l, reject_reason: why?.[l.id] }));
        }
        const saved = await AsyncStorage.getItem(seenKey).catch(() => null);
        setSeen(saved ? JSON.parse(saved) : []);
        setList(leaves);
        return leaves;
    }, [parent, teacher, studentId, seenKey]);

    // screen khuli ho to har 15 second baad count dobara load karein
    useFocusEffect(useCallback(() => {
        load();
        const timer = setInterval(load, 15000);
        return () => clearInterval(timer);
    }, [load]));

    async function press() {
        // teacher ke paas apni leave ka naya jawab ho to pehle woh dikhayein
        if (!parent && !unseen) return router.push('/shared/leave-requests');
        setOpen(true);
        const fresh = (await load()) ?? list;
        const marks = fresh.filter((l) => l.status !== 'pending').map(mark);
        setSeen(marks);
        AsyncStorage.setItem(seenKey, JSON.stringify(marks)).catch(() => { });
    }

    return (
        <>
            <Pressable accessibilityRole="button" accessibilityLabel={`Leave notifications, ${count}`} onPress={press} className="h-11 w-11 items-center justify-center rounded-full bg-white/10 active:opacity-60">
                <Ionicons name="notifications" size={22} color="#fff" />
                {count > 0 && (
                    <View className="absolute -right-0.5 -top-0.5 h-5 min-w-[20px] items-center justify-center rounded-full bg-red-500 px-1">
                        <Text className="text-[10px] font-extrabold text-white">{count}</Text>
                    </View>
                )}
            </Pressable>

            {(parent || teacher) && (
                <BottomSheet visible={open} onClose={() => setOpen(false)}>
                    <View className="gap-3 rounded-3xl bg-white p-4">
                    <Text className="text-xl font-extrabold text-[#0A1F4D]">{teacher ? 'My leave updates' : 'Leave notifications'}</Text>
                    {teacher && pending > 0 && (
                        <Pressable accessibilityRole="button" onPress={() => { setOpen(false); router.push('/shared/leave-requests'); }} className="min-h-[48px] flex-row items-center justify-center gap-2 rounded-2xl bg-[#0A6CFF] active:opacity-70">
                            <Text className="font-bold text-white">Student requests ({pending})</Text>
                            <Ionicons name="chevron-forward" size={18} color="#fff" />
                        </Pressable>
                    )}
                    <ScrollView className="max-h-96" contentContainerClassName="gap-3">
                        {!list.length && <Text className="py-8 text-center text-slate-500">No notifications yet</Text>}
                        {list.map((l) => {
                            const [icon, color, bg] = STATUS[l.status];
                            return (
                                <View key={l.id} className={`flex-row items-center gap-3 rounded-2xl p-3 ${bg}`}>
                                    <Ionicons name={icon} size={28} color={color} />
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
                    </View>
                </BottomSheet>
            )}
        </>
    );
}