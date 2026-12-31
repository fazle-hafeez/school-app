import { Ionicons } from '@expo/vector-icons';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { supabase } from '../lib/supabase';

export default function LeaveCard() {
    const [pending, setPending] = useState(null);

    useFocusEffect(
        useCallback(() => {
            let active = true;
            supabase.rpc('leave_list').then(({ data }) => active && data && setPending(data.filter((x) => x.status === 'pending').length));
            return () => { active = false; };
        }, [])
    );

    return (
        <Pressable accessibilityRole="button" onPress={() => router.push('/shared/leave-requests')} className="mx-4 mt-4 flex-row items-center gap-3 rounded-3xl bg-white p-4 active:opacity-70">
            <View className="h-12 w-12 items-center justify-center rounded-2xl bg-amber-100">
                <Ionicons name="mail-unread" size={24} color="#B45309" />
            </View>
            <View className="flex-1">
                <Text className="font-extrabold text-[#0A1F4D]">Leave requests</Text>
                <Text className="text-xs text-slate-500">{pending === null ? 'Tap to view' : pending ? `${pending} pending` : 'No pending requests'}</Text>
            </View>
            <Ionicons name="chevron-forward" size={20} color="#94A3B8" />
        </Pressable>
    );
}