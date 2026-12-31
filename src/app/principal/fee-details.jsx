import { Ionicons } from '@expo/vector-icons';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useCallback, useEffect, useState } from 'react';
import { Image, Pressable, ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Svg, { Circle, Defs, LinearGradient, Stop } from 'react-native-svg';
import { money, toMonth, useFees } from '../../components/FeeCard';
import Skeleton from '../../components/Skeleton';
import { supabase } from '../../lib/supabase';

const percentOf = (part, whole) => (whole ? Math.floor((part / whole) * 100) : 0);
const nameOf = (s) => s?.full_name ?? s?.name ?? 'Student';

// Har card ka elevation (Android) aur shadow (iOS)
const SHADOW = { elevation: 2, shadowColor: '#0A1F4D', shadowOpacity: 0.08, shadowRadius: 8, shadowOffset: { width: 0, height: 3 } };

const AVATAR_COLORS = ['#0A6CFF', '#7C3AED', '#DB2777', '#EA580C', '#059669', '#0891B2', '#DC2626', '#4F46E5'];
const colorFor = (name) => AVATAR_COLORS[[...name].reduce((t, ch) => t + ch.charCodeAt(0), 0) % AVATAR_COLORS.length];

function Avatar({ name, uri }) {
    const [failed, setFailed] = useState(false);
    return (
        <View className="h-12 w-12 items-center justify-center overflow-hidden rounded-full" style={{ backgroundColor: colorFor(name) }}>
            {uri && !failed ? (
                <Image source={{ uri }} onError={() => setFailed(true)} style={{ width: '100%', height: '100%' }} />
            ) : (
                <Text className="text-lg font-extrabold text-white">{name.trim()[0]?.toUpperCase() ?? '?'}</Text>
            )}
        </View>
    );
}

function Ring({ percent, size, stroke, track, children }) {
    const r = (size - stroke) / 2;
    const length = 2 * Math.PI * r;
    const c = size / 2;
    return (
        <View className="items-center justify-center" style={{ width: size, height: size }}>
            <Svg width={size} height={size} style={{ position: 'absolute' }}>
                <Defs>
                    <LinearGradient id="ring" x1="0" y1="0" x2="1" y2="1">
                        <Stop offset="0" stopColor="#4CC3FF" />
                        <Stop offset="1" stopColor="#0A6CFF" />
                    </LinearGradient>
                </Defs>
                <Circle cx={c} cy={c} r={r} stroke={track} strokeWidth={stroke} fill="none" />
                {percent > 0 && (
                    <Circle cx={c} cy={c} r={r} stroke="url(#ring)" strokeWidth={stroke} fill="none" strokeLinecap="round" strokeDasharray={`${(length * Math.min(percent, 100)) / 100} ${length}`} transform={`rotate(-90 ${c} ${c})`} />
                )}
            </Svg>
            {children}
        </View>
    );
}

function IconButton({ icon, label, onPress }) {
    return (
        <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} className="h-11 w-11 items-center justify-center rounded-full bg-white/10 active:opacity-60">
            <Ionicons name={icon} size={22} color="#fff" />
        </Pressable>
    );
}

function Stat({ icon, color, tint, label, value }) {
    return (
        <View className="w-[48%] rounded-3xl bg-white p-4" style={SHADOW}>
            <View className={`h-10 w-10 items-center justify-center rounded-2xl ${tint}`}>
                <Ionicons name={icon} size={20} color={color} />
            </View>
            <Text numberOfLines={1} adjustsFontSizeToFit className="mt-3 text-xl font-extrabold text-[#0A1F4D]">{value}</Text>
            <Text className="text-xs font-semibold text-slate-500">{label}</Text>
        </View>
    );
}

function Empty({ icon, text }) {
    return (
        <View className="items-center py-10">
            <View className="h-16 w-16 items-center justify-center rounded-full bg-[#E8F1FF]">
                <Ionicons name={icon} size={28} color="#0A6CFF" />
            </View>
            <Text className="mt-3 text-center text-slate-500">{text}</Text>
        </View>
    );
}

