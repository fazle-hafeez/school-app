import { Ionicons } from '@expo/vector-icons';
import DateTimePicker from '@react-native-community/datetimepicker';
import { useEffect, useState } from 'react';
import { Platform, Pressable, Text, View } from 'react-native';
import { dateLabel } from '../lib/attendance';
import BottomSheet from './BottomSheet';

const views = [
    { key: 'students', label: 'Students', icon: 'school' },
    { key: 'teachers', label: 'Teachers', icon: 'people' },
];

const modes = [
    { key: 'daily', label: 'Daily', icon: 'today' },
    { key: 'monthly', label: 'Monthly', icon: 'calendar' },
];

const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function Options({ title, items, value, onChange }) {
    return (
        <View>
            <Text className="mb-2 text-sm font-semibold text-muted">{title}</Text>
            <View className="flex-row gap-3">
                {items.map((item) => {
                    const active = value === item.key;
                    return (
                        <Pressable
                            key={item.key}
                            accessibilityRole="button"
                            accessibilityState={{ selected: active }}
                            onPress={() => onChange(item.key)}
                            className={`flex-1 items-center gap-1 rounded-2xl border-2 py-4 ${active ? 'border-brand bg-lime' : 'border-transparent bg-white'}`}
                        >
                            <Ionicons name={active ? item.icon : `${item.icon}-outline`} size={26} color="#0B2E26" />
                            <Text className="font-bold text-brand">{item.label}</Text>
                        </Pressable>
                    );
                })}
            </View>
        </View>
    );
}

function MonthGrid({ value, onSelect }) {
    const [year, setYear] = useState(value.getFullYear());
    const now = new Date();
    const lastYear = year >= now.getFullYear();

    return (
        <View className="rounded-2xl bg-white p-4">
            <View className="mb-3 flex-row items-center justify-between">
                <Pressable accessibilityRole="button" accessibilityLabel="Previous year" onPress={() => setYear(year - 1)} className="p-2">
                    <Ionicons name="chevron-back" size={22} color="#0B2E26" />
                </Pressable>
                <Text className="text-lg font-extrabold text-brand">{year}</Text>
                <Pressable accessibilityRole="button" accessibilityLabel="Next year" disabled={lastYear} onPress={() => setYear(year + 1)} className={`p-2 ${lastYear ? 'opacity-30' : ''}`}>
                    <Ionicons name="chevron-forward" size={22} color="#0B2E26" />
                </Pressable>
            </View>

            <View className="flex-row flex-wrap justify-between gap-y-3">
                {months.map((month, index) => {
                    const active = year === value.getFullYear() && index === value.getMonth();
                    const future = new Date(year, index, 1) > now;
                    return (
                        <Pressable
                            key={month}
                            accessibilityRole="button"
                            disabled={future}
                            onPress={() => onSelect(new Date(year, index, 1))}
                            className={`w-[31%] items-center rounded-xl py-3 ${active ? 'bg-lime' : 'bg-page'} ${future ? 'opacity-30' : ''}`}
                        >
                            <Text className="font-bold text-brand">{month}</Text>
                        </Pressable>
                    );
                })}
            </View>
        </View>
    );
}

export default function FilterModal({ visible, filter, onApply, onClose, teacher = false, student = false }) {
    const [draft, setDraft] = useState(filter);
    const [picker, setPicker] = useState(false);
    const set = (changes) => setDraft((d) => ({ ...d, ...changes }));
    const monthly = draft.mode === 'monthly';
    // Teacher ke liye "Teachers" ki jagah sirf uski apni attendance
    const viewItems = teacher ? views.map((v) => (v.key === 'teachers' ? { ...v, label: 'My attendance', icon: 'person' } : v)) : views;

    useEffect(() => {
        if (visible) {
            setDraft(filter);
            setPicker(false);
        }
    }, [visible]);

    return (
        <BottomSheet visible={visible} onClose={onClose}>
            <View className="flex-row items-center justify-between">
                <View className="flex-row items-center gap-2">
                    <Ionicons name="options" size={24} color="#0B2E26" />
                    <Text className="text-xl font-extrabold text-brand">Filter</Text>
                </View>
                <Pressable accessibilityRole="button" accessibilityLabel="Close" onPress={onClose} className="rounded-full bg-white p-2">
                    <Ionicons name="close" size={20} color="#0B2E26" />
                </Pressable>
            </View>

            {!student && (
                <Options title="Attendance of" items={viewItems} value={draft.view} onChange={(view) => set({ view })} />
            )}
            <Options
                title="Report"
                items={modes}
                value={draft.mode}
                onChange={(mode) => {
                    set({ mode });
                    setPicker(false);
                }}
            />

            <Pressable accessibilityRole="button" onPress={() => setPicker(!picker)} className="flex-row items-center gap-3 rounded-2xl bg-white p-4">
                <Ionicons name="calendar-outline" size={22} color="#0B2E26" />
                <Text className="flex-1 font-bold text-brand">{dateLabel(draft.mode, draft.date)}</Text>
                <Ionicons name={picker ? 'chevron-up' : 'chevron-down'} size={20} color="#0B2E26" />
            </Pressable>

            {picker && monthly && (
                <MonthGrid
                    value={draft.date}
                    onSelect={(date) => {
                        set({ date });
                        setPicker(false);
                    }}
                />
            )}

            {picker && !monthly && (
                <DateTimePicker
                    value={draft.date}
                    mode="date"
                    display={Platform.OS === 'ios' ? 'inline' : 'default'}
                    themeVariant="light"
                    maximumDate={new Date()}
                    onChange={(event, date) => {
                        setPicker(false);
                        if (date) set({ date });
                    }}
                />
            )}

            <Pressable accessibilityRole="button" onPress={() => onApply(draft)} className="flex-row items-center justify-center gap-2 rounded-2xl bg-brand py-4">
                <Ionicons name="checkmark-circle" size={22} color="#C8F560" />
                <Text className="font-bold text-white">Apply filter</Text>
            </Pressable>
        </BottomSheet>
    );
}