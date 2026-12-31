import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Text, View } from 'react-native';
import { supabase } from '../lib/supabase';

const TYPES = {
    student: { icon: 'person-add', heading: 'New admission' },
    homework: { icon: 'book', heading: 'Homework assigned' },
    fee: { icon: 'cash', heading: 'Fee received' },
};

const shadow = { shadowColor: '#0A1F4D', shadowOpacity: 0.3, shadowRadius: 20, shadowOffset: { width: 0, height: 10 }, elevation: 8 };

function ago(date) {
    const minutes = Math.max(0, Math.floor((Date.now() - new Date(date)) / 60000));
    if (minutes < 1) return 'Just now';
    if (minutes < 60) return `${minutes}m ago`;
    if (minutes < 1440) return `${Math.floor(minutes / 60)}h ago`;
    if (minutes < 10080) return `${Math.floor(minutes / 1440)}d ago`;
    return new Date(date).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
}

// Title "New student: Ayesha, Class 3" se sirf "Ayesha, Class 3"
const detail = (title) => title.replace(/^(New student|Homework): /, '');

export default function RecentActivity() {
    const [items, setItems] = useState([]);

    useFocusEffect(
        useCallback(() => {
            let active = true;
            supabase
                .from('activities')
                .select('id, type, title, created_at')
                .order('created_at', { ascending: false })
                .limit(3)
                .then(({ data, error }) => {
                    if (error) console.log('ACTIVITY ERROR:', error.message);
                    else if (active) setItems(data);
                });
            return () => { active = false; };
        }, [])
    );

    if (!items.length) return null;

    const [latest, ...older] = items;
    const first = TYPES[latest.type];

    return (
        <View style={{ borderRadius: 28 }} >
            <View className="mx-4 mt-4 rounded-[28px] p-5 bg-white" style={{ elevation: 2 }}>
                <Text className="text-lg font-extrabold text-darkBlue">Recent Activity</Text>

                {/* Sab se nayi activity bari */}
                <View className="mt-4 flex-row items-center gap-4 rounded-3xl bg-[#FFC83D] p-4">
                    <View className="h-12 w-12 items-center justify-center rounded-2xl bg-[#0A1F4D]">
                        <Ionicons name={first.icon} size={24} color="#FFC83D" />
                    </View>
                    <View className="flex-1">
                        <Text className="text-xs font-bold text-green-800">{first.heading} · {ago(latest.created_at)}</Text>
                        <Text numberOfLines={2} className="text-base font-extrabold text-darkBlue">{detail(latest.title)}</Text>
                    </View>
                </View>

                {older.map((item, i) => {
                    const type = TYPES[item.type];
                    return (
                        <View key={item.id} className={`flex-row items-center gap-3 py-3 ${i === older.length - 1 ? '' : 'border-b border-gray-700'}`}>
                            <View className="h-10 w-10 items-center justify-center rounded-full bg-white/10">
                                <Ionicons name={type.icon} size={18} color="#FFC83D" />
                            </View>
                            <View className="flex-1">
                                <Text numberOfLines={1} className="font-bold text-darkBlue">{detail(item.title)}</Text>
                                <Text className="text-xs text-darkBlue">{type.heading}</Text>
                            </View>
                            <Text className="text-[11px] font-semibold text-green-800">{ago(item.created_at)}</Text>
                        </View>
                    );
                })}
            </View>
        </View>
    );
}