function ClassCard({ item }) {
    const students = Number(item.students);
    const billed = Number(item.billed);
    const total = Number(item.total);
    const received = Number(item.received);
    const percent = percentOf(received, total);
    const issue = !students ? 'No students' : !billed ? (item.monthly_fee ? 'Fees not generated' : 'Fee not set') : null;
    return (
        <View className="mb-3 rounded-3xl bg-white p-4" style={SHADOW}>
            <View className="flex-row items-center gap-4">
                <Ring percent={percent} size={60} stroke={7} track="#EEF2F9">
                    <Text className="text-xs font-extrabold text-[#0A1F4D]">{total ? `${percent}%` : '—'}</Text>
                </Ring>
                <View className="flex-1">
                    <Text className="text-base font-extrabold text-[#0A1F4D]">{item.class_name}</Text>
                    <Text className="text-xs text-slate-500">{students} {students === 1 ? 'student' : 'students'}</Text>
                </View>
                {issue && (
                    <View className="rounded-full bg-amber-100 px-3 py-1.5">
                        <Text className="text-[11px] font-bold text-amber-700">{issue}</Text>
                    </View>
                )}
            </View>
            {!issue && (
                <View className="mt-3 flex-row gap-2">
                    <View className="flex-1 rounded-2xl bg-green-50 px-3 py-2">
                        <Text className="text-[11px] text-slate-500">Received</Text>
                        <Text className="font-extrabold text-green-700">{money(received)}</Text>
                    </View>
                    <View className="flex-1 rounded-2xl bg-red-50 px-3 py-2">
                        <Text className="text-[11px] text-slate-500">Remaining</Text>
                        <Text className="font-extrabold text-red-600">{money(total - received)}</Text>
                    </View>
                </View>
            )}
            {!issue && students > billed && (
                <Text className="mt-2 text-xs font-semibold text-amber-700">{students - billed} without fee</Text>
            )}
        </View>
    );
}

