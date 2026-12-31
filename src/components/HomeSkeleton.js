import { StatusBar } from 'expo-status-bar';
import { useEffect, useRef } from 'react';
import { Animated, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

const cardShadow = { shadowColor: '#0A1F4D', shadowOpacity: 0.08, shadowRadius: 12, shadowOffset: { width: 0, height: 4 }, elevation: 2 };

export default function HomeSkeleton() {
  const opacity = useRef(new Animated.Value(0.4)).current;

  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(opacity, { toValue: 1, duration: 700, useNativeDriver: true }),
        Animated.timing(opacity, { toValue: 0.4, duration: 700, useNativeDriver: true }),
      ])
    );
    loop.start();
    return () => loop.stop();
  }, [opacity]);

  return (
    <SafeAreaView className="flex-1 bg-[#0F3D99]" edges={['top']}>
      <StatusBar style="light" />

      {/* Upar wali patti: menu, logo, filter */}
      <View className="flex-row items-center gap-3 px-4 py-3">
        <View className="h-7 w-7 rounded-lg bg-white/20" />
        <View className="h-6 w-36 rounded-full bg-white/20" />
        <View className="flex-1" />
        <View className="h-10 w-10 rounded-xl bg-white/20" />
      </View>

      <View className="flex-1 overflow-hidden bg-[#F3F6FC]">
        <View className="rounded-b-[32px] bg-[#0F3D99] px-5 pb-6 pt-2">
          <Animated.View style={{ opacity }}>
            <View className="h-4 w-36 rounded-full bg-white/20" />
            <View className="mt-3 h-6 w-full rounded-full bg-white/20" />
            <View className="mt-2 h-6 w-2/3 rounded-full bg-white/20" />
            <View className="mt-4 flex-row justify-between">
              <View className="h-3 w-24 rounded-full bg-white/20" />
              <View className="h-3 w-28 rounded-full bg-white/20" />
            </View>
          </Animated.View>
        </View>

        {/* 4 stat cards */}
        <View className="flex-row flex-wrap justify-between gap-y-3 px-4 pt-4">
          {[1, 2, 3, 4].map((i) => (
            <View key={i} className="w-[48.5%] rounded-2xl bg-white p-3" style={cardShadow}>
              <Animated.View style={{ opacity }} className="flex-row items-center gap-3">
                <View className="h-11 w-11 rounded-xl bg-[#0A1F4D]/10" />
                <View className="flex-1">
                  <View className="h-5 w-10 rounded-full bg-[#0A1F4D]/10" />
                  <View className="mt-2 h-3 w-16 rounded-full bg-[#0A1F4D]/10" />
                </View>
              </Animated.View>
            </View>
          ))}
        </View>

        {/* Attendance donut card */}
        <View className="mx-4 mt-4 rounded-3xl bg-white p-4" style={cardShadow}>
          <Animated.View style={{ opacity }}>
            <View className="h-4 w-32 rounded-full bg-[#0A1F4D]/10" />
            <View className="mt-4 flex-row items-center justify-around">
              <View className="h-28 w-28 rounded-full border-[13px] border-[#0A1F4D]/10" />
              <View className="gap-4">
                {[1, 2, 3].map((i) => (
                  <View key={i} className="flex-row items-center gap-2">
                    <View className="h-5 w-5 rounded-full bg-[#0A1F4D]/10" />
                    <View className="h-3 w-24 rounded-full bg-[#0A1F4D]/10" />
                  </View>
                ))}
              </View>
            </View>
            <View className="mt-4 h-3 w-40 self-center rounded-full bg-[#0A1F4D]/10" />
          </Animated.View>
        </View>

        {/* Trend chart card */}
        <View className="mx-4 mt-4 rounded-3xl bg-white p-4" style={cardShadow}>
          <Animated.View style={{ opacity }}>
            <View className="h-4 w-44 rounded-full bg-[#0A1F4D]/10" />
            <View className="mt-4 h-32 rounded-2xl bg-[#0A1F4D]/10" />
          </Animated.View>
        </View>
      </View>
    </SafeAreaView>
  );
}