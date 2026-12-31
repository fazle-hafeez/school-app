import { Ionicons } from '@expo/vector-icons';
import { useEffect, useState } from 'react';
import { Animated, Pressable, ScrollView, Text, View } from 'react-native';
import BottomSheet from './BottomSheet';

function Pulse({ children }) {
  const [opacity] = useState(() => new Animated.Value(1));
  useEffect(() => {
    const loop = Animated.loop(Animated.sequence([
      Animated.timing(opacity, { toValue: 0.4, duration: 700, useNativeDriver: true }),
      Animated.timing(opacity, { toValue: 1, duration: 700, useNativeDriver: true }),
    ]));
    loop.start();
    return () => loop.stop();
  }, [opacity]);
  return <Animated.View style={{ opacity }}>{children}</Animated.View>;
}

export function DonutSkeleton() {
  return (
    <Pulse>
      <View className="flex-row items-center justify-around py-2">
        <View className="h-32 w-32 rounded-full border-[16px] border-[#E8F1FF]" />
        <View className="gap-3">
          {[0, 1, 2].map((i) => (
            <View key={i} className="flex-row items-center gap-2">
              <View className="h-8 w-8 rounded-xl bg-[#E8F1FF]" />
              <View className="h-4 w-24 rounded-full bg-slate-200" />
            </View>
          ))}
        </View>
      </View>
    </Pulse>
  );
}

// Trend and Weekly Breakdown: 7 columns
export function WeekSkeleton() {
  return (
    <Pulse>
      <View className="h-36 flex-row items-end justify-between">
        {[60, 90, 45, 100, 70, 85, 55].map((h, i) => (
          <View key={i} className="items-center gap-2">
            <View className="w-6 rounded-full bg-[#E8F1FF]" style={{ height: h }} />
            <View className="h-2.5 w-6 rounded-full bg-slate-200" />
          </View>
        ))}
      </View>
    </Pulse>
  );
}

export function ClassBarsSkeleton() {
  return (
    <Pulse>
      <View className="gap-4 py-1">
        {['80%', '60%', '90%', '45%'].map((w) => (
          <View key={w} className="gap-2">
            <View className="h-3 w-24 rounded-full bg-slate-200" />
            <View className="h-3 rounded-full bg-[#E8F1FF]" style={{ width: w }} />
          </View>
        ))}
      </View>
    </Pulse>
  );
}

const CHIPS = [
  { status: 'present', alt: 'present', label: 'Present', icon: 'checkmark-circle', color: '#047857', bar: '#10B981', bg: 'bg-emerald-50' },
  { status: 'absent', alt: 'absent', label: 'Absent', icon: 'close-circle', color: '#B91C1C', bar: '#EF4444', bg: 'bg-red-50' },
  { status: 'on_leave', alt: 'leave', label: 'Leave', icon: 'time', color: '#B45309', bar: '#F59E0B', bg: 'bg-amber-50' },
];

function Row({ row, onSelect }) {
  const counts = CHIPS.map((c) => Number(row[c.status] ?? row[c.alt] ?? 0));
  const total = counts.reduce((t, n) => t + n, 0);

  return (
    <View className="gap-3 rounded-3xl border border-slate-100 bg-white p-4">
      <View className="flex-row items-center justify-between gap-2">
        <Text className="flex-1 text-base font-extrabold text-[#0A1F4D]">{row.title}</Text>
        {!row.reason && total > 0 && (
          <View className="rounded-full bg-[#E8F1FF] px-3 py-1">
            <Text className="text-xs font-bold text-[#0A6CFF]">{Math.round((counts[0] / total) * 100)}% present</Text>
          </View>
        )}
      </View>

      {row.reason ? (
        <View className="flex-row items-center gap-3 rounded-2xl bg-purple-50 p-3">
          <Ionicons name="sunny" size={24} color="#6D28D9" />
          <View className="flex-1">
            <Text className="font-bold text-purple-700">Holiday: {row.reason}</Text>
            <Text className="text-xs text-purple-700">No attendance on this day.</Text>
          </View>
        </View>
      ) : (
        <>
          {total > 0 && (
            <View className="h-2 flex-row overflow-hidden rounded-full bg-slate-100">
              {CHIPS.map((c, i) => (
                <View key={c.status} style={{ flex: counts[i], backgroundColor: c.bar }} />
              ))}
            </View>
          )}
          <View className="flex-row gap-2">
            {CHIPS.map((c, i) => (
              <Pressable key={c.status} accessibilityRole="button" accessibilityLabel={`${c.label} ${counts[i]}`} onPress={() => onSelect(row, c.status)} className={`flex-1 items-center gap-1 rounded-2xl py-3 active:opacity-60 ${c.bg}`}>
                <Ionicons name={c.icon} size={20} color={c.color} />
                <Text className="text-xl font-extrabold" style={{ color: c.color }}>{counts[i]}</Text>
                <Text className="text-[11px] font-semibold text-slate-500">{c.label}</Text>
              </Pressable>
            ))}
          </View>
        </>
      )}
    </View>
  );
}

// rows: [{ id, title, present, absent, on_leave | leave, reason }]
// reason is set only on a holiday or weekly day off
export function DetailSheet({ visible, title, rows, onClose, onSelect }) {
  return (
    <BottomSheet visible={visible} onClose={onClose}>
      <Text className="text-xl font-extrabold text-[#0A1F4D]">{title}</Text>
      <ScrollView className="max-h-96" contentContainerClassName="gap-3" showsVerticalScrollIndicator={false}>
        {!rows.length && (
          <View className="items-center gap-2 py-8">
            <Ionicons name="calendar-outline" size={36} color="#94A3B8" />
            <Text className="text-slate-500">No records</Text>
          </View>
        )}
        {rows.map((row) => <Row key={row.id} row={row} onSelect={onSelect} />)}
      </ScrollView>
    </BottomSheet>
  );
}