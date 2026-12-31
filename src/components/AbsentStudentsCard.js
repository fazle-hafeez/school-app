import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import { Alert, Linking, Platform, Pressable, Text, View } from 'react-native';
import { LANGUAGES } from '../lib/absent';
import { friendlyError } from '../lib/errors';
import { isOffline } from '../lib/network';
import { supabase } from '../lib/supabase';
import ConfirmModal from './ConfirmModal';

function ActionButton({ icon, color, label, enabled, onPress }) {
    return (
        <Pressable
            accessibilityRole="button"
            accessibilityLabel={label}
            disabled={!enabled}
            onPress={onPress}
            hitSlop={4}
            className="h-10 w-10 items-center justify-center rounded-xl active:opacity-70"
            style={{ backgroundColor: color, opacity: enabled ? 1 : 0.55 }}
        >
            <Ionicons name={icon} size={20} color="#fff" />
        </Pressable>
    );
}

export default function AbsentStudentsCard({ title, students, sent, onViewAll, onSent }) {
    const [confirm, setConfirm] = useState(null);

    if (!students.length) return null;

    async function send(student, via) {
        if (await isOffline()) return Alert.alert('Internet connection required.');
        // Pehli date jis ka message abhi nahi gaya
        const date = student.days.find((d) => !student.contacted.includes(d)) ?? student.days[0];
        const { subject, text } = LANGUAGES.en;
        const body = encodeURIComponent(text(student.name, date));
        const url = {
            whatsapp: `https://wa.me/${student.parent_phone?.replace(/\D/g, '')}?text=${body}`,
            sms: `sms:${student.parent_phone}${Platform.OS === 'ios' ? '&' : '?'}body=${body}`,
            email: `mailto:${student.parent_email}?subject=${encodeURIComponent(subject)}&body=${body}`,
        }[via];
        try {
            await Linking.openURL(url);
        } catch {
            return Alert.alert('Could not open the app on this phone.');
        }
        setConfirm({ ...student, date });
    }

    async function markContacted() {
        const student = confirm;
        setConfirm(null);
        if (await isOffline()) return Alert.alert('Internet connection required.');
        const { data: { session } } = await supabase.auth.getSession();
        const { error } = await supabase.from('absence_messages')
            .upsert({ student_id: student.id, date: student.date, sent_by: session.user.id });
        if (error) return Alert.alert(friendlyError(error));
        onSent();
    }

    return (
        <View
            className="mx-4 mt-4 rounded-2xl bg-white px-4 pb-1 pt-4"
            style={{ shadowColor: '#0A1F4D', shadowOpacity: 0.08, shadowRadius: 12, shadowOffset: { width: 0, height: 4 }, elevation: 2 }}
        >
            <View className="mb-1 flex-row items-center justify-between gap-2">
                <Text numberOfLines={1} className="flex-1 text-base font-extrabold text-[#0A1F4D]">{title}</Text>
                <Pressable accessibilityRole="button" onPress={onViewAll} hitSlop={8} className="flex-row items-center gap-1 active:opacity-70">
                    <Text className="text-sm font-bold text-[#1D5FE0]">View All</Text>
                    <Ionicons name="arrow-forward" size={14} color="#1D5FE0" />
                </Pressable>
            </View>

            {students.slice(0, 3).map((s, i) => (
                <View key={s.id} className={`flex-row items-center gap-3 py-3 ${i ? 'border-t border-slate-100' : ''}`}>
                    <Pressable accessibilityRole="button" onPress={onViewAll} className="flex-1 flex-row items-center gap-3 active:opacity-60">
                        <View className="h-10 w-10 items-center justify-center rounded-full bg-slate-100">
                            <Ionicons name={sent[s.id] ? 'checkmark' : 'person'} size={20} color={sent[s.id] ? '#15803D' : '#94A3B8'} />
                        </View>
                        <View className="flex-1">
                            <Text numberOfLines={1} className="text-sm font-bold text-[#0A1F4D]">{s.name}</Text>
                            <Text numberOfLines={1} className="text-xs text-slate-500">{s.classes?.name ?? 'No class'}</Text>
                        </View>
                    </Pressable>
                    <View className="flex-row gap-1">
                        <ActionButton icon="logo-whatsapp" color="#22C55E" label={`WhatsApp ${s.name}'s parent`} enabled={!!s.parent_phone} onPress={() => send(s, 'whatsapp')} />
                        <ActionButton icon="chatbubble-ellipses" color="#2F80ED" label={`SMS ${s.name}'s parent`} enabled={!!s.parent_phone} onPress={() => send(s, 'sms')} />
                        <ActionButton icon="mail" color="#7C3AED" label={`Email ${s.name}'s parent`} enabled={!!s.parent_email} onPress={() => send(s, 'email')} />
                    </View>
                </View>
            ))}

            <ConfirmModal
                visible={!!confirm}
                title="Did you send the message?"
                message={`Confirm only if the message to ${confirm?.name}'s parent was actually sent.`}
                icon="send-outline"
                danger={false}
                confirmLabel="Yes, sent"
                onCancel={() => setConfirm(null)}
                onConfirm={markContacted}
            />
        </View>
    );
}