import { Ionicons } from '@expo/vector-icons';
import { useEffect, useRef } from 'react';
import { Animated, Text, View } from 'react-native';
import Svg, { Circle } from 'react-native-svg';
import { Card } from './DashboardUI';

// Client ko demo dikhane ke liye. Asli app release karne se pehle false kar dein.
export const SHOW_DEMO = true;

// Cards neeche se halka sa upar aate hain
export function FadeIn({ delay = 0, children }) {
  const value = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    Animated.timing(value, { toValue: 1, duration: 450, delay, useNativeDriver: true }).start();
  }, [value, delay]);
  const translateY = value.interpolate({ inputRange: [0, 1], outputRange: [18, 0] });
  return <Animated.View style={{ opacity: value, transform: [{ translateY }] }}>{children}</Animated.View>;
}

// days: [{ label, present, absent, leave }]
export function WeekStack({ days }) {
  const max = Math.max(1, ...days.map((d) => d.present + d.absent + d.leave));
  const parts = [['leave', '#F59E0B', 'Leave'], ['absent', '#EF4444', 'Absent'], ['present', '#10B981', 'Present']];
  return (
    <View>
      <View className="flex-row justify-between">
        {days.map((d, i) => (
          <View key={i} className="items-center">
            <View className="h-32 w-6 justify-end overflow-hidden rounded-full bg-slate-100">
              {parts.map(([key, color]) => (
                <View key={key} style={{ height: `${(d[key] / max) * 100}%`, backgroundColor: color }} />
              ))}
            </View>
            <Text className="mt-1 text-[10px] text-slate-500">{d.label}</Text>
          </View>
        ))}
      </View>
      <View className="mt-3 flex-row justify-center gap-4">
        {parts.slice().reverse().map(([key, color, label]) => (
          <View key={key} className="flex-row items-center gap-1.5">
            <View className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: color }} />
            <Text className="text-xs text-slate-500">{label}</Text>
          </View>
        ))}
      </View>
    </View>
  );
}

function Demo() {
  return (
    <View className="mb-2 self-start rounded-full bg-amber-100 px-2 py-0.5">
      <Text className="text-[10px] font-bold text-amber-700">Demo data</Text>
    </View>
  );
}

function Row({ icon, color, title, sub, right }) {
  return (
    <View className="flex-row items-center gap-3 py-2">
      <View className="h-10 w-10 items-center justify-center rounded-xl" style={{ backgroundColor: `${color}1F` }}>
        <Ionicons name={icon} size={20} color={color} />
      </View>
      <View className="flex-1">
        <Text className="font-bold text-[#0A1F4D]">{title}</Text>
        <Text className="text-xs text-slate-500">{sub}</Text>
      </View>
      <Text className="text-xs font-semibold text-slate-400">{right}</Text>
    </View>
  );
}

export function FeeCard({ collected, pending }) {
  const total = collected + pending;
  const percent = total ? Math.round((collected / total) * 100) : 0;
  const r = 44;
  const length = 2 * Math.PI * r;
  return (
    <Card title="Fee Collection">
      <View className="flex-row items-center gap-5">
        <View className="h-28 w-28 items-center justify-center">
          <Svg width={112} height={112} style={{ position: 'absolute' }}>
            <Circle cx={56} cy={56} r={r} stroke="#E2E8F0" strokeWidth={12} fill="none" />
            {percent > 0 && (
              <Circle cx={56} cy={56} r={r} stroke="#7C3AED" strokeWidth={12} fill="none" strokeLinecap="round" strokeDasharray={`${length * percent / 100} ${length}`} transform="rotate(-90 56 56)" />
            )}
          </Svg>
          <Text className="text-xl font-extrabold text-[#0A1F4D]">{total ? `${percent}%` : '—'}</Text>
        </View>
        <View>
          <Text className="text-xl font-extrabold text-[#0A1F4D]">{collected?.toLocaleString('en-US')}</Text>
          <Text className="text-xs text-slate-500">Collected</Text>
          <Text className="mt-2 font-bold text-red-600">{pending?.toLocaleString('en-US')}</Text>
          <Text className="text-xs text-slate-500">Pending</Text>
        </View>
      </View>
    </Card>
  );
}