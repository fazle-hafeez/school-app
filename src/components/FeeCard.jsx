import { Ionicons } from '@expo/vector-icons';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Text, View } from 'react-native';
import Svg, { Circle } from 'react-native-svg';
import { loadCached } from '../lib/cache';
import { supabase } from '../lib/supabase';
import { Card } from './DashboardUI';

export const toMonth = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-01`;
export const money = (n) => `Rs ${Number(n).toLocaleString('en-US')}`;

// Dashboard card aur details page dono yahi data istemal karte hain
export function useFees(month) {
    const [result, setResult] = useState(null);

    useFocusEffect(
        useCallback(() => {
            let active = true;
            // v2: purane cache mein discount nahi tha
            loadCached(`fees-classes-v2:${month}`, async () => {
                const [byClass, special] = await Promise.all([
                    supabase.rpc('fee_by_class', { p_month: month }),
                    supabase.from('fee_concessions').select('student_id, fee, students(*, classes(name, monthly_fee))'),
                ]);
                if (byClass.error || special.error) throw byClass.error || special.error;
                return {
                    classes: byClass.data,
                    waived: special.data.filter((x) => x.fee === 0),
                    discount: special.data
                        .filter((x) => x.fee > 0)
                        .reduce((t, x) => t + Math.max(0, (x.students?.classes?.monthly_fee ?? 0) - x.fee), 0),
                };
            })
                .then((r) => active && setResult({ month, ...r.data }))
                .catch((e) => active && setResult({ month, error: e.message }));
            return () => { active = false; };
        }, [month])
    );

    const current = result?.month === month ? result : null;
    const data = current && !current.error ? current : null;
    const classes = [...(data?.classes ?? [])].sort((a, b) => a.class_name.localeCompare(b.class_name, undefined, { numeric: true }));
    const collected = classes.reduce((t, c) => t + Number(c.received), 0);
    const total = classes.reduce((t, c) => t + Number(c.total), 0);

    return {
        loaded: Boolean(data),
        error: current?.error,
        classes,
        waived: data?.waived ?? [],
        discount: data?.discount ?? 0,
        collected,
        total,
        pending: total - collected,
        percent: total ? Math.floor((collected / total) * 100) : 0,
        missing: classes.filter((c) => Number(c.students) > Number(c.billed)).length,
    };
}

export function FeeCircle({ percent, total }) {
    const length = 2 * Math.PI * 44;
    return (
        <View className="h-28 w-28 items-center justify-center">
            <Svg width={112} height={112} style={{ position: 'absolute' }}>
                <Circle cx={56} cy={56} r={44} stroke="#E2E8F0" strokeWidth={12} fill="none" />
                {percent > 0 && (
                    <Circle cx={56} cy={56} r={44} stroke="#7C3AED" strokeWidth={12} fill="none" strokeLinecap="round" strokeDasharray={`${(length * percent) / 100} ${length}`} transform="rotate(-90 56 56)" />
                )}
            </Svg>
            <Text className="text-xl font-extrabold text-[#0A1F4D]">{total ? `${percent}%` : '—'}</Text>
        </View>
    );
}

export default function FeeCard({ date }) {
    const month = toMonth(date);
    const fees = useFees(month);
    const show = (value) => (fees.loaded ? money(value) : '—');
    const tiles = [
        ['checkmark-circle', 'Received', show(fees.collected), '#15803D', 'bg-green-50'],
        ['hourglass', 'Remaining', show(fees.pending), '#B91C1C', 'bg-red-50'],
        ['pricetag', 'Discount / month', show(fees.discount), '#B45309', 'bg-amber-50'],
        ['heart', 'Waived students', fees.loaded ? fees.waived.length : '—', '#6D28D9', 'bg-purple-50'],
    ];

    return (
        <Card
            title={`Fee Collection · ${date.toLocaleDateString('en-US', { month: 'short', year: 'numeric' })}`}
            action="View Detail"
            onAction={() => router.push({ pathname: '/principal/fee-details', params: { month } })}
        >
            <View className="flex-row items-center gap-4">
                <FeeCircle percent={fees.percent} total={fees.total} />
                <View className="flex-1">
                    <Text className="text-xs text-slate-500">Total fee</Text>
                    <Text className="text-2xl font-extrabold text-[#0A1F4D]">{show(fees.total)}</Text>
                </View>
            </View>

            <View className="mt-4 flex-row flex-wrap justify-between gap-y-3">
                {tiles.map(([icon, label, value, color, bg]) => (
                    <View key={label} className={`w-[48%] rounded-2xl p-3 ${bg}`}>
                        <Ionicons name={icon} size={20} color={color} />
                        <Text className="mt-2 text-base font-extrabold" style={{ color }}>{value}</Text>
                        <Text className="text-xs text-slate-500">{label}</Text>
                    </View>
                ))}
            </View>

            {fees.missing > 0 && (
                <Text className="mt-3 text-xs font-semibold text-amber-700">
                    {fees.missing} {fees.missing === 1 ? 'class has' : 'classes have'} students without fees.
                </Text>
            )}
            {fees.error && <Text className="mt-3 text-xs text-red-700">Could not load fees: {fees.error}</Text>}
        </Card>
    );
}