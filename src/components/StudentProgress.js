import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Text, View } from 'react-native';
import { supabase } from '../lib/supabase';
import { Card } from './DashboardUI';

const GROUPS = [['Excellent', 80], ['Good', 65], ['Average', 50], ['Needs Help', 0]];

// Is mahine ke marks: har student ki average percentage
export default function StudentProgress({ onAdd }) {
    const [rows, setRows] = useState([]);
    const [error, setError] = useState('');

    useFocusEffect(
        useCallback(() => {
            let active = true;
            const now = new Date();
            supabase.from('results').select('student_id, marks, total')
                .gte('created_at', new Date(now.getFullYear(), now.getMonth(), 1).toISOString())
                .then((r) => {
                    if (!active) return;
                    setError(r.error?.message ?? '');
                    setRows(r.data ?? []);
                });
            return () => { active = false; };
        }, [])
    );

    const students = {};
    rows.forEach((r) => {
        students[r.student_id] ??= { marks: 0, total: 0 };
        students[r.student_id].marks += Number(r.marks);
        students[r.student_id].total += Number(r.total);
    });
    const counts = [0, 0, 0, 0];
    Object.values(students).forEach((s) => {
        const percent = (s.marks / s.total) * 100;
        counts[GROUPS.findIndex(([, min]) => percent >= min)] += 1;
    });
    const max = Math.max(...counts, 1);

    return (
        <Card title="Student Progress · This Month" action="Add marks" onAction={onAdd}>
            {error ? <Text className="text-red-700">{error}</Text> : !rows.length ? (
                <Text className="py-4 text-center text-slate-500">No marks added this month</Text>
            ) : (
                <View className="flex-row items-end justify-between">
                    {GROUPS.map(([label], i) => (
                        <View key={label} className="items-center">
                            <Text className="text-xs font-bold text-[#0A1F4D]">{counts[i]}</Text>
                            <View className="h-24 justify-end">
                                <View className="w-12 rounded-t-lg bg-[#0A6CFF]" style={{ height: `${(counts[i] / max) * 100}%` }} />
                            </View>
                            <Text className="mt-1 text-[11px] font-semibold text-slate-600">{label}</Text>
                        </View>
                    ))}
                </View>
            )}
        </Card>
    );
}