export default function FeeDetails() {
    const params = useLocalSearchParams();
    const [date, setDate] = useState(() => {
        const [y, m] = (params.month ?? toMonth(new Date())).split('-').map(Number);
        return new Date(y, m - 1, 1);
    });
    const [tab, setTab] = useState('Classes');
    const fees = useFees(toMonth(date));
    const [special, setSpecial] = useState([]); // jin ki fee kam ya maaf hai
    const [specialError, setSpecialError] = useState(null);
    const [avatars, setAvatars] = useState({});

    useFocusEffect(
        useCallback(() => {
            let active = true;
            supabase.from('fee_concessions')
                .select('student_id, fee, students(*, classes(name, monthly_fee))')
                .then(({ data, error }) => {
                    if (!active) return;
                    setSpecialError(error?.message ?? null);
                    setSpecial(data ?? []);
                });
            return () => { active = false; };
        }, [])
    );

    const userIds = special.map((x) => x.students?.user_id).filter(Boolean).join(',');

    useEffect(() => {
        if (!userIds) return;
        let active = true;
        supabase.from('profiles').select('id, avatar_url').in('id', userIds.split(','))
            .then(({ data }) => active && data && setAvatars(Object.fromEntries(data.map((x) => [x.id, x.avatar_url]))));
        return () => { active = false; };
    }, [userIds]);

    const actualOf = (x) => x.students?.classes?.monthly_fee ?? 0;
    const waived = special.filter((x) => x.fee === 0);
    const discounted = special.filter((x) => x.fee > 0 && actualOf(x) > x.fee);
    const discount = discounted.reduce((t, x) => t + actualOf(x) - x.fee, 0);
    const show = (value) => (fees.loaded ? money(value) : '—');
    const changeMonth = (step) => setDate((d) => new Date(d.getFullYear(), d.getMonth() + step, 1));
    const students = tab === 'Waived' ? waived : discounted;

    return (
        <SafeAreaView className="flex-1 bg-[#0F3D99]" edges={['top']}>
            <StatusBar style="light" />
            <ScrollView className="bg-[#F3F6FC]" contentContainerClassName="pb-12" bounces={false} overScrollMode="never" showsVerticalScrollIndicator={false}>
                <View className="overflow-hidden rounded-b-[36px] bg-[#0F3D99] px-5 pb-16 pt-3">
                    <View className="absolute -right-16 top-10 h-56 w-56 rounded-full bg-white/5" />
                    <View className="flex-row items-center justify-between">
                        <IconButton icon="arrow-back" label="Go back" onPress={() => router.back()} />
                        <Text className="text-lg font-extrabold text-white">Fee Details</Text>
                        <IconButton icon="card" label="Manage payments" onPress={() => router.push('/principal/payments')} />
                    </View>

                    <View className="mt-5 flex-row items-center self-center rounded-full bg-white/10">
                        <IconButton icon="chevron-back" label="Previous month" onPress={() => changeMonth(-1)} />
                        <Text className="w-36 text-center font-bold text-white">{date.toLocaleDateString('en-US', { month: 'long', year: 'numeric' })}</Text>
                        <IconButton icon="chevron-forward" label="Next month" onPress={() => changeMonth(1)} />
                    </View>

                    <View className="mt-6 items-center">
                        <Ring percent={fees.percent} size={190} stroke={16} track="rgba(255,255,255,0.15)">
                            <Text className="text-4xl font-extrabold text-white">{fees.total ? `${fees.percent}%` : '—'}</Text>
                            <Text className="text-xs font-semibold text-white/70">collected</Text>
                        </Ring>
                        <Text className="mt-4 text-sm text-white/80">Total fee {show(fees.total)}</Text>
                    </View>
                </View>

                <View className="-mt-8 px-5">
                    <View className="flex-row flex-wrap justify-between gap-y-3">
                        <Stat icon="trending-up" color="#15803D" tint="bg-green-100" label="Received" value={show(fees.collected)} />
                        <Stat icon="hourglass" color="#B91C1C" tint="bg-red-100" label="Remaining" value={show(fees.pending)} />
                        <Stat icon="pricetag" color="#B45309" tint="bg-amber-100" label="Discount / month" value={money(discount)} />
                        <Stat icon="heart" color="#6D28D9" tint="bg-purple-100" label="Waived students" value={waived.length} />
                    </View>

                    <View className="my-3 flex-row rounded-2xl bg-white p-1" style={SHADOW}>
                        {[['Classes', fees.classes.length], ['Discount', discounted.length], ['Waived', waived.length]].map(([name, count]) => (
                            <Pressable key={name} accessibilityRole="button" onPress={() => setTab(name)} className={`h-11 flex-1 items-center justify-center rounded-xl ${tab === name ? 'bg-[#0A6CFF]' : ''}`}>
                                <Text className={`text-xs font-bold ${tab === name ? 'text-white' : 'text-slate-500'}`}>{name} ({count})</Text>
                            </Pressable>
                        ))}
                    </View>

                    {(fees.error || specialError) && (
                        <Text className="mb-3 text-center text-red-700">Could not load fees: {fees.error || specialError}</Text>
                    )}

                    {tab === 'Classes' ? (
                        !fees.loaded ? (
                            !fees.error && <Skeleton rows={5} />
                        ) : fees.classes.length ? (
                            fees.classes.map((c) => <ClassCard key={c.class_id} item={c} />)
                        ) : (
                            <Empty icon="school" text="No classes yet." />
                        )
                    ) : students.length ? (
                        students.map((x) => {
                            const name = nameOf(x.students);
                            const actual = actualOf(x);
                            return (
                                <View key={x.student_id} className="mb-3 rounded-3xl bg-white p-4" style={SHADOW}>
                                    <View className="flex-row items-center gap-3">
                                        <Avatar name={name} uri={x.students?.avatar_url ?? avatars[x.students?.user_id]} />
                                        <View className="flex-1">
                                            <Text numberOfLines={1} className="font-extrabold text-[#0A1F4D]">{name}</Text>
                                            <Text className="text-xs text-slate-500">{x.students?.classes?.name}</Text>
                                        </View>
                                        <View className={`rounded-full px-3 py-1.5 ${x.fee ? 'bg-amber-100' : 'bg-purple-100'}`}>
                                            <Text className={`text-[11px] font-bold ${x.fee ? 'text-amber-700' : 'text-purple-700'}`}>
                                                {x.fee ? `${Math.round(((actual - x.fee) / actual) * 100)}% off` : 'Waived'}
                                            </Text>
                                        </View>
                                    </View>
                                    {x.fee > 0 && (
                                        <View className="mt-3 flex-row justify-between rounded-2xl bg-[#F3F6FC] p-3">
                                            {[['Actual', actual, 'text-slate-500 line-through'], ['Discount', actual - x.fee, 'text-amber-700'], ['Pays', x.fee, 'text-green-700']].map(([label, value, style]) => (
                                                <View key={label}>
                                                    <Text className="text-[11px] text-slate-500">{label}</Text>
                                                    <Text className={`font-extrabold ${style}`}>{money(value)}</Text>
                                                </View>
                                            ))}
                                        </View>
                                    )}
                                </View>
                            );
                        })
                    ) : (
                        <Empty icon="pricetag" text={tab === 'Waived' ? 'No student has a full waiver.' : 'No student has a discount.'} />
                    )}
                </View>
            </ScrollView>
        </SafeAreaView>
    );
}