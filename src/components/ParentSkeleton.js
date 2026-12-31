import { useEffect, useRef } from 'react';
import { Animated, View } from 'react-native';

const DARK = 'rgba(255,255,255,0.18)'; // blue background par
const LIGHT = '#E2E8F0'; // safed card par

function Box({ w = '100%', h = 14, r = 8, color = LIGHT, style }) {
    return <View style={[{ width: w, height: h, borderRadius: r, backgroundColor: color }, style]} />;
}

export default function ParentSkeleton() {
    const opacity = useRef(new Animated.Value(1)).current;

    useEffect(() => {
        const loop = Animated.loop(Animated.sequence([
            Animated.timing(opacity, { toValue: 0.45, duration: 700, useNativeDriver: true }),
            Animated.timing(opacity, { toValue: 1, duration: 700, useNativeDriver: true }),
        ]));
        loop.start();
        return () => loop.stop();
    }, [opacity]);

    return (
        <Animated.View accessible accessibilityLabel="Loading" style={{ opacity }}>
            {/* Welcome */}
            <View className="flex-row items-center gap-4 rounded-b-[32px] bg-[#0F3D99] px-5 pb-6 pt-2">
                <Box w={64} h={64} r={32} color={DARK} />
                <View className="flex-1 gap-2">
                    <Box w="45%" h={12} color={DARK} />
                    <Box w="75%" h={20} color={DARK} />
                </View>
            </View>

            {/* Bache ka card */}
            <View className="mx-4 mt-4 flex-row items-center gap-4 rounded-[32px] bg-[#0F3D99] p-5">
                <Box w={76} h={76} r={38} color={DARK} />
                <View className="flex-1 gap-2">
                    <Box w="80%" h={20} color={DARK} />
                    <Box w="45%" h={12} color={DARK} />
                    <Box w={110} h={28} r={14} color={DARK} style={{ marginTop: 4 }} />
                </View>
                <View style={{ width: 76, height: 76, borderRadius: 38, borderWidth: 8, borderColor: DARK }} />
            </View>

            {/* Present, Absent, Fee due */}
            <View className="flex-row gap-3 px-4 pt-3">
                {[0, 1, 2].map((i) => (
                    <View key={i} className="flex-1 items-center gap-2 rounded-3xl bg-white p-3">
                        <Box w={44} h={44} r={22} />
                        <Box w={40} h={18} />
                        <Box w={50} h={10} />
                    </View>
                ))}
            </View>

            {/* Attendance calendar */}
            <View className="mx-4 mt-4 rounded-[32px] bg-white p-5">
                <View className="mb-4 flex-row items-center gap-2">
                    <Box w={36} h={36} r={12} />
                    <Box w={170} h={18} />
                </View>
                <View className="mb-4 flex-row items-center justify-between">
                    <Box w={22} h={22} r={11} />
                    <Box w={140} h={16} />
                    <Box w={22} h={22} r={11} />
                </View>
                <View className="mb-2 flex-row">
                    {Array.from({ length: 7 }, (_, i) => (
                        <View key={i} style={{ width: '14.28%' }} className="items-center">
                            <Box w={12} h={10} r={4} />
                        </View>
                    ))}
                </View>
                <View className="flex-row flex-wrap">
                    {Array.from({ length: 35 }, (_, i) => (
                        <View key={i} style={{ width: '14.28%' }} className="items-center py-1">
                            <Box w={36} h={36} r={18} />
                        </View>
                    ))}
                </View>
                <View className="mt-3 flex-row justify-center gap-3">
                    {[0, 1, 2, 3].map((i) => <Box key={i} w={60} h={12} r={6} />)}
                </View>
            </View>

            {/* Fee status */}
            <View className="mx-4 mt-4 gap-2 rounded-[32px] bg-white p-5">
                <View className="mb-1 flex-row items-center gap-2">
                    <Box w={36} h={36} r={12} />
                    <Box w={110} h={18} />
                </View>
                <Box h={56} r={16} />
                <Box h={56} r={16} />
            </View>

            {/* Homework, Results, Leave */}
            <View className="mx-4 mt-4 rounded-[32px] bg-white p-4">
                <View className="mb-4 flex-row gap-2">
                    {[0, 1, 2].map((i) => (
                        <View key={i} className="flex-1">
                            <Box h={62} r={16} />
                        </View>
                    ))}
                </View>
                <Box h={150} r={24} />
            </View>
        </Animated.View>
    );
}