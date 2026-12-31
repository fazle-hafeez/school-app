import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { supabase } from '../lib/supabase';

export const clean = (name) => String(name ?? '').trim().toLowerCase();

const TONE = {
    present: ['bg-emerald-100', 'text-emerald-700'],
    absent: ['bg-red-100', 'text-red-700'],
    on_leave: ['bg-amber-100', 'text-amber-700'],
};
const shadow = { shadowColor: '#0A1F4D', shadowOpacity: 0.08, shadowRadius: 12, shadowOffset: { width: 0, height: 4 }, elevation: 2 };

// Supabase aik baar mein 1000 rows deta hai
async function all(query) {
    const rows = [];
    for (let start = 0; ; start += 1000) {
        const { data, error } = await query().range(start, start + 999);
        if (error) throw error;
        rows.push(...data);
        if (data.length < 1000) return rows;
    }
}

export async function fetchPeople(view, mode, period, status) {
    if (view === 'teachers') {
        const teachers = await all(() => supabase.from('profiles').select('full_name, avatar_url').eq('role', 'teacher').order('id'));
        return Object.fromEntries(teachers.map((t) => [clean(t.full_name), t.avatar_url]));
    }

    const [year, month] = period.split('-').map(Number);
    const daily = mode === 'daily';
    const from = daily ? period : `${period.slice(0, 7)}-01`;
    const to = daily ? period : `${period.slice(0, 7)}-${new Date(year, month, 0).getDate()}`;

    const [marks, students, classes, profiles] = await Promise.all([
        all(() => supabase.from('attendance').select('student_id').eq('status', status === 'on_leave' ? 'leave' : status)
            .gte('date', from).lte('date', to).order('date').order('student_id')),
        all(() => supabase.from('students').select('id, name, roll_no, user_id, class_id').order('id')),
        all(() => supabase.from('classes').select('id, name').order('id')),
        all(() => supabase.from('profiles').select('id, avatar_url').eq('role', 'student').order('id')),
    ]);

    const days = {};
    marks.forEach((m) => { days[m.student_id] = (days[m.student_id] ?? 0) + 1; });
    const rooms = new Map(classes.map((c) => [c.id, c.name]));
    const photos = new Map(profiles.map((p) => [p.id, p.avatar_url]));

    const groups = {};
    students.filter((s) => days[s.id]).forEach((s) => {
        (groups[rooms.get(s.class_id)] ??= []).push({
            id: s.id, name: s.name, roll: s.roll_no, avatar: photos.get(s.user_id), days: days[s.id],
        });
    });
    Object.values(groups).forEach((list) => list.sort((a, b) => b.days - a.days || a.name.localeCompare(b.name)));
    return groups;
}

function Avatar({ name, uri, size = 44 }) {
    const [broken, setBroken] = useState(false);
    const shape = { width: size, height: size, borderRadius: size / 2 };
    if (uri && !broken) return <Image source={{ uri }} onError={() => setBroken(true)} style={shape} />;
    return (
        <View className="items-center justify-center bg-[#0F3D99]" style={shape}>
            <Text className="text-base font-extrabold text-white">{String(name ?? '?').charAt(0).toUpperCase()}</Text>
        </View>
    );
}

function Pill({ status, children }) {
    return (
        <View className={`rounded-full px-3 py-1 ${TONE[status][0]}`}>
            <Text className={`text-xs font-bold ${TONE[status][1]}`}>{children}</Text>
        </View>
    );
}

const dayText = (n) => `${n} ${Number(n) === 1 ? 'day' : 'days'}`;

export function ClassPeopleCard({ item, people, status, title, mode, onOpen }) {
    const [expanded, setExpanded] = useState(false);
    const shown = expanded ? people : people.slice(0, 2);

    return (
        <View className="rounded-3xl bg-white p-4" style={shadow}>
            <Pressable accessibilityRole="button" onPress={onOpen} className="flex-row items-center gap-3 active:opacity-60">
                <View className="h-12 w-12 items-center justify-center rounded-2xl bg-blue-50">
                    <Ionicons name="school" size={24} color="#0F3D99" />
                </View>
                <Text numberOfLines={1} className="flex-1 text-lg font-extrabold text-[#0A1F4D]">{item.name}</Text>
                <Pill status={status}>{item[status]} {title}</Pill>
                <Ionicons name="chevron-forward" size={18} color="#94A3B8" />
            </Pressable>

            {shown.length > 0 && (
                <View className="mt-3 gap-3 border-t border-slate-100 pt-3">
                    {shown.map((p) => (
                        <View key={p.id} className="flex-row items-center gap-3">
                            <Avatar name={p.name} uri={p.avatar} />
                            <View className="flex-1">
                                <Text numberOfLines={1} className="text-sm font-bold capitalize text-[#0A1F4D]">{p.name}</Text>
                                <Text className="text-xs text-slate-500">Roll no. {p.roll ?? '–'}</Text>
                            </View>
                            <Pill status={status}>{mode === 'daily' ? title : dayText(p.days)}</Pill>
                        </View>
                    ))}
                </View>
            )}

            {people.length > 2 && (
                <Pressable accessibilityRole="button" onPress={() => setExpanded(!expanded)} className="mt-3 min-h-[44px] flex-row items-center justify-center gap-1 rounded-2xl bg-slate-50 active:opacity-60">
                    <Text className="text-sm font-bold text-[#0F3D99]">{expanded ? 'Show less' : `View all (${people.length})`}</Text>
                    <Ionicons name={expanded ? 'chevron-up' : 'chevron-down'} size={16} color="#0F3D99" />
                </Pressable>
            )}
        </View>
    );
}

export function TeacherCard({ item, avatar, status, title, mode, label }) {
    return (
        <View className="rounded-3xl bg-white p-4" style={shadow}>
            <View className="flex-row items-center gap-3">
                <Avatar name={item.name} uri={avatar} size={52} />
                <View className="flex-1">
                    <Text numberOfLines={1} className="text-base font-extrabold capitalize text-[#0A1F4D]">{item.name}</Text>
                    <Text className="text-xs text-slate-500">{label}</Text>
                </View>
                <Pill status={status}>{mode === 'monthly' ? dayText(item[status]) : title}</Pill>
            </View>
            {status === 'on_leave' && item.reasons?.map((r, i) => (
                <View key={i} className="mt-3 rounded-2xl bg-slate-50 px-3 py-2">
                    <Text className="text-xs text-slate-500">Reason: {r.reason || 'Not given'}</Text>
                </View>
            ))}
        </View>
    );
}