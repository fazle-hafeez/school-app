import { Ionicons } from '@expo/vector-icons';
import { LinearGradient as ExpoGradient } from 'expo-linear-gradient';
import { useState } from 'react';
import { Image, Modal, Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Svg, { Circle, Defs, Line, LinearGradient, Path, Stop } from 'react-native-svg';

export const NAVY = '#0A1F4D';
export const BLUE = '#0A6CFF';

const shadow = { shadowColor: '#0A1F4D', shadowOpacity: 0.08, shadowRadius: 12, shadowOffset: { width: 0, height: 4 }, elevation: 2 };

export function Gradient({ from, to }) {
  return <ExpoGradient colors={[from, to]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={StyleSheet.absoluteFill} />;
}

export function Card({ title, action, onAction, children }) {
  return (
    <View className="mx-4 mt-4 rounded-3xl bg-white p-4" style={shadow}>
      <View className="mb-3 flex-row items-center justify-between">
        <Text className="text-base font-extrabold text-[#0A1F4D]">{title}</Text>
        {action ? (
          <Pressable accessibilityRole="button" onPress={onAction} hitSlop={10}>
            <Text className="text-xs font-bold text-[#0A6CFF]">{action} →</Text>
          </Pressable>
        ) : null}
      </View>
      {children}
    </View>
  );
}

const tones = {
  blue: ['#3B9BFF', '#0A4FD6'],
  green: ['#34D399', '#047857'],
  purple: ['#A78BFA', '#5B21B6'],
  teal: ['#FBBF24', '#EA580C'],
};

export function StatCard({ icon, tone, value, label, onPress }) {
  const [from, to] = tones[tone];
  return (
    <Pressable accessibilityRole="button" onPress={onPress} className="w-[48.5%] overflow-hidden rounded-2xl active:opacity-80" style={{ backgroundColor: to }}>
      <Gradient from={from} to={to} />
      <View className="flex-row items-center gap-3 p-3">
        <View className="h-11 w-11 items-center justify-center rounded-xl bg-white/20">
          <Ionicons name={icon} size={22} color="#fff" />
        </View>
        <View className="flex-1">
          <Text className="text-2xl font-extrabold text-white">{value}</Text>
          <Text numberOfLines={1} className="text-[11px] font-semibold text-white">{label}</Text>
        </View>
      </View>
    </Pressable>
  );
}

export function Donut({ percent, label }) {
  const r = 48;
  const length = 2 * Math.PI * r;
  return (
    <View className="h-32 w-32 items-center justify-center">
      <Svg width={128} height={128} style={{ position: 'absolute' }}>
        <Circle cx={64} cy={64} r={r} stroke="#E2E8F0" strokeWidth={13} fill="none" />
        {percent > 0 && (
          <Circle
            cx={64} cy={64} r={r} stroke="#10B981" strokeWidth={13} fill="none" strokeLinecap="round"
            strokeDasharray={`${(length * Math.min(percent, 100)) / 100} ${length}`}
            transform="rotate(-90 64 64)"
          />
        )}
      </Svg>
      <Text className="text-2xl font-extrabold text-[#0A1F4D]">{label}</Text>
    </View>
  );
}

// points: [{ label: 'Mon', value: 92 ya null }]
export function TrendChart({ points }) {
  const [width, setWidth] = useState(0);
  const height = 130;
  const pad = 8;
  const x = (i) => pad + (i * (width - pad * 2)) / Math.max(points.length - 1, 1);
  const y = (v) => pad + ((100 - v) * (height - pad * 2)) / 100;
  const marked = points.map((p, i) => ({ ...p, i })).filter((p) => p.value !== null);
  const line = marked.map((p, n) => `${n ? 'L' : 'M'}${x(p.i)},${y(p.value)}`).join(' ');

  if (!marked.length) return <Text className="py-8 text-center text-slate-500">No attendance in these days</Text>;
  return (
    <View className="flex-row">
      <View className="justify-between pr-2" style={{ height }}>
        {['100%', '50%', '0%'].map((t) => (
          <Text key={t} className="text-[10px] text-slate-400">{t}</Text>
        ))}
      </View>
      <View className="flex-1" onLayout={(e) => setWidth(e.nativeEvent.layout.width)}>
        {width > 0 && (
          <Svg width={width} height={height}>
            <Defs>
              <LinearGradient id="fill" x1="0" y1="0" x2="0" y2="1">
                <Stop offset="0" stopColor={BLUE} stopOpacity="0.25" />
                <Stop offset="1" stopColor={BLUE} stopOpacity="0" />
              </LinearGradient>
            </Defs>
            {[100, 50, 0].map((v) => (
              <Line key={v} x1={0} x2={width} y1={y(v)} y2={y(v)} stroke="#E2E8F0" strokeWidth={1} />
            ))}
            <Path d={`${line} L${x(marked[marked.length - 1].i)},${y(0)} L${x(marked[0].i)},${y(0)} Z`} fill="url(#fill)" />
            <Path d={line} stroke={BLUE} strokeWidth={2.5} fill="none" />
            {marked.map((p) => (
              <Circle key={p.i} cx={x(p.i)} cy={y(p.value)} r={4} fill={BLUE} stroke="#fff" strokeWidth={1.5} />
            ))}
          </Svg>
        )}
        <View className="mt-1 flex-row justify-between">
          {points.map((p, i) => (
            <Text key={i} className="text-[10px] text-slate-500">{p.label}</Text>
          ))}
        </View>
      </View>
    </View>
  );
}

// items: [{ name, percent ya null }]
export function BarChart({ items }) {
  if (!items.length) return <Text className="py-6 text-center text-slate-500">No data yet</Text>;
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerClassName="gap-3 grow justify-around">
      {items.map((item, i) => (
        <View key={`${item.name}-${i}`} className="w-12 items-center">
          <Text className="mb-1 text-[11px] font-bold text-[#0A1F4D]">{item.percent === null ? '—' : `${item.percent}%`}</Text>
          <View className="h-28 w-8 justify-end overflow-hidden rounded-lg bg-slate-100">
            <View className="rounded-t-lg bg-lime/90" style={{ height: `${item.percent ?? 0}%` }} />
          </View>
          <Text numberOfLines={1} className="mt-1 text-[11px] text-slate-500">{item.name}</Text>
        </View>
      ))}
    </ScrollView>
  );
}

export function Sidebar({ visible, items, name, photo, role = 'Principal', onClose, onSelect, onSignOut, schoolLogo, schoolName }) {
  const [active, setActive] = useState(items[0]?.title);
  const { width } = useWindowDimensions();

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View className="flex-1 flex-row bg-black/40">
        <SafeAreaView style={{ width: width * 0.8, height: '100%', backgroundColor: '#0F3D99' }} edges={['top', 'bottom']}>
          <View className="flex-row items-center gap-3 border-b border-white/20 px-5 py-6">
            {schoolLogo ? (
              <Image source={{ uri: schoolLogo }} style={{ width: 44, height: 44, borderRadius: 22 }} />
            ) : (
              <Ionicons name="school" size={36} color="#FFC83D" />
            )}
            <Text numberOfLines={2} className="flex-1 text-xl font-extrabold text-white">{schoolName || 'Class Bridge'}</Text>
          </View>

          <ScrollView>
            {items.map((item) => {
              const isActive = item.title === active;
              const color = isActive ? '#FFC83D' : '#FFFFFF';
              return (
                <Pressable
                  key={item.title}
                  accessibilityRole="button"
                  accessibilityState={{ selected: isActive }}
                  onPress={() => {
                    setActive(item.title);
                    onSelect(item);
                  }}
                  className={`flex-row items-center gap-4 border-b border-white/15 px-5 py-4 active:bg-white/10 ${isActive ? 'bg-white/10' : ''
                    }`}
                >
                  <Ionicons name={item.icon} size={26} color={color} />
                  <Text className="flex-1 text-lg font-semibold" style={{ color }}>{item.title}</Text>
                  <Ionicons name="chevron-forward" size={18} color={isActive ? color : 'rgba(255,255,255,0.5)'} />
                </Pressable>
              );
            })}
          </ScrollView>

          <View className="flex-row items-center gap-3 border-t border-white/20 px-5 py-4">
            <View className="h-12 w-12 items-center justify-center overflow-hidden rounded-full bg-white/10">
              {photo ? (
                <Image source={{ uri: photo }} style={{ width: '100%', height: '100%' }} />
              ) : (
                <Ionicons name="person" size={24} color="#FFC83D" />
              )}
            </View>
            <View className="flex-1">
              <Text numberOfLines={1} className="text-base font-bold text-white">{name}</Text>
              <Text className="text-sm text-white/70">{role}</Text>
            </View>
            <Pressable accessibilityRole="button" accessibilityLabel="Sign out" onPress={onSignOut} hitSlop={10}>
              <Ionicons name="log-out-outline" size={26} color="#fff" />
            </Pressable>
          </View>
        </SafeAreaView>
        <Pressable accessibilityLabel="Close menu" className="flex-1" onPress={onClose} />
      </View>
    </Modal>
  );
}