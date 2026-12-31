import { Ionicons } from '@expo/vector-icons';
import { router, useFocusEffect } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useCallback, useState } from 'react';
import { Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Avatar from '../../components/Avatar';
import BottomSheet from '../../components/BottomSheet';
import Skeleton from '../../components/Skeleton';
import Toast from '../../components/Toast';
import { friendlyError } from '../../lib/errors';
import { supabase } from '../../lib/supabase';

const STATUS = {
    pending: ['time', '#B45309', 'bg-amber-50', 'Pending'],
    approved: ['checkmark-circle', '#15803D', 'bg-green-50', 'Approved'],
    rejected: ['close-circle', '#B91C1C', 'bg-red-50', 'Rejected'],
};
const QUICK = ['Exams on these days', 'Too many leaves', 'Please visit the school'];

const toDate = (day) => new Date(`${day}T00:00:00`);
const pretty = (day) => toDate(day).toLocaleDateString('en-US', { day: 'numeric', month: 'short' });
const daysOf = (item) => Math.round((toDate(item.to_date) - toDate(item.from_date)) / 86400000) + 1;

export default function LeaveRequests() {
    const [list, setList] = useState(null);
    const [tab, setTab] = useState('pending');
    const [choice, setChoice] = useState(null); // { item, status }
    const [sheet, setSheet] = useState(false);
    const [reason, setReason] = useState('');
    const [busy, setBusy] = useState(false);
    const [toast, setToast] = useState(null);

    const load = useCallback(async () => {
        const { data, error } = await supabase.rpc('leave_list');
        if (error) {
            setList((old) => old ?? []);
            return setToast({ type: 'error', message: friendlyError(error) });
        }
        setList(data);
    }, []);

    useFocusEffect(useCallback(() => { load(); }, [load]));

    function open(item, status) {
        setReason('');
        setChoice({ item, status });
        setSheet(true);
    }

    const rejecting = choice?.status === 'rejected';
    const blocked = busy || (rejecting && !reason.trim());

    async function confirm() {
        if (!choice) return;
        setBusy(true);
        const { error } = await supabase.rpc('decide_leave', {
            p_id: choice?.item?.id, p_status: choice?.status, p_reason: rejecting ? reason.trim() : null,
        });
        setSheet(false);
        setToast(error ? { type: 'error', message: friendlyError(error) } : { type: 'success', message: `Leave ${choice?.status}.` });
        await load();
        setBusy(false);
    }

    const countOf = (name) => (list ?? []).filter((x) => x.status === name).length;
    const shown = (list ?? []).filter((x) => x.status === tab);

    return (
        <SafeAreaView className="flex-1 bg-[#0F3D99]" edges={['top']}>
            <StatusBar style="light" />
            <View className="flex-row items-center gap-3 px-4 pb-5 pt-3">
                <Pressable accessibilityRole="button" accessibilityLabel="Go back" onPress={() => router.back()} className="h-11 w-11 items-center justify-center rounded-full bg-white/10 active:opacity-60">
                    <Ionicons name="arrow-back" size={22} color="#fff" />
                </Pressable>
                <View className="flex-1">
                    <Text className="text-xl font-extrabold text-white">Leave requests</Text>
                    <Text className="text-xs text-white/70">{list ? `${countOf('pending')} waiting for your decision` : 'Loading...'}</Text>
                </View>
            </View>

            <View className="flex-1 overflow-hidden rounded-t-[32px] bg-[#F3F6FC]">
                <View className="mx-4 mt-4 flex-row rounded-full bg-white p-1 shadow-sm">
                    {Object.entries(STATUS).map(([name, [, , , label]]) => (
                        <Pressable key={name} accessibilityRole="button" accessibilityState={{ selected: tab === name }} onPress={() => setTab(name)} className={`min-h-[44px] flex-1 flex-row items-center justify-center gap-1.5 rounded-full ${tab === name ? 'bg-[#0A6CFF]' : ''}`}>
                            <Text className={`text-xs font-bold ${tab === name ? 'text-white' : 'text-slate-500'}`}>{label}</Text>
                            <Text className={`text-xs font-extrabold ${tab === name ? 'text-white' : 'text-[#0A1F4D]'}`}>{countOf(name)}</Text>
                        </Pressable>
                    ))}
                </View>

                <ScrollView contentContainerClassName="gap-3 p-4 pb-10">
                    {!list ? (
                        <Skeleton rows={4} />
                    ) : !shown.length ? (
                        <View className="items-center py-16">
                            <View className="h-24 w-24 items-center justify-center rounded-full bg-[#E8F1FF]">
                                <Ionicons name="mail-open-outline" size={42} color="#0A6CFF" />
                            </View>
                            <Text className="mt-4 text-lg font-extrabold text-[#0A1F4D]">{tab === 'pending' ? 'All clear! 🎉' : 'Nothing here yet'}</Text>
                            <Text className="mt-1 text-slate-500">No {tab} requests.</Text>
                        </View>
                    ) : (
                        shown.map((item) => {
                            const [icon, color, bg, label] = STATUS[item.status];
                            const days = daysOf(item);
                            return (
                                <View key={item.id} className="rounded-[28px] bg-white p-4 shadow-sm">
                                    <View className="flex-row items-center gap-3">
                                        <Avatar name={item.student_name || '?'} uri={item.photo_url} size={52} />
                                        <View className="flex-1">
                                            <Text numberOfLines={1} className="text-base font-extrabold text-[#0A1F4D]">{item.student_name}</Text>
                                            <Text className="text-xs text-slate-500">{item.class_name}</Text>
                                        </View>
                                        <View className={`flex-row items-center gap-1 rounded-full px-2.5 py-1 ${bg}`}>
                                            <Ionicons name={icon} size={14} color={color} />
                                            <Text className="text-[11px] font-bold" style={{ color }}>{label}</Text>
                                        </View>
                                    </View>

                                    <View className="mt-3 flex-row items-center gap-2">
                                        <Ionicons name="calendar-outline" size={16} color="#64748B" />
                                        <Text className="flex-1 text-sm font-semibold text-[#0A1F4D]">
                                            {pretty(item.from_date)}{days > 1 ? ` to ${pretty(item.to_date)}` : ''}
                                        </Text>
                                        <Text className="text-xs font-bold text-[#0A6CFF]">{days} {days === 1 ? 'day' : 'days'}</Text>
                                    </View>
                                    <Text className="mt-3 rounded-2xl bg-[#F3F6FC] p-3 text-[#0A1F4D]">{item.reason}</Text>

                                    {!!item.reject_reason && (
                                        <View className="mt-2 rounded-2xl bg-red-50 p-3">
                                            <Text className="text-xs font-bold text-red-700">Rejection reason</Text>
                                            <Text className="mt-0.5 text-[#0A1F4D]">{item.reject_reason}</Text>
                                        </View>
                                    )}

                                    {item.status === 'pending' && (
                                        <View className="mt-3 flex-row gap-2">
                                            <Pressable accessibilityRole="button" onPress={() => open(item, 'rejected')} className="min-h-[48px] flex-1 flex-row items-center justify-center gap-2 rounded-full bg-red-50 active:opacity-60">
                                                <Ionicons name="close" size={20} color="#B91C1C" />
                                                <Text className="font-bold text-red-700">Reject</Text>
                                            </Pressable>
                                            <Pressable accessibilityRole="button" onPress={() => open(item, 'approved')} className="min-h-[48px] flex-1 flex-row items-center justify-center gap-2 rounded-full bg-[#16A34A] active:opacity-60">
                                                <Ionicons name="checkmark" size={20} color="#fff" />
                                                <Text className="font-bold text-white">Approve</Text>
                                            </Pressable>
                                        </View>
                                    )}
                                </View>
                            );
                        })
                    )}
                </ScrollView>
            </View>

            <BottomSheet visible={sheet} onClose={() => !busy && setSheet(false)}>
                <View className="rounded-3xl bg-white p-4">
                    <View className="flex-row items-center gap-3">
                        <Avatar name={choice?.item?.student_name || '?'} uri={choice?.item?.photo_url} size={56} />
                        <View className="flex-1">
                            <Text className="text-xl font-extrabold text-[#0A1F4D]">{rejecting ? 'Reject leave?' : 'Approve leave?'}</Text>
                            <Text className="text-slate-500">{choice?.item?.student_name}</Text>
                        </View>
                    </View>
                    {rejecting && (
                        <>
                            <View className="mt-4 flex-row flex-wrap gap-2">
                                {QUICK.map((q) => (
                                    <Pressable key={q} accessibilityRole="button" onPress={() => setReason(q)} className="rounded-full bg-[#F3F6FC] px-3 py-2 active:opacity-60">
                                        <Text className="text-xs font-semibold text-[#0A1F4D]">{q}</Text>
                                    </Pressable>
                                ))}
                            </View>
                            <Text className="mt-4 text-sm font-bold text-[#0A1F4D]">Reason</Text>
                            <TextInput accessibilityLabel="Rejection reason" value={reason} onChangeText={setReason} multiline maxLength={200} placeholder="Write the reason (required)" placeholderTextColor="#64748B" textAlignVertical="top" className="mt-2 min-h-[110px] rounded-2xl border-2 border-[#0A6CFF] bg-white p-4 text-base text-[#0A1F4D]" />
                        </>
                    )}
                    <View className="mt-4 flex-row gap-2">
                        <Pressable accessibilityRole="button" disabled={busy} onPress={() => setSheet(false)} className="min-h-[52px] flex-1 items-center justify-center rounded-full bg-slate-100">
                            <Text className="font-bold text-slate-600">Cancel</Text>
                        </Pressable>
                        <Pressable accessibilityRole="button" disabled={blocked} onPress={confirm} className={`min-h-[52px] flex-1 items-center justify-center rounded-full ${rejecting ? 'bg-red-600' : 'bg-[#16A34A]'} ${blocked ? 'opacity-40' : ''}`}>
                            <Text className="font-bold text-white">{busy ? 'Saving...' : rejecting ? 'Reject' : 'Approve'}</Text>
                        </Pressable>
                    </View>
                </View>
            </BottomSheet>
            <Toast toast={toast} onHide={() => setToast(null)} />
        </SafeAreaView>
    );
}