import { Ionicons } from '@expo/vector-icons';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { fmt } from '../lib/attendance';
import { supabase } from '../lib/supabase';

const niceDate = (d) => new Date(`${d}T00:00:00`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
const daysLeft = (d) => {
    const days = Math.round((new Date(`${d}T00:00:00`) - new Date().setHours(0, 0, 0, 0)) / 86400000);
    return days === 0 ? 'Today' : days === 1 ? 'Tomorrow' : `${days} days left`;
};

export default function UpcomingExams({ readOnly = false, demo = null }) {
    const [exams, setExams] = useState([]);
    const [error, setError] = useState('');

    useFocusEffect(
        useCallback(() => {
            let active = true;
            supabase.from('exams')
                .select('id, title, exam_date, classes(name)')
                .gte('exam_date', fmt(new Date())).order('exam_date').limit(3)
                .then(({ data, error }) => {
                    if (!active) return;
                    setError(error?.message ?? '');
                    if (data) setExams(data);
                });
            return () => { active = false; };
        }, [])
    );

    const list = demo ?? exams;
    if (!demo && error && !exams.length) return <Text className="mx-4 mt-4 text-red-700">Exams: {error}</Text>;
    if (!list.length) return null;

    return (
        <View
            className="mx-4 mt-4 rounded-2xl bg-white px-4 pb-1 pt-4"
            style={{ shadowColor: '#0A1F4D', shadowOpacity: 0.08, shadowRadius: 12, shadowOffset: { width: 0, height: 4 }, elevation: 2 }}
        >
            <View className="mb-1 flex-row items-center justify-between">
                <Text className="text-base font-extrabold text-[#0A1F4D]">Upcoming Exams</Text>
                <Pressable accessibilityRole="button" onPress={() => router.push({ pathname: '/principal/exams', params: readOnly ? { readOnly: '1' } : {} })} hitSlop={10} className="flex-row items-center gap-1 active:opacity-60">
                    <Text className="text-sm font-bold text-[#1D5FE0]">View All</Text>
                    <Ionicons name="arrow-forward" size={14} color="#1D5FE0" />
                </Pressable>
            </View>

            {list.map((e) => {
                const d = new Date(`${e.exam_date}T00:00:00`);
                return (
                    <View key={e.id} className="mb-3 flex-row items-center gap-3 rounded-2xl bg-[#F3F6FC] p-3">
                        <View className="h-14 w-14 items-center justify-center rounded-xl bg-[#0F3D99]">
                            <Text className="text-lg font-extrabold text-white">{d.getDate()}</Text>
                            <Text className="text-[11px] font-semibold text-white/80">{d.toLocaleDateString('en-US', { month: 'short' })}</Text>
                        </View>
                        <View className="flex-1">
                            <Text numberOfLines={1} className="text-sm font-bold text-[#0A1F4D]">{e.title}</Text>
                            <Text className="text-xs text-slate-500">{e.classes?.name ?? 'All classes'}</Text>
                        </View>
                        <View className="rounded-lg bg-amber-100 px-2.5 py-1">
                            <Text className="text-xs font-bold text-amber-700">{daysLeft(e.exam_date)}</Text>
                        </View>
                    </View>
                );
            })}
        </View>
    );
}