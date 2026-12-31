import { Ionicons } from '@expo/vector-icons';
import { useEffect, useRef } from 'react';
import { Animated, Pressable, Text, View } from 'react-native';

function Pulse({ children }) {
    const opacity = useRef(new Animated.Value(0.45)).current;
    useEffect(() => {
        const loop = Animated.loop(Animated.sequence([
            Animated.timing(opacity, { toValue: 1, duration: 700, useNativeDriver: true }),
            Animated.timing(opacity, { toValue: 0.45, duration: 700, useNativeDriver: true }),
        ]));
        loop.start();
        return () => loop.stop();
    }, [opacity]);
    return <Animated.View style={{ opacity }}>{children}</Animated.View>;
}

const Bone = ({ className }) => <View className={`bg-slate-200 ${className}`} />;

// Donut + Present / Absent / Leave + button
export function AttendanceSkeleton() {
    return (
        <Pulse>
            <View className="flex-row items-center justify-around">
                <View className="h-32 w-32 rounded-full border-[14px] border-slate-200" />
                <View className="gap-1">
                    {[0, 1, 2].map((i) => (
                        <View key={i} className="min-h-[44px] flex-row items-center gap-3">
                            <Bone className="h-6 w-6 rounded-full" />
                            <View className="gap-1.5">
                                <Bone className="h-3 w-14 rounded" />
                                <Bone className="h-4 w-8 rounded" />
                            </View>
                        </View>
                    ))}
                </View>
            </View>
            <Bone className="mt-3 h-12 rounded-xl" />
        </Pulse>
    );
}

// 3 homework rows: icon, do lines, date badge
export function HomeworkSkeleton({ rows = 3 }) {
    return (
        <Pulse>
            {Array.from({ length: rows }, (_, i) => (
                <View key={i} className={`flex-row items-center gap-3 py-2.5 ${i ? 'border-t border-slate-100' : ''}`}>
                    <Bone className="h-10 w-10 rounded-xl" />
                    <View className="flex-1 gap-2">
                        <Bone className="h-3.5 w-24 rounded" />
                        <Bone className="h-3 w-40 rounded" />
                    </View>
                    <Bone className="h-6 w-16 rounded-lg" />
                </View>
            ))}
        </Pulse>
    );
}

// 4 bars aur un ke labels
export function ProgressSkeleton() {
    return (
        <Pulse>
            <View className="flex-row items-end justify-between">
                {['h-20', 'h-24', 'h-14', 'h-10'].map((height) => (
                    <View key={height} className="items-center">
                        <View className="h-28 justify-end">
                            <Bone className={`w-12 rounded-t-lg ${height}`} />
                        </View>
                        <Bone className="mt-2 h-3 w-14 rounded" />
                    </View>
                ))}
            </View>
        </Pulse>
    );
}

export function EmptyState({ icon, title, message, button, onPress }) {
    return (
        <View className="items-center px-4 py-5">
            <View className="h-16 w-16 items-center justify-center rounded-full bg-[#EAF2FF]">
                <Ionicons name={icon} size={30} color="#0A6CFF" />
            </View>
            <Text className="mt-3 text-center text-base font-extrabold text-[#0A1F4D]">{title}</Text>
            <Text className="mt-1 text-center text-xs text-slate-500">{message}</Text>
            {button ? (
                <Pressable accessibilityRole="button" onPress={onPress} className="mt-4 min-h-[44px] justify-center rounded-xl bg-[#0A6CFF] px-6 active:opacity-80">
                    <Text className="font-extrabold text-white">{button}</Text>
                </Pressable>
            ) : null}
        </View>
    );
}